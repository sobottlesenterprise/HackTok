import Ionicons from '@expo/vector-icons/Ionicons';
import type { Post } from '@hacktok/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  type GestureResponderEvent,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keys, patchPost, setLike, setSave, useFollow, useMe } from '@/lib/queries';
import { sharePost } from '@/lib/share';
import { clip, colors, radius } from '@/theme';
import { Avatar } from './avatar';
import { CommentsSheet } from './comments-sheet';
import { LikesSheet } from './likes-sheet';
import { LinksSheet } from './links-sheet';
import { Slideshow } from './slideshow';
import { VideoPost } from './video-post';

type Props = { post: Post; width: number; height: number; active: boolean };

const ADVANCE_MS = 3500;

export function PostCard({ post, width, height, active }: Props) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const follow = useFollow();
  const [liked, setLiked] = useState(post.likedByMe);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [saved, setSaved] = useState(post.savedByMe);
  const [sheet, setSheet] = useState<'links' | 'comments' | 'likes' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [hearts, setHearts] = useState<{ id: number; x: number; y: number }[]>([]);
  const [paused, setPaused] = useState(false);
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ----- slides and sideways swipes -----
  const slideCount = post.kind === 'slideshow' ? post.slides.length : 0;
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const offset = useRef(new Animated.Value(0)).current;
  /** 0..1: how far the "go to profile" tab has slid in from the right. */
  const peek = useRef(new Animated.Value(0)).current;

  const goTo = (i: number) => {
    indexRef.current = i;
    setIndex(i);
    Animated.timing(offset, {
      toValue: -i * width,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-align only when the size changes.
  useEffect(() => {
    offset.setValue(-indexRef.current * width);
  }, [width]);

  // Slideshows advance on their own while on screen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: goTo is stable enough for a timer.
  useEffect(() => {
    if (!active || dragging || slideCount < 2 || sheet) return;
    const t = setTimeout(() => goTo((index + 1) % slideCount), ADVANCE_MS);
    return () => clearTimeout(t);
  }, [active, dragging, index, slideCount, sheet]);

  // Scrolling away and back starts the video again.
  useEffect(() => {
    if (!active) setPaused(false);
  }, [active]);

  const openProfile = () =>
    router.push({ pathname: '/u/[username]', params: { username: post.author.username } });

  // biome-ignore lint/correctness/useExhaustiveDependencies: rebuilt when the size or post changes.
  const swipe = useMemo(() => {
    const native = Platform.OS !== 'web';
    const atEnd = () => slideCount === 0 || indexRef.current === slideCount - 1;
    const settlePeek = () =>
      Animated.timing(peek, { toValue: 0, duration: 200, useNativeDriver: native }).start();
    return PanResponder.create({
      // Only clearly sideways drags: up and down still scrolls the feed.
      onMoveShouldSetPanResponder: (_e, g) =>
        Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderGrant: () => {
        setDragging(true);
        offset.stopAnimation();
      },
      onPanResponderMove: (_e, g) => {
        const i = indexRef.current;
        const base = -i * width;
        if (g.dx < 0 && atEnd()) {
          // Past the last slide (or on a video): pull in the profile tab.
          if (slideCount) offset.setValue(base + g.dx * 0.15);
          peek.setValue(Math.min(1, -g.dx / (width * 0.35)));
        } else if (slideCount) {
          const resist = g.dx > 0 && i === 0 ? 0.3 : 1;
          offset.setValue(base + g.dx * resist);
        }
      },
      onPanResponderRelease: (_e, g) => {
        setDragging(false);
        const i = indexRef.current;
        if (g.dx < 0 && atEnd() && (-g.dx > width * 0.25 || g.vx < -0.6)) {
          openProfile();
          settlePeek();
          if (slideCount) goTo(i);
          return;
        }
        settlePeek();
        if (!slideCount) return;
        let next = i;
        if (g.dx < -width * 0.2 || g.vx < -0.5) next = i + 1;
        else if (g.dx > width * 0.2 || g.vx > 0.5) next = i - 1;
        goTo(Math.max(0, Math.min(slideCount - 1, next)));
      },
      onPanResponderTerminate: () => {
        setDragging(false);
        settlePeek();
        if (slideCount) goTo(indexRef.current);
      },
    });
  }, [width, slideCount, post.author.username]);

  // ----- actions -----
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
      qc.invalidateQueries({ queryKey: keys.likes(post.id) });
    } catch {
      setLiked(!want);
      setLikeCount((n) => n + (want ? -1 : 1));
    }
  };

  const toggleSave = async () => {
    if (!requireSignIn()) return;
    const want = !saved;
    setSaved(want);
    flash(want ? 'Saved' : 'Removed from saved');
    try {
      await setSave(post.id, want);
      patchPost(qc, post.id, () => ({ savedByMe: want }));
      qc.invalidateQueries({ queryKey: keys.feed('saved') });
    } catch {
      setSaved(!want);
    }
  };

  const toggleFollow = () => {
    if (!requireSignIn()) return;
    follow.mutate({
      username: post.author.username,
      userId: post.author.id,
      follow: !post.followingAuthor,
    });
  };

  const flash = (text: string) => {
    setToast(text);
    setTimeout(() => setToast(null), 1500);
  };

  // Double-tap anywhere on the media to like. On a video, a single tap pauses.
  const onMediaPress = (e: GestureResponderEvent) => {
    const now = Date.now();
    if (tapTimer.current) clearTimeout(tapTimer.current);
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      const { locationX, locationY } = e.nativeEvent;
      setHearts((h) => [
        ...h.slice(-3),
        { id: now, x: locationX ?? width / 2, y: locationY ?? height / 2 },
      ]);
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
    if (r === 'copied') flash('Link copied');
  };

  const showFollow = !post.mine && me?.id !== post.author.id;

  return (
    <View style={[{ width, height, backgroundColor: colors.bg }, clip]}>
      <View
        {...swipe.panHandlers}
        style={[StyleSheet.absoluteFill, styles.swipeArea]}
        accessible={false}
      >
        <Pressable onPress={onMediaPress} style={StyleSheet.absoluteFill} accessible={false}>
          {post.kind === 'slideshow' ? (
            <Slideshow
              slides={post.slides}
              width={width}
              height={height}
              index={index}
              offset={offset}
            />
          ) : post.videoUrl ? (
            <VideoPost
              url={post.videoUrl}
              thumbUrl={post.thumbUrl}
              width={width}
              height={height}
              active={active && !sheet}
              paused={paused}
              topInset={insets.top + 68}
            />
          ) : null}
        </Pressable>
      </View>

      <View style={styles.shade} pointerEvents="none" />

      {hearts.map((h) => (
        <BigHeart
          key={h.id}
          x={h.x}
          y={h.y}
          onDone={() => setHearts((all) => all.filter((x) => x.id !== h.id))}
        />
      ))}

      {/* "Swipe to profile" tab that slides in from the right edge */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.peek,
          {
            opacity: peek,
            transform: [
              { translateX: peek.interpolate({ inputRange: [0, 1], outputRange: [110, 0] }) },
            ],
          },
        ]}
      >
        <Avatar user={post.author} size={44} />
        <Text style={styles.peekText} numberOfLines={1}>
          @{post.author.username}
        </Text>
        <Ionicons name="chevron-forward" size={18} color={colors.text} />
      </Animated.View>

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
      <View style={[styles.rail, { bottom: insets.bottom + 92 }]}>
        <Action
          icon={liked ? 'heart' : 'heart-outline'}
          color={liked ? colors.red : colors.text}
          label={likeCount}
          onPress={() => toggleLike()}
          onLabelPress={() => setSheet('likes')}
          a11y={liked ? 'Unlike' : 'Like'}
        />
        <Action
          icon="chatbubble-ellipses"
          label={post.commentCount}
          onPress={() => setSheet('comments')}
          a11y="Comments"
        />
        <Action
          icon={saved ? 'bookmark' : 'bookmark-outline'}
          color={saved ? colors.yellow : colors.text}
          label={saved ? 'Saved' : 'Save'}
          onPress={toggleSave}
          a11y={saved ? 'Remove from saved' : 'Save'}
        />
        <Action icon="link" label="Links" onPress={() => setSheet('links')} a11y="Links" />
        <Action icon="arrow-redo" label={post.shareCount} onPress={onShare} a11y="Share" />
      </View>

      {/* project button */}
      {post.project && (
        <Pressable
          onPress={() =>
            router.push({
              pathname: '/project/[id]',
              params: { id: (post.project as { id: string }).id },
            })
          }
          style={({ pressed }) => [
            styles.projectButton,
            { bottom: insets.bottom + 20 },
            pressed && { transform: [{ scale: 0.94 }] },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Project: ${post.project.title}`}
        >
          <Ionicons name="cube" size={24} color={colors.text} />
        </Pressable>
      )}

      {/* caption block */}
      <View style={[styles.info, { paddingBottom: insets.bottom + 22 }]} pointerEvents="box-none">
        <View style={styles.authorRow}>
          <Pressable
            onPress={openProfile}
            hitSlop={6}
            accessibilityRole="link"
            accessibilityLabel={`@${post.author.username}'s profile`}
            style={styles.authorLink}
          >
            <Text style={styles.author} numberOfLines={1}>
              @{post.author.username}
            </Text>
            {post.author.verified && (
              <Ionicons name="checkmark-circle" size={15} color={colors.blue} style={shadow} />
            )}
          </Pressable>
          {showFollow && (
            <Pressable
              onPress={toggleFollow}
              hitSlop={6}
              style={({ pressed }) => [
                styles.follow,
                post.followingAuthor && styles.following,
                pressed && { opacity: 0.7 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                post.followingAuthor
                  ? `Unfollow @${post.author.username}`
                  : `Follow @${post.author.username}`
              }
            >
              <Text style={styles.followText}>{post.followingAuthor ? 'Following' : 'Follow'}</Text>
            </Pressable>
          )}
        </View>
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

      <LinksSheet post={post} visible={sheet === 'links'} onClose={() => setSheet(null)} />
      <CommentsSheet
        postId={post.id}
        visible={sheet === 'comments'}
        onClose={() => setSheet(null)}
      />
      <LikesSheet postId={post.id} visible={sheet === 'likes'} onClose={() => setSheet(null)} />
    </View>
  );
}

/** The heart that pops where you double-tapped. */
function BigHeart({ x, y, onDone }: { x: number; y: number; onDone: () => void }) {
  const t = useRef(new Animated.Value(0)).current;
  const tilt = useRef(`${Math.round(Math.random() * 30 - 15)}deg`).current;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per heart.
  useEffect(() => {
    Animated.sequence([
      Animated.spring(t, {
        toValue: 1,
        friction: 4,
        tension: 160,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(t, {
        toValue: 2,
        duration: 380,
        delay: 250,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start(onDone);
  }, []);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x - 50,
        top: y - 50,
        opacity: t.interpolate({ inputRange: [0, 0.2, 1, 2], outputRange: [0, 1, 1, 0] }),
        transform: [
          { rotate: tilt },
          { scale: t.interpolate({ inputRange: [0, 1, 2], outputRange: [0.3, 1, 1.3] }) },
          { translateY: t.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 0, -60] }) },
        ],
      }}
    >
      <Ionicons name="heart" size={100} color={colors.red} style={shadow} />
    </Animated.View>
  );
}

function Action(props: {
  icon: keyof typeof Ionicons.glyphMap;
  label: number | string;
  onPress: () => void;
  a11y: string;
  color?: string;
  onLabelPress?: () => void;
}) {
  const icon = (
    <Ionicons
      name={props.icon}
      size={30}
      color={props.color ?? colors.text}
      style={styles.actionIcon}
    />
  );
  if (props.onLabelPress) {
    return (
      <View style={styles.action}>
        <Pressable
          onPress={props.onPress}
          accessibilityRole="button"
          accessibilityLabel={props.a11y}
        >
          {icon}
        </Pressable>
        <Pressable
          onPress={props.onLabelPress}
          accessibilityRole="button"
          accessibilityLabel="See who liked this post"
          hitSlop={8}
        >
          <Text style={styles.actionLabel}>{formatCount(props.label)}</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      onPress={props.onPress}
      style={({ pressed }) => [styles.action, pressed && { transform: [{ scale: 0.9 }] }]}
      accessibilityRole="button"
      accessibilityLabel={props.a11y}
      hitSlop={8}
    >
      {icon}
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
  // Lets the browser keep vertical scrolling while sideways drags come to us.
  swipeArea: Platform.select({ web: { touchAction: 'pan-y' } as object, default: {} }),
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '45%',
    experimental_backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.75), transparent)',
  },
  rail: { position: 'absolute', right: 10, alignItems: 'center', gap: 16 },
  action: { alignItems: 'center', minWidth: 52 },
  actionIcon: shadow,
  actionLabel: { color: colors.text, fontSize: 12, fontWeight: '600', marginTop: 2, ...shadow },
  projectButton: {
    position: 'absolute',
    right: 12,
    width: 50,
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(23,23,29,0.85)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.35)',
    boxShadow: '0 4px 14px rgba(0,0,0,0.45)',
  },
  info: { position: 'absolute', left: 14, right: 84, bottom: 0, gap: 6 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  authorLink: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  author: { color: colors.text, fontSize: 16, fontWeight: '700', ...shadow },
  follow: {
    borderWidth: 1.5,
    borderColor: colors.text,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 3,
    backgroundColor: 'rgba(0,0,0,0.15)',
  },
  following: { borderColor: 'rgba(255,255,255,0.45)' },
  followText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  title: { color: colors.text, fontSize: 17, fontWeight: '700', ...shadow },
  caption: { color: colors.text, fontSize: 14, lineHeight: 19, ...shadow },
  peek: {
    position: 'absolute',
    right: 0,
    top: '42%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: 220,
    paddingLeft: 8,
    paddingRight: 10,
    paddingVertical: 8,
    borderTopLeftRadius: radius.pill,
    borderBottomLeftRadius: radius.pill,
    backgroundColor: 'rgba(23,23,29,0.92)',
  },
  peekText: { color: colors.text, fontWeight: '700', flexShrink: 1 },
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
