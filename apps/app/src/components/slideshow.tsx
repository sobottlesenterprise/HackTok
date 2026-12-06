import { Image } from 'expo-image';
import { Animated, StyleSheet, View } from 'react-native';
import { clip } from '@/theme';

type Props = {
  slides: string[];
  width: number;
  height: number;
  index: number;
  /** Horizontal position of the strip of images; the post card moves it as you swipe. */
  offset: Animated.Value;
};

/** A row of full-screen images. The post card decides which one shows and handles swipes. */
export function Slideshow({ slides, width, height, index, offset }: Props) {
  return (
    <View style={[{ width, height }, clip]}>
      <Animated.View
        style={{
          flexDirection: 'row',
          width: width * slides.length,
          height,
          transform: [{ translateX: offset }],
        }}
      >
        {slides.map((uri, i) => (
          <Image
            // biome-ignore lint/suspicious/noArrayIndexKey: the same image can appear twice.
            key={`${i}-${uri}`}
            source={{ uri }}
            style={{ width, height }}
            contentFit="contain"
            transition={150}
            accessibilityIgnoresInvertColors
            accessibilityLabel={`Image ${i + 1} of ${slides.length}`}
          />
        ))}
      </Animated.View>
      {slides.length > 1 && (
        <View style={styles.dots} pointerEvents="none">
          {slides.map((uri, i) => (
            <View key={uri} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: {
    position: 'absolute',
    top: 64,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)' },
  dotActive: { backgroundColor: '#fff', width: 16 },
});
