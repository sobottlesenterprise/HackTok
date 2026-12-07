import type {
  Comment,
  FeedPage,
  HackatimeProjects,
  Me,
  Post,
  PostLikes,
  Profile,
  Project,
  ProjectDetails,
  ReportedPost,
  UpdateProfile,
} from '@hacktok/shared';
import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api } from './api';

export type FeedSort = 'hot' | 'new' | 'following' | 'saved';
export type FeedFilter = { program?: string; user?: string; project?: string };

export const keys = {
  me: ['me'] as const,
  feed: (sort: FeedSort, filter: FeedFilter = {}, seed?: number) =>
    ['feed', sort, filter, seed] as const,
  project: (id: string) => ['project', id] as const,
  userProjects: (username: string) => ['user', username, 'projects'] as const,
  hackatime: ['me', 'hackatime'] as const,
  post: (id: string) => ['post', id] as const,
  comments: (id: string) => ['comments', id] as const,
  likes: (id: string) => ['likes', id] as const,
  user: (username: string) => ['user', username] as const,
  reports: ['admin', 'reports'] as const,
};

/** The signed-in user, or null when signed out. */
export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        return (await api<{ user: Me }>('/api/me')).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
}

export function useFeed(sort: FeedSort, filter: FeedFilter = {}, enabled = true, seed?: number) {
  return useInfiniteQuery({
    enabled,
    queryKey: keys.feed(sort, filter, seed),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const q = new URLSearchParams({ sort });
      if (filter.program) q.set('program', filter.program);
      if (filter.user) q.set('user', filter.user);
      if (filter.project) q.set('project', filter.project);
      if (sort === 'hot' && seed !== undefined) q.set('seed', String(seed));
      if (pageParam) q.set('cursor', pageParam);
      return api<FeedPage>(`/api/posts?${q}`);
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function usePost(id: string) {
  return useQuery({
    queryKey: keys.post(id),
    queryFn: async () => (await api<{ post: Post }>(`/api/posts/${id}`)).post,
  });
}

export function useProfile(username: string) {
  return useQuery({
    queryKey: keys.user(username),
    queryFn: () => api<Profile>(`/api/users/${username}`),
  });
}

/** Applies a change to every cached copy of a post (feeds, single post). */
export function patchPost(qc: QueryClient, postId: string, change: (p: Post) => Partial<Post>) {
  const apply = (p: Post) => (p.id === postId ? { ...p, ...change(p) } : p);
  qc.setQueriesData<InfiniteData<FeedPage>>({ queryKey: ['feed'] }, (data) =>
    data
      ? { ...data, pages: data.pages.map((pg) => ({ ...pg, posts: pg.posts.map(apply) })) }
      : data,
  );
  qc.setQueryData<Post>(keys.post(postId), (p) => (p ? apply(p) : p));
}

/** Marks every cached post by this author as followed or not. */
function patchAuthor(qc: QueryClient, authorId: string, following: boolean) {
  qc.setQueriesData<InfiniteData<FeedPage>>({ queryKey: ['feed'] }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((pg) => ({
            ...pg,
            posts: pg.posts.map((p) =>
              p.author.id === authorId ? { ...p, followingAuthor: following } : p,
            ),
          })),
        }
      : data,
  );
}

export function useFollow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ username, follow }: { username: string; userId: string; follow: boolean }) =>
      api<{ followedByMe: boolean; followerCount: number }>(`/api/users/${username}/follow`, {
        method: follow ? 'POST' : 'DELETE',
      }),
    onMutate: ({ userId, follow }) => patchAuthor(qc, userId, follow),
    onError: (_e, { userId, follow }) => patchAuthor(qc, userId, !follow),
    onSuccess: (r, { username }) => {
      qc.setQueryData<Profile>(keys.user(username), (p) =>
        p ? { ...p, followedByMe: r.followedByMe, followerCount: r.followerCount } : p,
      );
      qc.invalidateQueries({ queryKey: keys.feed('following') });
    },
  });
}

export function setSave(postId: string, saved: boolean) {
  return api<{ savedByMe: boolean }>(`/api/posts/${postId}/save`, {
    method: saved ? 'POST' : 'DELETE',
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (changes: UpdateProfile) =>
      api<{ user: Me }>('/api/me', { method: 'PATCH', json: changes }),
    onSuccess: ({ user }) => {
      qc.setQueryData(keys.me, user);
      qc.invalidateQueries({ queryKey: ['user'] });
    },
  });
}

// ---------- projects ----------

export function useProject(id: string) {
  return useQuery({
    enabled: Boolean(id),
    queryKey: keys.project(id),
    queryFn: async () => (await api<{ project: Project }>(`/api/projects/${id}`)).project,
  });
}

export function useUserProjects(username: string | undefined) {
  return useQuery({
    queryKey: keys.userProjects(username ?? ''),
    queryFn: async () =>
      (await api<{ projects: Project[] }>(`/api/users/${username}/projects`)).projects,
    enabled: Boolean(username),
  });
}

export function useHackatimeProjects(enabled: boolean) {
  return useQuery({
    queryKey: keys.hackatime,
    queryFn: () => api<HackatimeProjects>('/api/me/hackatime/projects'),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useSaveProject(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (details: ProjectDetails) =>
      api<{ project: Project }>(id ? `/api/projects/${id}` : '/api/projects', {
        method: id ? 'PATCH' : 'POST',
        json: details,
      }),
    onSuccess: ({ project }) => {
      qc.setQueryData(keys.project(project.id), project);
      qc.invalidateQueries({ queryKey: ['user'] });
    },
  });
}

export function useDeleteProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/projects/${id}`, { method: 'DELETE' }),
    onSuccess: (_r, id) => {
      qc.removeQueries({ queryKey: keys.project(id) });
      qc.invalidateQueries({ queryKey: ['user'] });
      qc.invalidateQueries({ queryKey: ['feed'] });
    },
  });
}

export function useComments(postId: string) {
  return useQuery({
    queryKey: keys.comments(postId),
    queryFn: async () =>
      (await api<{ comments: Comment[] }>(`/api/posts/${postId}/comments`)).comments,
  });
}

export function useAddComment(postId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, parentId }: { body: string; parentId?: string }) =>
      api<{ comment: Comment }>(`/api/posts/${postId}/comments`, {
        method: 'POST',
        json: { body, parentId },
      }),
    onSuccess: ({ comment }) => {
      qc.setQueryData<Comment[]>(keys.comments(postId), (old) => {
        const comments = old ?? [];
        if (!comment.parentId) return [...comments, comment];
        return comments.map((entry) =>
          entry.id === comment.parentId
            ? { ...entry, replies: [...entry.replies, comment] }
            : entry,
        );
      });
      qc.invalidateQueries({ queryKey: ['feed'] });
    },
  });
}

export function useDeleteComment(postId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string) => api(`/api/comments/${commentId}`, { method: 'DELETE' }),
    onSuccess: (_r, commentId) => {
      qc.setQueryData<Comment[]>(keys.comments(postId), (old) =>
        (old ?? [])
          .filter((c) => c.id !== commentId)
          .map((c) => ({ ...c, replies: c.replies.filter((reply) => reply.id !== commentId) })),
      );
    },
  });
}

export function setLike(postId: string, liked: boolean) {
  return api<{ likeCount: number; likedByMe: boolean }>(`/api/posts/${postId}/like`, {
    method: liked ? 'POST' : 'DELETE',
  });
}

export function usePostLikes(postId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.likes(postId),
    queryFn: () => api<PostLikes>(`/api/posts/${postId}/likes`),
    enabled,
  });
}

export function countShare(postId: string) {
  return api<{ shareCount: number }>(`/api/posts/${postId}/share`, { method: 'POST' });
}

export function reportPost(postId: string, reason: string) {
  return api<{ reported: true }>(`/api/posts/${postId}/report`, {
    method: 'POST',
    json: { reason },
  });
}

export function useDeletePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => api(`/api/posts/${postId}`, { method: 'DELETE' }),
    onSuccess: (_r, postId) => {
      qc.removeQueries({ queryKey: keys.post(postId) });
      qc.invalidateQueries({ queryKey: ['feed'] });
      qc.invalidateQueries({ queryKey: ['user'] });
    },
  });
}

// ---------- moderation ----------

export function useReports(enabled: boolean) {
  return useQuery({
    queryKey: keys.reports,
    queryFn: async () => (await api<{ reports: ReportedPost[] }>('/api/admin/reports')).reports,
    enabled,
  });
}

export function useSetPostStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, status }: { postId: string; status: 'live' | 'hidden' }) =>
      api(`/api/admin/posts/${postId}/status`, { method: 'POST', json: { status } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.reports });
      qc.invalidateQueries({ queryKey: ['feed'] });
    },
  });
}
