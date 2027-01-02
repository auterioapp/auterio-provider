import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AccountPage, { Card, CodeInput, CODE_LENGTH, DevCode, ErrorLine, Hint, LinkButton, MainButton, digitsOf, errorText, postJson, useCooldown } from '../../components/account/AccountPage';
import AppIcon from '../../components/AppIcon';
import { fetchJson } from '../../apiClient';
import { API_URL } from '../../constants';

// What the server does (services/accountDeletion.js, services/dataRetention.js), said plainly.
const GOES = [
  'Your account, business profile, schedule and logo',
  'Your sign-in on every device',
  'Your photo ID and ASE certificate',
  'Your payout account with Stripe (once its balance is paid out)',
];
const STAYS = 'Past jobs stay in your customers\' order history for 7 years, without your phone number, for tax and warranty records. If you finished jobs, your business registration and insurance are kept for 4 years after the last one, in case of a claim. Only Pitwell staff can see them.';

// Delete Account (Account Info): the provider reads what goes, ticks the box,
// then confirms with a code to their number (the server wants it:
// DELETE /auth/me needs "Confirm it's you"). It refuses while a job is active.
export default function DeleteAccountScreen({ visible, accountPhone, onDeleted, onClose }) {
  const [step, setStep] = useState('read'); // read → code
  const [agreed, setAgreed] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [devCode, setDevCode] = useState(null);
  const [cooldown, startCooldown] = useCooldown();
  const lastFour = digitsOf(accountPhone).slice(-4);

  useEffect(() => { if (visible) { setStep('read'); setAgreed(false); setCode(''); setError(null); setDevCode(null); } }, [visible]);

  const sendCode = async () => {
    setBusy(true); setError(null);
    try {
      const result = await postJson('/auth/reauth/request');
      setDevCode(__DEV__ ? result?.devCode || null : null);
      setCode(''); startCooldown(); setStep('code');
    } catch (e) { setError(errorText(e, 'We couldn\'t send the code. Please try again.')); }
    setBusy(false);
  };

  const confirm = async (entered = code) => {
    if (busy || entered.length !== CODE_LENGTH) return;
    setBusy(true); setError(null);
    try {
      await postJson('/auth/reauth/confirm', { code: entered });
      await fetchJson(`${API_URL}/auth/me`, { method: 'DELETE' });
      setBusy(false);
      Alert.alert('Account deleted', 'Your Pitwell provider account was deleted.', [{ text: 'OK', onPress: () => onDeleted && onDeleted() }]);
      return;
    } catch (e) {
      // 409: a job is still active; the code is used up, so back to the start.
      if (e?.status === 409) { setStep('read'); setAgreed(false); }
      setError(errorText(e, 'Not deleted. Check your connection and try again.'));
      setCode('');
    }
    setBusy(false);
  };

  return (
    <AccountPage visible={visible} title="Delete account" onClose={onClose}>
      <View style={styles.warn}>
        <AppIcon name="warning-outline" size={22} color="#DC2626" />
        <View style={styles.flex}>
          <Text style={styles.warnTitle}>This can't be undone</Text>
          <Text style={styles.warnText}>Finish or cancel your active jobs first. Then, once deleted:</Text>
        </View>
      </View>

      <Card style={styles.list}>
        {GOES.map(line => (
          <View key={line} style={styles.item}>
            <AppIcon name="close-circle-outline" size={18} color="#DC2626" />
            <Text style={styles.itemText}>{line} are deleted.</Text>
          </View>
        ))}
        <View style={styles.item}>
          <AppIcon name="time-outline" size={18} color="#5E646D" />
          <Text style={styles.itemText}>{STAYS}</Text>
        </View>
      </Card>

      {step === 'read' ? (
        <>
          <TouchableOpacity
            style={styles.agree}
            onPress={() => { setAgreed(a => !a); setError(null); }}
            activeOpacity={0.8}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
          >
            <AppIcon name={agreed ? 'checkbox' : 'square-outline'} size={22} color={agreed ? '#DC2626' : '#8A94A3'} />
            <Text style={styles.agreeText}>I understand that my Pitwell provider account will be deleted for good.</Text>
          </TouchableOpacity>
          <ErrorLine>{error}</ErrorLine>
          <MainButton tone="danger" icon="trash-outline" label="Continue" onPress={sendCode} disabled={!agreed} busy={busy} />
          <LinkButton label="Cancel" onPress={onClose} muted />
        </>
      ) : (
        <>
          <Text style={styles.stepTitle}>Confirm it's you</Text>
          <Hint style={styles.stepText}>
            Enter the 6-digit code we sent to {lastFour ? `your number ending in ${lastFour}` : 'your phone number'}.
          </Hint>
          <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} editable={!busy} />
          <DevCode code={devCode} />
          <ErrorLine>{error}</ErrorLine>
          <MainButton tone="danger" icon="trash-outline" label="Delete account" onPress={() => confirm()} disabled={code.length !== CODE_LENGTH} busy={busy} />
          <LinkButton label={cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'} onPress={sendCode} disabled={busy || cooldown > 0} />
          <LinkButton label="Cancel" onPress={onClose} muted />
        </>
      )}
    </AccountPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  warn: { flexDirection: 'row', gap: 12, backgroundColor: '#FEF2F2', borderRadius: 16, borderWidth: 1, borderColor: '#FECACA', padding: 16 },
  warnTitle: { fontSize: 15, fontWeight: '800', color: '#001941' },
  warnText: { fontSize: 13, lineHeight: 18, color: '#5E646D', marginTop: 2 },
  list: { marginTop: 16, paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  itemText: { flex: 1, fontSize: 13, lineHeight: 18, color: '#001941' },
  agree: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 20, paddingHorizontal: 4 },
  agreeText: { flex: 1, fontSize: 13, lineHeight: 19, color: '#001941' },
  stepTitle: { fontSize: 16, fontWeight: '800', color: '#001941', marginTop: 24, paddingHorizontal: 4 },
  stepText: { marginTop: 4, marginBottom: 12, fontSize: 13, color: '#5E646D' },
});
