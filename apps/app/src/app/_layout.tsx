import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, Redirect, Stack, ThemeProvider, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useMe } from '@/lib/queries';
import { wrapRoot } from '@/lib/sentry';
import { colors } from '@/theme';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg, primary: colors.red },
};

export default wrapRoot(RootLayout);

function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <ThemeProvider value={theme}>
            <StatusBar style="light" />
            <AuthenticatedApp />
          </ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

function AuthenticatedApp() {
  const { data: me, isPending } = useMe();
  const pathname = usePathname();
  const isPublicRoute = pathname === '/' || pathname === '/sign-in';

  if (!isPublicRoute && isPending) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }
  if (!isPublicRoute && !me) return <Redirect href="/" />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="post/[id]/comments"
        options={{ presentation: 'formSheet', sheetAllowedDetents: [0.7, 1] }}
      />
      <Stack.Screen name="sign-in" options={{ presentation: 'modal' }} />
      <Stack.Screen name="new" options={{ presentation: 'modal', gestureEnabled: false }} />
      <Stack.Screen name="project/edit" options={{ presentation: 'modal' }} />
      <Stack.Screen name="settings" options={{ presentation: 'modal' }} />
    </Stack>
  );
}
