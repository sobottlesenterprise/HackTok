import type { PostRow, User } from '@hacktok/db';
import type { Comment, Me, Post, PublicUser } from '@hacktok/shared';

/** URL of an R2 object, served by the /media route of this Worker. */
export function mediaUrl(origin: string, key: string | null): string | null {
  return key ? `${origin}/media/${key.split('/').map(encodeURIComponent).join('/')}` : null;
}

type UserFields = Pick<User, 'id' | 'username' | 'name' | 'image' | 'bio' | 'verificationStatus'>;

export function publicUser(u: UserFields): PublicUser {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    image: u.image ?? null,
    bio: u.bio ?? '',
    verified: u.verificationStatus === 'verified',
  };
}

export function me(u: UserFields & Pick<User, 'email' | 'slackId' | 'role'>): Me {
  return {
    ...publicUser(u),
    email: u.email,
    slackId: u.slackId ?? null,
    isAdmin: u.role === 'admin',
  };
}

export function shapePost(
  p: PostRow,
  author: UserFields,
  opts: { origin: string; likedByMe: boolean; viewerId: string | null },
): Post {
  return {
    id: p.id,
    kind: p.kind,
    title: p.title,
    caption: p.caption,
    program: p.program,
    credit: p.credit,
    demoUrl: p.demoUrl,
    repoUrl: p.repoUrl,
    videoUrl: mediaUrl(opts.origin, p.videoKey),
    thumbUrl: mediaUrl(opts.origin, p.thumbKey ?? p.slideKeys[0] ?? null),
    slides: p.slideKeys.map((k) => mediaUrl(opts.origin, k) as string),
    likeCount: p.likeCount,
    commentCount: p.commentCount,
    shareCount: p.shareCount,
    likedByMe: opts.likedByMe,
    mine: opts.viewerId === p.authorId,
    status: p.status,
    createdAt: p.createdAt.toISOString(),
    author: publicUser(author),
  };
}

export function shapeComment(
  c: { id: string; body: string; createdAt: Date; authorId: string },
  author: UserFields,
  viewerId: string | null,
): Comment {
  return {
    id: c.id,
    body: c.body,
    createdAt: c.createdAt.toISOString(),
    mine: c.authorId === viewerId,
    author: publicUser(author),
  };
}
