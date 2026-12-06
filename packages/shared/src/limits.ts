/** Limits shared by the API (enforced) and the app (shown to users). */
export const LIMITS = {
  title: 100,
  caption: 2000,
  comment: 500,
  bio: 300,
  name: 50,
  /** Images in one slideshow post. */
  slides: 10,
  /** Posts one user may publish per rolling 24 hours. */
  postsPerDay: 10,
  /** Longest allowed video, in seconds. */
  videoSeconds: 180,
  /** Largest upload after on-device compression. */
  videoBytes: 50 * 1024 * 1024,
  imageBytes: 5 * 1024 * 1024,
  /** Posts returned per feed page. */
  pageSize: 10,
} as const;

export const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;
