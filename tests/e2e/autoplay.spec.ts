import { writeFile } from 'node:fs/promises';

import {
  appContext,
  expect,
  test,
} from '../../modules/web/playwright-fixtures';
import { clickPlayerControl, createLocalRoom, dismissHelper } from './flows';
import { generatedVideo } from './media';

test.use({ trace: 'off' });
test.describe('autoplay permission', () => {
  // DOM snapshots and callback resolution can activate a document. Observe setup through console events only.
  test('a browser denial requires an explicit local playback gesture', async ({
    browser,
    browserName,
    baseURL,
  }, testInfo) => {
    test.setTimeout(30000);
    const fixture = await generatedVideo(browser, 10, true),
      restricted = await browser.browserType().launch(
        browserName === 'firefox'
          ? {
              firefoxUserPrefs: {
                'media.autoplay.default': 1,
                'media.autoplay.blocking_policy': 0,
              },
            }
          : { args: ['--autoplay-policy=user-gesture-required'] },
      );
    const host = await appContext(browser),
      guest = await appContext(restricted);
    try {
      const h = await host.newPage();
      await h.goto(baseURL!);
      await createLocalRoom(
        h,
        { name: 'opus-vp8.webm', mimeType: 'video/webm', buffer: fixture },
        'Autoplay permission',
      );
      await expect(
        h.getByRole('status').filter({ hasText: 'Clock calibrated' }),
      ).toBeVisible();
      const response = await guest.request.post(`${baseURL}/api/v1/session`, {
        headers: { Origin: baseURL! },
        data: {},
      });
      expect(response.status()).toBe(200);
      const session = await response.json();
      await h.getByRole('button', { name: 'Invite', exact: true }).click();
      const code = (
        await h.getByLabel('Invitation code', { exact: true }).inputValue()
      ).replaceAll(' ', '');
      await h
        .getByRole('button', { name: 'Close dialog', exact: true })
        .click();
      const joined = await guest.request.post(
        `${baseURL}/api/v1/invitations/redeem`,
        {
          headers: {
            Origin: baseURL!,
            'X-OVS-CSRF': session.csrfToken,
            'Idempotency-Key': Buffer.from(
              crypto.getRandomValues(new Uint8Array(16)),
            ).toString('hex'),
          },
          data: { code },
        },
      );
      expect(joined.status()).toBe(200);
      await h.locator('#local-video').setInputFiles({
        name: 'opus-vp8.webm',
        mimeType: 'video/webm',
        buffer: fixture,
      });
      await expect(h.getByTestId('media-status')).toHaveAttribute(
        'data-state',
        'ready',
      );
      let ready: () => void = () => {},
        blocked: () => void = () => {};
      const readyPromise = new Promise<void>((resolve) => {
          ready = resolve;
        }),
        blockedPromise = new Promise<void>((resolve) => {
          blocked = resolve;
        });
      await guest.addInitScript((base64) => {
        addEventListener('DOMContentLoaded', () => {
          let selected = false,
            last = '';
          const observe = () => {
            const input =
                document.querySelector<HTMLInputElement>('#local-video'),
              status = document.querySelector<HTMLElement>(
                '[data-testid=media-status]',
              )?.dataset.state;
            if (input && !input.disabled && !selected) {
              selected = true;
              const transfer = new DataTransfer();
              transfer.items.add(
                new File(
                  [Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))],
                  'opus-vp8.webm',
                  {
                    type: 'video/webm',
                  },
                ),
              );
              input.files = transfer.files;
              input.dispatchEvent(new Event('change', { bubbles: true }));
            }
            if (status && status !== last) {
              last = status;
              console.log(`ovs-autoplay-status:${status}`);
            }
            if (status === 'gesture_required') observer.disconnect();
          };
          const observer = new MutationObserver(observe);
          observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributeFilter: ['disabled', 'data-state'],
          });
          observe();
        });
      }, fixture.toString('base64'));
      const p = await guest.newPage();
      p.on('console', (message) => {
        if (message.text() === 'ovs-autoplay-status:ready') ready();
        if (message.text() === 'ovs-autoplay-status:gesture_required')
          blocked();
      });
      await p.goto(h.url());
      await readyPromise;
      await clickPlayerControl(h, 'Play together');
      await blockedPromise;
      await dismissHelper(p);
      await expect(h.getByTestId('playback-phase')).toHaveAttribute(
        'data-state',
        'waiting',
      );
      // Keyboard activation is a user gesture; focus stays in the player afterwards.
      await p
        .getByRole('button', { name: 'Enable playback', exact: true })
        .focus();
      await p.keyboard.press('Enter');
      await expect(
        p.getByRole('heading', { name: 'Watch together' }),
      ).toBeFocused();
      await expect
        .poll(() =>
          p.locator('video').evaluate((v) => !(v as HTMLVideoElement).paused),
        )
        .toBe(true);
      await expect(p.getByTestId('media-status')).toHaveAttribute(
        'data-state',
        'ready',
      );
      await writeFile(
        testInfo.outputPath('autoplay-result.json'),
        JSON.stringify({
          browserName,
          browserVersion: restricted.version(),
          nativePolicy:
            browserName === 'firefox'
              ? 'media.autoplay.default=1; media.autoplay.blocking_policy=0'
              : 'user-gesture-required',
          source: 'generated VP8/Opus',
          permissionDenied: true,
          explicitEnableSucceeded: true,
          defaultWaitAllHeldForGesture: true,
        }) + '\n',
      );
    } finally {
      await host.close();
      await guest.close();
      await restricted.close();
    }
  });
});
