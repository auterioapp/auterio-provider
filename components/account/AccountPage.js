import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, Easing, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AppIcon from '../AppIcon';
import { fetchJson } from '../../apiClient';
import { API_URL } from '../../constants';

const EASE = Easing.bezier(0.22, 1, 0.36, 1);
export const CODE_LENGTH = 6;

// POST to the server (apiClient fetchJson: the server's error message, and its status).
export const postJson = (path, body) => fetchJson(`${API_URL}${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
});
// The server's words, or ours when it gave none.
export const errorText = (e, fallback) => (e?.message && !/^Request failed|^Network request failed/.test(e.message) ? e.message : fallback);

export const digitsOf = (value) => String(value || '').replace(/\D/g, '');
// "+13125550100" → "+1 (312) 555-0100".
export const formatPhone = (raw) => {
  const d = digitsOf(raw).replace(/^1(?=\d{10}$)/, '');
  return d.length === 10 ? `+1 (${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : String(raw || '');
};

// One screen of Account Info (name, phone, email, password, delete): slides in
// from the right over Account Info, in its look (white header, back arrow, grey page).
export default function AccountPage({ visible, title, onClose, children }) {
  const width = Dimensions.get('window').width;
  const x = useRef(new Animated.Value(width)).current;
  const [shown, setShown] = useState(visible);
  useEffect(() => {
    if (visible) {
      setShown(true);
      Animated.timing(x, { toValue: 0, duration: 320, easing: EASE, useNativeDriver: true }).start();
      return undefined;
    }
    // The keyboard goes first, then the page: both at once made the content
    // jump (the keyboard space closing while the page slides away).
    let done = false;
    const slideOut = () => {
      if (done) return;
      done = true;
      hide.remove();
      clearTimeout(timer);
      Animated.timing(x, { toValue: width, duration: 220, easing: EASE, useNativeDriver: true }).start(() => setShown(false));
    };
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setTimeout(slideOut, Platform.OS === 'ios' ? 180 : 0));
    const timer = setTimeout(slideOut, Keyboard.isVisible() ? 400 : 0);
    Keyboard.dismiss();
    return () => { done = true; hide.remove(); clearTimeout(timer); };
  }, [visible]);
  return (
    <Modal visible={shown} animationType="none" transparent onRequestClose={onClose}>
      <Animated.View style={[styles.page, { transform: [{ translateX: x }] }]}>
        <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.header}>
            <TouchableOpacity onPress={onClose} style={styles.back} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Back">
              <AppIcon name="arrow-back" size={20} color="#001941" />
            </TouchableOpacity>
            <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
            <View style={styles.back} />
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );
}

// The white card Account Info groups its rows in.
export const Card = ({ children, style }) => <View style={[styles.card, style]}>{children}</View>;

// "Current Phone  +1 (747) 528-8181": what is there now.
export function CurrentRow({ icon, label, value }) {
  return (
    <View style={styles.currentRow}>
      <View style={styles.rowIcon}><AppIcon name={icon} size={18} color="#5E646D" /></View>
      <View style={styles.flex}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value} numberOfLines={1}>{value || '—'}</Text>
      </View>
    </View>
  );
}

// A labelled text field inside a card.
export function Field({ icon, label, right, ...input }) {
  return (
    <View style={styles.fieldRow}>
      {!!icon && <View style={styles.rowIcon}><AppIcon name={icon} size={18} color="#5E646D" /></View>}
      <View style={styles.flex}>
        {!!label && <Text style={styles.label}>{label}</Text>}
        <TextInput style={styles.input} placeholderTextColor="#C4C9D1" {...input} />
      </View>
      {right}
    </View>
  );
}

export const Sep = () => <View style={styles.sep} />;
export const Hint = ({ children, style }) => <Text style={[styles.hint, style]}>{children}</Text>;
export const ErrorLine = ({ children }) => (children ? <Text style={styles.error}>{children}</Text> : null);
export const DevCode = ({ code }) => (code ? <Text style={styles.dev}>Dev code: {code}</Text> : null);

// The screen's main button; tone "danger" is red (Delete Account).
export function MainButton({ label, onPress, disabled, busy, tone, icon }) {
  const off = disabled || busy;
  return (
    <TouchableOpacity
      style={[styles.button, tone === 'danger' && styles.buttonDanger, off && styles.buttonOff]}
      onPress={onPress}
      disabled={off}
      activeOpacity={0.86}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
    >
      {busy ? <ActivityIndicator color="#FFFFFF" /> : (
        <View style={styles.buttonInner}>
          {!!icon && <AppIcon name={icon} size={18} color="#FFFFFF" />}
          <Text style={styles.buttonText}>{label}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

export function LinkButton({ label, onPress, disabled, muted }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={styles.link} activeOpacity={0.7} accessibilityRole="button">
      <Text style={[styles.linkText, (disabled || muted) && styles.linkTextOff]}>{label}</Text>
    </TouchableOpacity>
  );
}

// The 6-digit code: one field, the system fills it from the SMS; onComplete when all six are in.
export function CodeInput({ value, onChange, onComplete, editable = true, autoFocus = true }) {
  return (
    <TextInput
      // The big spaced digits only once typing starts: on the placeholder they stretched it.
      style={[styles.code, !value && styles.codeEmpty]}
      value={value}
      onChangeText={(v) => {
        const clean = digitsOf(v).slice(0, CODE_LENGTH);
        onChange(clean);
        if (clean.length === CODE_LENGTH && onComplete) onComplete(clean);
      }}
      keyboardType="number-pad"
      textContentType="oneTimeCode"
      // iOS offers the code from Messages (and Mail); Android from the SMS.
      autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
      maxLength={CODE_LENGTH}
      placeholder="Enter 6-digit code"
      placeholderTextColor="#C4C9D1"
      editable={editable}
      autoFocus={autoFocus}
      accessibilityLabel="Verification code"
    />
  );
}

// "Resend code in 24s" → "Resend code".
export function useCooldown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return undefined;
    const timer = setTimeout(() => setLeft(l => l - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return [left, () => setLeft(30)];
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F6F8' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 72, paddingBottom: 14, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#F0F1F3' },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: '#001941' },
  content: { padding: 20, paddingBottom: 40 },
  card: {
    backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#ECEEF0', overflow: 'hidden',
    shadowColor: '#001941', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1,
  },
  flex: { flex: 1, minWidth: 0 },
  currentRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: '#F9FAFB' },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowIcon: { width: 22, alignItems: 'center' },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: '#5E646D', marginBottom: 2 },
  value: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: '#001941' },
  // letterSpacing 0 said outright: iOS carried the code field's spacing over to this placeholder.
  input: { fontSize: 15, fontWeight: '600', letterSpacing: 0, color: '#001941', paddingVertical: 4, paddingHorizontal: 0 },
  sep: { height: 1, backgroundColor: '#F0F1F3', marginLeft: 52 },
  hint: { fontSize: 12, color: '#9CA3AF', marginTop: 8, marginBottom: 4, lineHeight: 17, paddingHorizontal: 4 },
  error: { color: '#DC2626', fontSize: 13, fontWeight: '600', marginTop: 10, paddingHorizontal: 4 },
  dev: { color: '#008DDC', fontSize: 12, fontWeight: '600', marginTop: 10, paddingHorizontal: 4 },
  code: { height: 58, borderRadius: 14, borderWidth: 1, borderColor: '#E1E6ED', backgroundColor: '#FFFFFF', textAlign: 'center', fontSize: 26, fontWeight: '700', letterSpacing: 12, color: '#001941', marginTop: 4 },
  codeEmpty: { fontSize: 16, fontWeight: '500', letterSpacing: 0 },
  button: { backgroundColor: '#0053AD', borderRadius: 14, height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  buttonDanger: { backgroundColor: '#DC2626' },
  buttonOff: { opacity: 0.45 },
  buttonInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  link: { alignItems: 'center', paddingVertical: 12 },
  linkText: { color: '#0053AD', fontSize: 14, fontWeight: '700' },
  linkTextOff: { color: '#5E646D', fontWeight: '600' },
});
