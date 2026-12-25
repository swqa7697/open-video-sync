import type Hls from 'hls.js';

import type { AgeMedia } from '../../transport/contracts';
import {
  LocalAdapter,
  type PlayerAdapter,
  type PlayerObservation,
} from '../adapters/local';
import { HelperBridge, HelperError } from '../bilibili/bridge';
import { NetworkSampler } from '../network';
import type { Playlist } from '../online';
import type { PlayerStatistics } from '../statistics';
import { agePlayURL, loadCatalog } from './catalog';
import { AgeDelivery, ageLoader, decodeStream, manifestURL } from './delivery';

type Selection = Pick<AgeMedia, 'seriesId' | 'sourceKey' | 'episode'>;

export class AgeAdapter implements PlayerAdapter {
  private readonly native: LocalAdapter;
  private readonly bridge = new HelperBridge();
  private readonly lifetime = new AbortController();
  private readonly network = new NetworkSampler();
  private hls: Hls | undefined;
  private handle: string | undefined;
  private failure: HelperError | undefined;
  readonly capabilities;
  mediaInfo:
    | {
        title: string;
        episodeTitle: string;
        sourceName: string;
        original: string;
        playlist?: Playlist;
      }
    | undefined;

  constructor(
    private video: HTMLVideoElement,
    private onError: (failure: HelperError) => void,
  ) {
    this.native = new LocalAdapter(video);
    this.capabilities = this.native.capabilities;
  }

  async load(
    { seriesId, sourceKey, episode }: Selection,
    signal: AbortSignal,
  ): Promise<AgeMedia> {
    signal.addEventListener('abort', () => this.dispose(), {
      once: true,
      signal: this.lifetime.signal,
    });
    signal.throwIfAborted();
    const [{ default: Hls, LoadStats }] = await Promise.all([
      import('hls.js'),
      this.bridge.hello(),
    ]);
    this.lifetime.signal.throwIfAborted();
    if (!Hls.isSupported()) throw new HelperError('unsupported-codec');
    const catalog = await loadCatalog(this.bridge, seriesId);
    const source = catalog.sources.find((s) => s.sourceKey === sourceKey);
    const entry = source?.episodes.find((item) => item.episode === episode);
    if (!source || !entry) throw new HelperError('media-changed');
    if (!source.supported) throw new HelperError('unsupported-stream');
    const stream = decodeStream(
      await this.bridge.call(
        'ageOpen',
        { seriesId, sourceKey, episode, generation: 1 },
        30000,
      ),
    );
    this.lifetime.signal.throwIfAborted();
    this.handle = stream.handle;
    const delivery = new AgeDelivery(this.bridge, stream);
    // Keep the existing self-only worker policy, including on plain HTTP.
    const hls = new Hls({
      loader: ageLoader(delivery, LoadStats),
      enableWorker: false,
      backBufferLength: 15,
      maxBufferLength: 30,
      maxMaxBufferLength: 60,
    });
    this.hls = hls;
    const episodes = source.episodes.map((item) => ({
      kind: 'age' as const,
      seriesId,
      sourceKey,
      ...item,
    }));
    this.mediaInfo = {
      title: catalog.title,
      episodeTitle: entry.title,
      sourceName: source.name,
      original: agePlayURL(seriesId, source.source, episode),
      ...(episodes.length > 1
        ? { playlist: { title: catalog.title, episodes } }
        : {}),
    };
    await new Promise<void>((resolve, reject) => {
      let ready = false;
      const startup = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cleanup = () => {
        clearTimeout(timer);
        startup.abort();
      };
      const fail = (failure: HelperError) => {
        if (this.failure || this.lifetime.signal.aborted) return;
        this.failure = failure;
        cleanup();
        if (ready) {
          this.video.pause();
          this.onError(failure);
          this.dispose();
        } else reject(failure);
      };
      const options = { signal: startup.signal };
      this.lifetime.signal.addEventListener(
        'abort',
        () => {
          cleanup();
          reject(new DOMException('Cancelled', 'AbortError'));
        },
        options,
      );
      // Browsers may defer MediaSource activation until the tab is foregrounded.
      const visibility = () => {
        clearTimeout(timer);
        if (document.visibilityState === 'visible')
          timer = setTimeout(
            () => fail(new HelperError('request-timeout')),
            30000,
          );
      };
      document.addEventListener('visibilitychange', visibility, options);
      visibility();
      this.video.addEventListener(
        'error',
        () => fail(new HelperError('unsupported-codec')),
        { signal: this.lifetime.signal },
      );
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal)
          fail(
            delivery.failure ??
              new HelperError(
                data.type === 'mediaError'
                  ? 'unsupported-codec'
                  : 'invalid-media',
              ),
          );
      });
      this.video.addEventListener(
        'loadeddata',
        () => {
          if (
            !this.video.videoWidth ||
            !Number.isFinite(this.video.duration) ||
            Math.abs(this.video.duration * 1000 - stream.durationMs) > 250
          ) {
            fail(new HelperError('media-changed'));
            return;
          }
          ready = true;
          cleanup();
          resolve();
        },
        options,
      );
      hls.attachMedia(this.video);
      hls.loadSource(manifestURL);
    });
    this.lifetime.signal.throwIfAborted();
    return {
      kind: 'age',
      seriesId,
      sourceKey,
      episode,
      durationMs: stream.durationMs,
    };
  }

  async getStatistics(): Promise<PlayerStatistics> {
    const snapshot = this.native.getStatistics();
    if (this.handle)
      await this.network.sample(snapshot, this.bridge, this.handle, 1);
    this.lifetime.signal.throwIfAborted();
    return snapshot;
  }
  play(): Promise<void> {
    return this.native.play();
  }
  pause(): Promise<void> {
    return this.native.pause();
  }
  seek(positionMs: number): Promise<void> {
    return this.native.seek(positionMs);
  }
  setPlaybackRate(rate: number): Promise<void> {
    return this.native.setPlaybackRate(rate);
  }
  subscribe(listener: () => void) {
    return this.native.subscribe(listener);
  }
  getState(): PlayerObservation {
    const state = this.native.getState();
    if (this.failure) return { ...state, status: this.failure.status };
    return state.status === 'no_media'
      ? { ...state, status: 'loading' }
      : state;
  }
  dispose(): void {
    if (this.lifetime.signal.aborted) return;
    this.lifetime.abort();
    this.hls?.destroy();
    this.hls = undefined;
    this.bridge.close(2);
    this.native.dispose();
  }
}
