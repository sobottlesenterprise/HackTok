import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMe } from '@/lib/queries';
import { colors } from '@/theme';
import { Avatar } from './avatar';

/** Home, a big + to post, and Profile, like TikTok's bottom bar. */
export function BottomBar({
  state,
  navigateToTab,
  bottomInset,
}: BottomTabBarProps & { bottomInset: number }) {
  const { data: me } = useMe();
  const current = state.routes[state.index]?.name;

  if (!me) return null;

  const go = (name: 'index' | 'profile') => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    if (current !== name) navigateToTab(route.key);
  };

  return (
    <View style={[styles.bar, { paddingBottom: bottomInset + 6 }]} accessibilityRole="tablist">
      <Tab
        label="Home"
        icon={current === 'index' ? 'home' : 'home-outline'}
        active={current === 'index'}
        onPress={() => go('index')}
      />

      <Pressable
        onPress={() => router.push('/new')}
        style={({ pressed }) => [styles.plusWrap, pressed && { transform: [{ scale: 0.92 }] }]}
        accessibilityRole="button"
        accessibilityLabel="New post"
      >
        <View style={[styles.plusLayer, { backgroundColor: colors.red, left: 0 }]} />
        <View style={[styles.plusLayer, { backgroundColor: colors.red, right: 0 }]} />
        <View style={styles.plus}>
          <Ionicons name="add" size={26} color="#000" />
        </View>
      </Pressable>

      <Tab
        label="Profile"
        active={current === 'profile'}
        onPress={() => go('profile')}
        icon={current === 'profile' ? 'person' : 'person-outline'}
        avatar={me ? <Avatar user={me} size={24} /> : undefined}
      />
    </View>
  );
}

function Tab(props: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  active: boolean;
  onPress: () => void;
  avatar?: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      style={styles.tab}
      accessibilityRole="tab"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active }}
    >
      {props.avatar ? (
        <View style={[styles.avatar, props.active && styles.avatarActive]}>{props.avatar}</View>
      ) : (
        <Ionicons
          name={props.icon}
          size={25}
          color={props.active ? colors.text : colors.textMuted}
        />
      )}
      <Text style={[styles.label, props.active && styles.labelActive]}>{props.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 8,
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  label: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  labelActive: { color: colors.text },
  avatar: { borderRadius: 14, padding: 1, borderWidth: 1.5, borderColor: 'transparent' },
  avatarActive: { borderColor: colors.text },
  // A white + with red edges on both sides, in the site's red.
  plusWrap: { width: 54, height: 36, marginHorizontal: 12 },
  plusLayer: { position: 'absolute', top: 0, bottom: 0, width: 46, borderRadius: 10 },
  plus: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 4,
    right: 4,
    borderRadius: 10,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
