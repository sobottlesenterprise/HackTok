import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { CommentsBody, CommentsHeader } from '@/components/comments-sheet';
import { HOME } from '@/lib/home';
import { useComments } from '@/lib/queries';
import { colors } from '@/theme';

/** A post's comments as their own page, for links straight to them. The feed uses a sheet. */
export default function Comments() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const comments = useComments(id);
  const close = () => (router.canGoBack() ? router.back() : router.replace(HOME));
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <CommentsHeader count={comments.data?.length} onClose={close} />
      <CommentsBody postId={id} />
    </View>
  );
}
