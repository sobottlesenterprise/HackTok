import type { Post } from '@hacktok/shared';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { type FeedSort, useFeed, useMe } from '@/lib/queries';
import { colors, radius } from '@/theme';
import { PostCard } from './post-card';

type Props = {
  sort: FeedSort;
  program?: string;
  user?: string;
  project?: string;
  emptyText?: string;
  /** Shown under emptyText, e.g. a button. */
  emptyAction?: React.ReactNode;
  /** Nothing plays while true, e.g. when another tab is showing. */
  paused?: boolean;
};

/** Full-screen vertical swipe feed. Only the post on screen plays its slideshow. */
export function Feed({
  sort,
  program,
  user,
  project,
  emptyText = 'Nothing here yet.',
  emptyAction,
  paused = false,
}: Props) {
  const { data: me, isPending: mePending } = useMe();
  const requiresAuth = !user && !project;
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 0x100000000));
  const feed = useFeed(
    sort,
    { program, user, project },
    !requiresAuth || !!me,
    sort === 'hot' ? seed : undefined,
  );
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [activeId, setActiveId] = useState<string | null>(null);
  const cycling = useRef(false);

  useEffect(() => {
    if (feed.isSuccess) cycling.current = false;
  }, [feed.isSuccess]);

  const posts = feed.data?.pages.flatMap((p) => p.posts) ?? [];

  // FlatList requires these two to keep the same identity across renders.
  const viewability = useRef({ itemVisiblePercentThreshold: 60 }).current;
  const onViewable = useRef(({ viewableItems }: { viewableItems: { item: Post }[] }) => {
    const first = viewableItems[0]?.item;
    if (first) setActiveId(first.id);
  }).current;

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== size.width || height !== size.height) setSize({ width, height });
  };

  let content: React.ReactNode = null;
  if (requiresAuth && mePending) {
    content = <ActivityIndicator color={colors.text} style={styles.center} />;
  } else if (requiresAuth && !me) {
    content = (
      <View style={styles.center}>
        <Text style={styles.authTitle}>Sign in to see the feed</Text>
        <Text style={styles.message}>
          HackTok is for Hack Club members. Sign in to explore posts.
        </Text>
        <Pressable onPress={() => router.push('/sign-in')} style={styles.signIn}>
          <Text style={styles.signInText}>Sign in with Hack Club</Text>
        </Pressable>
      </View>
    );
  } else if (feed.isPending) {
    content = <ActivityIndicator color={colors.text} style={styles.center} />;
  } else if (feed.isError) {
    content = (
      <View style={styles.center}>
        <Text style={styles.message}>{feed.error.message}</Text>
        <Pressable onPress={() => feed.refetch()} style={styles.retry}>
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </View>
    );
  } else if (posts.length === 0) {
    content = (
      <View style={styles.center}>
        <Text style={styles.message}>{emptyText}</Text>
        {emptyAction}
      </View>
    );
  } else if (size.height > 0) {
    content = (
      <FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        renderItem={({ item, index }) => (
          <PostCard
            post={item}
            width={size.width}
            height={size.height}
            active={!paused && (activeId ? activeId === item.id : index === 0)}
          />
        )}
        pagingEnabled
        snapToInterval={size.height}
        snapToAlignment="start"
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        getItemLayout={(_d, i) => ({ length: size.height, offset: size.height * i, index: i })}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={viewability}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) {
            void feed.fetchNextPage();
          } else if (sort === 'hot' && posts.length > 0 && !cycling.current) {
            cycling.current = true;
            setSeed((current) => (current + 1 + Math.floor(Math.random() * 0xffffffff)) >>> 0);
          }
        }}
        onEndReachedThreshold={0.05}
        refreshing={feed.isRefetching && !feed.isFetchingNextPage}
        onRefresh={() => {
          if (sort === 'hot')
            setSeed((current) => (current + 1 + Math.floor(Math.random() * 0xffffffff)) >>> 0);
          else void feed.refetch();
        }}
        windowSize={3}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        removeClippedSubviews
      />
    );
  }

  return (
    <View style={styles.fill} onLayout={onLayout}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', textAlignVertical: 'center' },
  message: { color: colors.textMuted, textAlign: 'center', paddingHorizontal: 32 },
  authTitle: { color: colors.text, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  signIn: {
    backgroundColor: colors.red,
    borderRadius: radius.pill,
    paddingHorizontal: 22,
    paddingVertical: 12,
    marginTop: 12,
  },
  signInText: { color: colors.text, fontWeight: '700' },
  retry: {
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: colors.surfaceRaised,
  },
  retryText: { color: colors.text, fontWeight: '600' },
});
