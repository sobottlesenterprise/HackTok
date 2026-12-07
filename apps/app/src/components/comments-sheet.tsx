import Ionicons from '@expo/vector-icons/Ionicons';
import { type Comment, LIMITS } from '@hacktok/shared';
import { router } from 'expo-router';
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
import { useAddComment, useComments, useDeleteComment, useMe } from '@/lib/queries';
import { timeAgo } from '@/lib/time';
import { colors, radius } from '@/theme';
import { Avatar } from './avatar';
import { BottomSheet, useSheet } from './bottom-sheet';

/** Comments over the feed, in a sheet you can drag to the middle or top of the screen. */
export function CommentsSheet(props: { postId: string; visible: boolean; onClose: () => void }) {
  const comments = useComments(props.postId);
  const count = comments.data?.reduce((total, entry) => total + 1 + entry.replies.length, 0);
  return (
    <BottomSheet
      visible={props.visible}
      onClose={props.onClose}
      header={<CommentsHeader count={count} />}
    >
      {props.visible && <CommentsBody postId={props.postId} />}
    </BottomSheet>
  );
}

export function CommentsHeader({ count, onClose }: { count?: number; onClose?: () => void }) {
  return (
    <View style={styles.header}>
      <Text style={styles.heading}>
        {count === undefined ? 'Comments' : `${count} ${count === 1 ? 'comment' : 'comments'}`}
      </Text>
      {onClose && (
        <Pressable
          onPress={onClose}
          hitSlop={12}
          accessibilityLabel="Close comments"
          style={styles.close}
        >
          <Ionicons name="close" size={24} color={colors.text} />
        </Pressable>
      )}
    </View>
  );
}

/** The list and the comment box. Used by the sheet and the /post/[id]/comments page. */
export function CommentsBody({ postId }: { postId: string }) {
  const insets = useSafeAreaInsets();
  const sheet = useSheet();
  const { data: me } = useMe();
  const comments = useComments(postId);
  const add = useAddComment(postId);
  const remove = useDeleteComment(postId);
  const [text, setText] = useState('');
  const [replyingTo, setReplyingTo] = useState<Comment | null>(null);

  const send = () => {
    const body = text.trim();
    if (!body || add.isPending) return;
    add.mutate(
      { body, parentId: replyingTo?.id },
      {
        onSuccess: () => {
          setText('');
          setReplyingTo(null);
        },
      },
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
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
            <View>
              <CommentRow
                item={item}
                onReply={() => (me ? setReplyingTo(item) : router.push('/sign-in'))}
                onDelete={() => remove.mutate(item.id)}
              />
              {item.replies.map((reply) => (
                <CommentRow
                  key={reply.id}
                  item={reply}
                  indented
                  onDelete={() => remove.mutate(reply.id)}
                />
              ))}
            </View>
          )}
        />
      )}

      {add.error && <Text style={styles.error}>{add.error.message}</Text>}
      {replyingTo && (
        <View style={styles.replying}>
          <Text style={styles.replyingText}>Replying to @{replyingTo.author.username}</Text>
          <Pressable onPress={() => setReplyingTo(null)} accessibilityLabel="Cancel reply">
            <Ionicons name="close" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      )}
      <View style={[styles.composer, { paddingBottom: insets.bottom + 10 }]}>
        {me ? (
          <>
            <Avatar user={me} size={34} />
            <View style={styles.inputWrap}>
              <TextInput
                value={text}
                onChangeText={setText}
                onFocus={sheet.expand}
                placeholder={replyingTo ? 'Write a reply…' : 'Add a comment…'}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
                maxLength={LIMITS.comment}
                multiline
                submitBehavior="submit"
                onSubmitEditing={send}
                accessibilityLabel="Comment"
              />
              <Pressable
                onPress={send}
                disabled={!text.trim() || add.isPending}
                accessibilityLabel="Send comment"
                accessibilityRole="button"
                hitSlop={8}
                style={({ pressed }) => [
                  styles.send,
                  text.trim() ? styles.sendReady : null,
                  pressed && { transform: [{ scale: 0.92 }] },
                ]}
              >
                <Ionicons
                  name="paper-plane"
                  size={18}
                  color={text.trim() ? colors.text : colors.textMuted}
                />
              </Pressable>
            </View>
          </>
        ) : (
          <Pressable style={styles.signIn} onPress={() => router.push('/sign-in')}>
            <Text style={styles.signInText}>Sign in with Hack Club to comment</Text>
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function CommentRow({
  item,
  indented = false,
  onReply,
  onDelete,
}: {
  item: Comment;
  indented?: boolean;
  onReply?: () => void;
  onDelete: () => void;
}) {
  return (
    <View style={[styles.comment, indented && styles.replyComment]}>
      <Pressable
        onPress={() =>
          router.push({ pathname: '/u/[username]', params: { username: item.author.username } })
        }
        accessibilityLabel={`@${item.author.username}'s profile`}
      >
        <Avatar user={item.author} size={34} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={styles.meta}>
          <Text style={styles.metaName}>@{item.author.username}</Text> · {timeAgo(item.createdAt)}
        </Text>
        <Text style={styles.body}>{item.body}</Text>
        {onReply && (
          <Pressable onPress={onReply} hitSlop={6} accessibilityRole="button">
            <Text style={styles.replyButton}>Reply</Text>
          </Pressable>
        )}
      </View>
      {item.mine && (
        <Pressable onPress={onDelete} hitSlop={10} accessibilityLabel="Delete comment">
          <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface },
  header: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  heading: { color: colors.text, fontSize: 15, fontWeight: '700' },
  close: { position: 'absolute', right: 14 },
  empty: { color: colors.textMuted, textAlign: 'center', padding: 32 },
  comment: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  replyComment: { paddingLeft: 52, backgroundColor: colors.surfaceRaised },
  meta: { color: colors.textMuted, fontSize: 12, marginBottom: 2 },
  metaName: { color: colors.text, fontWeight: '600' },
  body: { color: colors.text, fontSize: 15, lineHeight: 20 },
  replyButton: { color: colors.textMuted, fontSize: 12, fontWeight: '700', marginTop: 6 },
  replying: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: colors.surfaceRaised,
  },
  replyingText: { color: colors.textMuted, fontSize: 12 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.lg,
    paddingLeft: 14,
    paddingRight: 4,
    paddingVertical: 4,
  },
  input: {
    flex: 1,
    color: colors.text,
    // The rounded box around it already shows focus.
    outlineWidth: 0,
    paddingVertical: 6,
    fontSize: 15,
    maxHeight: 120,
  },
  send: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendReady: { backgroundColor: colors.red },
  signIn: {
    flex: 1,
    alignItems: 'center',
    padding: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.red,
  },
  signInText: { color: colors.text, fontWeight: '700' },
  error: { color: colors.red, textAlign: 'center', paddingVertical: 6 },
});
