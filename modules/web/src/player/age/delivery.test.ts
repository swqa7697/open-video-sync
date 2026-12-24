import { LoadStats } from 'hls.js';
import { expect, test } from 'vite-plus/test';

import { AgeDelivery, decodeStream } from './delivery';

const stream = {
  handle: 'h1-42',
  durationMs: 3000,
  manifest: [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:3',
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXTINF:3,',
    '0.ts',
    '#EXT-X-ENDLIST',
  ].join('\n'),
};

test('a forged bridge reply cannot make the HLS player load a URL or change the timeline', () => {
  for (const replacement of [
    'https://example.invalid/segment.ts',
    '0.ts?token=secret',
    '1.ts',
    '#EXT-X-KEY:METHOD=AES-128,URI="https://example.invalid/key"\n0.ts',
    '0.ts\n#EXTINF:3,\n1.ts',
  ])
    expect(() =>
      decodeStream({
        ...stream,
        manifest: stream.manifest.replace('0.ts', replacement),
      }),
    ).toThrow();
});

test('a seek discards late segment bytes and a truncated reply cannot be appended', async () => {
  const bridge = {
    seek() {},
    async call() {
      return { data: 'AQID', total: 4 };
    },
  };
  const delivery = new AgeDelivery(bridge, decodeStream(stream));
  const stale = delivery.read(0, new LoadStats());
  delivery.cancel();
  await expect(stale).rejects.toMatchObject({ name: 'AbortError' });
  await expect(delivery.read(0, new LoadStats())).rejects.toMatchObject({
    code: 'invalid-reply',
  });
});
