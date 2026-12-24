import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

import { readVersions } from '../../../scripts/versions.mjs';
import { agePlayback } from '../age-sites.js';

const root = new URL('../', import.meta.url);
const version = readVersions().helper;
const code = await readFile(new URL('helper.user.js', root), 'utf8');
const parser = await readFile(new URL('bridge-json.js', root), 'utf8');
const codecs = await readFile(new URL('media-codecs.js', root), 'utf8');
const delivery = await readFile(new URL('media-delivery.js', root), 'utf8');
const ageTV = await readFile(new URL('age-tv.js', root), 'utf8');
const sites = await readFile(new URL('age-sites.js', root), 'utf8');
const launcher = await readFile(new URL('launcher.js', root), 'utf8');
// Parsing a legacy link must never expand userscript permissions.
const { site, player, cdns } = agePlayback;
const matches = ['detail', 'play'].map((path) => `// @match ${site}/${path}/*`);
const origins = new Set([site, player, ...Object.values(cdns).flat()]);
const connections = [...origins].map((origin) => {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.origin !== origin)
    throw Error('Expected an HTTPS origin for AGE TV');
  return `// @connect ${url.hostname}`;
});
const source = code
  .replaceAll('{{HELPER_VERSION}}', version)
  .replace('// OVS_AGE_MATCH', matches.join('\n'))
  .replace('// OVS_AGE_CONNECT', connections.join('\n'))
  .replace('/* OVS_AGE_SITES */', () => sites.replace(/^export /gm, ''))
  .replace('/* OVS_LAUNCHER */', launcher.replace(/^export /m, ''))
  .replace('/* OVS_AGE_TV */', () => ageTV.replace(/^export /m, ''))
  .replace('/* OVS_BRIDGE_JSON */', parser.replace(/^export /, ''))
  .replace('/* OVS_MEDIA_CODECS */', codecs.replace(/^export /m, ''))
  .replace('/* OVS_MEDIA_DELIVERY */', delivery.replace(/^export /m, ''));
// Development checkouts can change the helper without changing its release version.
const build = createHash('sha256').update(source).digest('hex');
const release = { version, protocol: 1, build };
const body = source.replaceAll('{{HELPER_BUILD}}', build);
await mkdir(new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/helper.user.js', root), body);
await writeFile(
  new URL('dist/release.json', root),
  `${JSON.stringify(release)}\n`,
);
