import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMe } from '@/lib/queries';
import { colors } from '@/theme';
import { Avatar } from './avatar';

/** Bar floating over the feed: back button or logo on the left, anything in the middle, profile on the right. */
export function TopBar({
  title,
  back,
  children,
  right,
}: {
  title?: string;
  back?: boolean;
  children?: ReactNode;
  /** Replaces the new-post and profile buttons. */
  right?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { data: me } = useMe();
  const openMe = () =>
    me
      ? router.push({ pathname: '/u/[username]', params: { username: me.username } })
      : router.push('/sign-in');
  return (
    <View style={[styles.bar, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
      <View style={styles.side}>
        {back ? (
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            hitSlop={12}
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </Pressable>
        ) : (
          <Text style={styles.logo}>
            Hack<Text style={{ color: colors.red }}>Tok</Text>
          </Text>
        )}
      </View>
      <View style={styles.middle} pointerEvents="box-none">
        {title ? (
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        ) : (
          children
        )}
      </View>
      <View style={[styles.side, styles.right]}>
        {right ?? (
          <>
            <Pressable
              onPress={() => router.push('/new')}
              hitSlop={12}
              accessibilityLabel="New post"
              accessibilityRole="button"
            >
              <Ionicons name="add-circle-outline" size={28} color={colors.text} />
            </Pressable>
            <Pressable onPress={openMe} hitSlop={12} accessibilityLabel="Your profile">
              {me ? (
                <Avatar user={me} size={28} />
              ) : (
                <Ionicons name="person-circle-outline" size={28} color={colors.text} />
              )}
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 16,
    // Keeps the bar readable over light images.
    experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0.55), transparent)',
  },
  side: { width: 84 },
  right: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 14 },
  middle: { flex: 1, alignItems: 'center' },
  logo: { color: colors.text, fontSize: 18, fontWeight: '800' },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
});
