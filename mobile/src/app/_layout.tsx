import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { AuthProvider, useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

function RootStack() {
  const { ready } = useAuth();
  // Keep the splash screen up until we know whether the user is signed in.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.ink,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="listing/[id]" options={{ title: '' }} />
      <Stack.Screen name="live/[id]" options={{ title: 'Live open home' }} />
      <Stack.Screen name="offers" options={{ title: 'Offers' }} />
      <Stack.Screen name="blocked" options={{ title: 'Blocked people' }} />
      <Stack.Screen name="messages/index" options={{ title: 'Messages' }} />
      <Stack.Screen name="messages/[id]" options={{ title: 'Messages' }} />
      <Stack.Screen name="inspect/[id]" options={{ title: 'Inspections' }} />
      <Stack.Screen name="interest/[id]" options={{ presentation: 'modal', title: 'Register your interest' }} />
      <Stack.Screen name="offer/[id]" options={{ presentation: 'modal', title: 'Make an offer' }} />
      <Stack.Screen name="contact/[id]" options={{ presentation: 'modal', title: 'Message the owner' }} />
      <Stack.Screen name="login" options={{ presentation: 'modal', title: 'Log in' }} />
      <Stack.Screen name="register" options={{ presentation: 'modal', title: 'Create account' }} />
      <Stack.Screen name="forgot-password" options={{ presentation: 'modal', title: 'Forgot password' }} />
      <Stack.Screen name="verify-identity" options={{ presentation: 'modal', title: 'Verify identity' }} />
      <Stack.Screen name="sell/new" options={{ presentation: 'fullScreenModal', title: 'List a property', gestureEnabled: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <RootStack />
    </AuthProvider>
  );
}
