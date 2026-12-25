import { gunzipSync } from 'node:zlib';

import {
  appContext,
  expect,
  test,
} from '../../modules/web/playwright-fixtures';
import {
  invitationLink,
  openPlayerMenu,
  runQuickAction,
  seekTo,
  setPlaybackSpeed,
} from './flows';
import { generatedVideo } from './media';

// Three seconds of silent, solid blue video. Repeating it across discontinuities
// exercises real MPEG-TS transmuxing without adding an FFmpeg dependency to CI.
// ffmpeg -f lavfi -i color=c=blue:s=160x90:r=5:d=3 -an -c:v libx264 -tune zerolatency -profile:v baseline -g 5 -bf 0 -bsf:v filter_units=remove_types=6 -muxdelay 0 -f mpegts - | gzip -n -9 | base64 -w 0
const segment = gunzipSync(
  Buffer.from(
    'H4sIAAAAAAACA9XZT0gUcRQH8PfbP+muic7srPtPpVUr6bRq6a5pzCrsCiFsJN0yIwZXKIjAEjIbrYMHRW9qpzx4bvPkociFwMxLdNFuu6cuHcZLFEjT+xniVAO1RvB7b5dZlmGWHzuf4X0fv7QqVUOPcRJYHsBkJrA9XemT2bFU6tZtbdhzWbtzd+SGFmu5N9771hSr0ipUA+Qq99cOzIAzz12rJo1KZ3Dtjpy8v/YiGBDhB//L/isE1p6EWCKDfzlMQOlX450qAOi6OwoMX/jVY/DjcM+694Nj9mtMAnDyE07wzsmn+vi57NajrRP4qU0/dr1INcPx1xvAHmQL0NB7+qCujm7/+T2GZiTCZiTCZloW8WltbD6Kmf9cVpIzy4ckk0/iFV+6dTQjEzYjEzbTys2kMmKbcYaSVjMDjm9VQ2lVkgj3VR9h7z7C3tuW0PvImIDefwK/UrSCHwoY99GMQtiMQtjMWW5m5qngZtytk1Yz+g8zfsJm/ITNnGvH/P7sTclmrDf0VbTU8D7FHppmXsHHLbG7DjfDcSh/t3lQ238T4Aexr8qE+2oNYe81hL238xz53hA7R5ZdzNvNHgHCZgKEzXRwM5+DgpvZuW4ze0CQsJkgYTNxzGIspAqexTwa+z2/Sz7CfTVE2HuIsPcE996VFd377rLN7BEmbCZM2Ewnzh7s2vy/zB4VE8mSNw7c+BOuSypkPm4Ay2UL0HiEvYMIYTMRwmbOYxZjU2tiZ7FKb9Emv0sK4b5aS9h7LWHvXdz7SkFw7wuTdrNHHWEzdYTNdPMstlkueBaraora7B3UEzZTT9jMBW7mU0x0M7n8r/n9O+UUuai4JAAA',
    'base64',
  ),
).toString('base64');

test('AGE TV previews the shared source, then loads the same episode on two independent players', async ({
  page,
  browser,
}) => {
  test.setTimeout(60000);
  const helper = await page.request.get('/userscripts/ovs-bilibili.user.js');
  expect(helper.ok()).toBe(true);
  const synthetic = (ordinal: number) => ({
    content: `(()=>{
    const unsafeWindow=window;
    const ordinal=${ordinal};
    const segment=Uint8Array.from(atob('${segment}'),c=>c.charCodeAt(0));
    const GM_xmlhttpRequest=({url,onload})=>{
      const {hostname,pathname,searchParams}=new URL(url);
      const reply={status:200,finalUrl:url};
      if(pathname==='/detail/9000000000001'){
        reply.responseText='<title>Blue room - AGE动漫</title>'
          +'<button data-bs-target="#playlist-source-xigua">Unavailable</button>'
          +'<button data-bs-target="#playlist-source-ffm3u8">Cinema</button>'
          +'<button data-bs-target="#playlist-source-lzm3u8">Studio</button>'
          +'<div id="playlist-source-xigua"><a href="/play/9000000000001/1/1">第01集</a></div>'
          +'<div id="playlist-source-ffm3u8"><a href="/play/9000000000001/2/1">第01集</a></div>'
          +'<div id="playlist-source-lzm3u8"><a href="/play/9000000000001/'+ordinal+'/1">第01集</a><a href="/play/9000000000001/'+ordinal+'/2">第02集</a></div>';
      }else if(pathname.startsWith('/play/9000000000001/'+ordinal+'/')||pathname==='/play/9000000000001/2/1'){
        const key=pathname==='/play/9000000000001/2/1'?'ffm3u8':'lzm3u8';
        reply.responseText='<link rel="canonical" href="'+url+'"><button class="active" data-bs-target="#playlist-source-'+key+'"></button><iframe id="iframeForVideo" src="https://m3u8.wuzhoupai.com:8443/?url=synthetic-secret-'+key+'"></iframe>';
      }else if(hostname==='m3u8.wuzhoupai.com'){
        const manifest=searchParams.get('url')==='synthetic-secret-ffm3u8'
          ?'https://vip.ffzy-plays.com/20200101/abc123/movie-720p.m3u8'
          :'https://v.lzcdn31.com/20200101/abc123/index.m3u8';
        reply.responseText="var Vurl = '"+manifest+"';";
      }else if(hostname==='v.lzcdn31.com'&&pathname.endsWith('/index.m3u8')){
        reply.responseText='#EXTM3U\\n#EXT-X-STREAM-INF:BANDWIDTH=800000\\n2000k/hls/mixed.m3u8';
      }else if(pathname.endsWith('/2000k/hls/mixed.m3u8')||pathname.endsWith('/movie-720p.m3u8')){
        const length=hostname==='vip.ffzy-plays.com'?4:5;
        reply.responseText=['#EXTM3U','#EXT-X-TARGETDURATION:3',...Array.from({length},(_,i)=>(i?'#EXT-X-DISCONTINUITY\\n':'')+'#EXTINF:3,\\n'+i+'.ts?auth=synthetic-secret'),'#EXT-X-ENDLIST'].join('\\n');
      }else if(pathname.endsWith('.ts'))reply.response=segment.slice().buffer;
      else throw Error('Unexpected AGE request');
      const timer=setTimeout(()=>onload(reply),1);
      return {abort:()=>clearTimeout(timer)};
    };
    ${script}
  })();`,
  });
  const script = await helper.text();
  const guest = await appContext(browser);
  const sent: string[] = [];
  page.on('request', (req) => {
    if (req.postData()) sent.push(req.postData()!);
  });
  page.on('websocket', (socket) =>
    socket.on('framesent', (frame) => sent.push(String(frame.payload))),
  );
  try {
    await page.addInitScript(synthetic(6));
    await guest.addInitScript(synthetic(4));
    await page.goto('/');
    await runQuickAction(
      page,
      '$ https://agedm.com/play/9000000000001/1/1?tracking=synthetic-secret',
    );
    await expect(page.locator('#bilibili-url')).toHaveValue(
      'https://www.agedm.io/play/9000000000001/1/1',
    );
    await page
      .getByRole('button', { name: 'Preview video', exact: true })
      .click();
    await expect(page.locator('.media-preview')).toContainText('unsupported');
    await expect(
      page.locator('#age-source option[value=xigua]'),
    ).toBeDisabled();
    await page.locator('#age-source').selectOption('lzm3u8');
    await expect(page.locator('.media-preview')).toContainText('Blue room');
    await expect(page.locator('#age-episode')).toHaveValue('1');
    await expect(page).toHaveURL(/\/$/);
    await page
      .getByRole('button', { name: 'Create room', exact: true })
      .click();
    const status = page.getByTestId('media-status');
    if (
      !(await page.evaluate(() =>
        MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E"'),
      ))
    ) {
      await expect(status).toHaveAttribute('data-state', 'unsupported', {
        timeout: 15000,
      });
      await expect(
        page.getByRole('button', { name: 'Retry video' }),
      ).toBeVisible();
      expect(
        (await (await page.request.get('/api/v1/me/history')).json()).entries,
      ).toHaveLength(0);
      return;
    }
    await expect(status).toHaveAttribute('data-state', 'ready', {
      timeout: 15000,
    });
    await expect(page.locator('.video-description')).toContainText('Studio');
    await expect(page.locator('.source-label')).toHaveText('ONLINE VIDEO');
    await expect(page.locator('.danmaku-control,.quality-trigger')).toHaveCount(
      0,
    );
    await openPlayerMenu(page);
    await expect(
      page.getByRole('menuitem', { name: 'Open original page' }),
    ).toHaveAttribute('href', 'https://www.agedm.io/play/9000000000001/6/1');
    await page.keyboard.press('Escape');
    const other = await guest.newPage();
    await other.goto(await invitationLink(page));
    await expect(other.getByTestId('media-status')).toHaveAttribute(
      'data-state',
      'ready',
      { timeout: 15000 },
    );
    await expect(other.locator('.episode-trigger')).toHaveCount(0);
    await expect(other.locator('.video-description')).toContainText('Studio');
    await page.bringToFront();
    await page.keyboard.press('k');
    for (const member of [page, other]) {
      await expect
        .poll(() =>
          member
            .locator('video')
            .evaluate((v: HTMLVideoElement) => v.currentTime),
        )
        .toBeGreaterThan(0.3);
      const blue = await member
        .locator('video')
        .evaluate((v: HTMLVideoElement) => {
          const ctx = document.createElement('canvas').getContext('2d')!;
          ctx.drawImage(v, 0, 0);
          return ctx.getImageData(10, 10, 1, 1).data[2];
        });
      expect(blue).toBeGreaterThan(240);
    }
    await setPlaybackSpeed(page, 1.25);
    for (const member of [page, other])
      await expect(member.locator('video')).toHaveJSProperty(
        'playbackRate',
        1.25,
      );
    await seekTo(page, 7);
    for (const member of [page, other]) {
      await expect
        .poll(() =>
          member
            .locator('video')
            .evaluate(
              (v: HTMLVideoElement) =>
                v.paused && Math.abs(v.currentTime - 7) < 0.25,
            ),
        )
        .toBe(true);
    }
    await runQuickAction(page, '@2');
    for (const member of [page, other]) {
      await expect(member.locator('.video-description')).toContainText(
        '第02集',
      );
      await expect
        .poll(async () =>
          (
            await (await member.request.get('/api/v1/me/history')).json()
          ).entries.map((e: { video: { episode: number } }) => e.video.episode),
        )
        .toEqual([2, 1]);
    }
    const change = page.getByRole('button', {
      name: 'Change video',
      exact: true,
    });
    const dialog = page.getByRole('dialog', {
      name: 'Change the video',
      exact: true,
    });
    const confirm = dialog.getByRole('button', {
      name: 'Use this video',
      exact: true,
    });
    await change.click();
    await dialog
      .getByRole('button', { name: 'Local file', exact: true })
      .click();
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'local.webm',
      mimeType: 'video/webm',
      buffer: await generatedVideo(browser, 6),
    });
    await confirm.click();
    const match = other.getByText('Choose matching video', { exact: true });
    await expect(match).toBeVisible();
    await change.click();
    await dialog.getByRole('button', { name: 'Watch history' }).click();
    await dialog
      .locator('.history-video')
      .filter({ hasText: '第01集' })
      .click();
    await expect(dialog.locator('#age-source')).toHaveValue('lzm3u8');
    await expect(dialog.locator('#age-episode')).toHaveValue('1');
    await dialog.locator('#age-source').selectOption('ffm3u8');
    await expect(dialog.locator('#bilibili-url')).toHaveValue(
      'https://www.agedm.io/play/9000000000001/2/1',
    );
    await expect(dialog.locator('.media-preview')).toContainText('Blue room');
    await expect(match).toBeVisible();
    await confirm.click();
    for (const member of [page, other]) {
      await expect(member.locator('.video-description')).toContainText(
        'Cinema',
      );
      await expect(member.locator('.video-description')).toContainText(
        '第01集',
      );
      await expect(member.getByTestId('media-status')).toHaveAttribute(
        'data-state',
        'ready',
      );
      await expect(member.locator('video')).toHaveJSProperty('paused', true);
      // Cinema has four segments instead of Studio's five.
      expect(
        await member
          .locator('video')
          .evaluate((v: HTMLVideoElement) => v.duration),
      ).toBeCloseTo(12, 1);
    }
    expect(sent.join('')).not.toMatch(
      /synthetic-secret|\.m3u8|wuzhoupai|lzcdn31|ffzy-plays|agedm\.io|blob:/,
    );
  } finally {
    await guest.close();
  }
});
