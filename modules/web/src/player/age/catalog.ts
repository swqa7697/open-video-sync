import { ageSites, parseAgeURL } from '@ovs/helper/age-sites';
import { LocalizedError, message, type Message } from '../../i18n';
import {
  boundedText,
  exact,
  HelperError,
  integer,
  object,
  type HelperBridge,
} from '../bilibili/bridge';

export interface AgeSource {
  source: number;
  sourceKey: string;
  name: string;
  supported: boolean;
  episodes: { episode: number; title: string }[];
}
export interface AgeCatalog {
  title: string;
  sources: AgeSource[];
}
export interface AgeSelection {
  kind: 'age';
  seriesId: string;
  source?: number;
  sourceKey?: string;
  episode?: number;
}

export function initialAgeSource(
  sources: AgeSource[],
  selection: AgeSelection,
): AgeSource | undefined {
  if (selection.sourceKey)
    return sources.find((item) => item.sourceKey === selection.sourceKey);
  if (selection.source)
    return sources.find((item) => item.source === selection.source);
  // Keep the original default for series links without changing the site's order.
  return (
    sources.find((item) => item.supported && item.sourceKey === 'lzm3u8') ??
    sources.find((item) => item.supported)
  );
}

export const ageDetailURL = (seriesId: string) =>
  `${ageSites.site}/detail/${seriesId}`;
export const agePlayURL = (seriesId: string, source: number, episode: number) =>
  `${ageSites.site}/play/${seriesId}/${source}/${episode}`;

// Only parse the pasted address. The helper uses its own reviewed destinations.
export function parseAge(raw: string): AgeSelection | undefined {
  const selection = parseAgeURL(raw);
  if (selection === null) throw new LocalizedError(message('age.validLink'));
  return selection;
}

function label(value: unknown): string {
  const title = boundedText(value, 160);
  if (!title.trim()) throw new HelperError('invalid-reply');
  return title;
}

export async function loadCatalog(
  bridge: HelperBridge,
  seriesId: string,
): Promise<AgeCatalog> {
  const value = object(await bridge.call('ageCatalog', { seriesId }, 30000));
  exact(value, ['title', 'sources']);
  if (
    !Array.isArray(value.sources) ||
    !value.sources.length ||
    value.sources.length > 32
  )
    throw new HelperError('invalid-reply');
  const keys = new Set<string>(),
    numbers = new Set<number>();
  const sources = value.sources.map((item: unknown) => {
    const source = object(item);
    exact(source, ['source', 'sourceKey', 'name', 'supported', 'episodes']);
    const number = integer(source.source, 1, 10000);
    const key = boundedText(source.sourceKey, 32);
    if (
      !/^[a-z][a-z0-9_-]{0,31}$/.test(key) ||
      keys.has(key) ||
      numbers.has(number) ||
      typeof source.supported !== 'boolean' ||
      !Array.isArray(source.episodes) ||
      !source.episodes.length ||
      source.episodes.length > 500
    )
      throw new HelperError('invalid-reply');
    keys.add(key);
    numbers.add(number);
    const seen = new Set<number>();
    const episodes = source.episodes.map((item: unknown) => {
      const media = object(item);
      exact(media, ['episode', 'title']);
      const episode = integer(media.episode, 1, 10000);
      if (seen.has(episode)) throw new HelperError('invalid-reply');
      seen.add(episode);
      return { episode, title: label(media.title) };
    });
    return {
      source: number,
      sourceKey: key,
      name: label(source.name),
      supported: source.supported,
      episodes,
    };
  });
  return { title: label(value.title), sources };
}

export async function previewAge(
  bridge: HelperBridge,
  seriesId: string,
  sourceKey: string,
  episode: number,
): Promise<number> {
  const value = object(
    await bridge.call('agePreview', { seriesId, sourceKey, episode }, 30000),
  );
  exact(value, ['durationMs']);
  return integer(value.durationMs, 1, 604800000);
}

export function ageError(reason: unknown): Message {
  if (reason instanceof HelperError) {
    switch (reason.code) {
      case 'helper-missing':
      case 'helper-incompatible':
        return message('age.helper');
      case 'redirect-denied':
      case 'destination-denied':
        return message('age.update');
      case 'media-changed':
      case 'part-unavailable':
      case 'unavailable':
      case 'http-404':
        return message('age.changed');
      case 'platform-access-denied':
      case 'login-required':
      case 'access-expired':
      case 'http-403':
      case 'http-401':
        return message('age.access');
      case 'unsupported-codec':
        return message('age.codec');
      case 'encrypted-stream':
        return message('age.encrypted');
      case 'unsupported-stream':
        return message('age.unsupported');
      default:
        return message('age.failed');
    }
  }
  return reason instanceof LocalizedError ? reason.text : message('age.failed');
}
