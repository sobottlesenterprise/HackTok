/** Limits shared by the API (enforced) and the app (shown to users). */
export const LIMITS = {
  title: 100,
  caption: 2000,
  comment: 500,
  bio: 300,
  /** Links on a profile. */
  profileLinks: 3,
  projectDescription: 1000,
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
  /** Reports from different people that hide a post until a moderator looks at it. */
  reportsToHide: 3,
  reportReason: 300,
  /** Unpublished posts (abandoned uploads) are deleted after this many hours. */
  pendingHours: 24,
} as const;

/** File types accepted for upload, and the extension each is stored under. */
export const VIDEO_TYPES = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
} as const;

export const IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

export type VideoType = keyof typeof VIDEO_TYPES;
export type ImageType = keyof typeof IMAGE_TYPES;

export const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;
