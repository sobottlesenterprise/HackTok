import { sql } from 'drizzle-orm';
import {
  type AnySQLiteColumn,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

const timestamps = {
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .$onUpdate(() => new Date()),
};

// ---------- Better Auth tables (names and columns follow Better Auth's schema) ----------

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  // HackTok's own fields
  username: text('username').notNull().unique(),
  bio: text('bio').notNull().default(''),
  slackId: text('slack_id'),
  /** From Hack Club Auth, e.g. "verified". Shown as a badge; not required to post. */
  verificationStatus: text('verification_status'),
  role: text('role', { enum: ['user', 'admin'] })
    .notNull()
    .default('user'),
  /** Up to LIMITS.profileLinks links shown on the profile (site, GitHub, ...). */
  links: text('links', { mode: 'json' }).$type<string[]>().notNull().default([]),
  /** Hides the "Slack" button on the profile. */
  hideSlack: integer('hide_slack', { mode: 'boolean' }).notNull().default(false),
  ...timestamps,
});

export const session = sqliteTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    token: text('token').notNull().unique(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (t) => [index('session_user_idx').on(t.userId)],
);

export const account = sqliteTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
    scope: text('scope'),
    password: text('password'),
    ...timestamps,
  },
  (t) => [index('account_user_idx').on(t.userId)],
);

export const verification = sqliteTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    ...timestamps,
  },
  (t) => [index('verification_identifier_idx').on(t.identifier)],
);

// ---------- HackTok ----------

/** A thing someone is building. Posts can optionally be attached to one. */
export const project = sqliteTable(
  'project',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    program: text('program'),
    demoUrl: text('demo_url'),
    repoUrl: text('repo_url'),
    /** Project name in the owner's Hackatime, to show hours spent. */
    hackatimeProject: text('hackatime_project'),
    /** Last hours fetched from Hackatime (cached), or null when unknown. */
    hackatimeSeconds: integer('hackatime_seconds'),
    /** 'ok', 'private' (owner's stats are not public) or 'missing' (no such project). */
    hackatimeStatus: text('hackatime_status'),
    hackatimeCheckedAt: integer('hackatime_checked_at', { mode: 'timestamp_ms' }),
    ...timestamps,
  },
  (t) => [index('project_owner_idx').on(t.ownerId, t.createdAt)],
);

export const post = sqliteTable(
  'post',
  {
    id: text('id').primaryKey(),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['video', 'slideshow'] }).notNull(),
    /** pending = upload in progress, live = in the feed, hidden = removed by a moderator. */
    status: text('status', { enum: ['pending', 'live', 'hidden'] })
      .notNull()
      .default('pending'),
    /** Optional: the project this post is about. */
    projectId: text('project_id').references(() => project.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    caption: text('caption').notNull().default(''),
    program: text('program'),
    credit: text('credit'),
    demoUrl: text('demo_url'),
    repoUrl: text('repo_url'),
    /** R2 object keys. */
    videoKey: text('video_key'),
    thumbKey: text('thumb_key'),
    slideKeys: text('slide_keys', { mode: 'json' }).$type<string[]>().notNull().default([]),
    /** While pending: the files the author said they would upload, by slot. Cleared on publish. */
    uploads: text('uploads', { mode: 'json' }).$type<Record<string, UploadSpec>>(),
    likeCount: integer('like_count').notNull().default(0),
    commentCount: integer('comment_count').notNull().default(0),
    shareCount: integer('share_count').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index('post_feed_idx').on(t.status, t.createdAt),
    index('post_author_idx').on(t.authorId, t.createdAt),
    index('post_program_idx').on(t.program, t.status, t.createdAt),
    index('post_project_idx').on(t.projectId, t.status, t.createdAt),
  ],
);

export const follow = sqliteTable(
  'follow',
  {
    followerId: text('follower_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    followingId: text('following_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.followerId, t.followingId] }),
    index('follow_following_idx').on(t.followingId),
  ],
);

/** Posts a user bookmarked. Private to them. */
export const save = sqliteTable(
  'save',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    postId: text('post_id')
      .notNull()
      .references(() => post.id, { onDelete: 'cascade' }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.postId] }),
    index('save_user_idx').on(t.userId, t.createdAt),
  ],
);

export const like = sqliteTable(
  'like',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    postId: text('post_id')
      .notNull()
      .references(() => post.id, { onDelete: 'cascade' }),
    createdAt: timestamps.createdAt,
  },
  (t) => [primaryKey({ columns: [t.userId, t.postId] }), index('like_post_idx').on(t.postId)],
);

export const comment = sqliteTable(
  'comment',
  {
    id: text('id').primaryKey(),
    postId: text('post_id')
      .notNull()
      .references(() => post.id, { onDelete: 'cascade' }),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    parentId: text('parent_id').references((): AnySQLiteColumn => comment.id, {
      onDelete: 'cascade',
    }),
    body: text('body').notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [index('comment_post_idx').on(t.postId, t.createdAt)],
);

/** One report per person per post. Enough of them hide the post until a moderator decides. */
export const report = sqliteTable(
  'report',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    postId: text('post_id')
      .notNull()
      .references(() => post.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [primaryKey({ columns: [t.userId, t.postId] }), index('report_post_idx').on(t.postId)],
);

export type UploadSpec = { key: string; type: string; size: number };

export type User = typeof user.$inferSelect;
export type PostRow = typeof post.$inferSelect;
export type ProjectRow = typeof project.$inferSelect;
export type CommentRow = typeof comment.$inferSelect;
