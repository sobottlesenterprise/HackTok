import Ionicons from '@expo/vector-icons/Ionicons';
import { useEvent } from 'expo';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { setMuted, useMuted } from '@/lib/sound';

type Props = {
  url: string;
  thumbUrl: string | null;
  width: number;
  height: number;
  /** On screen: plays. Off screen: paused and rewound. */
  active: boolean;
  /** The user tapped to pause. */
  paused: boolean;
  /** Distance from the top for the mute button, clear of the top bar. */
  topInset: number;
};

/** A looping full-screen video that plays only while its post is on screen. */
export function VideoPost({ url, thumbUrl, width, height, active, paused, topInset }: Props) {
  const muted = useMuted();
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = muted;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });

  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);

  useEffect(() => {
    if (active && !paused) player.play();
    else player.pause();
    if (!active) player.currentTime = 0;
  }, [player, active, paused]);

  const showPoster = !isPlaying && (status !== 'readyToPlay' || !active);

  return (
    <View style={{ width, height }}>
      <VideoView
        player={player}
        // Explicit size: on the web a <video> does not stretch to absolute insets.
        style={{ width, height }}
        contentFit="contain"
        nativeControls={false}
        fullscreenOptions={{ enable: false }}
        allowsPictureInPicture={false}
        playsInline
      />
      {showPoster && thumbUrl && (
        <Image
          source={{ uri: thumbUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          pointerEvents="none"
        />
      )}
      {active && paused && (
        <View style={styles.center} pointerEvents="none">
          <Ionicons name="play" size={72} color="rgba(255,255,255,0.85)" />
        </View>
      )}
      <Pressable
        style={[styles.mute, { top: topInset }]}
        onPress={() => setMuted(!muted)}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={muted ? 'Turn sound on' : 'Turn sound off'}
      >
        <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={20} color="#fff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mute: {
    position: 'absolute',
    right: 14,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
