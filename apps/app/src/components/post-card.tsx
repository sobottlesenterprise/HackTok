import Ionicons from '@expo/vector-icons/Ionicons';
import { type Post, programBySlug } from '@hacktok/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keys, setLike, useMe } from '@/lib/queries';
import { sharePost } from '@/lib/share';
import { colors, radius } from '@/theme';
import { Avatar } from './avatar';
import { LinksSheet } from './links-sheet';
import { Slideshow } from './slideshow';
import { VideoPost } from './video-post';

type Props = { post: Post; width: number; height: number; active: boolean };

export function PostCard({ post, width, height, active }: Props) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [liked, setLiked] = useState(post.likedByMe);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [linksOpen, setLinksOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [paused, setPaused] = useState(false);
  const program = programBySlug(post.program);

  // Scrolling away and back starts the video again.
  useEffect(() => {
    if (!active) setPaused(false);
  }, [active]);

  const requireSignIn = () => {
    if (me) return true;
    router.push('/sign-in');
    return false;
  };

  const toggleLike = async (want = !liked) => {
    if (!requireSignIn() || want === liked) return;
    setLiked(want);
    setLikeCount((n) => n + (want ? 1 : -1));
    try {
      const r = await setLike(post.id, want);
      setLikeCount(r.likeCount);
      qc.invalidateQueries({ queryKey: keys.post(post.id) });
    } catch {
      setLiked(!want);
      setLikeCount((n) => n + (want ? -1 : 1));
    }
  };

  // Double-tap anywhere on the media to like. On a video, a single tap pauses.
  const onMediaPress = () => {
    const now = Date.now();
    if (tapTimer.current) clearTimeout(tapTimer.current);
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      toggleLike(true);
      return;
    }
    lastTap.current = now;
    if (post.kind === 'video') {
      tapTimer.current = setTimeout(() => setPaused((p) => !p), 300);
    }
  };

  const onShare = async () => {
    const r = await sharePost(post);
    if (r === 'copied') {
      setToast('Link copied');
      setTimeout(() => setToast(null), 1800);
    }
  };

  return (
    <View style={{ width, height, backgroundColor: colors.bg }}>
      <Pressable onPress={onMediaPress} style={StyleSheet.absoluteFill} accessible={false}>
        {post.kind === 'slideshow' ? (
          <Slideshow slides={post.slides} width={width} height={height} active={active} />
        ) : post.videoUrl ? (
          <VideoPost
            url={post.videoUrl}
            thumbUrl={post.thumbUrl}
            width={width}
            height={height}
            active={active}
            paused={paused}
            topInset={insets.top + 68}
          />
        ) : null}
      </Pressable>

      <View style={styles.shade} pointerEvents="none" />

      {post.status !== 'live' && (
        <View style={[styles.banner, { top: insets.top + 56 }]} pointerEvents="none">
          <Text style={styles.bannerText}>
            {post.status === 'hidden'
              ? 'Hidden: people reported this post. A moderator will review it.'
              : 'Not published: the upload did not finish.'}
          </Text>
        </View>
      )}

      {/* right-hand actions */}
      <View style={[styles.rail, { bottom: insets.bottom + 96 }]}>
        <Pressable
          onPress={() =>
            router.push({ pathname: '/u/[username]', params: { username: post.author.username } })
          }
          accessibilityLabel={`@${post.author.username}'s profile`}
        >
          <Avatar user={post.author} size={46} />
        </Pressable>
        <Action
          icon={liked ? 'heart' : 'heart-outline'}
          color={liked ? colors.red : colors.text}
          label={likeCount}
          onPress={() => toggleLike()}
          a11y={liked ? 'Unlike' : 'Like'}
        />
        <Action
          icon="chatbubble-ellipses"
          label={post.commentCount}
          onPress={() => router.push({ pathname: '/post/[id]/comments', params: { id: post.id } })}
          a11y="Comments"
        />
        <Action icon="link" label="Links" onPress={() => setLinksOpen(true)} a11y="Links" />
        <Action icon="arrow-redo" label={post.shareCount} onPress={onShare} a11y="Share" />
      </View>

      {/* caption block */}
      <View style={[styles.info, { paddingBottom: insets.bottom + 24 }]} pointerEvents="box-none">
        <Text style={styles.author}>
          @{post.author.username}
          {post.author.verified ? '  ' : ''}
          {post.author.verified && (
            <Ionicons name="checkmark-circle" size={14} color={colors.blue} />
          )}
        </Text>
        {post.credit && <Text style={styles.credit}>{post.credit}</Text>}
        {program && (
          <View style={[styles.chip, { backgroundColor: program.color }]}>
            <Text style={styles.chipText}>{program.name}</Text>
          </View>
        )}
        <Text style={styles.title} numberOfLines={2}>
          {post.title}
        </Text>
        {post.caption ? (
          <Text style={styles.caption} numberOfLines={3}>
            {post.caption}
          </Text>
        ) : null}
      </View>

      {toast && (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}

      <LinksSheet post={post} visible={linksOpen} onClose={() => setLinksOpen(false)} />
    </View>
  );
}

function Action(props: {
  icon: keyof typeof Ionicons.glyphMap;
  label: number | string;
  onPress: () => void;
  a11y: string;
  color?: string;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      style={({ pressed }) => [styles.action, pressed && { transform: [{ scale: 0.9 }] }]}
      accessibilityRole="button"
      accessibilityLabel={props.a11y}
      hitSlop={8}
    >
      <Ionicons
        name={props.icon}
        size={32}
        color={props.color ?? colors.text}
        style={styles.actionIcon}
      />
      <Text style={styles.actionLabel}>{formatCount(props.label)}</Text>
    </Pressable>
  );
}

function formatCount(n: number | string) {
  if (typeof n === 'string') return n;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

// Keeps white text and icons readable on light images.
const shadow = {
  textShadowColor: 'rgba(0,0,0,0.75)',
  textShadowRadius: 6,
  textShadowOffset: { width: 0, height: 1 },
} as const;

const styles = StyleSheet.create({
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '45%',
    experimental_backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.75), transparent)',
  },
  rail: { position: 'absolute', right: 10, alignItems: 'center', gap: 18 },
  action: { alignItems: 'center' },
  actionIcon: shadow,
  actionLabel: { color: colors.text, fontSize: 12, fontWeight: '600', marginTop: 2, ...shadow },
  info: { position: 'absolute', left: 14, right: 84, bottom: 0, gap: 6 },
  author: { color: colors.text, fontSize: 16, fontWeight: '700', ...shadow },
  credit: { color: colors.text, fontSize: 13, opacity: 0.9, ...shadow },
  chip: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  chipText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  title: { color: colors.text, fontSize: 17, fontWeight: '700', ...shadow },
  caption: { color: colors.text, fontSize: 14, lineHeight: 19, ...shadow },
  toast: {
    position: 'absolute',
    top: '45%',
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.8)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.pill,
  },
  toastText: { color: colors.text, fontWeight: '600' },
  banner: {
    position: 'absolute',
    left: 14,
    right: 64,
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderRadius: radius.md,
    padding: 10,
  },
  bannerText: { color: colors.text, fontSize: 13 },
});
