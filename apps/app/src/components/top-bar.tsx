import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HOME } from '@/lib/home';
import { colors } from '@/theme';
import { Logo } from './logo';

/**
 * Bar floating over a screen: back button or logo on the left, a title or tabs in the middle,
 * optional buttons on the right. Posting and your profile live in the bottom bar.
 */
export function TopBar({
  title,
  back,
  children,
  right,
}: {
  title?: string;
  back?: boolean;
  children?: ReactNode;
  right?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
      <View style={styles.side}>
        {back ? (
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace(HOME))}
            hitSlop={12}
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </Pressable>
        ) : (
          <Logo height={30} />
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
      <View style={[styles.side, styles.right]}>{right}</View>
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
  side: { width: 48 },
  right: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 14 },
  middle: { flex: 1, alignItems: 'center' },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
});
