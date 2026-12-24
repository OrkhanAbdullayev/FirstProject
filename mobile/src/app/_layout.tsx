import { Barlow_400Regular } from '@expo-google-fonts/barlow/400Regular';
import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_600SemiBold } from '@expo-google-fonts/barlow/600SemiBold';
import { BarlowCondensed_600SemiBold } from '@expo-google-fonts/barlow-condensed/600SemiBold';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed/700Bold';
import { focusManager } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SessionProvider, useSession } from '@/lib/session';
import { color } from '@/theme';

// A link from the widget opens on top of the list of trips, so Back works.
export const unstable_settings = { initialRouteName: 'index' };

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    if (Platform.OS === 'web') return; // The browser's own focus events are used there.
    const listener = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => listener.remove();
  }, []);

  return (
    <GestureHandlerRootView>
      <SessionProvider>
        <StatusBar style="dark" />
        <Screens />
      </SessionProvider>
    </GestureHandlerRootView>
  );
}

const sheet = { presentation: 'modal' } as const;

function Screens() {
  const { ready, user } = useSession();
  const [fontsLoaded, fontError] = useFonts({
    Barlow_400Regular,
    Barlow_500Medium,
    Barlow_600SemiBold,
    BarlowCondensed_600SemiBold,
    BarlowCondensed_700Bold,
  });
  const show = ready && (fontsLoaded || fontError !== null);

  useEffect(() => {
    if (show) SplashScreen.hide();
  }, [show]);

  if (!show) return null;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.floor } }}>
      <Stack.Protected guard={user !== null}>
        <Stack.Screen name="index" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="people" />
        <Stack.Screen name="expenses" />
        <Stack.Screen name="add" />
        <Stack.Screen name="person" options={sheet} />
        <Stack.Screen name="join" options={sheet} />
        <Stack.Screen name="trip/new" options={sheet} />
        <Stack.Screen name="trip/[id]/index" />
        <Stack.Screen name="trip/[id]/people" />
        <Stack.Screen name="trip/[id]/edit" options={sheet} />
        <Stack.Screen name="trip/[id]/item" options={sheet} />
      </Stack.Protected>
      <Stack.Protected guard={user === null}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}
