import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feed } from '@/components/feed';
import { TopBar } from '@/components/top-bar';
import type { FeedSort } from '@/lib/queries';
import { colors } from '@/theme';

const TABS: { sort: FeedSort; label: string }[] = [
  { sort: 'hot', label: 'For You' },
  { sort: 'new', label: 'New' },
];

export default function Home() {
  const [sort, setSort] = useState<FeedSort>('hot');
  return (
    <View style={styles.fill}>
      <Feed key={sort} sort={sort} />
      <TopBar>
        <View style={styles.tabs} accessibilityRole="tablist">
          {TABS.map((t) => (
            <Pressable
              key={t.sort}
              onPress={() => setSort(t.sort)}
              accessibilityRole="tab"
              accessibilityState={{ selected: sort === t.sort }}
              hitSlop={8}
            >
              <Text style={[styles.tab, sort === t.sort && styles.tabActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
      </TopBar>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  tabs: { flexDirection: 'row', gap: 18 },
  tab: {
    color: colors.textMuted,
    fontSize: 16,
    fontWeight: '700',
    paddingBottom: 4,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 4,
  },
  tabActive: { color: colors.text, borderBottomWidth: 2, borderBottomColor: colors.text },
});
