/**
 * Hack Club programs a post can be tagged with.
 * Kept in code for now; later this can come from the YSWS database.
 */
export const PROGRAMS = [
  { slug: 'hack-club', name: 'Hack Club', color: '#ec3750' },
  { slug: 'ysws', name: 'YSWS (You Ship, We Ship)', color: '#ff8c37' },
  { slug: 'arcade', name: 'Arcade', color: '#f1c40f' },
  { slug: 'high-seas', name: 'High Seas', color: '#338eda' },
  { slug: 'summer-of-making', name: 'Summer of Making', color: '#33d6a6' },
  { slug: 'shipwrecked', name: 'Shipwrecked', color: '#5bc0de' },
  { slug: 'neighborhood', name: 'Neighborhood', color: '#a633d6' },
  { slug: 'juice', name: 'Juice', color: '#ff6f91' },
  { slug: 'scrapyard', name: 'Scrapyard', color: '#8492a6' },
  { slug: 'counterspell', name: 'Counterspell', color: '#7b2ff7' },
  { slug: 'sprig', name: 'Sprig', color: '#2ecc71' },
  { slug: 'blot', name: 'Blot', color: '#e67e22' },
  { slug: 'onboard', name: 'OnBoard', color: '#16a085' },
  { slug: 'hackpad', name: 'Hackpad', color: '#c0392b' },
  { slug: 'athena', name: 'Athena', color: '#e84393' },
  { slug: 'patch', name: 'Patch', color: '#00b894' },
  { slug: 'expedition', name: 'Expedition', color: '#0984e3' },
  { slug: 'other', name: 'Other', color: '#636e72' },
] as const;

export type ProgramSlug = (typeof PROGRAMS)[number]['slug'];

export const PROGRAM_SLUGS = PROGRAMS.map((p) => p.slug) as [ProgramSlug, ...ProgramSlug[]];

export function programBySlug(slug: string | null | undefined) {
  return PROGRAMS.find((p) => p.slug === slug) ?? null;
}
