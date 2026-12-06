import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feed } from '@/components/feed';
import { ProfileHeader } from '@/components/profile-header';
import { TopBar } from '@/components/top-bar';
import { useProfile } from '@/lib/queries';
import { colors } from '@/theme';

export default function Profile() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const insets = useSafeAreaInsets();
  const profile = useProfile(username);

  return (
    <View style={styles.fill}>
      <View style={{ paddingTop: insets.top + 56, paddingBottom: 16 }}>
        {profile.isPending ? (
          <ActivityIndicator color={colors.text} />
        ) : profile.isError ? (
          <Text style={styles.message}>{profile.error.message}</Text>
        ) : (
          <ProfileHeader user={profile.data.user} postCount={profile.data.postCount} />
        )}
      </View>
      {profile.data && (
        <View style={styles.feed}>
          <Feed sort="new" user={profile.data.user.username} emptyText="No posts yet." />
        </View>
      )}
      <TopBar back />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  feed: { flex: 1, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  message: { color: colors.textMuted, textAlign: 'center' },
});
