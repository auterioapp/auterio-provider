import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const CODE_LENGTH = 6;
const RESEND_AFTER = 30;

const phoneDigits = (value) => String(value || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
// "5551234567" → "(555) 123-4567".
const prettyPhone = (value) => {
  const d = phoneDigits(value);
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : value;
};

// Last step of provider sign-up: the mobile number, then the code texted to it.
// The number is checked and the code sent by onSendCode; the account is created
// by onSubmit(code) only when the server accepts the code.
export default function PhoneCodeScreen({ initialPhone = '', onSendCode, onSubmit, onBack, devCode }) {
  const insets = useSafeAreaInsets();
  const [stage, setStage] = useState('phone'); // 'phone' | 'code'
  const [phone, setPhone] = useState(initialPhone);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const codeRef = useRef(null);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const tick = setTimeout(() => setWait(value => value - 1), 1000);
    return () => clearTimeout(tick);
  }, [wait]);

  const sendCode = async () => {
    const digits = phoneDigits(phone);
    if (digits.length !== 10) { setError('Enter a 10-digit US phone number'); return; }
    setBusy(true);
    setError('');
    try {
      await onSendCode(digits);
      setCode('');
      setStage('code');
      setWait(RESEND_AFTER);
    } catch (e) {
      setError(e?.message || 'Could not send the code.');
    }
    setBusy(false);
  };

  const submit = async (value) => {
    setBusy(true);
    setError('');
    try {
      await onSubmit(value);
    } catch (e) {
      setError(e?.message || 'Invalid code. Please try again.');
      setCode('');
      codeRef.current?.focus();
    }
    setBusy(false);
  };

  const onCodeChange = (text) => {
    const next = text.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(next);
    if (error) setError('');
    if (next.length === CODE_LENGTH && !busy) submit(next);
  };

  const back = () => {
    if (stage === 'code') { setStage('phone'); setError(''); return; }
    onBack();
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 12 }]} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={back} style={styles.backBtn} activeOpacity={0.7} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={22} color="#001941" />
        </TouchableOpacity>

        {stage === 'phone' ? (
          <>
            <Text style={styles.title}>Add your phone</Text>
            <Text style={styles.subtitle}>
              Customers call you on this number, and we use it to keep your account safe. We'll text you a code to confirm it.
            </Text>
            <TextInput
              style={[styles.input, !!error && styles.inputError]}
              placeholder="Mobile phone"
              placeholderTextColor="#9CA3AF"
              value={phone}
              onChangeText={(value) => { setPhone(value); if (error) setError(''); }}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
              autoFocus
              returnKeyType="done"
              onSubmitEditing={sendCode}
            />
            {!!error && <Text style={styles.error}>{error}</Text>}
            <TouchableOpacity style={[styles.btn, busy && styles.btnBusy]} onPress={sendCode} disabled={busy} activeOpacity={0.88}>
              <Text style={styles.btnText}>{busy ? 'Sending code...' : 'Send code'}</Text>
            </TouchableOpacity>
            <Text style={styles.note}>Message and data rates may apply.</Text>
          </>
        ) : (
          <>
            <Text style={styles.title}>Verify your phone</Text>
            <Text style={styles.subtitle}>
              Enter the 6-digit code we sent to <Text style={styles.phone}>{prettyPhone(phone)}</Text>.
            </Text>

            <TouchableOpacity activeOpacity={1} onPress={() => codeRef.current?.focus()} style={styles.cells}>
              {Array.from({ length: CODE_LENGTH }, (_, i) => (
                <View key={i} style={[styles.cell, i === code.length && !busy && styles.cellCurrent, !!error && styles.cellError]}>
                  <Text style={styles.cellText}>{i < code.length ? code[i] : ''}</Text>
                </View>
              ))}
            </TouchableOpacity>
            <TextInput
              ref={codeRef}
              value={code}
              onChangeText={onCodeChange}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              maxLength={CODE_LENGTH}
              autoFocus
              caretHidden
              style={styles.hiddenInput}
            />

            {!!error && <Text style={styles.error}>{error}</Text>}
            {busy && <Text style={styles.status}>Creating your account…</Text>}
            {!!devCode && <Text style={styles.devHint}>Dev code: {devCode}</Text>}

            <View style={styles.links}>
              {wait > 0
                ? <Text style={styles.muted}>Resend code in 0:{String(wait).padStart(2, '0')}</Text>
                : (
                  <TouchableOpacity onPress={sendCode} activeOpacity={0.7} disabled={busy}>
                    <Text style={styles.link}>Resend code</Text>
                  </TouchableOpacity>
                )}
              <TouchableOpacity onPress={() => { setStage('phone'); setError(''); }} activeOpacity={0.7}>
                <Text style={styles.link}>Change number</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 40 },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  title: { fontSize: 28, fontWeight: '800', color: '#001941', marginBottom: 10, lineHeight: 34 },
  subtitle: { fontSize: 15, color: '#5E646D', lineHeight: 22, marginBottom: 28 },
  phone: { color: '#001941', fontWeight: '700' },
  input: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16, fontSize: 17, color: '#001941', borderWidth: 1.5, borderColor: '#E1E4E8' },
  inputError: { borderColor: '#DC2626' },
  btn: { backgroundColor: '#0053AD', borderRadius: 14, paddingVertical: 17, alignItems: 'center', marginTop: 20 },
  btnBusy: { opacity: 0.7 },
  btnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  note: { color: '#9CA3AF', fontSize: 12, textAlign: 'center', marginTop: 12 },
  cells: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  cell: { flex: 1, height: 56, borderRadius: 12, borderWidth: 1.5, borderColor: '#E1E4E8', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  cellCurrent: { borderColor: '#0053AD' },
  cellError: { borderColor: '#DC2626' },
  cellText: { fontSize: 24, fontWeight: '700', color: '#001941' },
  hiddenInput: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  error: { color: '#DC2626', fontSize: 14, marginTop: 12 },
  status: { color: '#5E646D', fontSize: 14, marginTop: 14 },
  devHint: { color: '#008DDC', fontSize: 12, marginTop: 8 },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 28 },
  muted: { color: '#5E646D', fontSize: 14 },
  link: { color: '#0053AD', fontSize: 14, fontWeight: '700' },
});
