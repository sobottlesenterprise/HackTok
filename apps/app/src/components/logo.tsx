import { Image } from 'expo-image';
import { colors } from '@/theme';

/** The HackTok mark: an H with a play button cut through it. Same shape as assets/images/logo.svg. */
const svg = (color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="286 200 454 624"><path fill="${color}" stroke="${color}" stroke-width="16" stroke-linejoin="round" fill-rule="evenodd" d="M300 215 L420 281 L420 330 L603 432 L603 281 L725 215 L725 808 L603 808 L603 620 L420 718 L420 742 L300 808 Z M357 358 L669 522 L357 700 Z"/></svg>`;

const ASPECT = 454 / 624;

export function Logo({ height = 28, color = colors.red }: { height?: number; color?: string }) {
  return (
    <Image
      source={{ uri: `data:image/svg+xml;utf8,${encodeURIComponent(svg(color))}` }}
      style={{ height, width: height * ASPECT }}
      contentFit="contain"
      accessibilityLabel="HackTok"
    />
  );
}
