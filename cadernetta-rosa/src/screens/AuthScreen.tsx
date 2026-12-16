import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import {
  CarFront,
  DollarSign,
  Eye,
  EyeOff,
  NotebookPen,
  PiggyBank,
  Plane,
} from 'lucide-react-native';
import { supabase } from '../lib/supabase';
import { COLORS, FONTS } from '../theme/tokens';
import { RetroCard } from '../components/RetroCard';
import { RetroInput } from '../components/RetroInput';
import { RetroButton } from '../components/RetroButton';

const PASSWORD_REQUIREMENTS = [
  { label: 'Pelo menos 8 caracteres', test: (value: string) => value.length >= 8 },
  { label: 'Uma letra maiúscula', test: (value: string) => /[A-Z]/.test(value) },
  { label: 'Uma letra minúscula', test: (value: string) => /[a-z]/.test(value) },
  { label: 'Um número', test: (value: string) => /\d/.test(value) },
  { label: 'Um caractere especial', test: (value: string) => /[^A-Za-z0-9\s]/.test(value) },
];

function isPasswordValid(value: string) {
  return PASSWORD_REQUIREMENTS.every(({ test }) => test(value));
}

function PasswordVisibilityToggle({
  visible,
  onToggle,
}: {
  visible: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={visible ? 'Ocultar senha' : 'Mostrar senha'}
      hitSlop={4}
      onPress={onToggle}
      style={styles.passwordVisibilityButton}
    >
      {visible ? (
        <EyeOff color={COLORS.inkMuted} size={20} />
      ) : (
        <Eye color={COLORS.inkMuted} size={20} />
      )}
    </Pressable>
  );
}

function PasswordRequirements({ password }: { password: string }) {
  return (
    <View style={styles.passwordRequirements}>
      {PASSWORD_REQUIREMENTS.map(({ label, test }) => {
        const satisfied = test(password);
        return (
          <View key={label} style={styles.passwordRequirement}>
            <Text
              style={[
                styles.passwordRequirementMark,
                satisfied && styles.passwordRequirementSatisfied,
              ]}
            >
              {satisfied ? '✓' : '○'}
            </Text>
            <Text
              style={[
                styles.passwordRequirementText,
                satisfied && styles.passwordRequirementSatisfied,
              ]}
            >
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

type AuthMode = 'login' | 'register' | 'mfa' | 'forgot' | 'reset_verify';

interface AuthScreenProps {
  onAuthenticated: () => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [loading, setLoading] = useState(false);

  // Campos de formulário
  const [identifier, setIdentifier] = useState(''); // Username ou e-mail no login
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegistrationPassword, setShowRegistrationPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [otpToken, setOtpToken] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');

  // 1. CADASTRO (E-mail + Username + Apelido opcional + Senha)
  async function handleRegister() {
    if (!isPasswordValid(password)) {
      return Alert.alert('Senha inválida', 'Atenda a todos os requisitos de senha antes de continuar.');
    }

    const { error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            username: username.trim(),
            nickname: nickname.trim() || null,
          },
        },
      });

      if (error) throw error;
  }

  // 2. LOGIN ETAPA 1 (Usuário/E-mail + Senha -> Dispara Token MFA por E-mail)
  async function handleLoginStep1() {
    if (!identifier.trim() || !password) {
      return Alert.alert('Atenção', 'Informe seu usuário (ou e-mail) e sua senha.');
    }

    setLoading(true);
    try {
      let resolvedEmail = identifier.trim().toLowerCase();

      // Se não tiver '@', busca o e-mail pelo username na função RPC
      if (!resolvedEmail.includes('@')) {
        const { data: rpcEmail, error: rpcError } = await supabase.rpc(
          'get_email_by_username',
          { p_username: identifier.trim() }
        );
        if (rpcError || !rpcEmail) {
          throw new Error('Usuário não encontrado.');
        }
        resolvedEmail = rpcEmail;
      }

      // Valida a senha
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: resolvedEmail,
        password,
      });
      if (signInError) throw new Error('Usuário ou senha inválidos.');

      // Encerra sessão provisória até validar o 2º fator (Token por e-mail)
      await supabase.auth.signOut();

      // Dispara o token OTP para o e-mail cadastrado
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: resolvedEmail,
        options: { shouldCreateUser: false },
      });
      if (otpError) throw otpError;

      setPendingEmail(resolvedEmail);
      setOtpToken('');
      setMode('mfa');
    } catch (err: any) {
      Alert.alert('Falha no login', err.message);
    } finally {
      setLoading(false);
    }
  }

  // 3. LOGIN ETAPA 2 (Validação do Token MFA enviado por e-mail)
  async function handleVerifyMfa() {
    if (!otpToken.trim()) {
      return Alert.alert('Token necessário', 'Digite o código enviado para seu e-mail.');
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: pendingEmail,
        token: otpToken.trim(),
        type: 'email',
      });
      if (error) throw new Error('Token inválido ou expirado.');

      onAuthenticated();
    } catch (err: any) {
      Alert.alert('Verificação MFA', err.message);
    } finally {
      setLoading(false);
    }
  }

  // 4. RECUPERAÇÃO DE SENHA (Envia código OTP para redefinir)
  async function handleSendRecovery() {
    if (!email.trim()) {
      return Alert.alert('Atenção', 'Informe o e-mail da sua conta.');
    }

    setLoading(true);
    try {
      const targetEmail = email.trim().toLowerCase();
      const { error } = await supabase.auth.resetPasswordForEmail(targetEmail);
      if (error) throw error;

      setPendingEmail(targetEmail);
      setOtpToken('');
      setMode('reset_verify');
      Alert.alert('Código enviado', 'Verifique seu e-mail para redefinir a senha.');
    } catch (err: any) {
      Alert.alert('Erro', err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmNewPassword() {
    if (!otpToken.trim() || !isPasswordValid(newPassword)) {
      return Alert.alert(
        'Dados inválidos',
        'Informe o token recebido e uma senha que atenda a todos os requisitos.'
      );
    }

    setLoading(true);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: pendingEmail,
        token: otpToken.trim(),
        type: 'recovery',
      });
      if (verifyError) throw verifyError;

      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateError) throw updateError;

      Alert.alert('Senha atualizada!', 'Você já pode acessar sua conta.');
      onAuthenticated();
    } catch (err: any) {
      Alert.alert('Erro ao redefinir', err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View pointerEvents="none" style={styles.decorations}>
        <DollarSign color={COLORS.inkMuted} size={58} strokeWidth={1.4} style={styles.dollar} />
        <NotebookPen color={COLORS.inkMuted} size={58} strokeWidth={1.4} style={styles.notebook} />
        <Plane color={COLORS.inkMuted} size={54} strokeWidth={1.4} style={styles.plane} />
        <CarFront color={COLORS.inkMuted} size={60} strokeWidth={1.4} style={styles.car} />
        <PiggyBank color={COLORS.inkMuted} size={60} strokeWidth={1.4} style={styles.piggyBank} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>

        {mode === 'login' && (
          <RetroCard
            headerLabel="Acesso ao sistema • Etapa 1/2"
            headerBg={COLORS.ink}
            headerTextColor={COLORS.white}
            title="LOGIN"
            activeShadow
          >
            <RetroInput
              label="USUÁRIO OU E-MAIL"
              placeholder="ex: joaosilva"
              autoCapitalize="none"
              value={identifier}
              onChangeText={setIdentifier}
            />
            <RetroInput
              label="SENHA"
              placeholder="••••••••"
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={setPassword}
              rightAccessory={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  hitSlop={4}
                  onPress={() => setShowPassword((visible) => !visible)}
                  style={styles.passwordVisibilityButton}
                >
                  {showPassword ? (
                    <EyeOff color={COLORS.inkMuted} size={20} />
                  ) : (
                    <Eye color={COLORS.inkMuted} size={20} />
                  )}
                </Pressable>
              }
            />

            <RetroButton
              label={loading ? 'VERIFICANDO...' : 'CONTINUAR COM TOKEN MFA ->'}
              onPress={handleLoginStep1}
              bg={COLORS.accentYellow}
            />

            <View style={styles.linksRow}>
              <Pressable onPress={() => setMode('forgot')}>
                <Text style={styles.link}>Esqueci minha senha</Text>
              </Pressable>
              <Pressable onPress={() => setMode('register')}>
                <Text style={styles.link}>Criar conta</Text>
              </Pressable>
            </View>
          </RetroCard>
        )}

        {mode === 'mfa' && (
          <RetroCard
            headerLabel="Autenticação Multifator • Etapa 2/2"
            headerBg={COLORS.accentGreen}
            title="Digite o Token"
            activeShadow
          >
            <Text style={styles.helperText}>
              Enviamos um código de segurança para {pendingEmail}.
            </Text>
            <RetroInput
              label="TOKEN DO E-MAIL"
              placeholder="000000"
              keyboardType="number-pad"
              value={otpToken}
              onChangeText={setOtpToken}
            />
            <RetroButton
              label={loading ? 'VALIDANDO...' : 'VALIDAR E ENTRAR'}
              onPress={handleVerifyMfa}
              bg={COLORS.accentGreen}
            />
            <Pressable onPress={() => setMode('login')} style={styles.backLink}>
              <Text style={styles.link}>{'<- Voltar para o login'}</Text>
            </Pressable>
          </RetroCard>
        )}

        {mode === 'register' && (
          <RetroCard
            headerLabel="Novo cadastro"
            headerBg={COLORS.accentGreen}
            title="Criar Conta"
            activeShadow
          >
            <RetroInput
              label="E-MAIL *"
              placeholder="voce@email.com"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />
            <RetroInput
              label="NOME DE USUÁRIO *"
              placeholder="ex: mariana_fin"
              autoCapitalize="none"
              value={username}
              onChangeText={setUsername}
            />
            <RetroInput
              label="APELIDO (OPCIONAL)"
              placeholder="Como prefere ser chamado?"
              value={nickname}
              onChangeText={setNickname}
            />
            <RetroInput
              label="SENHA *"
              placeholder="Crie uma senha segura"
              secureTextEntry={!showRegistrationPassword}
              value={password}
              onChangeText={setPassword}
              rightAccessory={
                <PasswordVisibilityToggle
                  visible={showRegistrationPassword}
                  onToggle={() => setShowRegistrationPassword((visible) => !visible)}
                />
              }
            />
            <PasswordRequirements password={password} />

            <RetroButton
              label={loading ? 'CRIANDO...' : 'CADASTRAR'}
              onPress={handleRegister}
              bg={COLORS.accentYellow}
            />

            <Pressable onPress={() => setMode('login')} style={styles.backLink}>
              <Text style={styles.link}>Já tenho conta • Entrar</Text>
            </Pressable>
          </RetroCard>
        )}

        {mode === 'forgot' && (
          <RetroCard
            headerLabel="Recuperação de acesso"
            headerBg={COLORS.accentRed}
            title="Redefinir Senha"
            activeShadow
          >
            <RetroInput
              label="E-MAIL CADASTRADO"
              placeholder="voce@email.com"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />
            <RetroButton
              label={loading ? 'ENVIANDO...' : 'ENVIAR TOKEN POR E-MAIL'}
              onPress={handleSendRecovery}
              bg={COLORS.accentYellow}
            />
            <Pressable onPress={() => setMode('login')} style={styles.backLink}>
              <Text style={styles.link}>{'<- Voltar'}</Text>
            </Pressable>
          </RetroCard>
        )}

        {mode === 'reset_verify' && (
          <RetroCard
            headerLabel="Nova senha"
            headerBg={COLORS.accentGreen}
            title="Confirmar Redefinição"
            activeShadow
          >
            <RetroInput
              label="TOKEN RECEBIDO NO E-MAIL"
              placeholder="000000"
              keyboardType="number-pad"
              value={otpToken}
              onChangeText={setOtpToken}
            />
            <RetroInput
              label="NOVA SENHA"
              placeholder="Crie uma senha segura"
              secureTextEntry={!showNewPassword}
              value={newPassword}
              onChangeText={setNewPassword}
              rightAccessory={
                <PasswordVisibilityToggle
                  visible={showNewPassword}
                  onToggle={() => setShowNewPassword((visible) => !visible)}
                />
              }
            />
            <PasswordRequirements password={newPassword} />
            <RetroButton
              label={loading ? 'SALVANDO...' : 'SALVAR NOVA SENHA'}
              onPress={handleConfirmNewPassword}
              bg={COLORS.accentGreen}
            />
          </RetroCard>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  decorations: {
    ...StyleSheet.absoluteFill,
    opacity: 0.16,
  },
  dollar: {
    position: 'absolute',
    top: '8%',
    left: '9%',
    transform: [{ rotate: '-14deg' }],
  },
  notebook: {
    position: 'absolute',
    top: '14%',
    right: '8%',
    transform: [{ rotate: '8deg' }],
  },
  plane: {
    position: 'absolute',
    top: '46%',
    left: '5%',
    transform: [{ rotate: '-12deg' }],
  },
  car: {
    position: 'absolute',
    right: '6%',
    bottom: '21%',
    transform: [{ rotate: '7deg' }],
  },
  piggyBank: {
    position: 'absolute',
    left: '12%',
    bottom: '5%',
    transform: [{ rotate: '-8deg' }],
  },
  content: {
    flexGrow: 1,
    padding: 20,
    justifyContent: 'center',
  },
  brand: {
    fontFamily: FONTS.monoBold,
    fontSize: 16,
    color: COLORS.ink,
    marginBottom: 20,
  },
  helperText: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.inkMuted,
    marginBottom: 12,
  },
  linksRow: {
    marginTop: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  backLink: {
    marginTop: 14,
    alignItems: 'center',
  },
  link: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 13,
    color: COLORS.accentBlue,
    textDecorationLine: 'underline',
  },
  passwordVisibilityButton: {
    width: 40,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  passwordRequirements: {
    marginTop: -4,
    marginBottom: 10,
  },
  passwordRequirement: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  passwordRequirementMark: {
    width: 20,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 13,
    color: COLORS.inkMuted,
  },
  passwordRequirementText: {
    fontFamily: FONTS.body,
    fontSize: 12,
    color: COLORS.inkMuted,
  },
  passwordRequirementSatisfied: {
    color: COLORS.accentGreen,
  },
});