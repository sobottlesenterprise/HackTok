import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Logo } from '@/components/logo';
import { signInWithHackClub } from '@/lib/auth-client';
import { HOME } from '@/lib/home';
import { keys } from '@/lib/queries';
import { colors, radius } from '@/theme';

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setBusy(true);
    setError(null);
    const { error: err } = await signInWithHackClub();
    // On the web the page navigates to Hack Club; in the app the browser window has closed.
    if (Platform.OS !== 'web') {
      setBusy(false);
      if (err) setError(err.message ?? 'Sign-in failed');
      else {
        await qc.invalidateQueries({ queryKey: keys.me });
        if (router.canGoBack()) router.back();
        else router.replace(HOME);
      }
    } else if (err) {
      setBusy(false);
      setError(err.message ?? 'Sign-in failed');
    }
  };

  return (
    <View style={[styles.fill, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <Pressable
        style={styles.close}
        onPress={() => (router.canGoBack() ? router.back() : router.replace(HOME))}
        hitSlop={12}
        accessibilityLabel="Close"
      >
        <Ionicons name="close" size={26} color={colors.text} />
      </Pressable>
      <View style={styles.body}>
        <Logo height={72} />
        <Text style={styles.logo}>
          Hack<Text style={{ color: colors.red }}>Tok</Text>
        </Text>
        <Text style={styles.lead}>What Hack Clubbers shipped, one swipe at a time.</Text>
        <Text style={styles.note}>
          Sign in with your Hack Club account to like, comment and post. No Hack Club account yet?
          You can make one on the next screen.
        </Text>
      </View>
      <Pressable
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}
        onPress={start}
        disabled={busy}
        accessibilityRole="button"
      >
        {busy ? (
          <ActivityIndicator color={colors.text} />
        ) : (
          <Text style={styles.buttonText}>Sign in with Hack Club</Text>
        )}
      </Pressable>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: 24,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  close: { alignSelf: 'flex-end' },
  body: { flex: 1, justifyContent: 'center', gap: 16 },
  logo: { color: colors.text, fontSize: 44, fontWeight: '900' },
  lead: { color: colors.text, fontSize: 20, fontWeight: '600' },
  note: { color: colors.textMuted, fontSize: 15, lineHeight: 21 },
  button: {
    backgroundColor: colors.red,
    borderRadius: radius.pill,
    paddingVertical: 16,
    alignItems: 'center',
  },
  buttonText: { color: colors.text, fontSize: 16, fontWeight: '700' },
  error: { color: colors.red, textAlign: 'center', marginTop: 12 },
});
