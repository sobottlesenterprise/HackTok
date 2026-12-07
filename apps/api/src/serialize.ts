import type { PostRow, ProjectRow, User } from '@hacktok/db';
import type { Comment, HackatimeStatus, Me, Post, Project, PublicUser } from '@hacktok/shared';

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

export function me(
  u: UserFields & Pick<User, 'email' | 'slackId' | 'role' | 'links' | 'hideSlack'>,
): Me {
  return {
    ...publicUser(u),
    email: u.email,
    slackId: u.slackId ?? null,
    isAdmin: u.role === 'admin',
    links: u.links ?? [],
    hideSlack: u.hideSlack,
  };
}

/** The Hack Club Slack profile of a member. */
export const slackUrl = (slackId: string) =>
  `https://hackclub.slack.com/team/${encodeURIComponent(slackId)}`;

/** What the viewer has done to a post, and the project it belongs to. */
export type PostExtras = {
  origin: string;
  viewerId: string | null;
  likedByMe: boolean;
  savedByMe: boolean;
  followingAuthor: boolean;
  project: { id: string; title: string } | null;
};

export function shapePost(p: PostRow, author: UserFields, x: PostExtras): Post {
  return {
    id: p.id,
    kind: p.kind,
    title: p.title,
    caption: p.caption,
    program: p.program,
    credit: p.credit,
    demoUrl: p.demoUrl,
    repoUrl: p.repoUrl,
    videoUrl: mediaUrl(x.origin, p.videoKey),
    thumbUrl: mediaUrl(x.origin, p.thumbKey ?? p.slideKeys[0] ?? null),
    slides: p.slideKeys.map((k) => mediaUrl(x.origin, k) as string),
    likeCount: p.likeCount,
    commentCount: p.commentCount,
    shareCount: p.shareCount,
    likedByMe: x.likedByMe,
    savedByMe: x.savedByMe,
    followingAuthor: x.followingAuthor && x.viewerId !== p.authorId,
    mine: x.viewerId === p.authorId,
    project: x.project,
    status: p.status,
    createdAt: p.createdAt.toISOString(),
    author: publicUser(author),
  };
}

export function shapeProject(
  p: ProjectRow,
  owner: UserFields,
  x: { viewerId: string | null; postCount: number },
): Project {
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    program: p.program,
    demoUrl: p.demoUrl,
    repoUrl: p.repoUrl,
    hackatime: p.hackatimeProject
      ? {
          project: p.hackatimeProject,
          seconds: p.hackatimeSeconds,
          status: (p.hackatimeStatus as HackatimeStatus | null) ?? null,
        }
      : null,
    postCount: x.postCount,
    mine: x.viewerId === p.ownerId,
    createdAt: p.createdAt.toISOString(),
    owner: publicUser(owner),
  };
}

export function shapeComment(
  c: { id: string; parentId: string | null; body: string; createdAt: Date; authorId: string },
  author: UserFields,
  viewerId: string | null,
): Comment {
  return {
    id: c.id,
    parentId: c.parentId,
    body: c.body,
    createdAt: c.createdAt.toISOString(),
    mine: c.authorId === viewerId,
    author: publicUser(author),
    replies: [],
  };
}
