import Ionicons from '@expo/vector-icons/Ionicons';
import { LIMITS, PostDetails } from '@hacktok/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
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
import { WebVideoRecorder } from '@/components/web-video-recorder';
import { HOME } from '@/lib/home';
import { keys, useMe, useUserProjects } from '@/lib/queries';
import {
  type Draft,
  type LocalFile,
  PickError,
  pickImages,
  pickVideo,
  publish,
} from '@/lib/upload';
import { colors, radius } from '@/theme';

type Kind = Draft['kind'];

export default function NewPost() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const me = useMe();
  const params = useLocalSearchParams<{ project?: string }>();
  const projects = useUserProjects(me.data?.username);

  const [kind, setKind] = useState<Kind>('video');
  const [video, setVideo] = useState<{ video: LocalFile; thumb: LocalFile | null } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [slides, setSlides] = useState<LocalFile[]>([]);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [projectId, setProjectId] = useState<string | undefined>(params.project);
  const [demoUrl, setDemoUrl] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [picking, setPicking] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (me.isPending) return <ActivityIndicator color={colors.text} style={styles.fill} />;
  if (!me.data) return <Redirect href="/sign-in" />;

  const busy = progress !== null;
  const hasMedia = kind === 'video' ? Boolean(video) : slides.length > 0;

  const pick = async () => {
    setError(null);
    setPicking(true);
    try {
      if (kind === 'video') {
        const picked = await pickVideo();
        if (picked) setVideo(picked);
      } else {
        const picked = await pickImages(LIMITS.slides - slides.length);
        setSlides((s) => [...s, ...picked].slice(0, LIMITS.slides));
      }
    } catch (e) {
      setError(e instanceof PickError ? e.message : 'Could not open that file.');
    } finally {
      setPicking(false);
    }
  };

  const submit = async () => {
    setError(null);
    const parsed = PostDetails.safeParse({ title, caption, demoUrl, repoUrl, projectId });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the details');
      return;
    }
    const draft: Draft | null =
      kind === 'video'
        ? video && { kind: 'video', ...video }
        : slides.length
          ? { kind: 'slideshow', slides }
          : null;
    if (!draft) {
      setError(kind === 'video' ? 'Choose a video first' : 'Choose at least one image');
      return;
    }
    setProgress(0);
    try {
      const post = await publish(draft, parsed.data, setProgress);
      qc.invalidateQueries({ queryKey: ['feed'] });
      qc.invalidateQueries({ queryKey: keys.user(me.data?.username ?? '') });
      if (projectId) qc.invalidateQueries({ queryKey: keys.project(projectId) });
      router.replace({ pathname: '/post/[id]', params: { id: post.id } });
    } catch (e) {
      setProgress(null);
      setError(e instanceof Error ? e.message : 'Could not post. Try again.');
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace(HOME))}
          hitSlop={12}
          accessibilityLabel="Cancel"
          disabled={busy}
        >
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>New post</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 120 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.segment}>
          {(['video', 'slideshow'] as const).map((k) => (
            <Pressable
              key={k}
              style={[styles.segmentItem, kind === k && styles.segmentActive]}
              onPress={() => {
                setCameraOpen(false);
                setKind(k);
              }}
              disabled={busy}
              accessibilityRole="tab"
              accessibilityState={{ selected: kind === k }}
            >
              <Ionicons
                name={k === 'video' ? 'videocam' : 'images'}
                size={18}
                color={colors.text}
              />
              <Text style={styles.segmentText}>{k === 'video' ? 'Video' : 'Slideshow'}</Text>
            </Pressable>
          ))}
        </View>

        {kind === 'video' ? (
          cameraOpen ? (
            <WebVideoRecorder
              onUse={(recorded) => {
                setVideo({ video: recorded, thumb: null });
                setCameraOpen(false);
              }}
              onCancel={() => setCameraOpen(false)}
            />
          ) : video ? (
            <View style={styles.videoBox}>
              <VideoPreview uri={video.video.uri} />
              <View style={styles.videoActions}>
                <Pressable style={styles.replace} onPress={pick} disabled={busy || picking}>
                  <Text style={styles.replaceText}>Choose a different video</Text>
                </Pressable>
                {Platform.OS === 'web' && (
                  <Pressable
                    style={styles.replace}
                    onPress={() => setCameraOpen(true)}
                    disabled={busy}
                  >
                    <Text style={styles.replaceText}>Record again</Text>
                  </Pressable>
                )}
              </View>
            </View>
          ) : (
            <View style={styles.videoChoices}>
              {Platform.OS === 'web' && (
                <PickButton
                  icon="videocam"
                  label="Record a video"
                  hint="Record with your camera, then preview it before posting."
                  onPress={() => setCameraOpen(true)}
                  busy={false}
                />
              )}
              <PickButton
                icon="videocam-outline"
                label="Choose a video"
                hint={`Up to ${LIMITS.videoSeconds / 60} minutes and ${LIMITS.videoBytes / 1024 / 1024} MB. Vertical looks best.`}
                onPress={pick}
                busy={picking}
              />
            </View>
          )
        ) : (
          <>
            {slides.length > 0 && (
              <ScrollView horizontal contentContainerStyle={styles.slides}>
                {slides.map((s, i) => (
                  <View key={s.uri} style={styles.slide}>
                    <Image source={{ uri: s.uri }} style={styles.slideImage} contentFit="cover" />
                    <Text style={styles.slideNumber}>{i + 1}</Text>
                    {!busy && (
                      <Pressable
                        style={styles.slideRemove}
                        onPress={() => setSlides((all) => all.filter((x) => x !== s))}
                        hitSlop={8}
                        accessibilityLabel={`Remove image ${i + 1}`}
                      >
                        <Ionicons name="close" size={14} color="#fff" />
                      </Pressable>
                    )}
                  </View>
                ))}
              </ScrollView>
            )}
            {slides.length < LIMITS.slides && (
              <PickButton
                icon="images-outline"
                label={slides.length ? 'Add more images' : 'Choose images'}
                hint={`Up to ${LIMITS.slides} images, in the order you pick them.`}
                onPress={pick}
                busy={picking}
              />
            )}
          </>
        )}

        <Field label="Title" required>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            maxLength={LIMITS.title}
            placeholder="What did you make?"
            placeholderTextColor={colors.textMuted}
            editable={!busy}
          />
        </Field>

        <Field label="Caption">
          <TextInput
            style={[styles.input, styles.multiline]}
            value={caption}
            onChangeText={setCaption}
            maxLength={LIMITS.caption}
            placeholder="How it works, what was hard, what's next"
            placeholderTextColor={colors.textMuted}
            multiline
            editable={!busy}
          />
        </Field>

        <Field label="Project">
          <Text style={styles.hint}>
            Optional. Group your posts about one thing on a project page, with its hours from
            Hackatime.
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            <Pressable
              onPress={() => setProjectId(undefined)}
              style={[styles.chip, !projectId && styles.chipSelected]}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ selected: !projectId }}
            >
              <Text style={styles.chipText}>None</Text>
            </Pressable>
            {(projects.data ?? []).map((p) => {
              const selected = projectId === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setProjectId(selected ? undefined : p.id)}
                  style={[styles.chip, styles.projectChip, selected && styles.chipSelected]}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Ionicons name="cube" size={13} color={colors.text} />
                  <Text style={styles.chipText}>{p.title}</Text>
                </Pressable>
              );
            })}
            <Pressable
              onPress={() => router.push('/project/edit')}
              style={[styles.chip, styles.projectChip, styles.newChip]}
              disabled={busy}
              accessibilityRole="button"
            >
              <Ionicons name="add" size={15} color={colors.text} />
              <Text style={styles.chipText}>New project</Text>
            </Pressable>
          </ScrollView>
        </Field>

        <Field label="Link to try it">
          <TextInput
            style={styles.input}
            value={demoUrl}
            onChangeText={setDemoUrl}
            placeholder="https://"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="url"
            editable={!busy}
          />
        </Field>

        <Field label="Code">
          <TextInput
            style={styles.input}
            value={repoUrl}
            onChangeText={setRepoUrl}
            placeholder="https://github.com/..."
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="url"
            editable={!busy}
          />
        </Field>

        {error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        {busy && (
          <View style={styles.progressTrack}>
            <View
              style={[styles.progressBar, { width: `${Math.round((progress ?? 0) * 100)}%` }]}
            />
          </View>
        )}
        <Pressable
          style={({ pressed }) => [
            styles.post,
            (!hasMedia || !title.trim() || busy || cameraOpen) && styles.postDisabled,
            pressed && { opacity: 0.8 },
          ]}
          onPress={submit}
          disabled={busy || cameraOpen}
          accessibilityRole="button"
        >
          <Text style={styles.postText}>
            {busy
              ? (progress ?? 0) < 1
                ? `Uploading ${Math.round((progress ?? 0) * 100)}%`
                : 'Publishing...'
              : 'Post'}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return (
    <VideoView player={player} style={styles.video} contentFit="contain" nativeControls={false} />
  );
}

function PickButton(props: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint: string;
  onPress: () => void;
  busy: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.pick, pressed && { opacity: 0.7 }]}
      onPress={props.onPress}
      disabled={props.busy}
      accessibilityRole="button"
    >
      {props.busy ? (
        <ActivityIndicator color={colors.text} />
      ) : (
        <Ionicons name={props.icon} size={36} color={colors.text} />
      )}
      <Text style={styles.pickLabel}>{props.label}</Text>
      <Text style={styles.pickHint}>{props.hint}</Text>
    </Pressable>
  );
}

function Field(props: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {props.label}
        {props.required && <Text style={{ color: colors.red }}> *</Text>}
      </Text>
      {props.children}
    </View>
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
  body: { padding: 16, gap: 18, width: '100%', maxWidth: 560, alignSelf: 'center' },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    padding: 4,
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: radius.pill,
  },
  segmentActive: { backgroundColor: colors.surfaceRaised },
  segmentText: { color: colors.text, fontWeight: '600' },
  pick: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 28,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pickLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
  pickHint: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  videoBox: { gap: 8 },
  videoChoices: { gap: 10 },
  videoActions: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 10 },
  video: {
    width: '100%',
    aspectRatio: 9 / 16,
    maxHeight: 420,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  replace: { alignSelf: 'center', padding: 6 },
  replaceText: { color: colors.textMuted, fontWeight: '600' },
  slides: { gap: 8 },
  slide: { width: 96, height: 170, borderRadius: radius.sm, overflow: 'hidden' },
  slideImage: { width: '100%', height: '100%' },
  slideNumber: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    color: '#fff',
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 4,
  },
  slideRemove: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: { gap: 6 },
  label: { color: colors.text, fontWeight: '600', fontSize: 14 },
  input: {
    color: colors.text,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  chips: { gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  chipSelected: { backgroundColor: colors.red, borderColor: colors.red },
  projectChip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  newChip: { borderStyle: 'dashed' },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 16 },
  error: { color: colors.red, textAlign: 'center' },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  progressBar: { height: '100%', backgroundColor: colors.red },
  post: {
    backgroundColor: colors.red,
    borderRadius: radius.pill,
    paddingVertical: 14,
    alignItems: 'center',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  postDisabled: { opacity: 0.5 },
  postText: { color: colors.text, fontSize: 16, fontWeight: '700' },
});
