export const ageSites: {
  readonly site: string;
  readonly inputHosts: readonly string[];
};

/** Unknown host returns undefined. A recognized host with an invalid path returns null. */
export function parseAgeURL(
  raw: string,
):
  | { kind: 'age'; seriesId: string; source?: number; episode?: number }
  | null
  | undefined;
