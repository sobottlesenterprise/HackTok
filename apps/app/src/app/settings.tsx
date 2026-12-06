import Ionicons from '@expo/vector-icons/Ionicons';
import { LIMITS, type Me, UpdateProfile } from '@hacktok/shared';
import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Field, form } from '@/components/form';
import { signOut } from '@/lib/auth-client';
import { confirm } from '@/lib/confirm';
import { HOME } from '@/lib/home';
import { keys, useMe, useUpdateProfile } from '@/lib/queries';
import { colors, radius } from '@/theme';

export default function Settings() {
  const insets = useSafeAreaInsets();
  const me = useMe();

  if (me.isPending) return <ActivityIndicator color={colors.text} style={styles.fill} />;
  if (!me.data) return <Redirect href="/sign-in" />;

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace(HOME))}
          hitSlop={12}
          accessibilityLabel="Close settings"
        >
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={{ width: 26 }} />
      </View>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        <ProfileForm me={me.data} />
        <Privacy me={me.data} />
        <Account me={me.data} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Name, username, bio and links, saved together. */
function ProfileForm({ me }: { me: Me }) {
  const update = useUpdateProfile();
  const [name, setName] = useState(me.name);
  const [username, setUsername] = useState(me.username);
  const [bio, setBio] = useState(me.bio);
  const [links, setLinks] = useState<string[]>(
    [...me.links, '', '', ''].slice(0, LIMITS.profileLinks),
  );
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const save = () => {
    setNote(null);
    const parsed = UpdateProfile.safeParse({
      name,
      username,
      bio,
      links: links.map((l) => l.trim()).filter(Boolean),
    });
    if (!parsed.success) {
      setNote({ ok: false, text: parsed.error.issues[0]?.message ?? 'Check the details' });
      return;
    }
    update.mutate(parsed.data, {
      onSuccess: () => setNote({ ok: true, text: 'Saved' }),
      onError: (e) => setNote({ ok: false, text: e.message }),
    });
  };

  return (
    <Section title="Profile">
      <Field label="Name">
        <TextInput
          style={form.input}
          value={name}
          onChangeText={setName}
          maxLength={LIMITS.name}
          placeholderTextColor={colors.textMuted}
        />
      </Field>
      <Field label="Username" hint="3–24 lowercase letters, numbers or underscores.">
        <TextInput
          style={form.input}
          value={username}
          onChangeText={(t) => setUsername(t.toLowerCase())}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={24}
        />
      </Field>
      <Field label="Bio">
        <TextInput
          style={[form.input, form.multiline]}
          value={bio}
          onChangeText={setBio}
          maxLength={LIMITS.bio}
          placeholder="What do you like to build?"
          placeholderTextColor={colors.textMuted}
          multiline
        />
      </Field>
      <Field label="Links" hint="Your site, GitHub, portfolio…">
        {links.map((l, i) => (
          <TextInput
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed number of inputs.
            key={i}
            style={form.input}
            value={l}
            onChangeText={(t) => setLinks((all) => all.map((x, j) => (j === i ? t : x)))}
            placeholder="https://"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="url"
            accessibilityLabel={`Link ${i + 1}`}
          />
        ))}
      </Field>
      {note && (
        <Text style={[styles.note, { color: note.ok ? colors.green : colors.red }]}>
          {note.text}
        </Text>
      )}
      <Pressable
        style={({ pressed }) => [form.button, pressed && { opacity: 0.8 }]}
        onPress={save}
        disabled={update.isPending}
        accessibilityRole="button"
      >
        <Text style={form.buttonText}>{update.isPending ? 'Saving…' : 'Save profile'}</Text>
      </Pressable>
    </Section>
  );
}

function Privacy({ me }: { me: Me }) {
  const update = useUpdateProfile();
  const showSlack = !me.hideSlack;
  return (
    <Section title="Privacy">
      <Row
        icon="logo-slack"
        label="Show Slack button"
        sub={
          me.slackId
            ? 'Lets people message you in the Hack Club Slack from your profile.'
            : 'Your Hack Club account has no Slack linked.'
        }
        right={
          <Switch
            value={showSlack && Boolean(me.slackId)}
            disabled={!me.slackId || update.isPending}
            onValueChange={(v) => update.mutate({ hideSlack: !v })}
            trackColor={{ true: colors.green, false: colors.border }}
            accessibilityLabel="Show Slack button on my profile"
          />
        }
      />
      <Row
        icon="bookmark"
        label="Saved posts"
        sub="Only you can see what you saved."
        onPress={() =>
          router.push({ pathname: '/u/[username]', params: { username: me.username } })
        }
      />
    </Section>
  );
}

function Account({ me }: { me: Me }) {
  const qc = useQueryClient();
  const out = async () => {
    const ok = await confirm(
      'Sign out?',
      'You can sign back in with Hack Club any time.',
      'Sign out',
    );
    if (!ok) return;
    await signOut();
    qc.setQueryData(keys.me, null);
    qc.invalidateQueries();
    router.dismissAll?.();
    router.replace(HOME);
  };
  return (
    <Section title="Account">
      <Row icon="mail" label="Email" sub={me.email} />
      <Row
        icon="shield-checkmark"
        label="Hack Club verification"
        sub={me.verified ? 'Verified' : 'Not verified yet'}
      />
      {me.isAdmin && (
        <Row
          icon="flag"
          label="Reported posts"
          sub="Moderation"
          onPress={() => router.push('/admin')}
        />
      )}
      <Row icon="log-out" label="Sign out" danger onPress={out} />
      <Text style={styles.version}>
        HackTok {Constants.expoConfig?.version ?? ''} · made for Hack Club
      </Text>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function Row(props: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  sub?: string;
  right?: ReactNode;
  onPress?: () => void;
  danger?: boolean;
}) {
  const content = (
    <>
      <Ionicons name={props.icon} size={20} color={props.danger ? colors.red : colors.textMuted} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.rowLabel, props.danger && { color: colors.red }]}>{props.label}</Text>
        {props.sub && <Text style={styles.rowSub}>{props.sub}</Text>}
      </View>
      {props.right ??
        (props.onPress && <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />)}
    </>
  );
  return props.onPress ? (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
      onPress={props.onPress}
      accessibilityRole="button"
    >
      {content}
    </Pressable>
  ) : (
    <View style={styles.row}>{content}</View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  headerTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  body: { padding: 16, gap: 24, width: '100%', maxWidth: 560, alignSelf: 'center' },
  section: { gap: 8 },
  sectionTitle: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sectionBody: { gap: 14, backgroundColor: colors.surface, borderRadius: radius.md, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 2 },
  rowLabel: { color: colors.text, fontWeight: '600', fontSize: 15 },
  rowSub: { color: colors.textMuted, fontSize: 13, lineHeight: 17 },
  note: { textAlign: 'center', fontWeight: '600' },
  version: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 4 },
});
