// Input aliases are only for parsing pasted links. They grant no host access.
const site = 'https://www.agedm.io';
export const ageSites = {
  site,
  inputHosts: [
    new URL(site).hostname,
    'age.tv',
    'www.age.tv',
    'agefans.com',
    'agedm.com',
    'www.agedm.com',
  ],
};

export const agePlayback = {
  site,
  player: 'https://m3u8.wuzhoupai.com:8443',
  cdn: 'https://v.lzcdn31.com',
  source: 'lzm3u8',
};

// Parse the raw path to avoid accepting dot segments normalized by URL.
export function parseAgeURL(raw) {
  const match = /^https?:\/\/([^/?#]+)(\/[^?#]*)?(?:[?#].*)?$/i.exec(raw);
  if (!match || !ageSites.inputHosts.includes(match[1].toLowerCase())) return;
  const path = match[2] ?? '';
  const detail = /^\/detail\/([1-9][0-9]{0,14})\/?$/.exec(path);
  if (detail) return { kind: 'age', seriesId: detail[1] };
  const play =
    /^\/play\/([1-9][0-9]{0,14})\/([1-9][0-9]{0,4})\/([1-9][0-9]{0,4})\/?$/.exec(
      path,
    );
  if (!play || Number(play[2]) > 10000 || Number(play[3]) > 10000) return null;
  return {
    kind: 'age',
    seriesId: play[1],
    source: Number(play[2]),
    episode: Number(play[3]),
  };
}
