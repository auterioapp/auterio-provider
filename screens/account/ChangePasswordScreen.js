import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AccountPage, { Card, CodeInput, CODE_LENGTH, DevCode, ErrorLine, Field, Hint, LinkButton, MainButton, Sep, digitsOf, errorText, postJson, useCooldown } from '../../components/account/AccountPage';
import AppIcon from '../../components/AppIcon';

// The server's rules (routes/auth.js validatePassword).
const RULES = [
  { label: 'At least 8 characters', ok: (p) => p.length >= 8 },
  { label: 'At least one letter (A–Z, a–z)', ok: (p) => /[A-Za-z]/.test(p) },
  { label: 'At least one number (0–9)', ok: (p) => /\d/.test(p) },
];

function Eye({ shown, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={shown ? 'Hide password' : 'Show password'}>
      <AppIcon name={shown ? 'eye-off-outline' : 'eye-outline'} size={20} color="#8A94A3" />
    </TouchableOpacity>
  );
}

// Change Password (Account Info): POST /auth/password. The server checks the
// current one and signs out the other devices; this one stays signed in.
// Forgot the current one: a code to the account's phone sets a new one
// (/auth/password-reset/request + /confirm, as on the sign-in screen); the server
// then signs out every device, this one too, so they sign in again (onSignedOut).
export default function ChangePasswordScreen({ visible, onClose, phone, onSignedOut }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [resetting, setResetting] = useState(false); // forgot the current password
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState(null);
  const [cooldown, startCooldown] = useCooldown();
  const lastFour = digitsOf(phone).slice(-4);

  useEffect(() => { if (visible) { setCurrent(''); setNext(''); setRepeat(''); setShow({}); setError(null); setResetting(false); setCode(''); setDevCode(null); } }, [visible]);

  const rulesOk = RULES.every(r => r.ok(next));
  const matches = next.length > 0 && next === repeat;
  const ready = (resetting ? code.length === CODE_LENGTH : current.length > 0) && rulesOk && matches;

  const sendResetCode = async () => {
    if (!phone) { setError('Add a phone number to your account first.'); return; }
    setBusy(true); setError(null);
    try {
      const result = await postJson('/auth/password-reset/request', { phone });
      setDevCode(__DEV__ ? result?.devCode || null : null);
      setResetting(true); setCode(''); startCooldown();
    } catch (e) {
      setError(errorText(e, 'Could not send the code. Try again.'));
    }
    setBusy(false);
  };

  const confirmReset = async () => {
    if (!ready) return;
    setBusy(true); setError(null);
    try {
      await postJson('/auth/password-reset/confirm', { phone, code, newPassword: next });
      setBusy(false);
      Alert.alert('Password updated', 'For your security you were signed out on all devices. Sign in with the new password.', [
        { text: 'OK', onPress: () => { onClose && onClose(); onSignedOut && onSignedOut(); } },
      ]);
      return;
    } catch (e) {
      setError(errorText(e, 'Not saved. Check the code and try again.'));
    }
    setBusy(false);
  };

  const save = async () => {
    if (!ready) return;
    if (next === current) { setError('The new password is the same as the current one.'); return; }
    setBusy(true); setError(null);
    try {
      await postJson('/auth/password', { currentPassword: current, newPassword: next });
      setBusy(false);
      Alert.alert('Password updated', 'Use the new password next time you sign in. Other devices were signed out.');
      onClose && onClose();
      return;
    } catch (e) {
      setError(errorText(e, 'Not saved. Check your connection and try again.'));
    }
    setBusy(false);
  };

  const toggle = (key) => setShow(s => ({ ...s, [key]: !s[key] }));
  const common = { secureTextEntry: true, autoCapitalize: 'none', autoCorrect: false };

  return (
    <AccountPage visible={visible} title="Change password" onClose={onClose}>
      {resetting ? (
        <>
          <Hint style={styles.resetText}>
            Enter the 6-digit code we sent to {lastFour ? `your number ending in ${lastFour}` : 'your phone number'}, then your new password.
          </Hint>
          <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} editable={!busy} />
          <DevCode code={devCode} />
          <LinkButton label={cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'} onPress={sendResetCode} disabled={busy || cooldown > 0} />
        </>
      ) : null}
      <Card style={resetting && styles.resetCard}>
        {!resetting && (
          <>
            <Field
              {...common} icon="lock-closed-outline" label="Current password" value={current}
              onChangeText={(v) => { setCurrent(v); setError(null); }} secureTextEntry={!show.current}
              textContentType="password" autoComplete="current-password" placeholder="Enter current password" autoFocus
              right={<Eye shown={show.current} onPress={() => toggle('current')} />}
            />
            <Sep />
          </>
        )}
        <Field
          {...common} icon="lock-closed-outline" label="New password" value={next}
          onChangeText={(v) => { setNext(v); setError(null); }} secureTextEntry={!show.next}
          textContentType="newPassword" autoComplete="new-password" placeholder="Enter new password"
          right={<Eye shown={show.next} onPress={() => toggle('next')} />}
        />
        <Sep />
        <Field
          {...common} icon="lock-closed-outline" label="Confirm new password" value={repeat}
          onChangeText={(v) => { setRepeat(v); setError(null); }} secureTextEntry={!show.repeat}
          textContentType="newPassword" autoComplete="new-password" placeholder="Repeat new password"
          returnKeyType="done" onSubmitEditing={resetting ? confirmReset : save}
          right={<Eye shown={show.repeat} onPress={() => toggle('repeat')} />}
        />
      </Card>
      {!resetting && (
        <View style={styles.forgotRow}>
          <LinkButton label="Forgot your password?" onPress={sendResetCode} disabled={busy} />
        </View>
      )}

      <Card style={styles.rules}>
        <Text style={styles.rulesTitle}>Password requirements</Text>
        {RULES.map(rule => {
          const ok = rule.ok(next);
          return (
            <View key={rule.label} style={styles.rule}>
              <AppIcon name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={ok ? '#16A34A' : '#C4C9D1'} />
              <Text style={[styles.ruleText, ok && styles.ruleTextOk]}>{rule.label}</Text>
            </View>
          );
        })}
        <View style={styles.rule}>
          <AppIcon name={matches ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={matches ? '#16A34A' : '#C4C9D1'} />
          <Text style={[styles.ruleText, matches && styles.ruleTextOk]}>Both new passwords match</Text>
        </View>
      </Card>

      <ErrorLine>{error}</ErrorLine>
      <MainButton label="Update password" onPress={resetting ? confirmReset : save} disabled={!ready} busy={busy} />
      <Hint style={styles.note}>
        {resetting
          ? 'After the change, you are signed out on all devices, this one too.'
          : 'After the change, your other devices are signed out. You stay signed in on this one.'}
      </Hint>
    </AccountPage>
  );
}

const styles = StyleSheet.create({
  rules: { marginTop: 16, paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
  rulesTitle: { fontSize: 13, fontWeight: '800', color: '#001941', marginBottom: 2 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ruleText: { fontSize: 13, color: '#5E646D' },
  ruleTextOk: { color: '#001941', fontWeight: '600' },
  note: { textAlign: 'center', marginTop: 12 },
  forgotRow: { alignItems: 'flex-end', marginTop: 4 },
  resetText: { marginBottom: 12 },
  resetCard: { marginTop: 12 },
});
