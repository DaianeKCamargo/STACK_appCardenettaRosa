import React, { useEffect, useState } from 'react';
import { SafeAreaView, ActivityIndicator, View, Text, StyleSheet } from 'react-native';
import { useFonts, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { SpaceMono_400Regular, SpaceMono_700Bold } from '@expo-google-fonts/space-mono';
import { Inter_400Regular, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { Session } from '@supabase/supabase-js';
import { supabase } from './src/lib/supabase';
import { COLORS, FONTS } from './src/theme/tokens';
import { AuthScreen } from './src/screens/AuthScreen';
// @ts-ignore: The project currently includes both casing variants of this screen file.
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { RetroCard } from './src/components/RetroCard';
import { RetroButton } from './src/components/RetroButton';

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
    <SafeAreaView style={styles.container}>
      {!session ? (
        <AuthScreen onAuthenticated={() => { }} />
      ) : !onboardingDone ? (
        <OnboardingScreen
          userId={session.user.id}
          onComplete={() => setOnboardingDone(true)}
        />
      ) : (
        <View style={styles.readyContainer}>
          <Text style={styles.brand}>CADERNETTA ROSA // PRONTO</Text>
          <RetroCard
            headerLabel="Configuração concluída"
            headerBg={COLORS.accentLime}
            title="Tudo salvo no banco!"
            activeShadow
          >
            <Text style={styles.bodyText}>
              Seus bancos, origens de renda, categorias e investimentos já estão gravados.
              O próximo passo é montar a tela principal com o resumo mensal e os filtros.
            </Text>
            <RetroButton
              label="SAIR DA CONTA (TESTE)"
              onPress={() => supabase.auth.signOut()}
              bg={COLORS.accentPinkSoft}
            />
          </RetroCard>
        </View>
      )}
    </SafeAreaView>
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
  readyContainer: {
    flex: 1,
    padding: 20,
    justifyContent: 'center',
  },
  brand: {
    fontFamily: FONTS.monoBold,
    fontSize: 14,
    color: COLORS.ink,
    marginBottom: 16,
  },
  bodyText: {
    fontFamily: FONTS.body,
    fontSize: 14,
    color: COLORS.ink,
    marginBottom: 16,
    lineHeight: 20,
  },
});