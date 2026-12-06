import type { Comment, FeedPage, Me, Post, PublicUser, ReportedPost } from '@hacktok/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api } from './api';

export type FeedSort = 'hot' | 'new';

export const keys = {
  me: ['me'] as const,
  feed: (sort: FeedSort, filter: { program?: string; user?: string } = {}) =>
    ['feed', sort, filter] as const,
  post: (id: string) => ['post', id] as const,
  comments: (id: string) => ['comments', id] as const,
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

export function useFeed(sort: FeedSort, filter: { program?: string; user?: string } = {}) {
  return useInfiniteQuery({
    queryKey: keys.feed(sort, filter),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const q = new URLSearchParams({ sort });
      if (filter.program) q.set('program', filter.program);
      if (filter.user) q.set('user', filter.user);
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
    queryFn: () => api<{ user: PublicUser; postCount: number }>(`/api/users/${username}`),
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
    mutationFn: (body: string) =>
      api<{ comment: Comment }>(`/api/posts/${postId}/comments`, {
        method: 'POST',
        json: { body },
      }),
    onSuccess: ({ comment }) => {
      qc.setQueryData<Comment[]>(keys.comments(postId), (old) => [...(old ?? []), comment]);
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
        (old ?? []).filter((c) => c.id !== commentId),
      );
    },
  });
}

export function setLike(postId: string, liked: boolean) {
  return api<{ likeCount: number; likedByMe: boolean }>(`/api/posts/${postId}/like`, {
    method: liked ? 'POST' : 'DELETE',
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
