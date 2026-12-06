import type { PublicUser } from '@hacktok/shared';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme';

/** Profile picture, or the user's initial on a colour picked from their username. */
export function Avatar({
  user,
  size,
}: {
  user: Pick<PublicUser, 'name' | 'username' | 'image'>;
  size: number;
}) {
  const style = { width: size, height: size, borderRadius: size / 2 };
  if (user.image) return <Image source={{ uri: user.image }} style={[style, styles.border]} />;
  const hue = [...user.username].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  return (
    <View
      style={[style, styles.border, styles.center, { backgroundColor: `hsl(${hue}, 55%, 42%)` }]}
    >
      <Text style={{ color: colors.text, fontWeight: '700', fontSize: size * 0.42 }}>
        {(user.name || user.username).charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  border: { borderWidth: 2, borderColor: colors.text },
  center: { alignItems: 'center', justifyContent: 'center' },
});
