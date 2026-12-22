import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFonts, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { SpaceMono_400Regular, SpaceMono_700Bold } from '@expo-google-fonts/space-mono';
import { Inter_400Regular, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { Session } from '@supabase/supabase-js';
import { supabase } from './src/lib/supabase';
import { COLORS } from './src/theme/tokens';
import { AuthScreen } from './src/screens/AuthScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { MainShell } from './src/screens/MainShell';

export default function App() {
  const [fontsLoaded] = useFonts({
    SpaceGrotesk_700Bold,
    SpaceMono_400Regular,
    SpaceMono_700Bold,
    Inter_400Regular,
    Inter_600SemiBold,
  });

  const [session, setSession] = useState<Session | null>(null);
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(true);

  async function checkUserStatus(currentSession: Session | null) {
    setSession(currentSession);
    if (!currentSession) {
      setOnboardingDone(null);
      setChecking(false);
      return;
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('onboarding_completed')
      .eq('id', currentSession.user.id)
      .single();

    if (error) {
      setOnboardingDone(false);
    } else {
      setOnboardingDone(Boolean(data?.onboarding_completed));
    }
    setChecking(false);
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => checkUserStatus(data.session));

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      checkUserStatus(newSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  if (!fontsLoaded || checking) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color={COLORS.ink} size="large" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        {!session ? (
          <AuthScreen onAuthenticated={() => {}} />
        ) : !onboardingDone ? (
          <OnboardingScreen
            userId={session.user.id}
            onComplete={() => setOnboardingDone(true)}
          />
        ) : (
          <MainShell userId={session.user.id} />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
});