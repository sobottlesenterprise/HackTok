import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { colors, radius } from '@/theme';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Drawn under the handle; dragging it moves the sheet too. */
  header?: ReactNode;
  children: ReactNode;
  /** Where the sheet opens. Defaults to the middle of the screen. */
  initial?: 'middle' | 'top';
};

/** Fractions of the screen height the sheet rests at. */
const MIDDLE = 0.5;
const TOP = 0.92;

const SheetContext = createContext<{ expand: () => void }>({ expand: () => {} });

/** Lets sheet content open the sheet all the way, e.g. when the keyboard comes up. */
export const useSheet = () => useContext(SheetContext);

/**
 * A panel that slides up from the bottom. Drag the handle to rest it in the middle or at
 * the top of the screen, or down to close it. Tapping outside closes it too.
 *
 * It animates its height rather than its position, so whatever sits at its bottom
 * (such as a comment box) stays on screen at either resting point.
 */
export function BottomSheet({ visible, onClose, header, children, initial = 'middle' }: Props) {
  const { height: screen } = useWindowDimensions();
  const height = useRef(new Animated.Value(0)).current;
  const current = useRef(0);
  const start = useRef(0);
  const closing = useRef(false);

  const stops = useMemo(() => ({ middle: screen * MIDDLE, top: screen * TOP }), [screen]);

  useEffect(() => {
    const id = height.addListener(({ value }) => {
      current.current = value;
    });
    return () => height.removeListener(id);
  }, [height]);

  const animateTo = (to: number, done?: () => void) =>
    Animated.timing(height, {
      toValue: to,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(({ finished }) => finished && done?.());

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    animateTo(0, () => {
      closing.current = false;
      onClose();
    });
  };

  // Open from the bottom each time the sheet is shown.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only reacts to opening.
  useEffect(() => {
    if (!visible) return;
    height.setValue(0);
    animateTo(initial === 'top' ? stops.top : stops.middle);
  }, [visible]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: rebuilt when the screen size changes.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 4,
        onPanResponderGrant: () => {
          height.stopAnimation();
          start.current = current.current;
        },
        onPanResponderMove: (_e, g) => {
          height.setValue(Math.max(0, Math.min(stops.top, start.current - g.dy)));
        },
        onPanResponderRelease: (_e, g) => {
          // Where a flick would carry the sheet: positive vy is downwards.
          const projected = current.current - g.vy * 180;
          if (projected < stops.middle * 0.6) close();
          else
            animateTo(
              Math.abs(projected - stops.top) < Math.abs(projected - stops.middle)
                ? stops.top
                : stops.middle,
            );
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [stops],
  );

  const backdrop = height.interpolate({
    inputRange: [0, stops.middle],
    outputRange: [0, 0.5],
    extrapolate: 'clamp',
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: rebuilt when the screen size changes.
  const context = useMemo(() => ({ expand: () => animateTo(stops.top) }), [stops]);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={close}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdrop }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View style={[styles.sheet, { height }]}>
        <View {...pan.panHandlers} style={styles.grab}>
          <View style={styles.handle} accessibilityLabel="Drag to resize" />
          {header}
        </View>
        <SheetContext.Provider value={context}>
          <View style={styles.body}>{children}</View>
        </SheetContext.Provider>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: '#000' },
  sheet: {
    position: 'absolute',
    bottom: 0,
    alignSelf: 'center',
    width: '100%',
    maxWidth: 560,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    overflow: 'hidden',
  },
  grab: { paddingTop: 8, cursor: 'grab' } as object,
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    marginBottom: 4,
  },
  body: { flex: 1 },
});
