import { Redirect } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { useMe } from '@/lib/queries';
import { colors } from '@/theme';

/** Old link to "your account": now your profile (settings are behind its gear button). */
export default function MyAccount() {
  const me = useMe();
  if (me.isPending) return <ActivityIndicator color={colors.text} style={{ flex: 1 }} />;
  if (!me.data) return <Redirect href="/sign-in" />;
  return <Redirect href={{ pathname: '/u/[username]', params: { username: me.data.username } }} />;
}
