import { z } from 'zod';
import {
  IMAGE_TYPES,
  type ImageType,
  LIMITS,
  USERNAME_PATTERN,
  VIDEO_TYPES,
  type VideoType,
} from './limits';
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
  /** following = people I follow; saved = posts I saved (both need sign-in). */
  sort: z.enum(['hot', 'new', 'following', 'saved']).default('hot'),
  program: z.enum(PROGRAM_SLUGS).optional(),
  user: z.string().regex(USERNAME_PATTERN).optional(),
  project: z.string().min(1).max(40).optional(),
  cursor: z.string().max(100).optional(),
  /** Stable shuffle seed for one hot-feed session. */
  seed: z.coerce.number().int().min(0).max(0xffffffff).optional(),
});
export type FeedQuery = z.infer<typeof FeedQuery>;

export const NewComment = z.object({
  body: z.string().trim().min(1, 'Comment is empty').max(LIMITS.comment),
  parentId: z.string().min(1).max(100).optional(),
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
  links: z
    .array(z.url({ protocol: /^https?$/, message: 'Links must start with http(s)://' }).max(500))
    .max(LIMITS.profileLinks, `Up to ${LIMITS.profileLinks} links`)
    .optional(),
  /** Hide the Slack button on my profile. */
  hideSlack: z.boolean().optional(),
});
export type UpdateProfile = z.infer<typeof UpdateProfile>;

/** Post details the author fills in. */
export const PostDetails = z.object({
  title: z.string().trim().min(1, 'Title is required').max(LIMITS.title),
  caption: optionalText(LIMITS.caption),
  program: z.enum(PROGRAM_SLUGS).optional(),
  /** Who made the project, if not the poster. */
  credit: optionalText(LIMITS.name + 20),
  demoUrl: httpUrl,
  repoUrl: httpUrl,
  /** Optional: one of the poster's projects. */
  projectId: z.string().min(1).max(40).optional(),
});
export type PostDetails = z.infer<typeof PostDetails>;

const videoFile = z.object({
  type: z.enum(Object.keys(VIDEO_TYPES) as [VideoType, ...VideoType[]], {
    message: 'Use an MP4, MOV or WebM video',
  }),
  size: z.number().int().positive().max(LIMITS.videoBytes, 'Video is larger than 50 MB'),
});

const imageFile = z.object({
  type: z.enum(Object.keys(IMAGE_TYPES) as [ImageType, ...ImageType[]], {
    message: 'Use a JPEG, PNG or WebP image',
  }),
  size: z.number().int().positive().max(LIMITS.imageBytes, 'Image is larger than 5 MB'),
});

/**
 * Starts a post. The API answers with an upload URL for each file; the post goes into
 * the feed when every file is uploaded and the app calls /publish.
 */
export const NewPost = z.discriminatedUnion('kind', [
  PostDetails.extend({
    kind: z.literal('video'),
    video: videoFile,
    thumb: imageFile.optional(),
  }),
  PostDetails.extend({
    kind: z.literal('slideshow'),
    slides: z
      .array(imageFile)
      .min(1, 'Add at least one image')
      .max(LIMITS.slides, `Up to ${LIMITS.slides} images`),
  }),
]);
export type NewPost = z.infer<typeof NewPost>;

/** Creates or (PATCH) replaces a project's details. */
export const ProjectDetails = z.object({
  title: z.string().trim().min(1, 'Title is required').max(LIMITS.title),
  description: optionalText(LIMITS.projectDescription),
  program: z.enum(PROGRAM_SLUGS).optional(),
  demoUrl: httpUrl,
  repoUrl: httpUrl,
  /** The project's name in the owner's Hackatime, to show hours spent. */
  hackatimeProject: optionalText(100),
});
export type ProjectDetails = z.infer<typeof ProjectDetails>;

export const NewReport = z.object({
  reason: z.string().trim().min(1, 'Say what is wrong').max(LIMITS.reportReason),
});
export type NewReport = z.infer<typeof NewReport>;

export const ModerationAction = z.object({
  status: z.enum(['live', 'hidden']),
});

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
  isAdmin: boolean;
  links: string[];
  hideSlack: boolean;
};

export type Profile = {
  user: PublicUser;
  postCount: number;
  followerCount: number;
  followingCount: number;
  followedByMe: boolean;
  isMe: boolean;
  links: string[];
  /** Opens the person in the Hack Club Slack; null when unknown or they hid it. */
  slackUrl: string | null;
};

export type HackatimeStatus = 'ok' | 'private' | 'missing' | 'error';

export type Project = {
  id: string;
  title: string;
  description: string;
  program: string | null;
  demoUrl: string | null;
  repoUrl: string | null;
  /** Hours from the owner's Hackatime, when they linked a Hackatime project. */
  hackatime: {
    project: string;
    seconds: number | null;
    status: HackatimeStatus | null;
  } | null;
  postCount: number;
  mine: boolean;
  createdAt: string;
  owner: PublicUser;
};

/** Project names in my Hackatime, to pick from. */
export type HackatimeProjects = {
  status: HackatimeStatus | 'unlinked';
  projects: string[];
};

/** One file the app must upload: PUT the bytes to `url` with this content type. */
export type UploadSlot = {
  slot: string;
  url: string;
  type: string;
  size: number;
};

export type CreatedPost = {
  id: string;
  uploads: UploadSlot[];
};

export type ReportedPost = {
  post: Post;
  status: 'pending' | 'live' | 'hidden';
  reportCount: number;
  reasons: string[];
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
  savedByMe: boolean;
  /** Whether I follow the author (false when signed out or it is me). */
  followingAuthor: boolean;
  mine: boolean;
  project: { id: string; title: string } | null;
  /** Only "live" posts are in the feed; authors and admins also see their others. */
  status: 'pending' | 'live' | 'hidden';
  createdAt: string;
  author: PublicUser;
};

export type Comment = {
  id: string;
  parentId: string | null;
  body: string;
  createdAt: string;
  mine: boolean;
  author: PublicUser;
  replies: Comment[];
};

export type PostLikes = { users: PublicUser[]; total: number };

export type FeedPage = {
  posts: Post[];
  nextCursor: string | null;
};

export type ApiError = { error: string };
