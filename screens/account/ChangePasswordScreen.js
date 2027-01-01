import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AccountPage, { Card, ErrorLine, Field, Hint, MainButton, Sep, errorText, postJson } from '../../components/account/AccountPage';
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
export default function ChangePasswordScreen({ visible, onClose }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { if (visible) { setCurrent(''); setNext(''); setRepeat(''); setShow({}); setError(null); } }, [visible]);

  const rulesOk = RULES.every(r => r.ok(next));
  const matches = next.length > 0 && next === repeat;
  const ready = current.length > 0 && rulesOk && matches;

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
    <AccountPage visible={visible} title="Change Password" onClose={onClose}>
      <Card>
        <Field
          {...common} icon="lock-closed-outline" label="Current Password" value={current}
          onChangeText={(v) => { setCurrent(v); setError(null); }} secureTextEntry={!show.current}
          textContentType="password" autoComplete="current-password" placeholder="Enter current password" autoFocus
          right={<Eye shown={show.current} onPress={() => toggle('current')} />}
        />
        <Sep />
        <Field
          {...common} icon="lock-closed-outline" label="New Password" value={next}
          onChangeText={(v) => { setNext(v); setError(null); }} secureTextEntry={!show.next}
          textContentType="newPassword" autoComplete="new-password" placeholder="Enter new password"
          right={<Eye shown={show.next} onPress={() => toggle('next')} />}
        />
        <Sep />
        <Field
          {...common} icon="lock-closed-outline" label="Confirm New Password" value={repeat}
          onChangeText={(v) => { setRepeat(v); setError(null); }} secureTextEntry={!show.repeat}
          textContentType="newPassword" autoComplete="new-password" placeholder="Repeat new password"
          returnKeyType="done" onSubmitEditing={save}
          right={<Eye shown={show.repeat} onPress={() => toggle('repeat')} />}
        />
      </Card>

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
      <MainButton label="Update Password" onPress={save} disabled={!ready} busy={busy} />
      <Hint style={styles.note}>After the change, your other devices are signed out. You stay signed in on this one.</Hint>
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
});
