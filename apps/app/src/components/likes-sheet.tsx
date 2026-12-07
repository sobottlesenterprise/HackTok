import Ionicons from '@expo/vector-icons/Ionicons';
import type { PublicUser } from '@hacktok/shared';
import { router } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePostLikes } from '@/lib/queries';
import { colors } from '@/theme';
import { Avatar } from './avatar';
import { BottomSheet } from './bottom-sheet';

export function LikesSheet({
  postId,
  visible,
  onClose,
}: {
  postId: string;
  visible: boolean;
  onClose: () => void;
}) {
  const likes = usePostLikes(postId, visible);
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      header={
        <View style={styles.header}>
          <Text style={styles.title}>
            {likes.data
              ? `${likes.data.total} ${likes.data.total === 1 ? 'like' : 'likes'}`
              : 'Likes'}
          </Text>
        </View>
      }
    >
      {likes.isPending ? (
        <ActivityIndicator color={colors.text} style={styles.loading} />
      ) : likes.isError ? (
        <Text style={styles.message}>{likes.error.message}</Text>
      ) : (
        <FlatList
          data={likes.data.users}
          keyExtractor={(user) => user.id}
          ListEmptyComponent={<Text style={styles.message}>No likes yet.</Text>}
          ListFooterComponent={
            likes.data.total > likes.data.users.length ? (
              <Text style={styles.footer}>
                Showing the latest {likes.data.users.length} of {likes.data.total} likes.
              </Text>
            ) : undefined
          }
          renderItem={({ item }) => <LikerRow user={item} />}
        />
      )}
    </BottomSheet>
  );
}

function LikerRow({ user }: { user: PublicUser }) {
  return (
    <Pressable
      style={styles.row}
      onPress={() =>
        router.push({ pathname: '/u/[username]', params: { username: user.username } })
      }
      accessibilityRole="link"
      accessibilityLabel={`@${user.username}'s profile`}
    >
      <Avatar user={user} size={42} />
      <View style={styles.userText}>
        <Text style={styles.name}>{user.name}</Text>
        <Text style={styles.username}>@{user.username}</Text>
      </View>
      {user.verified && <Ionicons name="checkmark-circle" size={17} color={colors.blue} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', paddingVertical: 10 },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  loading: { flex: 1 },
  message: { color: colors.textMuted, textAlign: 'center', padding: 28 },
  footer: { color: colors.textMuted, textAlign: 'center', padding: 16, fontSize: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  userText: { flex: 1 },
  name: { color: colors.text, fontSize: 14, fontWeight: '700' },
  username: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
});
