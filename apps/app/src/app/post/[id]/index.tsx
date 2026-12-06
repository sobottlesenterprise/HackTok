import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { PostCard } from '@/components/post-card';
import { TopBar } from '@/components/top-bar';
import { usePost } from '@/lib/queries';
import { colors } from '@/theme';

/** A single post, opened from a shared link. */
export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const post = usePost(id);
  const [size, setSize] = useState({ width: 0, height: 0 });

  return (
    <View style={styles.fill} onLayout={(e) => setSize(e.nativeEvent.layout)}>
      {post.isPending ? (
        <ActivityIndicator color={colors.text} style={styles.fill} />
      ) : post.isError ? (
        <Text style={styles.message}>{post.error.message}</Text>
      ) : size.height > 0 ? (
        <PostCard post={post.data} width={size.width} height={size.height} active />
      ) : null}
      <TopBar back />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  message: {
    flex: 1,
    color: colors.textMuted,
    textAlign: 'center',
    textAlignVertical: 'center',
    marginTop: 120,
  },
});
