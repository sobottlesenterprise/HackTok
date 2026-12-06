import Ionicons from '@expo/vector-icons/Ionicons';
import { LIMITS, ProjectDetails } from '@hacktok/shared';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Field, form, ProgramChips } from '@/components/form';
import { confirm } from '@/lib/confirm';
import { HOME } from '@/lib/home';
import {
  useDeleteProject,
  useHackatimeProjects,
  useMe,
  useProject,
  useSaveProject,
} from '@/lib/queries';
import { colors, radius } from '@/theme';

/** Create a project (no id) or edit one of mine (?id=...). */
export default function EditProject() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const insets = useSafeAreaInsets();
  const me = useMe();
  const existing = useProject(id ?? '');
  const save = useSaveProject(id);
  const remove = useDeleteProject();
  const hackatime = useHackatimeProjects(Boolean(me.data));

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [program, setProgram] = useState<string | undefined>();
  const [demoUrl, setDemoUrl] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [hackatimeProject, setHackatimeProject] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Fill the form once when editing.
  const loaded = id ? existing.data : undefined;
  useEffect(() => {
    if (!loaded) return;
    setTitle(loaded.title);
    setDescription(loaded.description);
    setProgram(loaded.program ?? undefined);
    setDemoUrl(loaded.demoUrl ?? '');
    setRepoUrl(loaded.repoUrl ?? '');
    setHackatimeProject(loaded.hackatime?.project ?? '');
  }, [loaded]);

  if (me.isPending || (id && existing.isPending)) {
    return <ActivityIndicator color={colors.text} style={styles.fill} />;
  }
  if (!me.data) return <Redirect href="/sign-in" />;

  const close = () => (router.canGoBack() ? router.back() : router.replace(HOME));

  const submit = () => {
    setError(null);
    const parsed = ProjectDetails.safeParse({
      title,
      description,
      program,
      demoUrl,
      repoUrl,
      hackatimeProject,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the details');
      return;
    }
    save.mutate(parsed.data, {
      onSuccess: ({ project }) =>
        id ? close() : router.replace({ pathname: '/project/[id]', params: { id: project.id } }),
      onError: (e) => setError(e.message),
    });
  };

  const onDelete = async () => {
    if (!id) return;
    const ok = await confirm(
      'Delete this project?',
      'Its posts stay on your profile, just no longer grouped.',
      'Delete',
    );
    if (!ok) return;
    remove.mutate(id, {
      onSuccess: () => router.replace(HOME),
      onError: (e) => setError(e.message),
    });
  };

  const suggestions = (hackatime.data?.projects ?? []).filter(
    (n) =>
      n.toLowerCase().includes(hackatimeProject.trim().toLowerCase()) && n !== hackatimeProject,
  );
  const hackatimeHint =
    hackatime.data?.status === 'unlinked'
      ? "Hack Club didn't share a Slack ID for you, so Hackatime can't be looked up."
      : hackatime.data?.status === 'private'
        ? 'Your Hackatime stats are private. Make them public on hackatime.hackclub.com to show hours.'
        : 'Shows how many hours you have coded on it. Pick one of your Hackatime projects.';

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={close} hitSlop={12} accessibilityLabel="Cancel">
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{id ? 'Edit project' : 'New project'}</Text>
        <Pressable onPress={submit} disabled={save.isPending} hitSlop={12}>
          <Text style={[styles.done, save.isPending && { opacity: 0.5 }]}>
            {id ? 'Save' : 'Create'}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Field label="Title" required>
          <TextInput
            style={form.input}
            value={title}
            onChangeText={setTitle}
            maxLength={LIMITS.title}
            placeholder="What are you building?"
            placeholderTextColor={colors.textMuted}
          />
        </Field>

        <Field label="Description">
          <TextInput
            style={[form.input, form.multiline]}
            value={description}
            onChangeText={setDescription}
            maxLength={LIMITS.projectDescription}
            placeholder="What it does and why you're making it"
            placeholderTextColor={colors.textMuted}
            multiline
          />
        </Field>

        <Field label="Hack Club program" hint="Optional. Links the project to the program's page.">
          <ProgramChips value={program} onChange={setProgram} />
        </Field>

        <Field label="Hackatime project" hint={hackatimeHint}>
          <TextInput
            style={form.input}
            value={hackatimeProject}
            onChangeText={setHackatimeProject}
            placeholder="e.g. my-robot-arm"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {hackatime.isFetching && <ActivityIndicator color={colors.textMuted} />}
          {suggestions.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={form.chips}
              keyboardShouldPersistTaps="handled"
            >
              {suggestions.slice(0, 12).map((n) => (
                <Pressable key={n} style={styles.suggestion} onPress={() => setHackatimeProject(n)}>
                  <Ionicons name="time-outline" size={14} color={colors.green} />
                  <Text style={form.chipText}>{n}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </Field>

        <Field label="Link to try it">
          <TextInput
            style={form.input}
            value={demoUrl}
            onChangeText={setDemoUrl}
            placeholder="https://"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="url"
          />
        </Field>

        <Field label="Code">
          <TextInput
            style={form.input}
            value={repoUrl}
            onChangeText={setRepoUrl}
            placeholder="https://github.com/..."
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="url"
          />
        </Field>

        {error && <Text style={form.error}>{error}</Text>}

        <Pressable
          style={({ pressed }) => [form.button, pressed && { opacity: 0.8 }]}
          onPress={submit}
          disabled={save.isPending}
          accessibilityRole="button"
        >
          <Text style={form.buttonText}>
            {save.isPending ? 'Saving…' : id ? 'Save changes' : 'Create project'}
          </Text>
        </Pressable>

        {id && (
          <Pressable onPress={onDelete} style={styles.delete} accessibilityRole="button">
            <Text style={styles.deleteText}>Delete project</Text>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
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
  done: { color: colors.red, fontSize: 16, fontWeight: '700' },
  body: { padding: 16, gap: 18, width: '100%', maxWidth: 560, alignSelf: 'center' },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(51,214,166,0.35)',
  },
  delete: { alignItems: 'center', padding: 12 },
  deleteText: { color: colors.red, fontWeight: '600' },
});
