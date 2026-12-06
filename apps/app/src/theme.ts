export const colors = {
  bg: '#000000',
  surface: '#17171d',
  surfaceRaised: '#232330',
  border: '#2e2e3a',
  text: '#ffffff',
  textMuted: '#a1a1b3',
  red: '#ec3750',
  green: '#33d6a6',
  blue: '#338eda',
  yellow: '#f1c40f',
} as const;

export const radius = { sm: 8, md: 12, lg: 20, pill: 999 } as const;

/**
 * Clips children like overflow: hidden. On the web it uses overflow: clip, which the browser
 * can't scroll, so off-screen content (slides, slide-in tabs) never shifts the page sideways.
 */
export const clip = { overflow: (process.env.EXPO_OS === 'web' ? 'clip' : 'hidden') as 'hidden' };
