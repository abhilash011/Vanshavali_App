import { IconLabel } from '../../components/AppIcon';
import { router } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { ApiError, loginMobile, lookupInviteByCode } from '../../services/apiClient';
import { COLORS } from '../../theme/tokens';

export default function LoginScreen() {
  const { setAuthenticated, serverUrl, updateServerUrl } = useAuth();
  const { width } = useWindowDimensions();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [referLookup, setReferLookup] = useState('');
  const [referMsg, setReferMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingRefer, setCheckingRefer] = useState(false);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [customServer, setCustomServer] = useState(serverUrl);

  async function handleSubmit() {
    setErrorMsg(null);
    setInfoMsg(null);
    const idTrimmed = identifier.trim();
    if (!idTrimmed) {
      setErrorMsg('Enter your username, email address, or ReferNo.');
      return;
    }
    if (!password) {
      setErrorMsg('Enter your password to continue.');
      return;
    }

    setSubmitting(true);
    try {
      const session = await loginMobile(idTrimmed, password);
      await setAuthenticated(session);
      router.replace('/(tabs)/dashboard');
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setErrorMsg('Too many sign-in attempts. Wait a minute and try again.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed. Check your credentials.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReferLookup() {
    const code = referLookup.trim().toUpperCase();
    if (code.length < 4) {
      setReferMsg({ text: 'Enter a valid Reference No (e.g., VSH-4005-8F2K).', isError: true });
      return;
    }
    setCheckingRefer(true);
    setReferMsg(null);
    try {
      const invite = await lookupInviteByCode(code);
      if (invite.status === 'Pending') {
        router.push(`/(auth)/register?referno=${encodeURIComponent(invite.referNo)}`);
        return;
      }
      setIdentifier(invite.referNo);
      setReferMsg({
        text: `Reference No ${invite.referNo} is validated for ${invite.memberName} (${invite.treeName}). Enter your password above to sign in.`,
        isError: false,
      });
    } catch (err) {
      setReferMsg({
        text: err instanceof Error ? err.message : 'Could not verify Reference No right now.',
        isError: true,
      });
    } finally {
      setCheckingRefer(false);
    }
  }

  async function handleSaveServer() {
    const clean = await updateServerUrl(customServer);
    setCustomServer(clean);
    setInfoMsg(`API & auto-update server set to ${clean}`);
    setShowServerConfig(false);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, width >= 600 && { maxWidth: 480, alignSelf: 'center', width: '100%' }]}>
            <Pressable onPress={() => router.back()} style={styles.backLink}>
              <IconLabel icon="arrowLeft" size={16} textStyle={styles.backText}>Back</IconLabel>
            </Pressable>

            <Text style={styles.title}>Sign in</Text>
            <Text style={styles.subtitle}>Access your family trees, milestones, and saved locations.</Text>

            {errorMsg && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            )}
            {infoMsg && (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>{infoMsg}</Text>
              </View>
            )}

            <Text style={styles.label}>Username, email, or ReferNo</Text>
            <TextInput
              style={styles.input}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Username, email, or validated ReferNo"
              placeholderTextColor="#94A3B8"
              value={identifier}
              onChangeText={setIdentifier}
            />

            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordWrap}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0, borderWidth: 0 }]}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                placeholder="Enter your password"
                placeholderTextColor="#94A3B8"
                value={password}
                onChangeText={setPassword}
              />
              <Pressable onPress={() => setShowPassword((v) => !v)} style={styles.eyeBtn}>
                <Text style={styles.eyeText}>{showPassword ? 'Hide' : 'Show'}</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() =>
                setInfoMsg('Password reset is unavailable self-service. Contact your family administrator for assistance.')
              }
              style={{ alignSelf: 'flex-end', marginBottom: 16 }}
            >
              <Text style={styles.inlineLink}>Forgot password?</Text>
            </Pressable>

            <Pressable style={styles.submitBtn} onPress={() => void handleSubmit()} disabled={submitting}>
              {submitting ? (
                <ActivityIndicator color={COLORS.navy} />
              ) : (
                <Text style={styles.submitBtnText}>Sign In</Text>
              )}
            </Pressable>

            <View style={styles.referCard}>
              <Text style={styles.referTitle}>Have a Reference No (ReferNo)?</Text>
              <View style={styles.referRow}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  autoCapitalize="characters"
                  placeholder="e.g., VSH-4005-8F2K"
                  placeholderTextColor="#94A3B8"
                  value={referLookup}
                  onChangeText={(val) => setReferLookup(val.toUpperCase())}
                />
                <Pressable
                  style={styles.referBtn}
                  onPress={() => void handleReferLookup()}
                  disabled={checkingRefer || referLookup.trim().length < 4}
                >
                  <Text style={styles.referBtnText}>{checkingRefer ? '…' : 'Use'}</Text>
                </Pressable>
              </View>
              {referMsg && (
                <Text style={[styles.hint, { color: referMsg.isError ? COLORS.danger : COLORS.success }]}>
                  {referMsg.text}
                </Text>
              )}
            </View>

            <View style={styles.footerLinks}>
              <Text style={styles.footerPrompt}>New here? </Text>
              <Pressable onPress={() => router.replace('/(auth)/register')}>
                <Text style={styles.inlineLink}>Create an account</Text>
              </Pressable>
            </View>

            <Pressable onPress={() => setShowServerConfig((v) => !v)} style={{ marginTop: 14, alignSelf: 'center' }}>
              <Text style={styles.serverToggle}>Server: {serverUrl}</Text>
            </Pressable>

            {showServerConfig && (
              <View style={styles.serverBox}>
                <Text style={styles.label}>API &amp; Update Server URL</Text>
                <TextInput
                  style={styles.input}
                  autoCapitalize="none"
                  value={customServer}
                  onChangeText={setCustomServer}
                />
                <Pressable style={styles.referBtn} onPress={() => void handleSaveServer()}>
                  <Text style={styles.referBtnText}>Save Server URL</Text>
                </Pressable>
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bgCream },
  scroll: { padding: 20, paddingBottom: 40 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  backLink: { marginBottom: 12 },
  backText: { color: COLORS.navy, fontWeight: '700', fontSize: 14 },
  title: { color: COLORS.navy, fontFamily: 'serif', fontSize: 30, fontWeight: '700' },
  subtitle: { color: COLORS.textMuted, fontSize: 14, marginTop: 4, marginBottom: 18 },
  label: { color: COLORS.navy, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#D6CBB8',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: COLORS.navy,
    backgroundColor: '#FFFDF8',
    marginBottom: 14,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D6CBB8',
    borderRadius: 12,
    backgroundColor: '#FFFDF8',
    marginBottom: 8,
  },
  eyeBtn: { paddingHorizontal: 14, paddingVertical: 11 },
  eyeText: { color: COLORS.navy, fontWeight: '700', fontSize: 13 },
  inlineLink: { color: COLORS.goldDark, fontWeight: '700', fontSize: 13 },
  submitBtn: {
    backgroundColor: COLORS.gold,
    borderRadius: 999,
    minHeight: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  submitBtnText: { color: COLORS.navy, fontSize: 16, fontWeight: '800' },
  errorBox: { backgroundColor: COLORS.dangerBg, borderRadius: 12, padding: 12, marginBottom: 14 },
  errorText: { color: COLORS.danger, fontSize: 13, fontWeight: '600' },
  infoBox: { backgroundColor: COLORS.bgGoldPill, borderRadius: 12, padding: 12, marginBottom: 14 },
  infoText: { color: COLORS.navy, fontSize: 13, fontWeight: '600' },
  referCard: {
    marginTop: 20,
    padding: 14,
    borderRadius: 16,
    backgroundColor: COLORS.bgSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  referTitle: { color: COLORS.navy, fontSize: 13, fontWeight: '800', marginBottom: 8 },
  referRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  referBtn: {
    backgroundColor: COLORS.navy,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
  },
  referBtnText: { color: COLORS.gold, fontWeight: '800', fontSize: 13 },
  hint: { marginTop: 8, fontSize: 12, fontWeight: '600' },
  footerLinks: { flexDirection: 'row', justifyContent: 'center', marginTop: 20 },
  footerPrompt: { color: COLORS.textMuted, fontSize: 14 },
  serverToggle: { color: COLORS.textMuted, fontSize: 11 },
  serverBox: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: COLORS.bgSoft },
});
