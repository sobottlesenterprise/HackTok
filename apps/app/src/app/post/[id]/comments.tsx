import Ionicons from '@expo/vector-icons/Ionicons';
import { LIMITS } from '@hacktok/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { useAddComment, useComments, useDeleteComment, useMe } from '@/lib/queries';
import { timeAgo } from '@/lib/time';
import { colors, radius } from '@/theme';

export default function Comments() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { data: me } = useMe();
  const comments = useComments(id);
  const add = useAddComment(id);
  const remove = useDeleteComment(id);
  const [text, setText] = useState('');

  const send = () => {
    const body = text.trim();
    if (!body || add.isPending) return;
    add.mutate(body, { onSuccess: () => setText('') });
  };

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <Text style={styles.heading}>
          {comments.data ? `${comments.data.length} comments` : 'Comments'}
        </Text>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Close comments">
          <Ionicons name="close" size={24} color={colors.text} />
        </Pressable>
      </View>

      {comments.isPending ? (
        <ActivityIndicator color={colors.text} style={styles.fill} />
      ) : (
        <FlatList
          style={styles.fill}
          data={comments.data ?? []}
          keyExtractor={(c) => c.id}
          ListEmptyComponent={
            <Text style={styles.empty}>No comments yet. Say something nice!</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.comment}>
              <Avatar user={item.author} size={34} />
              <View style={{ flex: 1 }}>
                <Text style={styles.meta}>
                  @{item.author.username} · {timeAgo(item.createdAt)}
                </Text>
                <Text style={styles.body}>{item.body}</Text>
              </View>
              {item.mine && (
                <Pressable
                  onPress={() => remove.mutate(item.id)}
                  hitSlop={10}
                  accessibilityLabel="Delete comment"
                >
                  <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
                </Pressable>
              )}
            </View>
          )}
        />
      )}

      <View style={[styles.composer, { paddingBottom: insets.bottom + 10 }]}>
        {me ? (
          <>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Add a comment…"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              maxLength={LIMITS.comment}
              multiline
              onSubmitEditing={send}
              accessibilityLabel="Comment"
            />
            <Pressable
              onPress={send}
              disabled={!text.trim() || add.isPending}
              accessibilityLabel="Post comment"
              hitSlop={8}
            >
              <Ionicons
                name="arrow-up-circle"
                size={34}
                color={text.trim() ? colors.red : colors.textMuted}
              />
            </Pressable>
          </>
        ) : (
          <Pressable style={styles.signIn} onPress={() => router.push('/sign-in')}>
            <Text style={styles.signInText}>Sign in with Hack Club to comment</Text>
          </Pressable>
        )}
      </View>
      {add.error && <Text style={styles.error}>{add.error.message}</Text>}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  heading: { color: colors.text, fontSize: 16, fontWeight: '700' },
  empty: { color: colors.textMuted, textAlign: 'center', padding: 32 },
  comment: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  meta: { color: colors.textMuted, fontSize: 12, marginBottom: 2 },
  body: { color: colors.text, fontSize: 15, lineHeight: 20 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    color: colors.text,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    maxHeight: 120,
  },
  signIn: {
    flex: 1,
    alignItems: 'center',
    padding: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.red,
  },
  signInText: { color: colors.text, fontWeight: '700' },
  error: { color: colors.red, textAlign: 'center', paddingBottom: 8 },
});
