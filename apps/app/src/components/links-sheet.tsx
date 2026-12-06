import Ionicons from '@expo/vector-icons/Ionicons';
import { type Post, programBySlug } from '@hacktok/shared';
import { router, usePathname } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { confirm } from '@/lib/confirm';
import { reportPost, useDeletePost, useMe } from '@/lib/queries';
import { colors, radius } from '@/theme';

type Props = { post: Post; visible: boolean; onClose: () => void };

const REPORT_REASONS = [
  'Spam or advertising',
  "Not a project, or someone else's work",
  'Inappropriate or unsafe',
  'Harassment',
];

/**
 * The links a poster added (program, demo, code), plus report and delete.
 * Opens over the post instead of leaving it.
 */
export function LinksSheet({ post, visible, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { data: me } = useMe();
  const deletePost = useDeletePost();
  const pathname = usePathname();
  const [reporting, setReporting] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const program = programBySlug(post.program);

  const close = () => {
    setReporting(false);
    setNote(null);
    onClose();
  };
  const open = (url: string) => {
    close();
    WebBrowser.openBrowserAsync(url);
  };

  const sendReport = async (reason: string) => {
    try {
      await reportPost(post.id, reason);
      setReporting(false);
      setNote('Thanks. A moderator will take a look.');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not send the report');
    }
  };

  const remove = async () => {
    const ok = await confirm('Delete this post?', 'It will be gone for good.', 'Delete');
    if (!ok) return;
    try {
      await deletePost.mutateAsync(post.id);
      close();
      // On the post's own page there is nothing left to show; in a feed it just drops out.
      if (pathname.startsWith('/post/')) {
        if (router.canGoBack()) router.back();
        else router.replace('/');
      }
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not delete the post');
    }
  };

  if (reporting) {
    return (
      <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.header}>
            <Text style={styles.title}>What's wrong with this post?</Text>
            <Pressable onPress={() => setReporting(false)} hitSlop={12} accessibilityLabel="Back">
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
          </View>
          {REPORT_REASONS.map((r) => (
            <Pressable
              key={r}
              style={({ pressed }) => [styles.reason, pressed && { opacity: 0.6 }]}
              onPress={() => sendReport(r)}
              accessibilityRole="button"
            >
              <Text style={styles.rowTitle}>{r}</Text>
            </Pressable>
          ))}
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close links" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.header}>
          <Text style={styles.title}>Links</Text>
          <Pressable onPress={close} hitSlop={12} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={colors.text} />
          </Pressable>
        </View>
        {program && (
          <Row
            icon="sparkles"
            color={program.color}
            title={program.name}
            subtitle="More projects from this program"
            onPress={() => {
              close();
              router.push({ pathname: '/program/[slug]', params: { slug: program.slug } });
            }}
          />
        )}
        {post.demoUrl && (
          <Row
            icon="play"
            title="Try the project"
            subtitle={hostOf(post.demoUrl)}
            onPress={() => open(post.demoUrl as string)}
          />
        )}
        {post.repoUrl && (
          <Row
            icon="code-slash"
            title="Source code"
            subtitle={hostOf(post.repoUrl)}
            onPress={() => open(post.repoUrl as string)}
          />
        )}
        {!program && !post.demoUrl && !post.repoUrl && (
          <Text style={styles.empty}>No links on this post.</Text>
        )}
        <View style={styles.footer}>
          {me && !post.mine && (
            <Pressable onPress={() => setReporting(true)} hitSlop={8} accessibilityRole="button">
              <Text style={styles.footerAction}>Report</Text>
            </Pressable>
          )}
          {(post.mine || me?.isAdmin) && (
            <Pressable
              onPress={remove}
              disabled={deletePost.isPending}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={[styles.footerAction, { color: colors.red }]}>Delete post</Text>
            </Pressable>
          )}
        </View>
        {note && <Text style={styles.note}>{note}</Text>}
      </View>
    </Modal>
  );
}

function Row(props: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  color?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
      onPress={props.onPress}
      accessibilityRole="link"
    >
      <View style={[styles.rowIcon, { backgroundColor: props.color ?? colors.surfaceRaised }]}>
        <Ionicons name={props.icon} size={20} color={colors.text} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{props.title}</Text>
        <Text style={styles.rowSubtitle} numberOfLines={1}>
          {props.subtitle}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

function hostOf(url: string) {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return url;
  }
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: 16,
    paddingTop: 12,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  title: { color: colors.text, fontSize: 17, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  rowSubtitle: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  empty: { color: colors.textMuted, paddingVertical: 24, textAlign: 'center' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 16 },
  footerAction: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  note: { color: colors.text, marginTop: 12, textAlign: 'center' },
  reason: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
