import { Tabs } from 'expo-router';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomBar } from '@/components/bottom-bar';
import { colors } from '@/theme';

/** Home and Profile, with a + between them that opens the composer. */
export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    // The bottom bar already sits above the home indicator, so screens above it get no bottom inset.
    <SafeAreaInsetsContext.Provider value={{ ...insets, bottom: 0 }}>
      <Tabs
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
        tabBar={(props) => <BottomBar {...props} bottomInset={insets.bottom} />}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      </Tabs>
    </SafeAreaInsetsContext.Provider>
  );
}
