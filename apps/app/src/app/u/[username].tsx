import { useLocalSearchParams } from 'expo-router';
import { ProfileView } from '@/components/profile-view';

export default function ProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return <ProfileView username={username} />;
}
