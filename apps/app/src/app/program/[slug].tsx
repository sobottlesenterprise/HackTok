import { programBySlug } from '@hacktok/shared';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { Feed } from '@/components/feed';
import { TopBar } from '@/components/top-bar';
import { colors } from '@/theme';

export default function ProgramFeed() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const program = programBySlug(slug);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Feed
        sort="hot"
        program={program?.slug}
        emptyText={program ? `No ${program.name} posts yet.` : 'Unknown program.'}
      />
      <TopBar back title={program?.name ?? 'Program'} />
    </View>
  );
}
