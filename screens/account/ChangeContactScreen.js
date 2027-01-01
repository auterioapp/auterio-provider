import { useEffect, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import AccountPage, { Card, CodeInput, CODE_LENGTH, CurrentRow, DevCode, ErrorLine, Field, Hint, LinkButton, MainButton, Sep, digitsOf, errorText, formatPhone, postJson, useCooldown } from '../../components/account/AccountPage';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// "3125550100" → "(312) 555-0100" while typing.
const typingPhone = (raw) => {
  const d = digitsOf(raw).replace(/^1(?=\d{10})/, '').slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
};

// Change Phone / Change Email (Account Info), the server's steps (routes/auth.js):
// 1. "Confirm it's you": a code to the current number (/auth/reauth);
// 2. the new number or email;
// 3. a code to it proves it's theirs (/auth/phone|email/change).
// mode "verifyEmail": only a code to the email they have, to confirm it (no step 1).
// onSaved({ phone } | { email, emailVerified: true }).
export default function ChangeContactScreen({ visible, mode = 'phone', currentPhone, currentEmail, onSaved, onClose }) {
  const isPhone = mode === 'phone';
  const verifyOnly = mode === 'verifyEmail';
  const kind = isPhone ? 'phone' : 'email';
  const [step, setStep] = useState('reauth'); // reauth → value → code
  const [input, setInput] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [devCode, setDevCode] = useState(null);
  // Whether the first code of this step went out: a code is sent by the button,
  // not on opening (each one is an SMS, and the number has a limit).
  const [sent, setSent] = useState(false);
  const [cooldown, startCooldown] = useCooldown();
  const lastFour = digitsOf(currentPhone).slice(-4);

  const showDev = (result) => setDevCode(__DEV__ ? result?.devCode || null : null);
  const target = () => (verifyOnly ? String(currentEmail || '').trim().toLowerCase()
    : isPhone ? `+1${digitsOf(input).replace(/^1(?=\d{10})/, '')}` : input.trim().toLowerCase());

  // Each opening starts over.
  useEffect(() => {
    if (!visible) return;
    setInput(''); setCode(''); setError(null); setDevCode(null); setSent(false);
    setStep(verifyOnly ? 'code' : 'reauth');
  }, [visible, mode]);

  const sendReauth = async () => {
    setBusy(true); setError(null);
    try { showDev(await postJson('/auth/reauth/request')); setCode(''); setSent(true); startCooldown(); }
    catch (e) { setError(errorText(e, 'We couldn\'t send the code. Please try again.')); }
    setBusy(false);
  };

  const confirmReauth = async (entered = code) => {
    if (busy || entered.length !== CODE_LENGTH) return;
    setBusy(true); setError(null);
    try {
      await postJson('/auth/reauth/confirm', { code: entered });
      setCode(''); setDevCode(null); setSent(false); setStep('value');
    } catch (e) { setError(errorText(e, 'We couldn\'t check the code. Please try again.')); setCode(''); }
    setBusy(false);
  };

  const sendChangeCode = async () => {
    const next = target();
    if (!verifyOnly && isPhone && digitsOf(next).length !== 11) { setError('Enter a 10-digit US phone number.'); return; }
    if (!isPhone && !EMAIL_PATTERN.test(next)) { setError('Enter a valid email address.'); return; }
    setBusy(true); setError(null);
    try {
      showDev(await postJson(`/auth/${kind}/change/request`, isPhone ? { phone: next } : { email: next }));
      setCode(''); setSent(true); startCooldown(); setStep('code');
    } catch (e) {
      // The 10 minutes after "Confirm it's you" ran out: confirm again (a new code by the button).
      if (e?.status === 403 && !verifyOnly) { setStep('reauth'); setSent(false); }
      setError(errorText(e, 'We couldn\'t send the code. Please try again.'));
    }
    setBusy(false);
  };

  const confirmChange = async (entered = code) => {
    if (busy || entered.length !== CODE_LENGTH) return;
    setBusy(true); setError(null);
    try {
      const next = target();
      const user = await postJson(`/auth/${kind}/change/confirm`, isPhone ? { phone: next, code: entered } : { email: next, code: entered });
      setBusy(false);
      onSaved && onSaved(isPhone ? { phone: user?.phone || next } : { email: user?.email || next, emailVerified: true });
      onClose && onClose();
      return;
    } catch (e) {
      if (e?.status === 403 && !verifyOnly) { setStep('reauth'); setSent(false); }
      setError(errorText(e, 'We couldn\'t check the code. Please try again.'));
      setCode('');
    }
    setBusy(false);
  };

  const title = verifyOnly ? 'Verify Email' : isPhone ? 'Change Phone' : 'Change Email';
  const current = (
    <CurrentRow
      icon={isPhone ? 'call-outline' : 'mail-outline'}
      label={isPhone ? 'Current Phone' : 'Current Email'}
      value={isPhone ? formatPhone(currentPhone) : currentEmail}
    />
  );
  const resend = (send) => (
    <LinkButton label={cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'} onPress={send} disabled={busy || cooldown > 0} />
  );

  let body;
  if (step === 'reauth') {
    body = (
      <>
        <Card>{current}</Card>
        <Text style={styles.stepTitle}>Confirm it's you</Text>
        {sent ? (
          <>
            <Hint style={styles.stepText}>
              Enter the 6-digit code we sent to {lastFour ? `your number ending in ${lastFour}` : 'your phone number'}.
            </Hint>
            <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} onComplete={confirmReauth} editable={!busy} />
            <DevCode code={devCode} />
            <ErrorLine>{error}</ErrorLine>
            <MainButton label="Continue" onPress={() => confirmReauth()} disabled={code.length !== CODE_LENGTH} busy={busy} />
            {resend(sendReauth)}
          </>
        ) : (
          <>
            <Hint style={styles.stepText}>
              For security, we'll text a 6-digit code to {lastFour ? `your number ending in ${lastFour}` : 'your phone number'}.
            </Hint>
            <ErrorLine>{error}</ErrorLine>
            <MainButton label="Send code" onPress={sendReauth} busy={busy} />
          </>
        )}
      </>
    );
  } else if (step === 'value') {
    body = (
      <>
        <Card>
          {current}
          <Sep />
          <Field
            icon={isPhone ? 'call-outline' : 'mail-outline'}
            label={isPhone ? 'New Phone Number' : 'New Email'}
            value={input}
            onChangeText={(v) => { setInput(isPhone ? typingPhone(v) : v); setError(null); }}
            placeholder={isPhone ? '(312) 555-0100' : 'you@example.com'}
            keyboardType={isPhone ? 'phone-pad' : 'email-address'}
            textContentType={isPhone ? 'telephoneNumber' : 'emailAddress'}
            autoComplete={isPhone ? 'tel' : 'email'}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="send"
            onSubmitEditing={sendChangeCode}
            autoFocus
          />
        </Card>
        <Hint>
          {isPhone
            ? 'Customers call you on this number. We\'ll text a code to it to confirm the change.'
            : 'You\'ll sign in with this email and your password. We\'ll send a code to it to confirm the change.'}
        </Hint>
        <ErrorLine>{error}</ErrorLine>
        <MainButton label="Send code" onPress={sendChangeCode} disabled={!input.trim()} busy={busy} />
      </>
    );
  } else {
    body = (
      <>
        <Card>{verifyOnly ? current : <CurrentRow icon={isPhone ? 'call-outline' : 'mail-outline'} label={isPhone ? 'New Phone' : 'New Email'} value={isPhone ? formatPhone(target()) : target()} />}</Card>
        {!sent ? (
          <>
            <Hint style={styles.stepText}>We'll email a 6-digit code to this address to confirm it's yours.</Hint>
            <ErrorLine>{error}</ErrorLine>
            <MainButton label="Send code" onPress={sendChangeCode} busy={busy} />
          </>
        ) : (
        <>
        <Text style={styles.stepTitle}>Enter the code</Text>
        <Hint style={styles.stepText}>We sent a 6-digit code to {isPhone ? formatPhone(target()) : target()}.</Hint>
        <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} onComplete={confirmChange} editable={!busy} />
        <DevCode code={devCode} />
        <ErrorLine>{error}</ErrorLine>
        <MainButton label={verifyOnly ? 'Verify Email' : isPhone ? 'Change Phone' : 'Change Email'} onPress={() => confirmChange()} disabled={code.length !== CODE_LENGTH} busy={busy} />
        {resend(sendChangeCode)}
        {!verifyOnly && <LinkButton label={isPhone ? 'Use another number' : 'Use another email'} onPress={() => { setStep('value'); setCode(''); setError(null); setDevCode(null); }} muted />}
        </>
        )}
      </>
    );
  }

  // A fresh view for each step (key): no field is reused from the step before.
  return <AccountPage visible={visible} title={title} onClose={onClose}><View key={step}>{body}</View></AccountPage>;
}

const styles = StyleSheet.create({
  stepTitle: { fontSize: 16, fontWeight: '800', color: '#001941', marginTop: 24, paddingHorizontal: 4 },
  stepText: { marginTop: 4, marginBottom: 12, fontSize: 13, color: '#5E646D' },
});
