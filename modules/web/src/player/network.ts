import { exact, integer, object, type HelperBridge } from './bilibili/bridge';
import type { PlayerStatistics } from './statistics';

// One sampler per media handle. Statistics failures never affect playback readiness.
export class NetworkSampler {
  private networkSample: { bytes: number; at: number } | undefined;
  async sample(
    snapshot: PlayerStatistics,
    bridge: HelperBridge,
    handle: string,
    generation: number,
  ): Promise<void> {
    try {
      const reply = object(
        await bridge.call('statistics', {
          handle,
          generation,
        }),
      );
      exact(reply, ['downloadedBytes', 'sampledAtMs']);
      const bytes = integer(reply.downloadedBytes, 0, Number.MAX_SAFE_INTEGER);
      const at = reply.sampledAtMs;
      if (
        typeof at !== 'number' ||
        !Number.isFinite(at) ||
        at > Number.MAX_SAFE_INTEGER ||
        at < 0
      ) {
        this.networkSample = undefined;
        return;
      }
      const previous = this.networkSample;
      this.networkSample = { bytes, at };
      if (
        previous &&
        at > previous.at &&
        at - previous.at <= 3000 &&
        bytes >= previous.bytes
      )
        snapshot.downloadBytesPerSecond =
          ((bytes - previous.bytes) * 1000) / (at - previous.at);
    } catch {
      this.networkSample = undefined;
    }
  }
}
