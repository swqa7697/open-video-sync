import { object, shape } from './api';
import {
  boundedText,
  decodeOnlineIdentity,
  type OnlineIdentity,
} from './contracts';

export type HistoryVideo = OnlineIdentity & {
  title: string;
  episodeTitle: string;
};
export type AgeHistoryVideo = Extract<HistoryVideo, { kind: 'age' }>;
export interface HistoryEntry {
  entryId: string;
  video: HistoryVideo;
  lastPlayedAtMs: number;
}
export interface WatchHistory {
  entries: HistoryEntry[];
  recordingEnabled: boolean;
}

export function decodeHistoryVideo(value: unknown): HistoryVideo {
  const { title, episodeTitle, ...selection } = object(value);
  return {
    ...decodeOnlineIdentity(selection),
    title: boundedText(title, 160, 640),
    episodeTitle: boundedText(episodeTitle, 160, 640),
  };
}
export function decodeWatchHistory(value: unknown): WatchHistory {
  const v = object(value);
  shape(v, ['entries', 'recordingEnabled']);
  if (
    !Array.isArray(v.entries) ||
    v.entries.length > 100 ||
    typeof v.recordingEnabled !== 'boolean'
  )
    throw new Error('Invalid history response.');
  const ids = new Set<string>();
  const entries = v.entries.map((value) => {
    const entry = object(value);
    shape(entry, ['entryId', 'video', 'lastPlayedAtMs']);
    if (
      typeof entry.entryId !== 'string' ||
      !/^[a-f0-9]{32}$/.test(entry.entryId) ||
      ids.has(entry.entryId) ||
      typeof entry.lastPlayedAtMs !== 'number' ||
      !Number.isSafeInteger(entry.lastPlayedAtMs) ||
      entry.lastPlayedAtMs < 0
    )
      throw new Error('Invalid history response.');
    ids.add(entry.entryId);
    return {
      entryId: entry.entryId,
      video: decodeHistoryVideo(entry.video),
      lastPlayedAtMs: entry.lastPlayedAtMs,
    };
  });
  return { entries, recordingEnabled: v.recordingEnabled };
}
export function historyVideoURL(
  video: Extract<HistoryVideo, { kind: 'bilibili' }>,
): string {
  return video.episodeId
    ? `https://www.bilibili.com/bangumi/play/ep${video.episodeId}`
    : `https://www.bilibili.com/video/${video.bvid}?p=${video.part}`;
}
