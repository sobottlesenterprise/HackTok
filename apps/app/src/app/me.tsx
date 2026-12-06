import { useQueryClient } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProfileHeader } from '@/components/profile-header';
import { TopBar } from '@/components/top-bar';
import { signOut } from '@/lib/auth-client';
import { keys, useMe } from '@/lib/queries';
import { colors, radius } from '@/theme';

export default function MyAccount() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const me = useMe();

  if (me.isPending) return <ActivityIndicator color={colors.text} style={styles.fill} />;
  if (!me.data) return <Redirect href="/sign-in" />;
  const user = me.data;

  return (
    <View style={[styles.fill, { paddingTop: insets.top + 64 }]}>
      <ProfileHeader user={user} />
      <View style={styles.details}>
        <Detail label="Email" value={user.email} />
        <Detail label="Slack" value={user.slackId ? 'Linked through Hack Club' : 'Not linked'} />
        <Detail
          label="Hack Club verification"
          value={user.verified ? 'Verified' : 'Not verified yet'}
        />
      </View>
      <View style={styles.buttons}>
        <Pressable
          style={styles.button}
          onPress={() =>
            router.push({ pathname: '/u/[username]', params: { username: user.username } })
          }
        >
          <Text style={styles.buttonText}>See my posts</Text>
        </Pressable>
        {user.isAdmin && (
          <Pressable
            style={[styles.button, styles.secondary]}
            onPress={() => router.push('/admin')}
          >
            <Text style={styles.buttonText}>Reported posts</Text>
          </Pressable>
        )}
        <Pressable
          style={[styles.button, styles.secondary]}
          onPress={async () => {
            await signOut();
            qc.setQueryData(keys.me, null);
            qc.invalidateQueries();
            router.replace('/');
          }}
        >
          <Text style={styles.buttonText}>Sign out</Text>
        </Pressable>
      </View>
      <TopBar back title="You" />
    </View>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  details: {
    marginTop: 24,
    marginHorizontal: 16,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  detail: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  detailLabel: { color: colors.textMuted },
  detailValue: { color: colors.text, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  buttons: { gap: 10, margin: 16 },
  button: {
    backgroundColor: colors.red,
    padding: 14,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  secondary: { backgroundColor: colors.surfaceRaised },
  buttonText: { color: colors.text, fontWeight: '700' },
});
