import Ionicons from '@expo/vector-icons/Ionicons';
import { type Project, programBySlug } from '@hacktok/shared';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { PostGrid } from '@/components/post-grid';
import { TopBar } from '@/components/top-bar';
import { hostOf, hours } from '@/lib/format';
import { useFeed, useProject } from '@/lib/queries';
import { timeAgo } from '@/lib/time';
import { colors, radius } from '@/theme';

/** A project: what it is, who made it, time spent, and every post about it. */
export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const project = useProject(id);
  const posts = useFeed('new', { project: id }, project.isSuccess);

  if (project.isPending) {
    return (
      <View style={styles.fill}>
        <ActivityIndicator color={colors.text} style={styles.fill} />
        <TopBar back />
      </View>
    );
  }
  if (project.isError) {
    return (
      <View style={styles.fill}>
        <Text style={styles.message}>{project.error.message}</Text>
        <TopBar back />
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <PostGrid
        posts={posts.data?.pages.flatMap((p) => p.posts) ?? []}
        loading={posts.isPending}
        emptyText={project.data.mine ? 'Post an update about this project.' : 'No posts yet.'}
        onEndReached={() => posts.hasNextPage && !posts.isFetchingNextPage && posts.fetchNextPage()}
        bottomInset={insets.bottom}
        header={<Header project={project.data} top={insets.top + 56} />}
      />
      <TopBar back title="Project" />
    </View>
  );
}

function Header({ project: p, top }: { project: Project; top: number }) {
  const program = programBySlug(p.program);
  return (
    <View style={[styles.header, { paddingTop: top }]}>
      <View style={styles.titleRow}>
        <View style={[styles.icon, { backgroundColor: program?.color ?? colors.red }]}>
          <Ionicons name="cube" size={30} color="#fff" />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.title}>{p.title}</Text>
          <Pressable
            style={styles.owner}
            onPress={() =>
              router.push({ pathname: '/u/[username]', params: { username: p.owner.username } })
            }
            accessibilityRole="link"
          >
            <Avatar user={p.owner} size={22} />
            <Text style={styles.ownerName}>@{p.owner.username}</Text>
            {p.owner.verified && <Ionicons name="checkmark-circle" size={14} color={colors.blue} />}
            <Text style={styles.muted}>· started {timeAgo(p.createdAt)}</Text>
          </Pressable>
        </View>
      </View>

      {p.description ? <Text style={styles.description}>{p.description}</Text> : null}

      <View style={styles.stats}>
        {p.hackatime && <HackatimeStat hackatime={p.hackatime} />}
        <View style={styles.stat}>
          <Ionicons name="albums" size={18} color={colors.textMuted} />
          <Text style={styles.statValue}>{p.postCount}</Text>
          <Text style={styles.statLabel}>{p.postCount === 1 ? 'post' : 'posts'}</Text>
        </View>
      </View>

      {program && (
        <Pressable
          style={({ pressed }) => [styles.program, pressed && { opacity: 0.7 }]}
          onPress={() =>
            router.push({ pathname: '/program/[slug]', params: { slug: program.slug } })
          }
          accessibilityRole="link"
        >
          <View style={[styles.dot, { backgroundColor: program.color }]} />
          <Text style={styles.programText}>
            Built for <Text style={{ fontWeight: '800' }}>{program.name}</Text>
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      )}

      <View style={styles.buttons}>
        {p.demoUrl && (
          <LinkButton
            icon="play"
            label="Try it"
            sub={hostOf(p.demoUrl)}
            onPress={() => WebBrowser.openBrowserAsync(p.demoUrl as string)}
            primary
          />
        )}
        {p.repoUrl && (
          <LinkButton
            icon="code-slash"
            label="Code"
            sub={hostOf(p.repoUrl)}
            onPress={() => WebBrowser.openBrowserAsync(p.repoUrl as string)}
          />
        )}
      </View>

      {p.mine && (
        <View style={styles.buttons}>
          <LinkButton
            icon="add"
            label="Post an update"
            onPress={() => router.push({ pathname: '/new', params: { project: p.id } })}
          />
          <LinkButton
            icon="create-outline"
            label="Edit"
            onPress={() => router.push({ pathname: '/project/edit', params: { id: p.id } })}
          />
        </View>
      )}

      <Text style={styles.section}>Posts</Text>
    </View>
  );
}

function HackatimeStat({ hackatime }: { hackatime: NonNullable<Project['hackatime']> }) {
  const known = hackatime.status === 'ok' && hackatime.seconds !== null;
  const note =
    hackatime.status === 'private'
      ? 'stats are private'
      : hackatime.status === 'missing'
        ? 'not found'
        : known
          ? 'on Hackatime'
          : 'Hackatime';
  return (
    <View style={[styles.stat, styles.hackatime]}>
      <Ionicons name="time" size={18} color={colors.green} />
      <Text style={styles.statValue}>{known ? hours(hackatime.seconds as number) : '–'}</Text>
      <Text style={styles.statLabel}>{note}</Text>
    </View>
  );
}

function LinkButton(props: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  sub?: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.linkButton,
        props.primary && styles.linkPrimary,
        pressed && { opacity: 0.75 },
      ]}
      accessibilityRole="button"
    >
      <Ionicons name={props.icon} size={18} color={colors.text} />
      <View style={{ flexShrink: 1 }}>
        <Text style={styles.linkLabel}>{props.label}</Text>
        {props.sub && (
          <Text style={styles.linkSub} numberOfLines={1}>
            {props.sub}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  message: { color: colors.textMuted, textAlign: 'center', marginTop: 140 },
  header: { paddingHorizontal: 16, paddingBottom: 12, gap: 14 },
  titleRow: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  owner: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  ownerName: { color: colors.text, fontWeight: '700' },
  muted: { color: colors.textMuted, fontSize: 13 },
  description: { color: colors.text, fontSize: 15, lineHeight: 21 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 12,
  },
  hackatime: { borderWidth: 1, borderColor: 'rgba(51,214,166,0.35)' },
  statValue: { color: colors.text, fontSize: 20, fontWeight: '800' },
  statLabel: { color: colors.textMuted, fontSize: 13 },
  program: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 12,
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  programText: { color: colors.text, flex: 1 },
  buttons: { flexDirection: 'row', gap: 10 },
  linkButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
  },
  linkPrimary: { backgroundColor: colors.red },
  linkLabel: { color: colors.text, fontWeight: '700' },
  linkSub: { color: 'rgba(255,255,255,0.7)', fontSize: 12 },
  section: {
    color: colors.textMuted,
    fontWeight: '700',
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 6,
  },
});
