import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Logo } from '@/components/logo';
import { ProfileView } from '@/components/profile-view';
import { useMe } from '@/lib/queries';
import { colors, radius } from '@/theme';

/** Your own profile, or a sign-in prompt. */
export default function ProfileTab() {
  const me = useMe();
  if (me.isPending) return <ActivityIndicator color={colors.text} style={styles.fill} />;
  if (me.data) return <ProfileView username={me.data.username} back={false} />;
  return (
    <View style={[styles.fill, styles.center]}>
      <Logo height={64} />
      <Text style={styles.title}>Your profile</Text>
      <Text style={styles.text}>
        Sign in with Hack Club to post, follow people and save projects.
      </Text>
      <Pressable style={styles.button} onPress={() => router.push('/sign-in')}>
        <Text style={styles.buttonText}>Sign in with Hack Club</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 },
  title: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 12 },
  text: { color: colors.textMuted, textAlign: 'center', lineHeight: 20 },
  button: {
    marginTop: 12,
    backgroundColor: colors.red,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: radius.pill,
  },
  buttonText: { color: colors.text, fontWeight: '700' },
});
