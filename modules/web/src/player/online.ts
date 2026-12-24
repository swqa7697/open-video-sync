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

export type OnlineSelection = BilibiliSelection | AgeSelection;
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
  return (
    (raw.length <= 2048 ? parseAge(raw) : undefined) ??
    parseSelection(raw, part)
  );
}
export function selectionInput(selection: OnlineSelection): string {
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
