import type {
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoadStats,
} from 'hls.js';

import {
  boundedText,
  exact,
  HelperError,
  integer,
  object,
  type HelperBridge,
} from '../bilibili/bridge';

// HLS needs an absolute base for relative fragment names. No URL goes on the network.
export const manifestURL = 'https://ovs.invalid/playlist.m3u8';
const chunk = 256 * 1024;

export function decodeStream(value: unknown) {
  const reply = object(value);
  exact(reply, ['durationMs', 'handle', 'manifest']);
  const handle = boundedText(reply.handle, 100);
  const durationMs = integer(reply.durationMs, 1, 604800000);
  if (!/^h[0-9]+-[0-9-]+$/.test(handle) || typeof reply.manifest !== 'string')
    throw new HelperError('invalid-reply');
  const manifest = reply.manifest;
  const [marker, version, target, sequence, ...lines] = manifest.split('\n');
  if (
    marker !== '#EXTM3U' ||
    version !== '#EXT-X-VERSION:3' ||
    !/^#EXT-X-TARGETDURATION:[1-9]\d{0,2}$/.test(target ?? '') ||
    sequence !== '#EXT-X-MEDIA-SEQUENCE:0' ||
    lines.pop() !== '#EXT-X-ENDLIST'
  )
    throw new HelperError('invalid-reply');
  // Accept only the helper's finite playlist with sequential opaque segment IDs.
  let count = 0,
    duration = 0;
  for (let i = 0; i < lines.length;) {
    if (lines[i] === '#EXT-X-DISCONTINUITY') i++;
    const item = /^#EXTINF:(\d{1,3}(?:\.\d{1,6})?),$/.exec(lines[i++] ?? '');
    const seconds = Number(item?.[1]);
    if (
      !item ||
      seconds < 0.001 ||
      seconds > 600 ||
      count >= 5000 ||
      lines[i++] !== count + '.ts'
    )
      throw new HelperError('invalid-reply');
    duration += seconds;
    count++;
  }
  if (!count || Math.round(duration * 1000) !== durationMs)
    throw new HelperError('invalid-reply');
  return { durationMs, handle, manifest, count };
}

export class AgeDelivery {
  private seek = 0;
  failure: HelperError | undefined;
  constructor(
    private bridge: Pick<HelperBridge, 'seek' | 'call'>,
    readonly stream: ReturnType<typeof decodeStream>,
  ) {}
  cancel(): void {
    this.bridge.seek(this.stream.handle, 1, ++this.seek);
  }
  async read(segment: number, stats: LoadStats): Promise<ArrayBuffer> {
    const seek = this.seek;
    let bytes: Uint8Array<ArrayBuffer> | undefined;
    let offset = 0;
    const deadline = performance.now() + 30000;
    do {
      if (performance.now() >= deadline)
        throw new HelperError('request-timeout');
      const value = object(
        await this.bridge.call(
          'ageBytes',
          {
            handle: this.stream.handle,
            generation: 1,
            segment,
            offset,
            seek,
          },
          Math.min(15000, deadline - performance.now()),
        ),
      );
      if (stats.aborted || seek !== this.seek)
        throw new DOMException('Cancelled', 'AbortError');
      exact(value, ['data', 'total']);
      const total = integer(value.total, 1, 16 * 1024 * 1024);
      if (!bytes) {
        bytes = new Uint8Array(total);
        stats.total = total;
        stats.loading.first = performance.now();
      }
      const encoded = value.data;
      if (
        typeof encoded !== 'string' ||
        encoded.length !== 4 * Math.ceil(Math.min(chunk, total - offset) / 3) ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)
      )
        throw new HelperError('invalid-reply');
      const data = atob(encoded);
      if (
        bytes.length !== total ||
        data.length !== Math.min(chunk, total - offset)
      )
        throw new HelperError('invalid-reply');
      for (let i = 0; i < data.length; i++)
        bytes[offset + i] = data.charCodeAt(i);
      offset += data.length;
      stats.loaded = offset;
    } while (offset < bytes.length);
    return bytes.buffer;
  }
}

// One loader per HLS request. All input besides the in-memory VOD and its IDs is denied.
export function ageLoader(delivery: AgeDelivery, Stats: typeof LoadStats) {
  return class implements Loader<LoaderContext> {
    stats = new Stats();
    context: LoaderContext | null = null;
    private callbacks: LoaderCallbacks<LoaderContext> | undefined;
    load(
      context: LoaderContext,
      _config: LoaderConfiguration,
      callbacks: LoaderCallbacks<LoaderContext>,
    ): void {
      this.context = context;
      this.callbacks = callbacks;
      const stats = this.stats;
      stats.loading.start = performance.now();
      void this.resolve(context).then(
        (data) => {
          if (stats.aborted) return;
          this.callbacks = undefined;
          stats.loading.end = performance.now();
          stats.loading.first ||= stats.loading.end;
          stats.total = stats.loaded =
            typeof data === 'string' ? data.length : data.byteLength;
          if (typeof data !== 'string')
            callbacks.onProgress?.(stats, context, data, null);
          callbacks.onSuccess({ url: context.url, data }, stats, context, null);
        },
        (reason: unknown) => {
          if (stats.aborted) return;
          this.callbacks = undefined;
          delivery.failure =
            reason instanceof HelperError
              ? reason
              : new HelperError('invalid-reply');
          callbacks.onError(
            { code: 0, text: 'Video segment unavailable' },
            context,
            null,
            stats,
          );
        },
      );
    }
    private async resolve(
      context: LoaderContext,
    ): Promise<string | ArrayBuffer> {
      if (context.url === manifestURL && context.type === 'manifest')
        return delivery.stream.manifest;
      const match = /^https:\/\/ovs\.invalid\/(\d+)\.ts$/.exec(context.url);
      if (!match || context.type !== 'media-fragment')
        throw new HelperError('invalid-request');
      const data = await delivery.read(
        integer(Number(match[1]), 0, delivery.stream.count - 1),
        this.stats,
      );
      delivery.failure = undefined;
      return data;
    }
    abort(): void {
      if (!this.callbacks || !this.context) return;
      const callbacks = this.callbacks;
      this.destroy();
      callbacks.onAbort?.(this.stats, this.context, null);
    }
    destroy(): void {
      if (!this.callbacks) return;
      this.callbacks = undefined;
      this.stats.aborted = true;
      if (this.context?.type === 'media-fragment') delivery.cancel();
    }
  };
}
