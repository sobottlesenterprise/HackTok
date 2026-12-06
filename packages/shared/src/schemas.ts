import { z } from 'zod';
import { LIMITS, USERNAME_PATTERN } from './limits';
import { PROGRAM_SLUGS } from './programs';

/** Trims, then treats an empty string as "not given". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((s) => s || undefined);

const httpUrl = z
  .url({ protocol: /^https?$/, message: 'Must be an http(s) link' })
  .max(500)
  .optional()
  .or(z.literal('').transform(() => undefined));

// ---------- requests ----------

export const FeedQuery = z.object({
  sort: z.enum(['hot', 'new']).default('hot'),
  program: z.enum(PROGRAM_SLUGS).optional(),
  user: z.string().regex(USERNAME_PATTERN).optional(),
  cursor: z.string().max(100).optional(),
});
export type FeedQuery = z.infer<typeof FeedQuery>;

export const NewComment = z.object({
  body: z.string().trim().min(1, 'Comment is empty').max(LIMITS.comment),
});
export type NewComment = z.infer<typeof NewComment>;

export const UpdateProfile = z.object({
  name: z.string().trim().min(1).max(LIMITS.name).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(USERNAME_PATTERN, 'Use 3-24 letters, numbers or underscores')
    .optional(),
  bio: z.string().trim().max(LIMITS.bio).optional(),
});
export type UpdateProfile = z.infer<typeof UpdateProfile>;

/** Post details the author fills in. Media comes separately (Phase 2: uploads). */
export const PostDetails = z.object({
  title: z.string().trim().min(1, 'Title is required').max(LIMITS.title),
  caption: optionalText(LIMITS.caption),
  program: z.enum(PROGRAM_SLUGS).optional(),
  demoUrl: httpUrl,
  repoUrl: httpUrl,
});
export type PostDetails = z.infer<typeof PostDetails>;

// ---------- responses ----------

export type PublicUser = {
  id: string;
  username: string;
  name: string;
  image: string | null;
  bio: string;
  verified: boolean;
};

export type Me = PublicUser & {
  email: string;
  slackId: string | null;
};

export type Post = {
  id: string;
  kind: 'video' | 'slideshow';
  title: string;
  caption: string;
  program: string | null;
  /** Who made the project, when it differs from the account that posted it. */
  credit: string | null;
  demoUrl: string | null;
  repoUrl: string | null;
  videoUrl: string | null;
  thumbUrl: string | null;
  slides: string[];
  likeCount: number;
  commentCount: number;
  shareCount: number;
  likedByMe: boolean;
  mine: boolean;
  createdAt: string;
  author: PublicUser;
};

export type Comment = {
  id: string;
  body: string;
  createdAt: string;
  mine: boolean;
  author: PublicUser;
};

export type FeedPage = {
  posts: Post[];
  nextCursor: string | null;
};

export type ApiError = { error: string };
