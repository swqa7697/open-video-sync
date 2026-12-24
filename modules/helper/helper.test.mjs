// Fault fixtures complement, and do not replace, live Tampermonkey experiments.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

import { parseBridgeJSON } from './bridge-json.js';

const release = JSON.parse(
  await readFile(new URL('./dist/release.json', import.meta.url), 'utf8'),
);
const code = (
  await readFile(new URL('./dist/helper.user.js', import.meta.url), 'utf8')
)
  .replaceAll('{{ORIGIN}}', 'http://127.0.0.1:18090')
  .replaceAll('{{MATCH}}', 'http://127.0.0.1/*');
const origin = 'http://127.0.0.1:18090',
  CANARY = 'SYNTHETIC_B0_CREDENTIAL_CANARY';
function fixture(options = {}) {
  const listeners = {},
    replies = [],
    requests = [],
    held = [],
    unwrap = new WeakMap();
  let id = 0,
    aborted = 0,
    mediaCalls = 0;
  const page = {};
  page.MediaSource = options.noMediaSource
    ? undefined
    : { isTypeSupported: options.supports || (() => true) };
  page.self = page;
  page.top = options.frame ? {} : page;
  page.addEventListener = (name, callback) =>
    (listeners[name] ??= []).push(callback);
  page.postMessage = (raw) => replies.push(JSON.parse(raw));
  const view = {
    bvid: 'BV1TESTaaaaa',
    title: 'fixture',
    pages: [{ cid: 9000000000001, page: 1 }],
    cookie: CANARY,
    ...options.view,
  };
  const track = {
    id: 32,
    codecs: 'avc1.64001E',
    mimeType: 'video/mp4',
    baseUrl: `https://cdn.bilivideo.com/upgcxcode/fixture.m4s?deadline=1&upsig=${CANARY}`,
    SegmentBase: { Initialization: '0-31', indexRange: '32-63' },
    ...options.track,
  };
  const play = {
    timelength: 100000,
    dash: {
      video: options.videos
        ? options.videos.map((t) => ({ ...track, ...t }))
        : [track, { ...track, id: 64 }],
      audio: [
        { ...track, id: 30216, codecs: 'mp4a.40.2', mimeType: 'audio/mp4' },
      ],
    },
    token: CANARY,
  };
  function respond(details) {
    if (details.cancelled) return;
    const url = new URL(details.url);
    let value,
      status = 200,
      finalUrl = url.href,
      contentRange = '';
    if (options.age && !url.hostname.endsWith('.bilibili.com')) {
      const result = options.age(url);
      value = result.body;
      status = result.status ?? 200;
      finalUrl = result.finalUrl ?? url.href;
    } else if (url.pathname === '/pgc/view/web/season')
      value = JSON.stringify({
        code: options.seasonCode || 0,
        result: options.season,
      });
    else if (url.pathname === '/pgc/player/web/playurl')
      value = JSON.stringify({
        code: options.playCode || 0,
        result: { ...play, ...options.pgcPlay },
      });
    else if (url.pathname.endsWith('/view'))
      value = options.badJSON
        ? `invalid-json-${CANARY}`
        : JSON.stringify({
            code: options.accessCode || 0,
            data: options.unsafeCDN ? { ...view } : view,
          });
    else if (url.pathname.endsWith('/pagelist'))
      value = JSON.stringify(options.pagelist ?? { code: 0, data: view.pages });
    else if (url.pathname.endsWith('/playurl'))
      value = JSON.stringify({
        code: 0,
        data: options.unsafeCDN
          ? {
              ...play,
              dash: {
                ...play.dash,
                video: [
                  {
                    ...track,
                    baseUrl: `https://bilivideo.com.evil.invalid/upgcxcode/${CANARY}`,
                  },
                ],
              },
            }
          : play,
      });
    else if (url.pathname.endsWith('/nav'))
      value = JSON.stringify({
        code: options.loggedOut ? -101 : 0,
        data: { isLogin: true, credential: CANARY },
      });
    else if (url.pathname.endsWith('/videoshot'))
      value = JSON.stringify({
        code: 0,
        data: {
          img_x_len: 2,
          img_y_len: 2,
          img_x_size: 160,
          img_y_size: 90,
          index: [0, 0, 10, 20, 30, 40],
          image: [
            '//i0.hdslb.com/bfs/videoshot/fixture.jpg',
            '//i1.hdslb.com/bfs/videoshot/fixture-1.jpg',
          ],
          credential: CANARY,
          ...options.thumbnails,
        },
      });
    else if (url.hostname.endsWith('.hdslb.com')) {
      value = new Uint8Array(options.thumbnailBytes ?? 300000).fill(42);
      if (options.thumbnailRedirect)
        finalUrl = `https://evil.invalid/${CANARY}`;
    } else if (url.pathname.endsWith('/seg.so')) {
      const varint = (n) => {
        const bytes = [];
        do {
          const b = n % 128;
          n = Math.floor(n / 128);
          bytes.push(b + (n ? 128 : 0));
        } while (n);
        return bytes;
      };
      const comment = (mode, text) => {
        const bytes = new TextEncoder().encode(text);
        const record = [
          16,
          ...varint(1000),
          24,
          mode,
          40,
          ...varint(0xffffff),
          58,
          ...varint(bytes.length),
          ...bytes,
        ];
        return [10, ...varint(record.length), ...record];
      };
      value = new Uint8Array([
        ...comment(1, '<script>text only</script>'),
        ...comment(8, CANARY),
        ...comment(5, 'top comment'),
      ]);
    } else {
      mediaCalls++;
      const match = details.headers.Range.match(/bytes=(\d+)-(\d+)/);
      status = 206;
      value = new Uint8Array(Number(match[2]) - Number(match[1]) + 1).fill(42);
      contentRange = `\r\nContent-Range: bytes ${match[1]}-${match[2]}/9007199254740991`;
      const change = options.media?.(details, value);
      if (change?.timeout) {
        details.ontimeout();
        return;
      }
      if (change?.error) {
        details.onerror();
        return;
      }
      if (change?.bytes) value = change.bytes;
      if (change?.status) status = change.status;
      if (change?.contentRange !== undefined)
        contentRange = change.contentRange;
      if (options.expired && mediaCalls === 1) {
        status = 403;
        value = new Uint8Array();
      }
      if (options.oversize) value = new Uint8Array(256 * 1024 + 1);
      if (options.redirect) finalUrl = `https://evil.invalid/${CANARY}`;
    }
    const bytes =
      typeof value === 'string' ? new TextEncoder().encode(value) : value;
    const response = {
      status,
      finalUrl,
      readyState: 2,
      responseHeaders: `Content-Length: ${bytes.length}${contentRange}`,
      response: bytes.buffer,
      responseText: typeof value === 'string' ? value : undefined,
    };
    details.onreadystatechange?.(response);
    if (details.cancelled) return;
    details.onprogress?.({
      loaded: bytes.length,
      total: bytes.length,
      lengthComputable: true,
    });
    if (details.cancelled) return;
    response.readyState = 4;
    details.onload(response);
  }
  const context = {
    window: page,
    unsafeWindow: page,
    location: { origin: options.origin || origin },
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Uint32Array,
    Map,
    Set,
    crypto,
    performance: { now: options.now || (() => 0) },
    setTimeout,
    clearTimeout,
    btoa,
    atob,
    GM_xmlhttpRequest(details) {
      requests.push(details);
      if (options.hold) held.push(details);
      else if (options.delay)
        setTimeout(
          () => respond(details),
          options.delay(new URL(details.url).pathname),
        );
      else queueMicrotask(() => respond(details));
      return {
        abort() {
          aborted++;
          details.cancelled = true;
          details.onabort();
        },
      };
    },
  };
  if (options.firefox)
    context.XPCNativeWrapper = Object.assign(function () {}, {
      unwrap: (source) => unwrap.get(source) || source,
    });
  vm.runInNewContext(code, context);
  let ready = Promise.resolve();
  async function call(op, args = {}, eventOptions = {}) {
    if (op !== 'hello') await ready;
    const number = ++id;
    const event = {
      source: page,
      origin,
      data: JSON.stringify({
        channel: 'ovs-bilibili-request',
        client: 'a'.repeat(32),
        id: number,
        op,
        ...args,
      }),
      ...eventOptions,
    };
    await Promise.all(
      (listeners.message || []).map((listener) => listener(event)),
    );
    return replies.find((r) => r.id === number);
  }
  ready = call('hello', { version: 1 });
  return {
    call,
    page,
    unwrap,
    listeners,
    replies,
    requests,
    held,
    play,
    get aborted() {
      return aborted;
    },
    open: () => call('open', { bvid: 'BV1TESTaaaaa', part: 1, generation: 1 }),
  };
}
test('exact activation and source checks reject origins, frames, and forged window wrappers', async () => {
  for (const options of [
    { origin: 'https://127.0.0.1:18090' },
    { origin: 'http://localhost:18090' },
    { origin: 'http://127.0.0.1:18091' },
    { frame: true },
  ]) {
    const f = fixture(options);
    assert.equal(f.listeners.message, undefined);
    assert.equal(f.requests.length, 0);
  }
  for (const firefox of [false, true]) {
    const f = fixture({ firefox });
    assert.equal(
      (await f.call('probe', { version: 1 })).value.build,
      release.build,
    );
    assert.equal(
      await f.call('hello', { version: 1 }, { origin: 'https://evil.invalid' }),
      undefined,
    );
    assert.equal(
      await f.call(
        'hello',
        { version: 1 },
        { source: { wrappedJSObject: f.page } },
      ),
      undefined,
    );
    assert.equal(
      await f.call('hello', { version: 1 }, { data: 'x'.repeat(2049) }),
      undefined,
    );
    assert.equal((await f.call('hello', { version: 1 })).ok, true);
    if (firefox) {
      const source = {};
      f.unwrap.set(source, f.page);
      assert.equal(
        (await f.call('hello', { version: 1 }, { source })).ok,
        true,
      );
    }
  }
});
test('thumbnail delivery validates boundaries and isolates source concurrency', async () => {
  const options = {};
  const f = fixture(options),
    opened = await f.open();
  const identity = { handle: opened.value.handle, generation: 1 };
  const requestsBeforeInvalid = f.requests.length;
  assert.equal(
    (await f.call('thumbnail', { ...identity, sheet: 0, offset: 1 })).error,
    'invalid-request',
  );
  assert.equal(f.requests.length, requestsBeforeInvalid);
  const info = await f.call('thumbnails', identity);
  assert.equal(info.ok, true);
  assert.deepEqual(info.value.times, [0, 10, 20, 30, 40]);
  assert.deepEqual(info.value.sources, [0, 1]);
  assert(!JSON.stringify(info).includes(CANARY));
  assert(!JSON.stringify(info).includes('hdslb'));
  const head = await f.call('thumbnail', { ...identity, sheet: 0, offset: 0 });
  const tail = await f.call('thumbnail', {
    ...identity,
    sheet: 0,
    offset: 256 * 1024,
  });
  assert.equal(head.value.total, 300000);
  assert.equal(atob(head.value.base64).length, 256 * 1024);
  assert.equal(atob(tail.value.base64).length, 300000 - 256 * 1024);
  assert.equal(
    f.requests.filter((r) => r.url.includes('/bfs/videoshot/')).length,
    1,
  );
  assert.equal(
    (await f.call('thumbnail', { ...identity, sheet: 2, offset: 0 })).error,
    'invalid-request',
  );
  assert.equal(
    (await f.call('thumbnail', { ...identity, sheet: 0, offset: 1 })).error,
    'invalid-request',
  );

  options.hold = true;
  const thumbnail = f.call('thumbnail', { ...identity, sheet: 1, offset: 0 });
  await new Promise(setImmediate);
  const video = f.call('bytes', {
    ...identity,
    track: 0,
    offset: 0,
    length: 32,
  });
  await new Promise(setImmediate);
  const audio = f.call('bytes', {
    ...identity,
    track: 1,
    offset: 0,
    length: 32,
  });
  await new Promise(setImmediate);
  const otherImage = f.call('thumbnail', { ...identity, sheet: 0, offset: 0 });
  await new Promise(setImmediate);
  try {
    // Separate CDNs progress together, including a long-running thumbnail.
    const image = f.requests.find((r) => r.url.includes('fixture-1.jpg'));
    assert.notEqual(image.cancelled, true);
    assert.equal(f.held.filter((r) => r.headers.Range).length, 2);
    const independent = f.held.find((r) => r.url.endsWith('/fixture.jpg'));
    independent.onload({
      status: 200,
      finalUrl: independent.url,
      response: new Uint8Array(32).buffer,
    });
    assert.equal((await otherImage).ok, true);
    image.onload({
      status: 200,
      finalUrl: image.url,
      response: new Uint8Array(300000).buffer,
    });
    assert.equal((await thumbnail).ok, true);
    assert.equal((await f.call('metrics')).value.peakRequests, 4);
  } finally {
    await f.call('dispose', { generation: 2 });
    await Promise.all([video, audio, otherImage]);
  }

  const quota = fixture(),
    selected = await quota.open();
  let limited = false;
  for (let i = 0; i < 40 && !limited; i++)
    limited =
      (
        await quota.call('thumbnails', {
          handle: selected.value.handle,
          generation: 1,
        })
      ).error === 'rate-limited';
  assert(limited);
  assert.equal(
    (
      await quota.call('danmaku', {
        handle: selected.value.handle,
        generation: 1,
        segment: 1,
      })
    ).ok,
    true,
  );

  // Platform-owned CDN subdomains, paths, queries, geometry, and time spacing vary.
  for (const description of [
    {
      img_x_len: 10,
      img_y_len: 10,
      img_x_size: 480,
      img_y_size: 270,
      image: ['//bimp.hdslb.com/videoshotpvhdboss/43129635608_j9dm8b-0001.jpg'],
      index: [0, 0, 5, 11],
    },
    {
      img_x_len: 25,
      img_y_len: 2,
      img_x_size: 1024,
      img_y_size: 576,
      image: [
        `https://preview-next.hdslb.com/snapshots/v3/sprite?token=${CANARY}`,
      ],
      index: [0, 0.5, 1.25],
    },
  ]) {
    const varied = fixture({ thumbnails: description }),
      media = await varied.open();
    const identity = { handle: media.value.handle, generation: 1 };
    const metadata = await varied.call('thumbnails', identity);
    assert.equal(metadata.ok, true);
    assert.equal(metadata.value.width, description.img_x_size);
    assert.equal(metadata.value.height, description.img_y_size);
    assert(!JSON.stringify(metadata).includes(CANARY));
    assert(!JSON.stringify(metadata).includes('hdslb'));
    assert.equal(
      (await varied.call('thumbnail', { ...identity, sheet: 0, offset: 0 })).ok,
      true,
    );
  }

  for (const bad of [
    { thumbnails: { index: [0, 0, 20, 10] } },
    { thumbnails: { img_x_len: 0 } },
    { thumbnails: { img_x_len: Number.MAX_SAFE_INTEGER } },
    {
      thumbnails: {
        image: [
          `https://i0.hdslb.com.evil.invalid/bfs/videoshot/${CANARY}.jpg`,
        ],
      },
    },
    {
      thumbnails: {
        image: [`https://hdslb.com.evil.invalid/bfs/videoshot/${CANARY}.jpg`],
      },
    },
    { thumbnailRedirect: true },
    { thumbnailBytes: 4 * 1024 * 1024 + 1 },
  ]) {
    const boundary = fixture(bad),
      media = await boundary.open();
    const result = await boundary.call('thumbnail', {
      handle: media.value.handle,
      generation: 1,
      sheet: 0,
      offset: 0,
    });
    assert.equal(result.ok, false);
    assert(!JSON.stringify(result).includes(CANARY));
  }
});

test('bridge returns opaque metadata and bounded bytes while excluding credentials and signed URLs', async () => {
  const f = fixture({
      track: { bandwidth: 2183000, frame_rate: '60000/1001' },
    }),
    open = await f.open();
  assert.equal(open.ok, true);
  assert.equal(open.value.tracks.length, 2);
  assert.equal(open.value.quality, 64);
  assert.equal(open.value.tracks[0].bitrate, 2183000);
  assert.equal(open.value.tracks[0].frameRate, 60000 / 1001);
  assert.equal(open.value.tracks[1].frameRate, undefined);
  assert.deepEqual(Array.from(open.value.qualities), [64, 32]);
  // A different inspection channel must not invalidate the active media owner.
  const inspection = {
    channel: 'ovs-bilibili-request',
    client: 'b'.repeat(32),
    id: 999,
    op: 'probe',
    version: 1,
  };
  await f.call('probe', { version: 1 }, { data: JSON.stringify(inspection) });
  assert.equal(
    f.replies.find((r) => r.id === 999).value.helper,
    release.version,
  );
  const preview = await f.call('preview', {
    client: inspection.client,
    bvid: 'BV1TESTaaaab',
    part: 1,
  });
  assert.equal(preview.ok, true);
  assert.equal(preview.value.bvid, 'BV1TESTaaaab');
  assert.equal(preview.value.handle, undefined);
  assert.equal(f.aborted, 0);
  assert(!JSON.stringify(preview).includes(CANARY));
  assert(!JSON.stringify(preview).includes('https://'));
  assert.equal(
    (
      await f.call('preview', {
        client: inspection.client,
        bvid: 'invalid',
        part: 1,
      })
    ).error,
    'invalid-media',
  );
  assert.equal(
    (
      await f.call('preview', {
        client: inspection.client,
        bvid: 'BV1TESTaaaab',
        part: 2,
      })
    ).error,
    'part-unavailable',
  );
  assert(!JSON.stringify(open).includes(CANARY));
  assert(!JSON.stringify(open).includes('https://'));
  assert.equal(open.value.playlist, undefined);
  const pages = [
    { cid: 9000000000001, page: 1, part: 'Opening' },
    {
      cid: 9000000000002,
      page: 2,
      part: '<script>Finale</script>',
      cookie: CANARY,
    },
  ];
  const multipart = await fixture({ view: { pages } }).open();
  assert.deepEqual(multipart.value.playlist, {
    title: 'fixture',
    episodes: pages.map((p) => ({
      bvid: 'BV1TESTaaaaa',
      part: p.page,
      title: p.part,
    })),
  });
  const episodes = [
    { bvid: 'BV1TESTaaaaa', title: 'First', pages: [pages[0]], token: CANARY },
    {
      bvid: 'BV1TESTaaaab',
      title: 'Second',
      pages,
      signedURL: `https://example.invalid/${CANARY}`,
    },
  ];
  const collection = await fixture({
    view: {
      ugc_season: {
        title: 'Collection',
        sections: [{ episodes: [...episodes, episodes[0]] }],
        cookie: CANARY,
      },
    },
  }).open();
  assert.deepEqual(collection.value.playlist, {
    title: 'Collection',
    episodes: [
      { bvid: 'BV1TESTaaaaa', part: 1, title: 'First' },
      { bvid: 'BV1TESTaaaab', part: 1, title: 'Second · Opening' },
      {
        bvid: 'BV1TESTaaaab',
        part: 2,
        title: 'Second · <script>Finale</script>',
      },
    ],
  });
  assert(!JSON.stringify(collection).includes(CANARY));
  assert(!JSON.stringify(collection).includes('https://'));
  // Large collections include provider metadata well beyond 1 MiB even when
  // their optional episode list is too large to expose to the page.
  for (const descriptionLength of [1800, 5000]) {
    const oversized = fixture({
      view: {
        pages,
        ugc_season: {
          title: 'Too many',
          sections: [
            {
              episodes: Array(929).fill({
                ...episodes[0],
                arc: {
                  desc: 'x'.repeat(descriptionLength),
                  credential: CANARY,
                },
              }),
            },
          ],
        },
      },
    });
    for (const op of ['preview', 'open']) {
      const reply = await oversized.call(op, {
        bvid: 'BV1TESTaaaaf',
        part: 2,
        ...(op === 'open' ? { generation: 1 } : {}),
      });
      assert.equal(reply.ok, true, reply.error);
      assert.equal(reply.value.cid, String(pages[1].cid));
      assert.equal(reply.value.part, 2);
      assert.equal(reply.value.parts, 2);
      assert.equal(
        reply.value.title,
        descriptionLength === 1800 ? 'fixture' : pages[1].part,
      );
      assert.equal(reply.value.playlist, undefined);
      assert.equal(reply.value.tracks.length, 2);
      assert(!JSON.stringify(reply).includes(CANARY));
    }
  }
  const data = await f.call('bytes', {
    handle: open.value.handle,
    track: 0,
    offset: 0,
    length: 32,
    generation: 1,
  });
  assert.equal(atob(data.value.base64).length, 32);
  const statistics = await f.call('statistics', {
    handle: open.value.handle,
    generation: 1,
  });
  assert.deepEqual(statistics.value, { downloadedBytes: 32, sampledAtMs: 0 });
  assert(!JSON.stringify(statistics).includes(CANARY));
  for (const args of [
    { url: 'https://evil.invalid', headers: { Cookie: CANARY } },
    {
      handle: open.value.handle,
      track: 0,
      offset: 0,
      length: 999999,
      generation: 1,
    },
    {
      handle: open.value.handle,
      track: 0,
      offset: -1,
      length: 32,
      generation: 1,
    },
    {
      handle: open.value.handle,
      track: 0,
      offset: Number.MAX_SAFE_INTEGER,
      length: 32,
      generation: 1,
    },
  ]) {
    const r = await f.call('bytes', args);
    assert.equal(r.ok, false);
  }
  assert.equal(
    f.requests.filter((r) => r.url.includes('/upgcxcode/')).length,
    1,
  );
  const switched = await f.call('open', {
    bvid: 'BV1TESTaaaaa',
    part: 1,
    generation: 2,
    quality: 32,
  });
  assert.equal(switched.value.quality, 32);
  assert.equal(switched.value.tracks[0].id, 32);
  assert.equal(
    (
      await f.call('statistics', {
        handle: switched.value.handle,
        generation: 2,
      })
    ).value.downloadedBytes,
    0,
  );
  assert.equal(
    (await f.call('statistics', { handle: open.value.handle, generation: 1 }))
      .error,
    'stale-generation',
  );
  assert.equal(
    (await f.call('statistics', { handle: open.value.handle, generation: 2 }))
      .error,
    'unknown-handle',
  );
  assert.equal(
    new URL(
      f.requests.filter((r) => r.url.includes('/playurl')).at(-1).url,
    ).searchParams.get('qn'),
    '32',
  );
  assert(!JSON.stringify(switched).includes(CANARY));
  const unavailable = await f.call('open', {
    bvid: 'BV1TESTaaaaa',
    part: 1,
    generation: 3,
    quality: 120,
  });
  assert.equal(unavailable.value.quality, 64);
});
test('bangumi pins the episode, keeps access local, and refreshes through the PGC endpoint', async () => {
  const episodes = [
    {
      id: 9000000000011,
      bvid: 'BV1TESTaaaaa',
      cid: 9000000000001,
      title: '1',
      long_title: 'Opening',
      token: CANARY,
    },
    {
      id: 9000000000012,
      bvid: 'BV1TESTaaaab',
      cid: 9000000000002,
      title: '2',
      long_title: 'Finale',
    },
  ];
  const season = {
    season_id: 9000000000021,
    title: 'Season',
    episodes,
    credential: CANARY,
  };
  const f = fixture({ season, expired: true });
  const preview = await f.call('preview', {
    seasonId: '9000000000021',
    part: 1,
  });
  assert.equal(preview.ok, true, preview.error);
  assert.equal(preview.value.episodeId, '9000000000011');
  assert.equal(preview.value.bvid, episodes[0].bvid);
  assert.equal(preview.value.title, 'Season · 1 · Opening');
  assert.equal(preview.value.playlist.episodes[1].episodeId, '9000000000012');
  assert(!JSON.stringify(preview).includes(CANARY));
  assert(!JSON.stringify(preview).includes('https://'));
  const second = await f.call('preview', {
    episodeId: '9000000000012',
    part: 1,
  });
  assert.equal(second.value.bvid, episodes[1].bvid);
  const open = await f.call('open', {
    bvid: episodes[1].bvid,
    episodeId: '9000000000012',
    part: 1,
    generation: 1,
  });
  assert.equal(open.ok, true, open.error);
  const bytes = await f.call('bytes', {
    handle: open.value.handle,
    track: 0,
    offset: 0,
    length: 32,
    generation: 1,
  });
  assert.equal(bytes.ok, true, bytes.error);
  const apiRequests = f.requests
    .map((r) => new URL(r.url))
    .filter((u) => u.hostname === 'api.bilibili.com');
  assert(apiRequests.every((u) => u.pathname.startsWith('/pgc/')));
  const plays = apiRequests.filter((u) => u.pathname.endsWith('/playurl'));
  assert.equal(plays.at(-1).searchParams.get('ep_id'), '9000000000012');
  assert.equal(plays.at(-1).searchParams.get('cid'), '9000000000002');
  assert.equal(plays.at(-1).searchParams.get('fnval'), '2064');
  assert(
    plays.every(
      (u) => !u.searchParams.has('access_key') && !u.searchParams.has('area'),
    ),
  );
  assert(!JSON.stringify(bytes).includes(CANARY));
  for (const [options, expected] of [
    [{ seasonCode: -101 }, 'login-required'],
    [{ playCode: -10403 }, 'platform-access-denied'],
    [{ pgcPlay: { is_preview: 1 } }, 'platform-access-denied'],
  ]) {
    const denied = fixture({ season, ...options });
    const result = await denied.call('preview', {
      episodeId: '9000000000011',
      part: 1,
    });
    assert.equal(result.error, expected);
    assert(!JSON.stringify(result).includes(CANARY));
    assert(
      denied.requests.every(
        (r) => new URL(r.url).hostname === 'api.bilibili.com',
      ),
    );
  }
  for (const selection of [
    { episodeId: '0', part: 1 },
    { seasonId: '9000000000021', episodeId: '9000000000011', part: 1 },
    { bvid: episodes[0].bvid, episodeId: '9000000000012', part: 1 },
    { episodeId: '9000000000011', part: 2 },
    { episodeId: '999', part: 1 },
  ])
    assert.equal(
      (await fixture({ season }).call('preview', selection)).ok,
      false,
    );
});
test('unapproved primary media locations use reviewed backups without exposing URLs', async () => {
  const backup = `https://backup.bilivideo.com/upgcxcode/fixture.m4s?upsig=${CANARY}`;
  const denied = [
    `https://peer.mcdn.bilivideo.cn:4483/upgcxcode/${CANARY}`,
    `http://cdn.bilivideo.com/upgcxcode/${CANARY}`,
    `https://cdn.bilivideo.com:4483/upgcxcode/${CANARY}`,
    `https://bilivideo.com.evil.invalid/upgcxcode/${CANARY}`,
    `https://user:${CANARY}@cdn.bilivideo.com/upgcxcode/fixture.m4s`,
    `https://cdn.bilivideo.com/other/${CANARY}`,
    `https://cdn.bilivideo.com/upgcxcode/fixture.m4s#${CANARY}`,
    `not-a-url-${CANARY}`,
  ];
  for (const [index, primary] of denied.entries()) {
    const selected =
      index % 2
        ? backup
        : `https://upos-hz-mirrorakam.akamaized.net/upgcxcode/fixture.m4s?upsig=${CANARY}`;
    // Both provider naming styles occur in DASH responses.
    const track =
      index % 2
        ? {
            baseUrl: undefined,
            base_url: primary,
            backup_url: [...denied, selected],
          }
        : { baseUrl: primary, backupUrl: [...denied, selected] };
    const f = fixture({ track }),
      opened = await f.open();
    assert.equal(opened.ok, true, primary);
    for (const track of [0, 1]) {
      const data = await f.call('bytes', {
        handle: opened.value.handle,
        track,
        offset: 0,
        length: 32,
        generation: 1,
      });
      assert.equal(data.ok, true);
      assert.equal(atob(data.value.base64).length, 32);
    }
    assert.deepEqual(
      f.requests.filter((r) => r.headers.Range).map((r) => r.url),
      [selected, selected],
    );
    assert(!JSON.stringify(f.replies).includes(CANARY));
    assert(!JSON.stringify(f.replies).includes('https://'));
  }
  const preferred = fixture({ track: { backupUrl: [backup] } });
  const opened = await preferred.open();
  await preferred.call('bytes', {
    handle: opened.value.handle,
    track: 0,
    offset: 0,
    length: 32,
    generation: 1,
  });
  assert.equal(
    new URL(preferred.requests.at(-1).url).hostname,
    'cdn.bilivideo.com',
  );
  for (const backupUrl of [denied, 'invalid-backup-list', [null, 123, {}]]) {
    const f = fixture({ track: { baseUrl: denied[0], backupUrl } });
    const result = await f.open();
    assert.equal(result.error, 'destination-denied');
    assert.equal(f.requests.filter((r) => r.headers.Range).length, 0);
    assert(!JSON.stringify(result).includes(CANARY));
  }
});
test('provider failures and restricted access cannot leak raw canaries', async () => {
  for (const options of [
    { badJSON: true },
    { unsafeCDN: true },
    { accessCode: -10403 },
    { accessCode: -404 },
    { accessCode: -101 },
  ]) {
    const f = fixture(options),
      r = await f.open();
    assert.equal(r.ok, false);
    assert.equal(
      f.requests.some((r) => r.url.includes('/pagelist')),
      false,
    );
    assert(!JSON.stringify(r).includes(CANARY));
  }
  for (const [pagelist, error] of [
    [{ code: -101 }, 'login-required'],
    [{ code: 0, data: null }, 'invalid-media'],
    [{ code: 0, data: [] }, 'part-unavailable'],
    [{ code: 0, data: [{ cid: 0, page: 1 }] }, 'invalid-media'],
  ]) {
    const f = fixture({
      view: { desc: 'x'.repeat(4 * 1024 * 1024) },
      pagelist,
    });
    assert.equal((await f.open()).error, error);
    assert.equal(
      f.requests.some((r) => r.url.includes('/playurl')),
      false,
    );
    assert(!JSON.stringify(f.replies).includes(CANARY));
  }
  const f = fixture({ loggedOut: true });
  assert.equal((await f.call('session')).value.loggedIn, false);
});
test('network windows preserve byte order, stay bounded, and cancel only obsolete media reads', async () => {
  const chunk = 256 * 1024,
    options = {
      media: (details, bytes) => {
        const start = Number(details.headers.Range.match(/bytes=(\d+)/)[1]);
        return { bytes: bytes.map((_, i) => (start + i) % 251) };
      },
    },
    f = fixture(options),
    opened = await f.open(),
    read = {
      handle: opened.value.handle,
      track: 0,
      generation: 1,
      seek: 0,
      offset: 64,
      length: chunk,
      end: 64 + 2 * 1024 * 1024 - 1,
      rate: 4 * 1024 * 1024,
    };
  for (let i = 0; i < 8; i++) {
    const offset = 64 + i * chunk,
      reply = await f.call('bytes', { ...read, offset });
    assert.equal(reply.ok, true);
    const bytes = Uint8Array.from(atob(reply.value.base64), (c) =>
      c.charCodeAt(0),
    );
    assert(bytes.every((byte, at) => byte === (offset + at) % 251));
  }
  assert.equal(f.requests.filter((request) => request.headers.Range).length, 1);
  const statistics = () =>
    f.call('statistics', { handle: read.handle, generation: 1 });
  assert.equal((await statistics()).value.downloadedBytes, 2 * 1024 * 1024);
  assert.equal(
    (await f.call('metrics')).value.maxResponseBytes,
    2 * 1024 * 1024,
  );
  options.hold = true;
  const old = f.call('bytes', {
      ...read,
      offset: read.end + 1,
      end: read.end + 2 * 1024 * 1024,
    }),
    session = f.call('session');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.held.length, 2);
  const pendingMedia = f.held.find((request) => request.headers.Range);
  pendingMedia.onprogress({ loaded: 123, lengthComputable: false });
  pendingMedia.onprogress({ loaded: 123, lengthComputable: false });
  assert.equal(
    (await statistics()).value.downloadedBytes,
    2 * 1024 * 1024 + 123,
  );
  // An invalid request must not cancel work or advance the cursor.
  assert.equal(
    (await f.call('bytes', { ...read, seek: 1, length: chunk + 1 })).error,
    'invalid-range',
  );
  assert.equal(f.aborted, 0);
  assert.equal(
    (await f.call('seek', { handle: read.handle, generation: 1, seek: 1 })).ok,
    true,
  );
  assert.equal((await old).error, 'cancelled');
  pendingMedia.onprogress({ loaded: 456, lengthComputable: false });
  assert.equal(
    (await statistics()).value.downloadedBytes,
    2 * 1024 * 1024 + 123,
  );
  assert.equal(f.aborted, 1);
  assert.equal((await f.call('bytes', read)).error, 'cancelled');
  const api = f.held.find((request) => !request.headers.Range);
  api.onload({
    status: 200,
    finalUrl: api.url,
    responseText: JSON.stringify({ code: 0, data: { isLogin: true } }),
  });
  assert.equal((await session).value.loggedIn, true);
  options.hold = false;
  assert.equal((await f.call('bytes', { ...read, seek: 1 })).ok, true);
  assert.equal(f.requests.filter((request) => request.headers.Range).length, 3);
  assert.equal(
    (await statistics()).value.downloadedBytes,
    4 * 1024 * 1024 + 123,
  );
  assert(!JSON.stringify(f.replies).includes(CANARY));

  // An odd byte rate still downloads contiguous windows exactly once. The
  // following window starts while the page is consuming the current window.
  const streamingOptions = { ...options, hold: false },
    streaming = fixture(streamingOptions),
    stream = await streaming.open(),
    cursor = {
      ...read,
      handle: stream.value.handle,
      end: 64 + 6 * 1024 * 1024 - 1,
      rate: 700001,
    },
    network = () =>
      streaming.requests.filter((request) => request.headers.Range),
    readChunk = async (at, seek = 0) => {
      const offset = 64 + at * chunk,
        reply = await streaming.call('bytes', { ...cursor, offset, seek });
      assert.equal(reply.ok, true, reply.error);
      const bytes = Buffer.from(reply.value.base64, 'base64');
      assert.equal(bytes.length, chunk);
      assert(bytes.every((byte, i) => byte === (offset + i) % 251));
    };
  await readChunk(0);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(network().length, 2);
  streamingOptions.hold = true;
  for (let i = 1; i < 12; i++) await readChunk(i);
  assert.equal(network().length, 3);
  assert.equal(streaming.held.length, 1);
  for (const [i, request] of network().entries())
    assert.equal(
      request.headers.Range,
      `bytes=${64 + i * 6 * chunk}-${63 + (i + 1) * 6 * chunk}`,
    );
  const abandoned = streaming.call('bytes', {
    ...cursor,
    offset: 64 + 12 * chunk,
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(
    (
      await streaming.call('seek', {
        handle: cursor.handle,
        generation: 1,
        seek: 1,
      })
    ).ok,
    true,
  );
  assert.equal((await abandoned).error, 'cancelled');
  assert.equal(streaming.aborted, 1);
  streamingOptions.hold = false;
  await readChunk(0, 1);
  await new Promise((resolve) => setImmediate(resolve));
  const completed = network().length;
  // A completed lookahead also belongs to its seek and cannot survive a seek
  // back to the same byte offset in a later generation.
  await streaming.call('seek', {
    handle: cursor.handle,
    generation: 1,
    seek: 2,
  });
  await readChunk(0, 2);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(network().length, completed + 2);
  for (let i = 1; i < 24; i++) await readChunk(i, 2);
  assert.equal(network().length, completed + 4);
  assert.equal(
    (await streaming.call('metrics')).value.maxResponseBytes,
    6 * chunk,
  );
  const completeMedia = streamingOptions.media;
  streamingOptions.media = (details, bytes) => {
    const start = Number(details.headers.Range.match(/bytes=(\d+)/)[1]);
    return start > 64 ? { status: 429 } : completeMedia(details, bytes);
  };
  await streaming.call('seek', {
    handle: cursor.handle,
    generation: 1,
    seek: 3,
  });
  const beforeDenied = network().length;
  for (let i = 0; i < 6; i++) await readChunk(i, 3);
  const denied = await streaming.call('bytes', {
    ...cursor,
    seek: 3,
    offset: 64 + 6 * chunk,
  });
  assert.equal(denied.error, 'http-429');
  // A nonretryable speculative response is surfaced when needed, rather than
  // issuing another rejected request or discarding playable prefix bytes.
  assert.equal(network().length, beforeDenied + 2);
  assert(!JSON.stringify(streaming.replies).includes(CANARY));
});

test('slow or failed CDN locations switch only to mirrors with matching initialization and index bytes', async () => {
  for (const failure of [
    'slow',
    'network',
    'range',
    'unusable',
    'timeout',
    'deadline',
    'expired',
    'rate-limited',
    404,
    408,
    501,
    503,
    599,
  ]) {
    let clock = 0;
    let expire = true;
    const f = fixture({
        now: () => clock,
        track: {
          backupUrl: [
            'https://wrong.bilivideo.com/upgcxcode/wrong.m4s',
            'https://fast.bilivideo.com/upgcxcode/match.m4s',
          ],
        },
        media(details, bytes) {
          const url = new URL(details.url),
            start = Number(details.headers.Range.match(/bytes=(\d+)/)[1]);
          if (
            url.hostname === 'wrong.bilivideo.com' ||
            (['unusable', 'expired'].includes(failure) &&
              url.hostname === 'fast.bilivideo.com')
          )
            return { bytes: bytes.fill(43) };
          if (url.hostname === 'cdn.bilivideo.com' && start >= 64) {
            if (Number.isInteger(failure)) return { status: failure };
            if (failure === 'rate-limited') return { status: 429 };
            if (failure === 'expired' && expire) {
              expire = false;
              return { status: 403 };
            }
            if (failure === 'timeout') {
              clock += 4000;
              return { timeout: true };
            }
            if (failure === 'deadline') {
              clock += 13000;
              return { error: true };
            }
            if (failure === 'network') return { error: true };
            if (failure === 'range')
              return { contentRange: '\r\nContent-Range: bytes 0-31/100' };
            clock += 1000;
          }
        },
      }),
      opened = await f.open(),
      read = { handle: opened.value.handle, track: 0, generation: 1, seek: 0 };
    for (const offset of [0, 32])
      assert.equal(
        (await f.call('bytes', { ...read, offset, length: 32 })).ok,
        true,
      );
    const count = ['slow', 'unusable'].includes(failure) ? 3 : 1;
    for (let i = 0; i < count; i++) {
      const reply = await f.call('bytes', {
        ...read,
        offset: 64 + i * 2 * 1024 * 1024,
        length: 32,
        end: 64 + 6 * 1024 * 1024 - 1,
        rate: 4 * 1024 * 1024,
      });
      if (failure === 'deadline') {
        assert.equal(reply.error, 'request-timeout');
        break;
      }
      if (failure === 'rate-limited') {
        assert.equal(reply.error, 'http-429');
        break;
      }
      assert.equal(reply.ok, true, reply.error);
      assert.equal(atob(reply.value.base64), '*'.repeat(32));
    }
    const media = f.requests.filter((request) => request.headers.Range);
    if (['deadline', 'rate-limited'].includes(failure)) {
      assert.equal(media.length, 3);
      continue;
    }
    assert.equal(
      new URL(media.at(-1).url).hostname,
      ['unusable', 'expired'].includes(failure)
        ? 'cdn.bilivideo.com'
        : 'fast.bilivideo.com',
    );
    assert(
      media.some(
        (request) =>
          new URL(request.url).hostname === 'wrong.bilivideo.com' &&
          request.headers.Range === 'bytes=0-63',
      ),
    );
    assert(
      !media.some(
        (request) =>
          new URL(request.url).hostname === 'wrong.bilivideo.com' &&
          request.headers.Range !== 'bytes=0-63',
      ),
    );
    assert(!JSON.stringify(f.replies).includes(CANARY));
  }
});
test('later CDN failures can reuse a recovered source without cycling within a read', async () => {
  let failing = 'cdn.bilivideo.com';
  const f = fixture({
      track: {
        backupUrl: ['https://backup.bilivideo.com/upgcxcode/match.m4s'],
      },
      media(details) {
        if (failing === 'all' || new URL(details.url).hostname === failing)
          return { error: true };
      },
    }),
    opened = await f.open(),
    args = { handle: opened.value.handle, track: 0, generation: 1, length: 32 };
  assert.equal((await f.call('bytes', { ...args, offset: 0 })).ok, true);
  failing = 'backup.bilivideo.com';
  assert.equal((await f.call('bytes', { ...args, offset: 32 })).ok, true);
  assert.equal(new URL(f.requests.at(-1).url).hostname, 'cdn.bilivideo.com');
  failing = 'all';
  // Both sources fail on the next operation. Each must be tried only once.
  const before = f.requests.length;
  assert.equal(
    (await f.call('bytes', { ...args, offset: 64 })).error,
    'network-or-permission-denied',
  );
  assert.equal(f.requests.length - before, 2);
  assert(!JSON.stringify(f.replies).includes(CANARY));
});

test('timed-out high-bitrate read-ahead shrinks and regrows after recovery', async () => {
  let clock = 0;
  let recovered = false;
  const chunk = 256 * 1024,
    f = fixture({
      now: () => clock,
      media(details, bytes) {
        if (!recovered && bytes.length > chunk) {
          clock += details.timeout;
          return { timeout: true };
        }
        if (!recovered) clock += details.timeout / 2;
      },
    }),
    opened = await f.open(),
    args = {
      handle: opened.value.handle,
      track: 0,
      generation: 1,
      offset: 64,
      length: chunk,
      end: 64 + 20 * 1024 * 1024 - 1,
      rate: 4 * 1024 * 1024,
    };
  let reply;
  for (let attempt = 0; attempt < 4; attempt++) {
    reply = await f.call('bytes', args);
    if (reply.ok) break;
    assert.equal(reply.error, 'request-timeout');
  }
  assert.equal(reply.ok, true);
  assert.equal(atob(reply.value.base64).length, chunk);
  assert.equal(
    (await f.call('bytes', { ...args, offset: 64 + chunk })).ok,
    true,
  );
  recovered = true;
  for (let i = 0; i < 7; i++)
    assert.equal(
      (
        await f.call('bytes', {
          ...args,
          offset: 64 + (i + 2) * 2 * 1024 * 1024,
        })
      ).ok,
      true,
    );
  const range = f.requests.at(-1).headers.Range.match(/bytes=(\d+)-(\d+)/);
  assert.equal(Number(range[2]) - Number(range[1]) + 1, 2 * 1024 * 1024);
  assert(!JSON.stringify(f.replies).includes(CANARY));
});

test('previews and opens select the best supported codec at the preferred or highest playable quality', async () => {
  const av1 = 'av01.0.08M.08',
    hevc = 'hev1.1.6.L120.90',
    avc = 'avc1.64001E';
  const videos = [
    { id: 64, codecs: avc },
    { id: 64, codecs: hevc },
    { id: 64, codecs: av1 },
    { id: 32, codecs: avc },
    { id: 32, codecs: av1 },
    { id: 80, codecs: 'av01.0.12M.10' },
    { id: 127, codecs: 'vp09.00.10.08' },
  ];
  for (const [supported, expected, qualities] of [
    [[av1, hevc, avc], av1, [64, 32]],
    [[hevc, avc], hevc, [64, 32]],
    [[avc], avc, [64, 32]],
  ]) {
    const f = fixture({
      videos,
      supports: (mime) =>
        mime.startsWith('audio/mp4;') ||
        supported.some((codec) => mime === `video/mp4; codecs="${codec}"`),
    });
    const preview = await f.call('preview', { bvid: 'BV1TESTaaaaa', part: 1 });
    const opened = await f.open();
    for (const reply of [preview, opened]) {
      assert.equal(reply.ok, true);
      assert.equal(reply.value.quality, 64);
      assert.equal(reply.value.tracks[0].codec, expected);
      assert.deepEqual(reply.value.qualities, qualities);
      assert(!JSON.stringify(reply).includes(CANARY));
    }
    const selected = await f.call('open', {
      bvid: 'BV1TESTaaaaa',
      part: 1,
      generation: 2,
      quality: 32,
    });
    assert.equal(selected.value.quality, 32);
    assert.equal(
      selected.value.tracks[0].codec,
      supported.includes(av1) ? av1 : avc,
    );
    const query = new URL(
      f.requests.find((r) => r.url.includes('/playurl')).url,
    ).searchParams;
    assert.equal(Number(query.get('fnval')) & 2048, 2048);
    assert.equal(Number(query.get('fnval')) & 16, 16);
  }
  // A higher quality still wins when its only supported representation is AVC.
  const f = fixture({
    videos: [
      { id: 32, codecs: av1 },
      { id: 64, codecs: avc },
    ],
  });
  const opened = await f.open();
  assert.equal(opened.value.quality, 64);
  assert.equal(opened.value.tracks[0].codec, avc);
  for (const codec of ['hvc1.1.6.L120.90', hevc, 'avc3.64001E', av1]) {
    const opened = await fixture({ videos: [{ codecs: codec }] }).open();
    assert.equal(opened.ok, true);
    assert.equal(opened.value.tracks[0].codec, codec);
  }
  for (const options of [
    { noMediaSource: true },
    { supports: () => false },
    { supports: (mime) => !mime.startsWith('audio/mp4;') },
    {
      supports: () => {
        throw Error(CANARY);
      },
    },
    { videos: [{ codecs: 'av01.0.08M.08"; injected="x' }] },
  ]) {
    const f = fixture(options),
      opened = await f.open();
    assert.equal(opened.error, 'unsupported-codec');
    assert.equal(f.requests.filter((r) => r.headers.Range).length, 0);
    assert(!JSON.stringify(opened).includes(CANARY));
  }
});
test('expired ranges refresh once through the same identity and return media bytes', async () => {
  const backup = `https://backup.bilivideo.com/upgcxcode/fixture.m4s?upsig=${CANARY}`;
  const f = fixture({
      expired: true,
      track: {
        baseUrl: `https://peer.mcdn.bilivideo.cn:4483/upgcxcode/${CANARY}`,
        backupUrl: [backup],
      },
    }),
    open = await f.open();
  const r = await f.call('bytes', {
    handle: open.value.handle,
    track: 0,
    offset: 0,
    length: 32,
    generation: 1,
  });
  assert.equal(r.ok, true);
  assert.equal((await f.call('metrics')).value.refreshes, 1);
  assert.deepEqual(
    f.requests.filter((r) => r.headers.Range).map((r) => r.url),
    [backup, backup],
  );
  assert(!JSON.stringify(f.replies).includes(CANARY));
  // The same quality can acquire a preferred codec after open. Refresh must keep
  // the original representation because the page already owns its byte index.
  for (const keepOriginal of [true, false]) {
    const videos = [{ id: 64, codecs: 'hvc1.1.6.L120.90' }];
    const f = fixture({ expired: true, videos }),
      opened = await f.open();
    f.play.dash.video.unshift({
      ...f.play.dash.video[0],
      codecs: 'av01.0.08M.08',
    });
    f.play.dash.audio.unshift({ ...f.play.dash.audio[0], id: 30280 });
    if (!keepOriginal) f.play.dash.video.pop();
    const reply = await f.call('bytes', {
      handle: opened.value.handle,
      track: 0,
      offset: 0,
      length: 32,
      generation: 1,
    });
    assert.equal(reply.ok, keepOriginal);
    if (!keepOriginal) assert.equal(reply.error, 'media-changed');
    assert.equal(
      f.requests.filter((r) => r.headers.Range).length,
      keepOriginal ? 2 : 1,
    );
  }
  for (const cancel of [true, false]) {
    let expired = false;
    const options = {
        media(details, bytes) {
          const offset = Number(details.headers.Range.match(/bytes=(\d+)/)[1]);
          if (offset >= 64 && !expired) {
            expired = true;
            options.hold = cancel;
            return { status: 403 };
          }
          if (expired && !cancel && offset === 0)
            return { bytes: bytes.fill(43) };
        },
      },
      f = fixture(options),
      opened = await f.open(),
      args = {
        handle: opened.value.handle,
        track: 0,
        generation: 1,
        length: 32,
      };
    for (const offset of [0, 32])
      assert.equal((await f.call('bytes', { ...args, offset })).ok, true);
    const reading = f.call('bytes', { ...args, offset: 64 });
    if (cancel) {
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(f.held.length, 1);
      assert.equal(
        (await f.call('bytes', { ...args, offset: 64 })).error,
        'busy',
      );
      assert.equal(
        (await f.call('seek', { handle: args.handle, generation: 1, seek: 1 }))
          .ok,
        true,
      );
      assert.equal((await reading).error, 'cancelled');
      options.hold = false;
      assert.equal(
        (await f.call('bytes', { ...args, offset: 64, seek: 1 })).ok,
        true,
      );
      assert.equal((await f.call('metrics')).value.refreshes, 0);
    } else assert.equal((await reading).error, 'media-changed');
  }
});
test('slow resolution completes while request and media-operation deadlines remain bounded', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const op of ['preview', 'open']) {
    let clock = 0;
    const options = { now: () => clock, delay: () => 11000 },
      f = fixture(options),
      resolving = f.call(op, {
        bvid: 'BV1TESTaaaaa',
        part: 1,
        ...(op === 'open' ? { generation: 1 } : {}),
      });
    const advance = async (milliseconds) => {
      clock += milliseconds;
      t.mock.timers.tick(milliseconds);
      await new Promise((resolve) => setImmediate(resolve));
    };
    await new Promise((resolve) => setImmediate(resolve));
    await advance(11000);
    await advance(11000);
    const reply = await resolving;
    assert.equal(reply.ok, true);
    assert.equal(reply.value.bvid, 'BV1TESTaaaaa');
    assert(!JSON.stringify(f.replies).includes(CANARY));
    // An individual request still cannot consume the full resolution budget.
    options.delay = () => 30000;
    const stalled = f.call('preview', { bvid: 'BV1TESTaaaaa', part: 1 });
    await new Promise((resolve) => setImmediate(resolve));
    await advance(12000);
    assert.equal((await stalled).error, 'request-timeout');
    assert.equal(f.aborted, 1);
  }
  for (const op of ['preview', 'open']) {
    let clock = 0;
    const f = fixture({
      now: () => clock,
      delay: () => 11000,
      view: { desc: 'x'.repeat(4 * 1024 * 1024) },
    });
    const resolving = f.call(op, {
      bvid: 'BV1TESTaaaaf',
      part: 1,
      ...(op === 'open' ? { generation: 1 } : {}),
    });
    await new Promise((resolve) => setImmediate(resolve));
    // The fallback's third request shares the original resolution deadline.
    for (const elapsed of [11000, 11000, 2000]) {
      clock += elapsed;
      t.mock.timers.tick(elapsed);
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal((await resolving).error, 'request-timeout');
    assert.equal(f.requests.at(-1).timeout, 2000);
    assert(!JSON.stringify(f.replies).includes(CANARY));
    // Finish late fixture callbacks before starting the next independent clock.
    t.mock.timers.tick(11000);
  }
  let clock = 0;
  const options = { now: () => clock, expired: true },
    f = fixture(options),
    opened = await f.open();
  options.delay = () => 11000;
  const reading = f.call('bytes', {
    handle: opened.value.handle,
    track: 0,
    offset: 0,
    length: 32,
    generation: 1,
  });
  await new Promise((resolve) => setImmediate(resolve));
  clock += 11000;
  t.mock.timers.tick(11000);
  await new Promise((resolve) => setImmediate(resolve));
  // Expiry refresh has only the remaining second of the byte-operation budget.
  clock += 1000;
  t.mock.timers.tick(1000);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await reading).error, 'request-timeout');
  assert.equal(f.requests.filter((request) => request.headers.Range).length, 1);
  assert.equal((await f.call('metrics')).value.refreshes, 0);
  assert(!JSON.stringify(f.replies).includes(CANARY));
});
test('oversized streams and unapproved final destinations fail without exposing bytes', async () => {
  const metadata = fixture({
    view: { desc: CANARY + 'x'.repeat(4 * 1024 * 1024) },
    pagelist: {
      code: 0,
      data: [{ cid: 1, page: 1, part: CANARY + 'x'.repeat(1024 * 1024) }],
    },
  });
  const tracks = fixture();
  tracks.play.token = CANARY + 'x'.repeat(1024 * 1024);
  for (const f of [metadata, tracks]) {
    for (const reply of [
      await f.call('preview', { bvid: 'BV1TESTaaaaf', part: 1 }),
      await f.open(),
    ]) {
      assert.equal(reply.ok, false);
      assert.equal(reply.error, 'response-too-large');
      assert.equal(reply.value, undefined);
      assert(!JSON.stringify(reply).includes(CANARY));
    }
    assert(f.aborted > 0);
  }
  assert.equal(
    metadata.requests.filter((r) => r.url.includes('/playurl')).length,
    0,
  );
  for (const options of [{ oversize: true }, { redirect: true }]) {
    const f = fixture(options),
      open = await f.open(),
      r = await f.call('bytes', {
        handle: open.value.handle,
        track: 0,
        offset: 0,
        length: 32,
        generation: 1,
      });
    assert.equal(r.ok, false);
    assert.equal(r.value, undefined);
    assert(!JSON.stringify(r).includes(CANARY));
    assert(f.aborted > 0 || options.redirect);
  }
});
test('bounded concurrency, flood rejection, disposal, and late callbacks preserve ownership', async () => {
  const f = fixture({ hold: true }),
    one = f.call('session'),
    two = f.call('session');
  const busy = await f.call('session');
  assert.equal(busy.error, 'busy');
  assert.equal(f.requests.length, 2);
  const disposed = await f.call('dispose', { generation: 1 });
  assert.equal(disposed.ok, true);
  await Promise.all([one, two]);
  assert.equal(f.aborted, 2);
  for (const request of f.held)
    request.onload({
      status: 200,
      finalUrl: request.url,
      responseText: CANARY,
    });
  assert(!JSON.stringify(f.replies).includes(CANARY));
  const flood = fixture();
  for (let i = 0; i < 100; i++) await flood.call('hello', { version: 1 });
  assert(flood.replies.filter((r) => r.error === 'rate-limited').length >= 68);
  const media = fixture(),
    opened = await media.open();
  for (let i = 0; i < 140; i++)
    await media.call('bytes', {
      handle: opened.value.handle,
      track: 0,
      offset: 64,
      length: 1,
      generation: 1,
    });
  assert.equal(
    media.replies.filter((reply) => reply.error === 'rate-limited').length,
    12,
  );
});

test('a replacement player channel cancels old work and refuses stale owners', async () => {
  const options = {},
    f = fixture(options),
    opened = await f.open();
  options.hold = true;
  const reading = f.call('bytes', {
    handle: opened.value.handle,
    track: 0,
    offset: 0,
    length: 32,
    generation: 1,
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.held.length, 1);
  options.hold = false;
  const preview = await f.call('preview', {
    bvid: 'BV1TESTaaaab',
    part: 1,
    client: 'c'.repeat(32),
  });
  assert.equal(preview.ok, true);
  assert.equal(f.aborted, 0);
  const client = 'b'.repeat(32);
  const hello = await f.call('hello', { version: 1, client });
  assert.equal(hello.ok, true);
  assert.equal((await reading).error, 'cancelled');
  assert.equal(f.aborted, 1);
  const stale = await f.call('bytes', {
    handle: opened.value.handle,
    track: 0,
    offset: 0,
    length: 32,
    generation: 1,
  });
  assert.equal(stale.error, 'stale-generation');
  const next = await f.call('open', {
    bvid: 'BV1TESTaaaaa',
    part: 1,
    generation: 1,
    client,
  });
  assert.equal(next.ok, true);
  assert.notEqual(next.value.handle, opened.value.handle);
});

test('danmaku strips provider fields and executable modes while preserving plain text', async () => {
  const f = fixture(),
    opened = await f.open();
  const reply = await f.call('danmaku', {
    handle: opened.value.handle,
    segment: 1,
    generation: 1,
  });
  assert.equal(reply.ok, true);
  assert.deepEqual(
    reply.value.comments.map((c) => c.mode),
    [1, 5],
  );
  assert.equal(reply.value.comments[0].text, '<script>text only</script>');
  assert(!JSON.stringify(reply).includes(CANARY));
});

test('bridge JSON rejects duplicate keys, nesting, invalid scalars, and oversized UTF-8', async () => {
  assert.deepEqual(
    parseBridgeJSON('{"duration":10.25,"comments":[{"time":1.5}]}', 2048),
    {
      duration: 10.25,
      comments: [{ time: 1.5 }],
    },
  );
  for (const raw of [
    '{"op":"session","op":"session"}',
    '{"value":{"cid":"1","cid":"2"}}',
    '{"x":[[[[[[[[0]]]]]]]]}',
    '{"x":01}',
    '{"x":"\\ud800"}',
    '[]',
    '{"x":"' + '中'.repeat(1000) + '"}',
  ])
    assert.throws(() => parseBridgeJSON(raw, 2048));
  const f = fixture();
  await f.call('hello', { version: 1 });
  const before = f.requests.length;
  await f.call(
    'session',
    {},
    {
      data: JSON.stringify({
        channel: 'ovs-bilibili-request',
        client: 'a'.repeat(32),
        id: 999,
        op: 'session',
      }).replace('"op":"session"', '"op":"session","op":"session"'),
    },
  );
  assert.equal(f.requests.length, before);
});

const ageSelection = { seriesId: '123', sourceKey: 'lzm3u8', episode: 2 };
const agePlaylist = [
  '#EXTM3U',
  '#EXT-X-VERSION:3',
  '#EXT-X-TARGETDURATION:5',
  '#EXT-X-MEDIA-SEQUENCE:0',
  '#EXTINF:4.16,',
  '0.ts',
  '#EXT-X-DISCONTINUITY',
  '#EXTINF:3.1,',
  '1.ts',
  '#EXT-X-ENDLIST',
].join('\n');
function ageProvider(options = {}) {
  return (url) => {
    const site = 'https://www.agedm.io';
    const sourceKey = options.sourceKey ?? 'lzm3u8';
    const cdn = options.cdn ?? 'https://v.lzcdn31.com';
    const ordinal = options.ordinal ?? 6;
    const path = '/play/123/' + ordinal + '/2';
    if (url.pathname === '/detail/123')
      return {
        body:
          '<title>Show &amp; Series - AGE动漫</title>' +
          '<button data-bs-target="#playlist-source-xigua"><span>VIP</span> 西瓜</button>' +
          '<button data-bs-target="#playlist-source-' +
          sourceKey +
          '">计算云</button>' +
          '<div id="playlist-source-xigua"><a href="/play/123/1/1">E1</a></div>' +
          '<div id="playlist-source-' +
          sourceKey +
          '"><a href="' +
          path +
          '">E2</a></div>',
      };
    if (url.pathname === path)
      return {
        body:
          '<link rel="canonical" href="' +
          site +
          path +
          '" />' +
          '<button class="nav-link active" data-bs-target="#playlist-source-' +
          (options.active ?? sourceKey) +
          '">计算云</button>' +
          '<iframe id="iframeForVideo" src="https://m3u8.wuzhoupai.com:8443/?url=' +
          CANARY +
          '"></iframe>',
      };
    if (url.hostname === 'm3u8.wuzhoupai.com')
      return {
        body:
          "var Vurl = '" +
          cdn +
          '/20000101/demo/index.m3u8?auth=' +
          CANARY +
          "';",
      };
    if (url.pathname === '/20000101/demo/index.m3u8')
      return {
        body:
          '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n' +
          (options.child ?? '2000k/hls/index.m3u8'),
        finalUrl: options.redirect,
      };
    if (url.pathname.endsWith('.m3u8'))
      return {
        body:
          options.manifest ??
          agePlaylist
            .replace('4.16,', '4.160000,' + CANARY)
            .replace('0.ts', 'one.ts?token=' + CANARY)
            .replace('1.ts', 'two.ts'),
      };
    if (url.pathname.endsWith('.ts')) {
      if (options.expired) {
        options.expired = false;
        return { status: 403, body: new Uint8Array() };
      }
      if (options.invalidSegment)
        return { body: new TextEncoder().encode(CANARY) };
      const body = new Uint8Array(1395 * 188).fill(77);
      for (let i = 0; i < body.length; i += 188) body[i] = 0x47;
      return { body };
    }
    throw Error('Unexpected provider destination');
  };
}

test('AGE catalog and preview preserve playback, resolve the stable source and deliver only bounded opaque segments', async () => {
  const options = { expired: true };
  const f = fixture({ age: ageProvider(options) });
  const other = 'b'.repeat(32);
  const bili = await f.open();
  const catalog = await f.call('ageCatalog', {
    client: other,
    seriesId: '123',
  });
  assert.deepEqual(catalog.value, {
    title: 'Show & Series',
    sources: [
      {
        source: 1,
        sourceKey: 'xigua',
        name: 'VIP 西瓜',
        supported: false,
        episodes: [{ episode: 1, title: 'E1' }],
      },
      {
        source: 6,
        sourceKey: 'lzm3u8',
        name: '计算云',
        supported: true,
        episodes: [{ episode: 2, title: 'E2' }],
      },
    ],
  });
  assert.deepEqual(
    (await f.call('agePreview', { ...ageSelection, client: other })).value,
    { durationMs: 7260 },
  );
  assert.equal(
    (await f.call('statistics', { handle: bili.value.handle, generation: 1 }))
      .ok,
    true,
  );
  options.ordinal = 3;
  const opened = await f.call('ageOpen', { ...ageSelection, generation: 2 });
  assert.equal(opened.value.manifest, agePlaylist);
  assert.ok(f.requests.some((r) => r.url.endsWith('/play/123/3/2')));
  assert.ok(f.requests.every((r) => !r.url.includes('.ts')));
  const owner = { generation: 2, handle: opened.value.handle };
  assert.equal(
    (await f.call('danmaku', { ...owner, segment: 1 })).error,
    'invalid-request',
  );
  const args = { ...owner, segment: 0, offset: 0, seek: 0 };
  assert.equal(
    (await f.call('ageOpen', { ...ageSelection, episode: 0, generation: 3 }))
      .error,
    'invalid-request',
  );
  assert.equal(
    (await f.call('ageBytes', { ...args, offset: 1, seek: 1 })).error,
    'invalid-range',
  );
  const first = await f.call('ageBytes', args);
  assert.equal(first.value.total, 1395 * 188);
  assert.equal(atob(first.value.data).length, 256 * 1024);
  const last = await f.call('ageBytes', { ...args, offset: 256 * 1024 });
  assert.equal(atob(last.value.data), 'M'.repeat(1395 * 188 - 256 * 1024));
  assert.equal(f.requests.filter((r) => r.url.includes('one.ts')).length, 2);
  assert.equal(
    (await f.call('statistics', owner)).value.downloadedBytes,
    1395 * 188,
  );
  options.invalidSegment = true;
  assert.equal(
    (await f.call('ageBytes', { ...args, segment: 1 })).error,
    'unsupported-stream',
  );
  // An expiry refresh may renew a query, but must keep the original resource.
  options.invalidSegment = false;
  options.expired = true;
  options.cdn = 'https://v.lzv40.com';
  assert.equal(
    (await f.call('ageBytes', { ...args, segment: 1 })).error,
    'media-changed',
  );
  assert.ok(!JSON.stringify(f.replies).includes(CANARY));
  assert.ok(!JSON.stringify(f.replies).includes('https://'));
});

test('AGE previews and reads clear HLS across sources with different playlist names and depths', async () => {
  const manifest = agePlaylist.replace(
    '#EXTINF:4.16,',
    '#EXT-X-KEY:METHOD=NONE\n#EXTINF:4.16,',
  );
  for (const [sourceKey, cdn, child] of [
    ['lzm3u8', 'https://v.lzcdn31.com', '2000k/hls/mixed.m3u8'],
    ['ffm3u8', 'https://setup.ffzy-ting.com', 'v1/main-720p.m3u8'],
    ['bfzym3u8', 'https://v.fengbao14.com', 'hls/ep.2.m3u8'],
    ['wjm3u8', 'https://v6.ppqrrs.com', 'a/b/c/2000k/hls/main.m3u8'],
    ['hnm3u8', 'https://hn.bfvvs.com', 'vod.m3u8?token=' + CANARY],
  ]) {
    const f = fixture({
      age: ageProvider({ sourceKey, cdn, child, manifest }),
    });
    const selection = { ...ageSelection, sourceKey };
    const preview = await f.call('agePreview', selection);
    assert.deepEqual(preview.value, { durationMs: 7260 }, sourceKey);
    const opened = await f.call('ageOpen', { ...selection, generation: 1 });
    assert.equal(opened.value.manifest, agePlaylist);
    const first = await f.call('ageBytes', {
      handle: opened.value.handle,
      generation: 1,
      segment: 0,
      offset: 0,
      seek: 0,
    });
    assert.equal(first.value.total, 1395 * 188);
    assert.ok(f.requests.at(-1).url.startsWith(cdn + '/'));
    assert.ok(!JSON.stringify(f.replies).includes(CANARY));
  }
});

test('AGE rejects unsupported, encrypted, redirected or mismatched streams before downloading a segment', async () => {
  const f = fixture({ age: ageProvider() });
  for (const extra of [
    { seriesId: '../evil' },
    { episode: 0 },
    { url: 'https://evil.invalid' },
    { sourceKey: 'xigua' },
    { sourceKey: 'constructor' },
  ]) {
    assert.equal(
      (await f.call('agePreview', { ...ageSelection, ...extra })).ok,
      false,
    );
  }
  assert.equal(f.requests.length, 0);
  for (const [options, error] of [
    [{ active: 'xigua' }, 'media-changed'],
    [{ active: 'ffm3u8' }, 'media-changed'],
    [{ cdn: 'https://vip.ffzy-plays.com' }, 'destination-denied'],
    [
      { child: 'https://vip.ffzy-plays.com/a/b/mixed.m3u8' },
      'destination-denied',
    ],
    [{ child: '2000k/hls/mixed.m3u8.txt' }, 'destination-denied'],
    [
      {
        manifest: agePlaylist.replace(
          '0.ts',
          'https://vip.ffzy-plays.com/a/b/one.ts',
        ),
      },
      'destination-denied',
    ],
    [
      { redirect: 'https://v.lzcdn31.com/20000101/other/index.m3u8' },
      'redirect-denied',
    ],
    [
      {
        manifest: agePlaylist.replace(
          '0.ts',
          'https://v.lzcdn31.com.evil.invalid/a/b/one.ts',
        ),
      },
      'destination-denied',
    ],
    [
      { manifest: agePlaylist.replace('#EXT-X-ENDLIST', '') },
      'unsupported-stream',
    ],
    [
      {
        manifest: agePlaylist.replace(
          '#EXTINF:4.16,',
          '#EXT-X-KEY:METHOD=AES-128,URI="https://evil.invalid/key"\n#EXTINF:4.16,',
        ),
      },
      'encrypted-stream',
    ],
  ]) {
    const failed = fixture({ age: ageProvider(options) });
    assert.equal((await failed.call('agePreview', ageSelection)).error, error);
    assert.ok(
      failed.requests.every(
        (r) =>
          !r.url.includes('evil.invalid') &&
          !r.url.includes('ffzy-plays.com') &&
          !r.url.includes('.ts'),
      ),
    );
  }
});

test('AGE seeks cancel outstanding segment requests and disposal invalidates the old handle', async () => {
  const f = fixture({
    age: ageProvider(),
    delay: (path) => (path.endsWith('.ts') ? 40 : 0),
  });
  const opened = await f.call('ageOpen', { ...ageSelection, generation: 1 });
  const owner = { handle: opened.value.handle, generation: 1 };
  const args = { ...owner, segment: 0, offset: 0, seek: 0 };
  const read = f.call('ageBytes', args);
  await f.call('seek', { ...owner, seek: 1 });
  assert.equal((await read).error, 'cancelled');
  assert.equal(f.aborted, 1);
  assert.equal((await f.call('ageBytes', args)).error, 'cancelled');
  await f.call('dispose', { generation: 2 });
  assert.equal(
    (await f.call('ageBytes', { ...args, seek: 1 })).error,
    'stale-generation',
  );
});
