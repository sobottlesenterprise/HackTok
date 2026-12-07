import { router, useIsFocused } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feed } from '@/components/feed';
import { Logo } from '@/components/logo';
import { TopBar } from '@/components/top-bar';
import { type FeedSort, useMe } from '@/lib/queries';
import { colors, radius } from '@/theme';

const TABS: { sort: FeedSort; label: string }[] = [
  { sort: 'following', label: 'Following' },
  { sort: 'hot', label: 'For You' },
  { sort: 'new', label: 'New' },
];

export default function Home() {
  const [sort, setSort] = useState<FeedSort>('hot');
  const { data: me, isPending } = useMe();
  // Stop playback while another tab or screen is in front.
  const focused = useIsFocused();

  if (isPending) {
    return (
      <View style={styles.fill}>
        <ActivityIndicator color={colors.text} style={styles.center} />
      </View>
    );
  }
  if (!me) {
    return (
      <View style={styles.landing}>
        <Logo height={58} />
        <Text style={styles.brand}>HackTok</Text>
        <Text style={styles.tagline}>What Hack Clubbers shipped, one swipe at a time.</Text>
        <Text style={styles.description}>
          Sign in with your Hack Club account to see projects from the community.
        </Text>
        <Pressable style={styles.signIn} onPress={() => router.push('/sign-in')}>
          <Text style={styles.signInText}>Sign in with Hack Club</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <Feed
        key={sort}
        sort={sort}
        paused={!focused}
        emptyText={
          sort === 'following'
            ? "Nobody you follow has posted yet. Tap Follow next to someone's name in For You."
            : 'Nothing here yet.'
        }
        emptyAction={
          sort === 'following' ? (
            <Pressable style={styles.button} onPress={() => setSort('hot')}>
              <Text style={styles.buttonText}>Go to For You</Text>
            </Pressable>
          ) : undefined
        }
      />
      <TopBar>
        <View style={styles.tabs} accessibilityRole="tablist">
          {TABS.map((t) => (
            <Pressable
              key={t.sort}
              onPress={() => setSort(t.sort)}
              accessibilityRole="tab"
              accessibilityState={{ selected: sort === t.sort }}
              hitSlop={8}
              style={styles.tabHit}
            >
              <Text style={[styles.tab, sort === t.sort && styles.tabActive]}>{t.label}</Text>
              <View style={[styles.underline, sort === t.sort && styles.underlineActive]} />
            </Pressable>
          ))}
        </View>
      </TopBar>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1 },
  landing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 18,
    backgroundColor: colors.bg,
  },
  brand: { color: colors.text, fontSize: 42, fontWeight: '900' },
  tagline: { color: colors.text, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  description: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  signIn: {
    marginTop: 10,
    backgroundColor: colors.red,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: radius.pill,
  },
  signInText: { color: colors.text, fontWeight: '700', fontSize: 16 },
  tabs: { flexDirection: 'row', gap: 16 },
  tabHit: { alignItems: 'center' },
  tab: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 15,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 4,
  },
  tabActive: { color: colors.text },
  underline: { marginTop: 4, height: 2.5, width: 20, borderRadius: 2 },
  underlineActive: { backgroundColor: colors.text },
  button: {
    marginTop: 12,
    backgroundColor: colors.red,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: radius.pill,
  },
  buttonText: { color: colors.text, fontWeight: '700' },
});
