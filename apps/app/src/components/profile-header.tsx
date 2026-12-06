import Ionicons from '@expo/vector-icons/Ionicons';
import type { PublicUser } from '@hacktok/shared';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme';
import { Avatar } from './avatar';

export function ProfileHeader({ user, postCount }: { user: PublicUser; postCount?: number }) {
  return (
    <View style={styles.wrap}>
      <Avatar user={user} size={84} />
      <Text style={styles.name}>
        {user.name}
        {user.verified ? '  ' : ''}
        {user.verified && <Ionicons name="checkmark-circle" size={18} color={colors.blue} />}
      </Text>
      <Text style={styles.username}>@{user.username}</Text>
      {postCount !== undefined && (
        <Text style={styles.stat}>
          <Text style={styles.statNumber}>{postCount}</Text> {postCount === 1 ? 'post' : 'posts'}
        </Text>
      )}
      {user.bio ? <Text style={styles.bio}>{user.bio}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 6, paddingHorizontal: 24 },
  name: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 8 },
  username: { color: colors.textMuted, fontSize: 15 },
  stat: { color: colors.textMuted, marginTop: 4 },
  statNumber: { color: colors.text, fontWeight: '700' },
  bio: { color: colors.text, textAlign: 'center', lineHeight: 20, marginTop: 4 },
});
