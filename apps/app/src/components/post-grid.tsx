import Ionicons from '@expo/vector-icons/Ionicons';
import type { Post } from '@hacktok/shared';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { compact } from '@/lib/format';
import { colors } from '@/theme';

type Props = {
  posts: Post[];
  header?: ReactElement;
  loading?: boolean;
  emptyText?: string;
  onEndReached?: () => void;
  bottomInset?: number;
};

const GAP = 2;
const MAX_WIDTH = 640;

/** Three-across thumbnails, like a profile grid. Tapping one opens the post. */
export function PostGrid({
  posts,
  header,
  loading,
  emptyText,
  onEndReached,
  bottomInset = 0,
}: Props) {
  const { width: screen } = useWindowDimensions();
  const width = Math.min(screen, MAX_WIDTH);
  const tile = (width - GAP * 2) / 3;

  return (
    <FlatList
      data={posts}
      keyExtractor={(p) => p.id}
      numColumns={3}
      style={styles.list}
      contentContainerStyle={[styles.content, { width, paddingBottom: bottomInset + 24 }]}
      columnWrapperStyle={{ gap: GAP }}
      ItemSeparatorComponent={() => <View style={{ height: GAP }} />}
      ListHeaderComponent={header}
      ListEmptyComponent={
        loading ? (
          <ActivityIndicator color={colors.text} style={{ marginTop: 32 }} />
        ) : (
          <Text style={styles.empty}>{emptyText ?? 'No posts yet.'}</Text>
        )
      }
      onEndReached={onEndReached}
      onEndReachedThreshold={1}
      renderItem={({ item }) => <Tile post={item} size={tile} />}
    />
  );
}

function Tile({ post, size }: { post: Post; size: number }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/post/[id]', params: { id: post.id } })}
      style={({ pressed }) => [{ width: size, height: size * 1.33 }, pressed && { opacity: 0.75 }]}
      accessibilityRole="link"
      accessibilityLabel={post.title}
    >
      {post.thumbUrl ? (
        <Image
          source={{ uri: post.thumbUrl }}
          style={styles.thumb}
          contentFit="cover"
          transition={120}
        />
      ) : (
        <View style={[styles.thumb, styles.placeholder]}>
          <Text style={styles.placeholderText} numberOfLines={3}>
            {post.title}
          </Text>
        </View>
      )}
      <View style={styles.kind}>
        {post.kind === 'video' ? (
          <Ionicons name="play" size={14} color="#fff" style={shadow} />
        ) : post.slides.length > 1 ? (
          <Ionicons name="copy" size={13} color="#fff" style={shadow} />
        ) : null}
      </View>
      <View style={styles.likes}>
        <Ionicons name="heart" size={12} color="#fff" style={shadow} />
        <Text style={styles.likeText}>{compact(post.likeCount)}</Text>
      </View>
      {post.status !== 'live' && (
        <View style={styles.hidden}>
          <Ionicons name="eye-off" size={18} color="#fff" />
        </View>
      )}
    </Pressable>
  );
}

const shadow = {
  textShadowColor: 'rgba(0,0,0,0.8)',
  textShadowRadius: 4,
  textShadowOffset: { width: 0, height: 1 },
} as const;

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.bg },
  content: { alignSelf: 'center' },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 32, paddingHorizontal: 32 },
  thumb: { width: '100%', height: '100%', backgroundColor: colors.surface },
  placeholder: { alignItems: 'center', justifyContent: 'center', padding: 8 },
  placeholderText: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  kind: { position: 'absolute', top: 6, right: 6 },
  likes: {
    position: 'absolute',
    left: 6,
    bottom: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  likeText: { color: '#fff', fontSize: 12, fontWeight: '700', ...shadow },
  hidden: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
