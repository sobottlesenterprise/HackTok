import Ionicons from '@expo/vector-icons/Ionicons';
import type { Profile, Project } from '@hacktok/shared';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { compact, hostOf, hours } from '@/lib/format';
import {
  type FeedSort,
  useFeed,
  useFollow,
  useMe,
  useProfile,
  useUserProjects,
} from '@/lib/queries';
import { colors, radius } from '@/theme';
import { Avatar } from './avatar';
import { PostGrid } from './post-grid';
import { TopBar } from './top-bar';

type Tab = 'posts' | 'projects' | 'saved';

/**
 * Someone's profile: counts, bio, links, Follow and Slack, then their posts in a grid.
 * `back` is false on the Profile tab, which has no screen to go back to.
 */
export function ProfileView({ username, back = true }: { username: string; back?: boolean }) {
  const insets = useSafeAreaInsets();
  const profile = useProfile(username);
  const [tab, setTab] = useState<Tab>('posts');
  const isMe = profile.data?.isMe ?? false;

  const sort: FeedSort = tab === 'saved' ? 'saved' : 'new';
  const posts = useFeed(
    sort,
    tab === 'saved' ? {} : { user: username },
    profile.isSuccess && tab !== 'projects',
  );
  const projects = useUserProjects(tab === 'projects' ? username : undefined);

  const topBar = (
    <TopBar
      back={back}
      title={`@${username}`}
      right={
        isMe ? (
          <Pressable
            onPress={() => router.push('/settings')}
            hitSlop={12}
            accessibilityLabel="Settings"
            accessibilityRole="button"
          >
            <Ionicons name="settings-outline" size={25} color={colors.text} />
          </Pressable>
        ) : undefined
      }
    />
  );

  if (profile.isPending || profile.isError) {
    return (
      <View style={styles.fill}>
        {profile.isPending ? (
          <ActivityIndicator color={colors.text} style={styles.fill} />
        ) : (
          <Text style={styles.message}>{profile.error.message}</Text>
        )}
        {topBar}
      </View>
    );
  }

  const header = <Header profile={profile.data} top={insets.top + 56} tab={tab} onTab={setTab} />;

  return (
    <View style={styles.fill}>
      {tab === 'projects' ? (
        <FlatList
          data={projects.data ?? []}
          keyExtractor={(p) => p.id}
          ListHeaderComponent={header}
          contentContainerStyle={[styles.projectList, { paddingBottom: insets.bottom + 24 }]}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          ListEmptyComponent={
            projects.isPending ? (
              <ActivityIndicator color={colors.text} style={{ marginTop: 32 }} />
            ) : (
              <EmptyProjects mine={isMe} />
            )
          }
          renderItem={({ item }) => <ProjectRow project={item} />}
        />
      ) : (
        <PostGrid
          key={tab}
          posts={posts.data?.pages.flatMap((p) => p.posts) ?? []}
          loading={posts.isPending}
          header={header}
          emptyText={
            tab === 'saved'
              ? 'Tap the bookmark on a post to save it here. Only you can see your saved posts.'
              : isMe
                ? 'Share your first project with the + button.'
                : 'No posts yet.'
          }
          onEndReached={() =>
            posts.hasNextPage && !posts.isFetchingNextPage && posts.fetchNextPage()
          }
          bottomInset={insets.bottom}
        />
      )}
      {topBar}
    </View>
  );
}

function Header(props: { profile: Profile; top: number; tab: Tab; onTab: (t: Tab) => void }) {
  const { profile: p, top } = props;
  const { data: me } = useMe();
  const follow = useFollow();

  const toggleFollow = () => {
    if (!me) return router.push('/sign-in');
    follow.mutate({ username: p.user.username, userId: p.user.id, follow: !p.followedByMe });
  };

  const tabs: { key: Tab; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
    { key: 'posts', icon: 'grid', label: 'Posts' },
    { key: 'projects', icon: 'cube', label: 'Projects' },
    ...(p.isMe ? [{ key: 'saved' as const, icon: 'bookmark' as const, label: 'Saved' }] : []),
  ];

  return (
    <View style={{ paddingTop: top }}>
      <View style={styles.head}>
        <View style={styles.topRow}>
          <Avatar user={p.user} size={84} />
          <View style={styles.counts}>
            <Count value={p.postCount} label={p.postCount === 1 ? 'post' : 'posts'} />
            <Count
              value={p.followerCount}
              label={p.followerCount === 1 ? 'follower' : 'followers'}
            />
            <Count value={p.followingCount} label="following" />
          </View>
        </View>

        <View style={styles.nameRow}>
          <Text style={styles.name}>{p.user.name}</Text>
          {p.user.verified && <Ionicons name="checkmark-circle" size={16} color={colors.blue} />}
        </View>
        {p.user.bio ? <Text style={styles.bio}>{p.user.bio}</Text> : null}
        {p.links.map((url) => (
          <Pressable
            key={url}
            style={styles.link}
            onPress={() => WebBrowser.openBrowserAsync(url)}
            accessibilityRole="link"
          >
            <Ionicons name="link" size={15} color={colors.blue} />
            <Text style={styles.linkText} numberOfLines={1}>
              {hostOf(url)}
            </Text>
          </Pressable>
        ))}

        <View style={styles.buttons}>
          {p.isMe ? (
            <>
              <Button label="Edit profile" onPress={() => router.push('/settings')} />
              <Button label="New project" onPress={() => router.push('/project/edit')} />
            </>
          ) : (
            <>
              <Button
                label={p.followedByMe ? 'Following' : 'Follow'}
                primary={!p.followedByMe}
                onPress={toggleFollow}
                disabled={follow.isPending}
              />
              {p.slackUrl && (
                <Button
                  label="Slack"
                  icon="logo-slack"
                  onPress={() => Linking.openURL(p.slackUrl as string)}
                />
              )}
            </>
          )}
        </View>
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map((t) => {
          const active = props.tab === t.key;
          return (
            <Pressable
              key={t.key}
              style={[styles.tab, active && styles.tabActive]}
              onPress={() => props.onTab(t.key)}
              accessibilityRole="tab"
              accessibilityLabel={t.label}
              accessibilityState={{ selected: active }}
            >
              <Ionicons
                name={active ? t.icon : (`${t.icon}-outline` as keyof typeof Ionicons.glyphMap)}
                size={22}
                color={active ? colors.text : colors.textMuted}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Count({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.count}>
      <Text style={styles.countValue}>{compact(value)}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

function Button(props: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      style={({ pressed }) => [
        styles.button,
        props.primary && styles.buttonPrimary,
        pressed && { opacity: 0.75 },
      ]}
      accessibilityRole="button"
    >
      {props.icon && <Ionicons name={props.icon} size={16} color={colors.text} />}
      <Text style={styles.buttonText}>{props.label}</Text>
    </Pressable>
  );
}

function ProjectRow({ project: p }: { project: Project }) {
  const time =
    p.hackatime?.status === 'ok' && p.hackatime.seconds !== null
      ? hours(p.hackatime.seconds)
      : null;
  return (
    <Pressable
      style={({ pressed }) => [styles.projectRow, pressed && { opacity: 0.75 }]}
      onPress={() => router.push({ pathname: '/project/[id]', params: { id: p.id } })}
      accessibilityRole="link"
    >
      <View style={styles.projectIcon}>
        <Ionicons name="cube" size={22} color="#fff" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.projectTitle} numberOfLines={1}>
          {p.title}
        </Text>
        <Text style={styles.projectMeta} numberOfLines={1}>
          {p.postCount} {p.postCount === 1 ? 'post' : 'posts'}
          {time ? ` · ${time} on Hackatime` : ''}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

function EmptyProjects({ mine }: { mine: boolean }) {
  return (
    <View style={styles.emptyProjects}>
      <Text style={styles.message}>
        {mine
          ? 'Projects group your posts about one build, with hours from Hackatime.'
          : 'No projects yet.'}
      </Text>
      {mine && (
        <Button label="Create a project" primary onPress={() => router.push('/project/edit')} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  message: { color: colors.textMuted, textAlign: 'center', marginTop: 24, paddingHorizontal: 24 },
  head: { paddingHorizontal: 16, gap: 8, paddingBottom: 14 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  counts: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  count: { alignItems: 'center' },
  countValue: { color: colors.text, fontSize: 18, fontWeight: '800' },
  countLabel: { color: colors.textMuted, fontSize: 13 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  bio: { color: colors.text, lineHeight: 20 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start' },
  linkText: { color: colors.blue, fontWeight: '600' },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 8 },
  button: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceRaised,
  },
  buttonPrimary: { backgroundColor: colors.red },
  buttonText: { color: colors.text, fontWeight: '700' },
  tabs: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    marginBottom: 2,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1.5,
    borderBottomColor: 'transparent',
  },
  tabActive: { borderBottomColor: colors.text },
  projectList: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  projectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 12,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  projectIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectTitle: { color: colors.text, fontWeight: '700', fontSize: 15 },
  projectMeta: { color: colors.textMuted, fontSize: 13 },
  emptyProjects: { alignItems: 'center', gap: 16, paddingHorizontal: 40 },
});
