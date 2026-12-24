import { expect, test } from 'vite-plus/test';

import { parseOnline, selectionInput } from './online';

test('AGE aliases retain only the pasted episode identity without following redirects', () => {
  for (const host of [
    'age.tv',
    'www.age.tv',
    'agefans.com',
    'agedm.com',
    'www.agedm.com',
    'www.agedm.io',
  ]) {
    const selection = parseOnline(
      `https://${host}/play/90000001/4/3?token=synthetic#extra`,
      2,
    );
    expect(selection).toEqual({
      kind: 'age',
      seriesId: '90000001',
      source: 4,
      episode: 3,
    });
    expect(selectionInput(selection)).toBe(
      'https://www.agedm.io/play/90000001/4/3',
    );
  }
  expect(parseOnline('http://age.tv/detail/90000001/', 1)).toEqual({
    kind: 'age',
    seriesId: '90000001',
  });
  for (const input of [
    'https://age.tv.example.invalid/detail/90000001',
    'https://user:synthetic@agefans.com/detail/90000001',
    'https://agedm.com:8443/detail/90000001',
    'https://www.agedm.io/watch/../detail/90000001',
    'https://age.tv/play/90000001/0/1',
    'https://age.tv/play/90000001/1/10001',
    'https://age.tv/play/90000001/1/2/index.m3u8',
  ])
    expect(() => parseOnline(input, 1)).toThrow();
});
