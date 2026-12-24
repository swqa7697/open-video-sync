import { ageSites } from '@ovs/helper/age-sites';
import { LocalizedError, message } from '../i18n';
import { parseDirectURL, type DirectSelection } from '../transport/contracts';
import {
  ageDetailURL,
  agePlayURL,
  parseAge,
  type AgeSelection,
} from './age/catalog';
import {
  selectionInput as bilibiliInput,
  parseSelection,
  sameEpisode as sameBilibiliEpisode,
  type Episode as BilibiliEpisode,
  type BilibiliSelection,
} from './bilibili/media';

export type OnlineSelection =
  BilibiliSelection | AgeSelection | DirectSelection;
export type Episode =
  | BilibiliEpisode
  | {
      kind: 'age';
      seriesId: string;
      sourceKey: string;
      episode: number;
      title: string;
    };
export interface Playlist {
  title: string;
  episodes: Episode[];
}
export type EpisodeIdentity =
  | Pick<BilibiliEpisode, 'bvid' | 'part' | 'episodeId'>
  | { seriesId: string; sourceKey: string; episode: number };

export function parseOnline(input: string, part: number): OnlineSelection {
  const raw = input.trim();
  if (!/^https?:\/\//i.test(raw)) return parseSelection(raw, part);
  let address: URL;
  try {
    address = parseDirectURL(raw);
  } catch {
    throw new LocalizedError(message('media.validURL'));
  }
  // Keep platform page validation and tracking-parameter removal on their own paths.
  if (ageSites.inputHosts.includes(address.hostname)) {
    const age = raw.length <= 2048 && parseAge(raw);
    if (!age) throw new LocalizedError(message('age.validLink'));
    return age;
  }
  if (['bilibili.com', 'www.bilibili.com'].includes(address.hostname))
    return parseSelection(raw, part);
  return { kind: 'direct', url: raw };
}
export function selectionInput(selection: OnlineSelection): string {
  if ('url' in selection) return selection.url;
  if (!('seriesId' in selection)) return bilibiliInput(selection);
  return selection.source && selection.episode
    ? agePlayURL(selection.seriesId, selection.source, selection.episode)
    : ageDetailURL(selection.seriesId);
}
export function episodeKey(episode: EpisodeIdentity): string {
  return 'seriesId' in episode
    ? `age:${episode.seriesId}:${episode.sourceKey}:${episode.episode}`
    : `${episode.bvid}:${episode.part}:${episode.episodeId ?? ''}`;
}
export function sameEpisode(
  left: EpisodeIdentity | undefined,
  right: EpisodeIdentity,
): boolean {
  if (!left) return false;
  if ('seriesId' in left || 'seriesId' in right)
    return episodeKey(left) === episodeKey(right);
  return sameBilibiliEpisode(left, right);
}
