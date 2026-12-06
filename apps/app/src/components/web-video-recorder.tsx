import { LIMITS, VIDEO_TYPES } from '@hacktok/shared';
import { type CSSProperties, createElement, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LocalFile } from '@/lib/upload';
import { colors, radius } from '@/theme';

type Props = {
  onUse: (video: LocalFile) => void;
  onCancel: () => void;
};

const MB = 1024 * 1024;

/** Browser camera capture for web. Native users continue to use the media library picker. */
export function WebVideoRecorder({ onUse, onCancel }: Props) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [recorded, setRecorded] = useState<LocalFile | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordedUrlRef = useRef<string | null>(null);
  const tooLargeRef = useRef(false);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    if (stream) {
      element.removeAttribute('src');
      element.srcObject = stream;
      element.controls = false;
      element.muted = true;
      void element.play().catch(() => {});
    } else if (recorded) {
      element.srcObject = null;
      element.src = recorded.uri;
      element.controls = true;
      element.muted = false;
      void element.play().catch(() => {});
    } else {
      element.pause();
      element.srcObject = null;
      element.removeAttribute('src');
      element.controls = false;
      element.muted = true;
    }
  }, [stream, recorded]);

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current);
      const active = recorderRef.current;
      if (active?.state === 'recording') active.stop();
      streamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });
      if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
    },
    [],
  );

  if (Platform.OS !== 'web') return null;

  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  };

  const startRecording = async () => {
    setError(null);
    setSeconds(0);
    chunksRef.current = [];
    tooLargeRef.current = false;

    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error(
          'Camera recording needs a supported browser and a secure HTTPS connection.',
        );
      }

      const camera = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 720 },
          height: { ideal: 1280 },
        },
      });
      streamRef.current = camera;
      setStream(camera);

      const mimeType = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4',
      ].find((candidate) => MediaRecorder.isTypeSupported(candidate));
      const recorder = new MediaRecorder(camera, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 1_800_000,
        audioBitsPerSecond: 96_000,
      });
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (!event.data.size) return;
        chunksRef.current.push(event.data);
        const total = chunksRef.current.reduce((size, chunk) => size + chunk.size, 0);
        if (total > LIMITS.videoBytes && recorder.state === 'recording') {
          tooLargeRef.current = true;
          recorder.stop();
        }
      };
      recorder.onstop = () => {
        camera.getTracks().forEach((track) => {
          track.stop();
        });
        streamRef.current = null;
        setStream(null);
        setRecording(false);

        if (tooLargeRef.current) {
          setError(`Recording reached the ${LIMITS.videoBytes / MB} MB limit. Try a shorter clip.`);
          return;
        }

        const type = (recorder.mimeType || chunksRef.current[0]?.type || 'video/webm')
          .split(';')[0]
          .toLowerCase();
        if (!Object.hasOwn(VIDEO_TYPES, type)) {
          setError('This browser recorded an unsupported video format. Try another browser.');
          return;
        }
        const blob = new Blob(chunksRef.current, { type });
        if (!blob.size) {
          setError('No video was captured. Record a clip and try again.');
          return;
        }
        const uri = URL.createObjectURL(blob);
        recordedUrlRef.current = uri;
        setRecorded({ uri, blob, type, size: blob.size });
      };

      recorder.start(1000);
      setRecording(true);
      const startedAt = Date.now();
      timerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setSeconds(Math.min(elapsed, LIMITS.videoSeconds));
        if (elapsed >= LIMITS.videoSeconds) stopRecording();
      }, 250);
    } catch (e) {
      streamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });
      streamRef.current = null;
      setStream(null);
      setRecording(false);
      setError(
        e instanceof Error && e.name === 'NotAllowedError'
          ? 'Allow camera and microphone access in your browser, then try again.'
          : e instanceof Error
            ? e.message
            : 'Could not start the camera.',
      );
    }
  };

  const acceptRecording = () => {
    if (!recorded) return;
    const video = recorded;
    recordedUrlRef.current = null;
    setRecorded(null);
    onUse(video);
  };

  const discardRecording = () => {
    if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
    recordedUrlRef.current = null;
    setRecorded(null);
    setError(null);
  };

  return (
    <View style={styles.container}>
      {createElement('video', {
        ref: videoRef,
        autoPlay: Boolean(stream),
        playsInline: true,
        style: styles.preview as CSSProperties,
      })}
      {recording ? (
        <Text style={styles.status}>
          Recording {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} /{' '}
          {Math.floor(LIMITS.videoSeconds / 60)}:{String(LIMITS.videoSeconds % 60).padStart(2, '0')}
        </Text>
      ) : recorded ? (
        <Text style={styles.status}>Review your recording before using it.</Text>
      ) : (
        <Text style={styles.status}>
          Allow camera and microphone access when your browser asks.
        </Text>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.actions}>
        {recording ? (
          <Action label="Stop recording" onPress={stopRecording} primary />
        ) : recorded ? (
          <>
            <Action label="Record again" onPress={discardRecording} />
            <Action label="Use video" onPress={acceptRecording} primary />
          </>
        ) : (
          <Action label="Start recording" onPress={startRecording} primary />
        )}
        {!recording && <Action label="Cancel" onPress={onCancel} />}
      </View>
      <Text style={styles.hint}>
        Up to {LIMITS.videoSeconds / 60} minutes and {LIMITS.videoBytes / MB} MB. Recording stays on
        this device until you post it.
      </Text>
    </View>
  );
}

function Action({
  label,
  onPress,
  primary = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        primary && styles.primary,
        pressed && { opacity: 0.75 },
      ]}
      accessibilityRole="button"
    >
      <Text style={[styles.actionText, primary && styles.primaryText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  preview: {
    width: '100%',
    aspectRatio: '9 / 16',
    maxHeight: 420,
    borderRadius: radius.md,
    backgroundColor: '#000',
    objectFit: 'cover',
  },
  status: { color: colors.text, textAlign: 'center', fontWeight: '600' },
  error: { color: colors.red, textAlign: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 8, flexWrap: 'wrap' },
  action: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  primary: { backgroundColor: colors.red, borderColor: colors.red },
  actionText: { color: colors.text, fontWeight: '700' },
  primaryText: { color: '#fff' },
  hint: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
});
