// AGE TV pages, the player and each source's CDNs have independent trust boundaries.
// The page can choose identifiers only. URLs and signed parameters stay here.
export function createAgeTV(
  { site, player, cdns },
  request,
  displayText,
  chunk,
  resolutionTimeout,
  readTimeout,
) {
  const segmentLimit = 16 * 1024 * 1024;

  function checkURL(raw, kind, sourceKey, base) {
    if (typeof raw !== 'string' || raw.length > 4096 || /[\s\\#]/.test(raw))
      throw Error('destination-denied');
    const url = new URL(raw, base);
    if (url.username || url.password || url.protocol !== 'https:')
      throw Error('destination-denied');
    if (kind === 'detail' || kind === 'play') {
      const path =
        kind === 'detail'
          ? /^\/detail\/[1-9]\d{0,14}$/
          : /^\/play\/[1-9]\d{0,14}\/[1-9]\d{0,4}\/[1-9]\d{0,4}$/;
      if (url.origin !== site || url.search || !path.test(url.pathname))
        throw Error('destination-denied');
    } else if (kind === 'player') {
      if (
        url.origin !== player ||
        url.pathname !== '/' ||
        url.searchParams.size !== 1 ||
        !url.searchParams.get('url')
      )
        throw Error('destination-denied');
    } else {
      // A master and its child can use different filenames. Allow up to
      // five source directories plus two variant directories.
      const safePath =
        kind === 'manifest'
          ? /^\/(?:[\w-]+\/){2,7}[\w-][\w.-]*\.m3u8$/
          : /^\/(?:[\w-]+\/){2,7}[\w.-]+\.ts$/;
      if (
        (kind !== 'manifest' && kind !== 'segment') ||
        !Object.hasOwn(cdns, sourceKey) ||
        !cdns[sourceKey].includes(url.origin) ||
        !safePath.test(url.pathname)
      )
        throw Error('destination-denied');
    }
    return url.href;
  }
  function referrer(kind) {
    return (kind === 'manifest' || kind === 'segment' ? player : site) + '/';
  }

  // Extract only the site's selection fields as text. Never insert
  // provider markup into a document, load its subresources or run its scripts.
  function label(value) {
    return displayText(
      value
        .replace(/<[^<>]*>/g, '')
        .trim()
        .replaceAll('&quot;', '"')
        .replaceAll('&#039;', "'")
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&amp;', '&'),
    );
  }
  function parseCatalog(html, seriesId) {
    const title = label(
      (/<title>([^<>]{1,1024})<\/title>/.exec(html)?.[1] ?? '').replace(
        /\s*-\s*AGE动漫\s*$/,
        '',
      ),
    );
    const sources = [],
      names = new Map();
    for (const match of html.matchAll(
      /<button\b[^<>]{0,512}\sdata-bs-target="#playlist-source-([a-z][a-z0-9_-]{0,31})"[^<>]{0,512}>([\s\S]{0,512}?)<\/button>/g,
    )) {
      names.set(match[1], label(match[2]));
      if (names.size > 32) throw Error('response-too-large');
    }
    for (const section of html.matchAll(
      /<div\b[^<>]{0,512}\sid="playlist-source-([a-z][a-z0-9_-]{0,31})"[^<>]{0,512}>/g,
    )) {
      const sourceKey = section[1];
      if (sources.length === 32) throw Error('response-too-large');
      const end = html.indexOf('</div>', section.index);
      if (end < 0) throw Error('unavailable');
      const pane = html.slice(section.index, end);
      const episodes = [],
        seen = new Set();
      let ordinal;
      for (const anchor of pane.matchAll(
        /<a\b[^<>]{0,512}\shref="\/play\/([1-9]\d{0,14})\/([1-9]\d{0,4})\/([1-9]\d{0,4})"[^<>]{0,512}>([^<>]{1,1024})<\/a>/g,
      )) {
        const number = Number(anchor[2]),
          episode = Number(anchor[3]);
        ordinal ??= number;
        if (
          seriesId !== anchor[1] ||
          number !== ordinal ||
          number > 10000 ||
          episode > 10000 ||
          seen.has(episode)
        )
          throw Error('media-changed');
        seen.add(episode);
        if (episodes.length === 500) throw Error('response-too-large');
        episodes.push({ episode, title: label(anchor[4]) || String(episode) });
      }
      if (
        !episodes.length ||
        sources.some(
          (item) => item.source === ordinal || item.sourceKey === sourceKey,
        )
      )
        throw Error('unavailable');
      sources.push({
        source: ordinal,
        sourceKey,
        name: names.get(sourceKey) || sourceKey,
        supported: Object.hasOwn(cdns, sourceKey),
        episodes,
      });
    }
    if (!title || !sources.length) throw Error('unavailable');
    return { title, sources };
  }
  function checkSeries(seriesId) {
    if (typeof seriesId !== 'string' || !/^[1-9][0-9]{0,14}$/.test(seriesId))
      throw Error('invalid-request');
  }
  async function catalog(
    seriesId,
    deadline = performance.now() + resolutionTimeout,
    cancellations,
  ) {
    checkSeries(seriesId);
    const html = await request(site + '/detail/' + seriesId, {
      age: 'detail',
      deadline,
      cancellations,
      limit: 4 * 1024 * 1024,
    });
    return parseCatalog(html, seriesId);
  }
  function playerURL(page, expected, sourceKey) {
    const canonical = /<link\s+rel="canonical"\s+href="([^"]{1,256})"/.exec(
      page,
    )?.[1];
    const active =
      /<button\s+class="[^"]{0,100}\bactive\b[^"]{0,100}"[^<>]{0,512}\sdata-bs-target="#playlist-source-([a-z][a-z0-9_-]{0,31})"/.exec(
        page,
      )?.[1];
    if (canonical !== expected || active !== sourceKey)
      throw Error('media-changed');
    const frame = /<iframe\s+id="iframeForVideo"\s+src="([^"]{1,4096})"/.exec(
      page,
    )?.[1];
    if (!frame) throw Error('unsupported-stream');
    return checkURL(frame.replaceAll('&amp;', '&'), 'player');
  }

  // Rebuild a clear, complete MPEG-TS VOD playlist. Do not forward unknown
  // tags, comments, provider titles, encryption directives or resource URLs.
  async function playlist(url, options, nested = false) {
    const body = await request(url, { ...options, age: 'manifest' });
    const lines = body
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(
        (line) => line && (!line.startsWith('#') || line.startsWith('#EXT')),
      );
    if (lines.shift() !== '#EXTM3U') throw Error('unsupported-stream');
    if (
      lines.some(
        (line) =>
          /^#EXT-X-(?:SESSION-)?KEY:/.test(line) &&
          line !== '#EXT-X-KEY:METHOD=NONE',
      )
    )
      throw Error('encrypted-stream');
    if (lines.some((line) => line.startsWith('#EXT-X-STREAM-INF:'))) {
      if (/^#EXT-X-VERSION:\d+$/.test(lines[0])) lines.shift();
      if (
        nested ||
        lines.length !== 2 ||
        !lines[0].startsWith('#EXT-X-STREAM-INF:') ||
        lines[1].startsWith('#')
      )
        throw Error('unsupported-stream');
      const child = checkURL(lines[1], 'manifest', options.sourceKey, url);
      return playlist(child, options, true);
    }
    if (lines.pop() !== '#EXT-X-ENDLIST') throw Error('unsupported-stream');
    const segments = [],
      entries = [];
    let seconds = 0,
      target,
      duration,
      discontinuity = false;
    for (const line of lines) {
      if (line === '#EXT-X-KEY:METHOD=NONE' && duration === undefined) continue;
      if (duration !== undefined) {
        if (line.startsWith('#') || segments.length >= 5000)
          throw Error('unsupported-stream');
        const location = checkURL(line, 'segment', options.sourceKey, url);
        entries.push('#EXTINF:' + duration + ',', segments.length + '.ts');
        segments.push(location);
        seconds += duration;
        duration = undefined;
        discontinuity = false;
      } else if (line === '#EXT-X-DISCONTINUITY' && !discontinuity) {
        entries.push(line);
        discontinuity = true;
      } else if (/^#EXTINF:\d{1,3}(?:\.\d{1,6})?,/.test(line)) {
        duration = Number(line.slice(8, line.indexOf(',')));
        if (duration < 0.001 || duration > 600)
          throw Error('unsupported-stream');
      } else if (
        !segments.length &&
        !target &&
        /^#EXT-X-TARGETDURATION:[1-9]\d{0,2}$/.test(line)
      ) {
        target = Number(line.split(':')[1]);
      } else if (
        segments.length ||
        !/^#EXT-X-(?:VERSION:\d+|MEDIA-SEQUENCE:\d+|PLAYLIST-TYPE:VOD|INDEPENDENT-SEGMENTS)$/.test(
          line,
        )
      ) {
        throw Error('unsupported-stream');
      }
    }
    const durationMs = Math.round(seconds * 1000);
    if (
      !target ||
      !segments.length ||
      duration !== undefined ||
      discontinuity ||
      durationMs > 604800000
    )
      throw Error('unsupported-stream');
    const manifest = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-TARGETDURATION:' + target,
      '#EXT-X-MEDIA-SEQUENCE:0',
      ...entries,
      '#EXT-X-ENDLIST',
    ].join('\n');
    return { manifest, durationMs, segments };
  }
  function checkSelection({ seriesId, sourceKey, episode }) {
    checkSeries(seriesId);
    if (
      typeof sourceKey !== 'string' ||
      !/^[a-z][a-z0-9_-]{0,31}$/.test(sourceKey) ||
      !Number.isSafeInteger(episode) ||
      episode < 1 ||
      episode > 10000
    )
      throw Error('invalid-request');
    if (!Object.hasOwn(cdns, sourceKey)) throw Error('unsupported-stream');
  }
  async function resolve(
    { seriesId, sourceKey, episode },
    deadline = performance.now() + resolutionTimeout,
    cancellations,
  ) {
    // URL ordinals can move. Re-resolve the stable source key for every open.
    const { sources } = await catalog(seriesId, deadline, cancellations);
    const selected = sources.find((item) => item.sourceKey === sourceKey);
    if (!selected?.episodes.some((item) => item.episode === episode))
      throw Error('part-unavailable');
    const url =
      site + '/play/' + seriesId + '/' + selected.source + '/' + episode;
    const options = { deadline, cancellations, sourceKey };
    const page = await request(url, {
      ...options,
      age: 'play',
      limit: 4 * 1024 * 1024,
    });
    const frame = await request(playerURL(page, url, sourceKey), {
      ...options,
      age: 'player',
    });
    const location = /\bvar\s+Vurl\s*=\s*'([^']{1,4096})'\s*;/.exec(frame)?.[1];
    if (!location) throw Error('unsupported-stream');
    const media = await playlist(
      checkURL(location, 'manifest', sourceKey),
      options,
    );
    return { seriesId, sourceKey, episode, ...media };
  }

  // Keep at most two in-flight or partially transferred segments. A seek
  // invalidates both the downloads and any expiry refresh they have started.
  function reader(media, network) {
    const transfers = new Map();
    let cancellations = new Set();
    function seek() {
      cancellations.cancelled = true;
      for (const cancel of [...cancellations]) cancel();
      cancellations = new Set();
      transfers.clear();
    }
    async function download(segment, group) {
      const deadline = performance.now() + readTimeout;
      const get = () =>
        request(media.segments[segment], {
          age: 'segment',
          sourceKey: media.sourceKey,
          binary: true,
          limit: segmentLimit,
          network,
          deadline,
          cancellations: group,
        });
      let buffer;
      try {
        buffer = await get();
      } catch (error) {
        if (error.message !== 'access-expired') throw error;
        const fresh = await resolve(media, deadline, group);
        if (group.cancelled) throw Error('cancelled');
        if (
          fresh.manifest !== media.manifest ||
          fresh.segments.some((url, index) => {
            const before = new URL(media.segments[index]);
            const after = new URL(url);
            return (
              before.origin !== after.origin ||
              before.pathname !== after.pathname
            );
          })
        )
          throw Error('media-changed');
        media.segments = fresh.segments;
        buffer = await get();
      }
      // CDNs can return a 200 error page. Only deliver complete TS packets.
      const data = new Uint8Array(buffer);
      if (!data.length || data.length % 188) throw Error('unsupported-stream');
      for (let i = 0; i < data.length; i += 188)
        if (data[i] !== 0x47) throw Error('unsupported-stream');
      return data;
    }
    function checkRange(segment, offset) {
      if (
        !Number.isSafeInteger(segment) ||
        segment < 0 ||
        segment >= media.segments.length ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset >= segmentLimit ||
        offset % chunk
      )
        throw Error('invalid-range');
    }
    async function read(segment, offset) {
      let transfer = transfers.get(segment);
      if (!transfer) {
        if (offset) throw Error('invalid-range');
        if (transfers.size >= 2) throw Error('busy');
        transfer = download(segment, cancellations);
        transfers.set(segment, transfer);
      }
      let data;
      try {
        data = await transfer;
      } catch (error) {
        if (transfers.get(segment) === transfer) transfers.delete(segment);
        throw error;
      }
      if (transfers.get(segment) !== transfer) throw Error('cancelled');
      if (offset + chunk >= data.length) transfers.delete(segment);
      if (offset >= data.length) throw Error('invalid-range');
      let bytes = '';
      for (const byte of data.subarray(offset, offset + chunk))
        bytes += String.fromCharCode(byte);
      return { data: btoa(bytes), total: data.length };
    }
    return { seek, checkRange, read };
  }
  return { checkURL, referrer, catalog, checkSelection, resolve, reader };
}
