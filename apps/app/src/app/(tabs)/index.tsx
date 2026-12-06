import { router, useIsFocused } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feed } from '@/components/feed';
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

  let body: React.ReactNode;
  if (sort === 'following' && !me) {
    body = isPending ? null : (
      <Empty
        title="See who you follow"
        text="Sign in to follow Hack Clubbers and keep up with what they ship."
        action="Sign in with Hack Club"
        onPress={() => router.push('/sign-in')}
      />
    );
  } else {
    body = (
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
    );
  }

  return (
    <View style={styles.fill}>
      {body}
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

function Empty(props: { title: string; text: string; action: string; onPress: () => void }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{props.title}</Text>
      <Text style={styles.emptyText}>{props.text}</Text>
      <Pressable style={styles.button} onPress={props.onPress}>
        <Text style={styles.buttonText}>{props.action}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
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
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 },
  emptyTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  emptyText: { color: colors.textMuted, textAlign: 'center', lineHeight: 20 },
  button: {
    marginTop: 12,
    backgroundColor: colors.red,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: radius.pill,
  },
  buttonText: { color: colors.text, fontWeight: '700' },
});
