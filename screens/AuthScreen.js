import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { API_URL } from '../constants';
import { openLegal } from '../legal';
import SignupHeader, { CREATE_ACCOUNT_STEPS } from '../components/SignupHeader';

// A failed request in words for people: no connection reads as such, not "Network request failed".
function friendly(err) {
  const text = err?.message || '';
  if (!text || /network request failed|failed to fetch|timeout/i.test(text)) {
    return "Couldn't reach PITWELL. Check your connection and try again.";
  }
  return text;
}

// A sign-up refusal about the email itself (taken, not valid) is said by the email field.
const aboutEmail = (err) => /email/i.test(err?.message || '');

export default function AuthScreen({ mode = 'login', onLogin, onRegisterCredentials, onSwitchToRegister, onBack }) {
  const isLogin = mode !== 'register';
  const [loginValue, setLoginValue] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  // Sign-up: email + password are the sign-in (the phone comes last, with a code).
  const [signupEmail, setSignupEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  // A mistake is said on the screen, by the field it's about (not in a pop-up),
  // and goes away as soon as that's being fixed.
  const [error, setError] = useState(null); // { field: 'login'|'email'|'password'|'confirm'|'both'|'form', text }
  const clearError = () => setError(null);
  const fail = (field, text) => setError({ field, text });
  const isBad = (field) => !!error && (error.field === field || (error.field === 'both' && (field === 'login' || field === 'password')));

  const [forgotStep, setForgotStep] = useState(null); // null | 'phone' | 'verify'
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPwd, setForgotNewPwd] = useState('');
  const [forgotConfirmPwd, setForgotConfirmPwd] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotDevCode, setForgotDevCode] = useState(null);

  const handleSubmit = async () => {
    if (!isLogin) {
      const email = signupEmail.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { fail('email', 'Enter a valid email address.'); return; }
      if (password.length < 8) { fail('password', 'Use at least 8 characters.'); return; }
      if (password !== confirmPassword) { fail('confirm', "Passwords don't match."); return; }
      clearError();
      setLoading(true);
      try {
        // A taken email is said now, not at the end.
        const res = await fetch(`${API_URL}/auth/register-provider/check`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        const data = await res.json().catch(() => ({}));
        // No message from the server (it's down, or an older server without this step).
        if (!res.ok) throw new Error(data.error || "Couldn't reach PITWELL. Check your connection and try again.");
        await onRegisterCredentials({ email, password });
      } catch (err) {
        fail(aboutEmail(err) ? 'email' : 'form', friendly(err));
      }
      setLoading(false);
      return;
    }
    if (!loginValue.trim()) { fail('login', 'Enter your email or phone.'); return; }
    if (!password) { fail('password', 'Enter your password.'); return; }
    clearError();

    setLoading(true);
    try {
      const endpoint = isLogin ? '/auth/login' : '/auth/register-provider';
      const isEmail = loginValue.includes('@');
      const body = isLogin
        ? { login: loginValue, password }
        : {
            email: isEmail ? loginValue : undefined,
            phone: isEmail ? undefined : loginValue,
            password,
          };

      const res = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 400 && data.error === 'Invalid credentials') {
        fail('both', 'Wrong email, phone or password. Try again or reset your password.');
        setLoading(false);
        return;
      }
      if (!res.ok) throw new Error(data.message || data.error || "Couldn't sign in. Please try again.");
      // A customer account signs in fine but the server refuses every provider request (403).
      if (data.user?.role && data.user.role !== 'provider') {
        throw new Error('This is a customer account. Sign in with your provider account, or use the PITWELL app.');
      }
      onLogin(data.token, data.refreshToken || null, data.user);
    } catch (err) {
      fail('form', friendly(err));
    }
    setLoading(false);
  };

  const sendResetCode = async () => {
    if (!forgotPhone) { setForgotError('Please enter your phone number'); return; }
    setForgotLoading(true);
    setForgotError('');
    try {
      const res = await fetch(`${API_URL}/auth/password-reset/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: forgotPhone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send code');
      setForgotDevCode(data.devCode || null);
      setForgotStep('verify');
    } catch (e) {
      setForgotError(e.message || 'Could not send code');
    }
    setForgotLoading(false);
  };

  const confirmReset = async () => {
    if (forgotCode.length !== 6) { setForgotError('Enter the 6-digit code'); return; }
    if (!forgotNewPwd || forgotNewPwd.length < 8) { setForgotError('Password must be at least 8 characters'); return; }
    if (forgotNewPwd !== forgotConfirmPwd) { setForgotError('Passwords do not match'); return; }
    setForgotLoading(true);
    setForgotError('');
    try {
      const res = await fetch(`${API_URL}/auth/password-reset/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: forgotPhone, code: forgotCode, newPassword: forgotNewPwd }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Something went wrong');
      setForgotStep(null);
      setForgotPhone(''); setForgotCode(''); setForgotNewPwd(''); setForgotConfirmPwd(''); setForgotDevCode(null);
      alert('Password reset successfully. Please sign in with your new password.');
    } catch (e) {
      setForgotError(e.message || 'Something went wrong');
    }
    setForgotLoading(false);
  };

  if (forgotStep) {
    return (
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <TouchableOpacity onPress={() => forgotStep === 'verify' ? setForgotStep('phone') : setForgotStep(null)} style={styles.backBtn} activeOpacity={0.7}>
            <Ionicons name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>

          <View style={styles.titleWrap}>
            <Text style={styles.title}>{forgotStep === 'phone' ? 'Reset password' : 'New password'}</Text>
            <Text style={styles.subtitle}>
              {forgotStep === 'phone'
                ? 'Enter your phone number to receive a verification code.'
                : `Enter the code sent to ${forgotPhone} and choose a new password.`}
            </Text>
          </View>

          {forgotStep === 'phone' ? (
            <TextInput
              style={styles.input}
              placeholder="Phone number"
              placeholderTextColor="#9CA3AF"
              value={forgotPhone}
              onChangeText={setForgotPhone}
              keyboardType="phone-pad"
            />
          ) : (
            <>
              <TextInput
                style={styles.input}
                placeholder="6-digit code"
                placeholderTextColor="#9CA3AF"
                value={forgotCode}
                onChangeText={v => setForgotCode(v.replace(/[^\d]/g, '').slice(0, 6))}
                keyboardType="number-pad"
                maxLength={6}
              />
              <View style={styles.passwordWrap}>
                <TextInput
                  style={styles.passwordInput}
                  placeholder="New password"
                  placeholderTextColor="#9CA3AF"
                  value={forgotNewPwd}
                  onChangeText={setForgotNewPwd}
                  secureTextEntry
                />
              </View>
              <View style={styles.passwordWrap}>
                <TextInput
                  style={styles.passwordInput}
                  placeholder="Confirm new password"
                  placeholderTextColor="#9CA3AF"
                  value={forgotConfirmPwd}
                  onChangeText={setForgotConfirmPwd}
                  secureTextEntry
                />
              </View>
            </>
          )}

          {forgotError ? <Text style={styles.errorText}>{forgotError}</Text> : null}
          {__DEV__ && forgotDevCode ? <Text style={styles.devHint}>Dev code: {forgotDevCode}</Text> : null}

          <TouchableOpacity style={[styles.btn, forgotLoading && { opacity: 0.6 }]} onPress={forgotStep === 'phone' ? sendResetCode : confirmReset} activeOpacity={0.88} disabled={forgotLoading}>
            <Text style={styles.btnText}>{forgotLoading ? 'Please wait...' : forgotStep === 'phone' ? 'Send code' : 'Reset password'}</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setForgotStep(null)} style={styles.switchWrap}>
            <Text style={styles.switchText}>Back to <Text style={styles.switchLink}>Sign in</Text></Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {isLogin ? (
          onBack && (
            <TouchableOpacity onPress={onBack} style={styles.backBtn} activeOpacity={0.7}>
              <Ionicons name="arrow-back" size={22} color="#001941" />
            </TouchableOpacity>
          )
        ) : (
          <SignupHeader title="Create account" step={1} total={CREATE_ACCOUNT_STEPS} onBack={onBack} />
        )}

        <View style={styles.titleWrap}>
          <Text style={styles.title}>
            {isLogin ? 'Welcome back' : 'Create your account'}
          </Text>
          <Text style={styles.subtitle}>
            {isLogin
              ? 'Sign in to your PITWELL Provider account.'
              : 'Sign up to start your journey with PITWELL Provider.'}
          </Text>
        </View>


        {isLogin ? (
          <TextInput
            style={[styles.input, isBad('login') && styles.inputBad]}
            placeholder="Email or phone"
            placeholderTextColor="#9CA3AF"
            value={loginValue}
            onChangeText={v => { setLoginValue(v); clearError(); }}
            keyboardType="default"
            autoCapitalize="none"
          />
        ) : (
          <TextInput
            style={[styles.input, isBad('email') && styles.inputBad]}
            placeholder="Email"
            placeholderTextColor="#9CA3AF"
            value={signupEmail}
            onChangeText={v => { setSignupEmail(v); clearError(); }}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
          />
        )}
        {error && (error.field === 'login' || error.field === 'email') ? <Text style={styles.fieldError}>{error.text}</Text> : null}

        <View style={[styles.passwordWrap, isBad('password') && styles.inputBad]}>
          <TextInput
            style={styles.passwordInput}
            placeholder="Password"
            placeholderTextColor="#9CA3AF"
            value={password}
            onChangeText={v => { setPassword(v); clearError(); }}
            secureTextEntry={!showPassword}
          />
          <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeBtn} activeOpacity={0.7}>
            <Ionicons name={showPassword ? 'eye-outline' : 'eye-off-outline'} size={20} color="#9CA3AF" />
          </TouchableOpacity>
        </View>
        {error?.field === 'password'
          ? <Text style={styles.passwordError}>{error.text}</Text>
          : !isLogin && <Text style={styles.passwordHint}>Use at least 8 characters</Text>}
        {/* Where it's looked for: right under the password. */}
        {isLogin && (
          <TouchableOpacity onPress={() => setForgotStep('phone')} style={styles.forgotLink} hitSlop={8} accessibilityRole="button">
            <Text style={styles.switchLink}>Forgot password?</Text>
          </TouchableOpacity>
        )}

        {!isLogin && (
          <View style={[styles.passwordWrap, isBad('confirm') && styles.inputBad]}>
            <TextInput
              style={styles.passwordInput}
              placeholder="Confirm password"
              placeholderTextColor="#9CA3AF"
              value={confirmPassword}
              onChangeText={v => { setConfirmPassword(v); clearError(); }}
              secureTextEntry={!showConfirmPassword}
            />
            <TouchableOpacity onPress={() => setShowConfirmPassword(!showConfirmPassword)} style={styles.eyeBtn} activeOpacity={0.7}>
              <Ionicons name={showConfirmPassword ? 'eye-outline' : 'eye-off-outline'} size={20} color="#9CA3AF" />
            </TouchableOpacity>
          </View>
        )}

        {error?.field === 'confirm' ? <Text style={styles.passwordError}>{error.text}</Text> : null}
        {error && (error.field === 'both' || error.field === 'form') ? (
          <View style={styles.formError}>
            <Ionicons name="alert-circle" size={18} color="#DC2626" />
            <Text style={styles.formErrorText}>{error.text}</Text>
          </View>
        ) : null}

        <TouchableOpacity style={styles.btn} onPress={handleSubmit} activeOpacity={0.88} disabled={loading}>
          <Text style={styles.btnText}>
            {loading ? 'Please wait...' : isLogin ? 'Sign in' : 'Continue'}
          </Text>
        </TouchableOpacity>

        {isLogin && (
          <>
            <TouchableOpacity onPress={onSwitchToRegister} style={styles.switchWrap}>
              <Text style={styles.switchText}>
                {"Don't have an account? "}
                <Text style={styles.switchLink}>Sign up</Text>
              </Text>
            </TouchableOpacity>
          </>
        )}

        {!isLogin && (
          <Text style={styles.terms}>
            By continuing, you agree to our{'\n'}
            <Text style={styles.termsLink} onPress={() => openLegal('terms')} accessibilityRole="link">Terms of Service</Text>
            {' '}and{' '}
            <Text style={styles.termsLink} onPress={() => openLegal('privacy')} accessibilityRole="link">Privacy Policy</Text>.
          </Text>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  forgotLink: { alignSelf: 'flex-end', marginTop: 2, marginBottom: 14 },
  container: { flex: 1, backgroundColor: '#fff' },
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 60, paddingBottom: 48 },

  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },

  titleWrap: { marginBottom: 28 },
  progressLabel: { color: '#0053AD', fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: 10 },
  title: { fontSize: 28, fontWeight: '800', color: '#111827', marginBottom: 10, lineHeight: 34 },
  subtitle: { fontSize: 15, color: '#5E646D', lineHeight: 22 },

  input: { backgroundColor: '#fff', borderRadius: 14, padding: 16, fontSize: 15, color: '#111827', marginBottom: 12, borderWidth: 1.5, borderColor: '#E5E7EB' },

  passwordWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, borderWidth: 1.5, borderColor: '#E5E7EB', marginBottom: 20, paddingRight: 12 },
  passwordInput: { flex: 1, padding: 16, fontSize: 15, color: '#111827' },
  passwordHint: { color: '#5E646D', fontSize: 12, marginTop: -12, marginBottom: 18, marginLeft: 2 },
  eyeBtn: { padding: 4 },

  btn: { backgroundColor: '#0053AD', borderRadius: 14, paddingVertical: 17, alignItems: 'center', marginBottom: 20 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  switchWrap: { alignItems: 'center', marginBottom: 24 },
  switchText: { fontSize: 14, color: '#5E646D' },
  switchLink: { color: '#0053AD', fontWeight: '700', fontSize: 14 },

  errorText: { color: '#DC2626', fontSize: 13, marginBottom: 12 },
  inputBad: { borderColor: '#DC2626' },
  fieldError: { color: '#DC2626', fontSize: 13, marginTop: -4, marginBottom: 14, marginLeft: 2 },
  passwordError: { color: '#DC2626', fontSize: 13, marginTop: -12, marginBottom: 18, marginLeft: 2 },
  formError: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#FEF2F2', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginTop: -6, marginBottom: 16 },
  formErrorText: { flex: 1, color: '#B91C1C', fontSize: 13, lineHeight: 18 },
  devHint: { color: '#008DDC', fontSize: 12, marginBottom: 12 },

  terms: { fontSize: 12, color: '#9CA3AF', textAlign: 'center', lineHeight: 18 },
  termsLink: { color: '#008DDC', fontWeight: '600' },
});
