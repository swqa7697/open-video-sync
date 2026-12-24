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
  // Episodes can use different CDNs. Only grant the selected source its own
  // reviewed HTTPS origins, even when several sources share a player.
  cdns: {
    lzm3u8: ['https://v.lzcdn31.com', 'https://v.lzv40.com'],
    ffm3u8: ['https://vip.ffzy-plays.com', 'https://setup.ffzy-ting.com'],
    bfzym3u8: ['https://v.fengbao14.com', 'https://v.fengbao15.com'],
    wjm3u8: [
      'https://v5.ppqrrs.com',
      'https://v6.ppqrrs.com',
      'https://v7.ppqrrs.com',
      'https://v12.ppqrrs.com',
    ],
    hnm3u8: ['https://hn.bfvvs.com'],
  },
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
