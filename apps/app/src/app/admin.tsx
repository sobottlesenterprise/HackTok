import type { ReportedPost } from '@hacktok/shared';
import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TopBar } from '@/components/top-bar';
import { HOME } from '@/lib/home';
import { useMe, useReports, useSetPostStatus } from '@/lib/queries';
import { colors, radius } from '@/theme';

/** Moderators: posts people reported, with hide and restore. */
export default function Moderation() {
  const insets = useSafeAreaInsets();
  const me = useMe();
  const reports = useReports(Boolean(me.data?.isAdmin));
  const setStatus = useSetPostStatus();

  if (me.isPending) return <ActivityIndicator color={colors.text} style={styles.fill} />;
  if (!me.data?.isAdmin) return <Redirect href={HOME} />;

  return (
    <View style={[styles.fill, { paddingTop: insets.top + 56 }]}>
      {reports.isPending ? (
        <ActivityIndicator color={colors.text} style={styles.fill} />
      ) : reports.isError ? (
        <Text style={styles.message}>{reports.error.message}</Text>
      ) : (
        <FlatList
          data={reports.data}
          keyExtractor={(r) => r.post.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.message}>Nothing reported. Nice.</Text>}
          refreshing={reports.isRefetching}
          onRefresh={() => reports.refetch()}
          renderItem={({ item }) => (
            <ReportRow
              item={item}
              busy={setStatus.isPending && setStatus.variables?.postId === item.post.id}
              onSet={(status) => setStatus.mutate({ postId: item.post.id, status })}
            />
          )}
        />
      )}
      {setStatus.error && <Text style={styles.error}>{setStatus.error.message}</Text>}
      <TopBar back title="Reports" />
    </View>
  );
}

function ReportRow(props: {
  item: ReportedPost;
  busy: boolean;
  onSet: (status: 'live' | 'hidden') => void;
}) {
  const { post, status, reportCount, reasons } = props.item;
  const hidden = status === 'hidden';
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => router.push({ pathname: '/post/[id]', params: { id: post.id } })}
        accessibilityLabel={`Open ${post.title}`}
      >
        <Image source={post.thumbUrl ? { uri: post.thumbUrl } : undefined} style={styles.thumb} />
      </Pressable>
      <View style={styles.rowBody}>
        <Text style={styles.title} numberOfLines={1}>
          {post.title}
        </Text>
        <Text style={styles.meta}>
          @{post.author.username} · {reportCount} {reportCount === 1 ? 'report' : 'reports'} ·{' '}
          <Text style={{ color: hidden ? colors.red : colors.textMuted }}>
            {hidden ? 'hidden' : 'still live'}
          </Text>
        </Text>
        {tally(reasons).map(([reason, n]) => (
          <Text key={reason} style={styles.reason} numberOfLines={2}>
            {reason}
            {n > 1 ? ` (×${n})` : ''}
          </Text>
        ))}
        <View style={styles.buttons}>
          <Pressable
            style={[styles.button, hidden ? styles.restore : styles.hide]}
            onPress={() => props.onSet(hidden ? 'live' : 'hidden')}
            disabled={props.busy}
            accessibilityRole="button"
          >
            <Text style={styles.buttonText}>
              {props.busy ? '...' : hidden ? 'Restore and clear reports' : 'Hide'}
            </Text>
          </Pressable>
          {hidden && <Text style={styles.hint}>Delete it from the post's Links menu.</Text>}
        </View>
      </View>
    </View>
  );
}

/** Each distinct reason once, most common first. */
function tally(reasons: string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const r of reasons) counts.set(r, (counts.get(r) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 16, gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
  message: { color: colors.textMuted, textAlign: 'center', marginTop: 40 },
  error: { color: colors.red, textAlign: 'center', padding: 12 },
  row: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  thumb: { width: 72, height: 128, borderRadius: radius.sm, backgroundColor: colors.surfaceRaised },
  rowBody: { flex: 1, gap: 4 },
  title: { color: colors.text, fontWeight: '700', fontSize: 15 },
  meta: { color: colors.textMuted, fontSize: 13 },
  reason: { color: colors.text, fontSize: 13, fontStyle: 'italic' },
  buttons: { marginTop: 8, gap: 6, alignItems: 'flex-start' },
  button: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill },
  hide: { backgroundColor: colors.red },
  restore: { backgroundColor: colors.surfaceRaised },
  buttonText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  hint: { color: colors.textMuted, fontSize: 12 },
});
