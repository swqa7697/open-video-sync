import {
  appContext,
  expect,
  test,
} from '../../modules/web/playwright-fixtures';
import {
  clickPlayerControl,
  dismissHelper,
  invitationLink,
  openPlayerMenu,
  seekTo,
} from './flows';
import { generatedVideo } from './media';

// Unlike helper-backed videos, a direct source must play cross-origin without
// CORS response headers, an extension, or a helper installed in either browser.
test('direct video links preserve signed queries across preview, shared playback and replacement', async ({
  browser,
  guestBrowser,
  guestBrowserName,
  page,
}) => {
  const video = await generatedVideo(browser, 12);
  const origin = 'https://storage.example.invalid';
  const source = `${origin}/object?key=${'x'.repeat(2048)}&sig=synthetic%2Btest%3D`;
  const replacement = `${origin}/object?sig=synthetic%2Frenewed`;
  const guest = await appContext(guestBrowser);
  try {
    // In the mixed room, lose the replacement acknowledgement after the server
    // commits. The new selection arrives in the reconnect snapshot first.
    const interruptReplacement = guestBrowserName === 'firefox';
    let dropResult = false;
    if (interruptReplacement) {
      await page.routeWebSocket('**/ws/v1/rooms/*', (socket) => {
        const server = socket.connectToServer();
        let closed = false;
        server.onMessage(async (data) => {
          if (closed) return;
          if (
            dropResult &&
            typeof data === 'string' &&
            (JSON.parse(data) as { type: string }).type === 'command.result'
          ) {
            dropResult = false;
            closed = true;
            await socket.close({ code: 1013 });
            await server.close();
          } else socket.send(data);
        });
      });
    }
    const other = await guest.newPage();
    const members = [page, other];
    let guestAllowed = false;
    for (const member of members) {
      await member.route(`${origin}/**`, (route) => {
        const request = route.request();
        if (
          (member === other && !guestAllowed) ||
          ![source, replacement].includes(request.url())
        )
          return route.fulfill({ status: 403 });
        const range = request.headers().range?.match(/^bytes=(\d+)-(\d*)$/);
        const start = Number(range?.[1] ?? 0);
        const end = Math.min(
          Number(range?.[2] || video.length - 1),
          video.length - 1,
        );
        return route.fulfill({
          status: range ? 206 : 200,
          contentType: 'video/webm',
          headers: {
            'Accept-Ranges': 'bytes',
            ...(range
              ? { 'Content-Range': `bytes ${start}-${end}/${video.length}` }
              : {}),
          },
          body: video.subarray(start, end + 1),
        });
      });
    }
    await page.goto('/');
    await dismissHelper(page);
    const input = page.locator('#bilibili-url');
    const preview = page.getByRole('button', {
      name: 'Preview video',
      exact: true,
    });
    await input.fill(source);
    const notice = page.getByText(/saves the full link/);
    await expect(notice).toBeVisible();
    await preview.click();
    await expect(page.locator('.media-preview.feedback-success')).toBeVisible();
    await expect(notice).toBeVisible();
    await expect(page.locator('.media-preview')).not.toContainText('synthetic');
    await expect(page).toHaveURL(/\/$/);
    await page
      .getByRole('button', { name: 'Create room', exact: true })
      .click();
    await other.goto(await invitationLink(page));
    const unavailable = other.locator('.player-state[role="alert"]');
    await expect(unavailable).toContainText('Cannot play this link');
    await expect(unavailable).not.toContainText('synthetic');
    await expect(other.getByRole('dialog')).toHaveCount(0);
    guestAllowed = true;
    await unavailable.getByRole('button', { name: 'Retry video' }).click();
    for (const member of members) {
      await expect(member.getByTestId('media-status')).toHaveAttribute(
        'data-state',
        'ready',
      );
      await expect(member.locator('video')).toHaveJSProperty(
        'currentSrc',
        source,
      );
      await expect(member.locator('.video-description')).not.toContainText(
        'synthetic',
      );
      await expect(
        member.locator('.danmaku-control,.quality-trigger,.episode-trigger'),
      ).toHaveCount(0);
    }
    await openPlayerMenu(page);
    await expect(
      page.getByRole('menuitem', { name: 'Open original page' }),
    ).toHaveAttribute('href', source);
    await page.keyboard.press('Escape');
    await clickPlayerControl(page, 'Play together');
    for (const member of members)
      await expect
        .poll(() =>
          member
            .locator('video')
            .evaluate((v: HTMLVideoElement) => v.currentTime),
        )
        .toBeGreaterThan(0.5);
    await seekTo(page, 7);
    for (const member of members) {
      await expect(member.locator('video')).toHaveJSProperty('paused', true);
      await expect
        .poll(() =>
          member
            .locator('video')
            .evaluate((v: HTMLVideoElement) => v.currentTime),
        )
        .toBeCloseTo(7, 1);
      const history = await member.request.get(
        new URL('/api/v1/me/history', member.url()).href,
      );
      expect((await history.json()).entries).toEqual([]);
      expect(
        await member.evaluate(() =>
          JSON.stringify([localStorage, sessionStorage]),
        ),
      ).not.toContain('synthetic');
    }

    await page
      .getByRole('button', { name: 'Change video', exact: true })
      .click();
    await input.fill(`${origin}/object?sig=synthetic-expired`);
    await preview.click();
    const error = page.locator('.media-preview').getByRole('alert');
    await expect(error).toBeVisible();
    await expect(error).not.toContainText('synthetic');
    await input.fill(replacement);
    await preview.click();
    await expect(page.locator('.media-preview.feedback-success')).toBeVisible();
    for (const member of members)
      await expect(member.locator('video')).toHaveJSProperty(
        'currentSrc',
        source,
      );
    dropResult = interruptReplacement;
    await page
      .getByRole('button', { name: 'Use this video', exact: true })
      .click();
    if (interruptReplacement) {
      await page
        .getByRole('button', { name: 'Check original command' })
        .click();
    }
    for (const member of members) {
      await expect(member.locator('video')).toHaveJSProperty(
        'currentSrc',
        replacement,
      );
      await expect(member.getByTestId('media-status')).toHaveAttribute(
        'data-state',
        'ready',
      );
      await expect(member.locator('video')).toHaveJSProperty('paused', true);
      await expect(member.locator('video')).toHaveJSProperty('currentTime', 0);
    }
    await other.reload();
    await expect(other.getByTestId('media-status')).toHaveAttribute(
      'data-state',
      'ready',
    );
    await expect(other.locator('video')).toHaveJSProperty(
      'currentSrc',
      replacement,
    );
  } finally {
    await guest.close();
  }
});
