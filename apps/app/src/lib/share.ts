import type { Post } from '@hacktok/shared';
import { Platform, Share } from 'react-native';
import { WEB_URL } from './config';
import { countShare } from './queries';

/** Opens the system share sheet (or copies the link on desktop browsers). Returns what happened. */
export async function sharePost(post: Post): Promise<'shared' | 'copied' | 'cancelled'> {
  const url = `${WEB_URL}/post/${post.id}`;
  let result: 'shared' | 'copied' | 'cancelled' = 'cancelled';
  if (Platform.OS === 'web') {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: post.title, url });
        result = 'shared';
      } catch {
        return 'cancelled';
      }
    } else {
      await navigator.clipboard.writeText(url);
      result = 'copied';
    }
  } else {
    const r = await Share.share({ message: `${post.title} on HackTok: ${url}`, url });
    result = r.action === Share.sharedAction ? 'shared' : 'cancelled';
  }
  if (result !== 'cancelled') countShare(post.id).catch(() => {});
  return result;
}
