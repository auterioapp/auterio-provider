import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import AccountPage, { Card, CurrentRow, ErrorLine, Hint, MainButton, Sep, errorText } from '../../components/account/AccountPage';
import AppIcon from '../../components/AppIcon';
import { fetchJson } from '../../apiClient';
import { API_URL } from '../../constants';

export const MAX_DESCRIPTION = 500; // the server's limit (routes/profiles.js)

const FIELDS = {
  business: {
    title: 'Business name', label: 'Business name', icon: 'storefront-outline', key: 'businessName',
    placeholder: 'Your business name', required: 'Enter your business name.', max: 80,
  },
  description: {
    title: 'Business description', label: 'Business description', icon: 'document-text-outline', key: 'description',
    placeholder: 'What you do, what you\'re good at, what customers can expect.', max: MAX_DESCRIPTION, multiline: true,
  },
};

// Business Name / Business Description (Account Info): one field, saved to the
// provider profile (PUT /profiles/:id). onSaved({ businessName, initials } | { description }).
// A verified provider's business name was checked against their documents:
// the server keeps it, so the screen says how to have it changed.
// docsSent: the required documents are sent, so the name is locked from then on too.
export default function EditTextScreen({ visible, mode = 'business', providerId, shortId, value, verified, docsSent, onSaved, onClose }) {
  const field = FIELDS[mode];
  const [input, setInput] = useState(value || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { if (visible) { setInput(value || ''); setError(null); } }, [visible, mode]);

  const clean = field.multiline ? input.trim() : input.trim().replace(/\s+/g, ' ');
  const changed = clean !== String(value || '').trim();

  const save = async () => {
    if (field.required && !clean) { setError(field.required); return; }
    if (!changed) { onClose && onClose(); return; }
    setBusy(true); setError(null);
    try {
      const body = { [field.key]: clean };
      if (mode === 'business') body.initials = clean.slice(0, 2).toUpperCase();
      await fetchJson(`${API_URL}/profiles/${providerId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      setBusy(false);
      onSaved && onSaved(body);
      onClose && onClose();
      return;
    } catch (e) {
      setError(errorText(e, 'Not saved. Check your connection and try again.'));
    }
    setBusy(false);
  };

  const hint = mode === 'business'
    ? 'Customers see this name when they search. Use the name on your business documents: Pitwell checks it when reviewing your account.'
    : 'Customers read this on your profile before they book.';

  if (mode === 'business' && (verified || docsSent)) {
    return (
      <AccountPage visible={visible} title={field.title} onClose={onClose}>
        <Card>
          <CurrentRow icon={field.icon} label="Business name" value={value} />
          {!!shortId && <Sep />}
          {!!shortId && <CurrentRow icon="finger-print-outline" label="Provider ID" value={shortId} />}
        </Card>
        <View style={styles.locked}>
          <View style={styles.flex}>
            <Text style={styles.lockedTitle}>Checked against your documents</Text>
            <Text style={styles.lockedText}>
              {verified
                ? 'Your business name was verified by Pitwell, so it can’t be changed here. To fix a typo or change it for a new business, contact Pitwell Support with your Provider ID. A new business needs new documents.'
                : 'Your documents are sent, and Pitwell checks this name against them, so it can’t be changed here. To fix a typo, contact Pitwell Support with your Provider ID. A new business needs new documents.'}
            </Text>
          </View>
        </View>
      </AccountPage>
    );
  }

  return (
    <AccountPage visible={visible} title={field.title} onClose={onClose}>
      <Card>
        <View style={styles.head}>
          <AppIcon name={field.icon} size={18} color="#5E646D" />
          <Text style={styles.label}>{field.label}</Text>
        </View>
        <TextInput
          style={[styles.input, field.multiline && styles.inputMulti]}
          value={input}
          onChangeText={(v) => { setInput(v.slice(0, field.max)); setError(null); }}
          placeholder={field.placeholder}
          placeholderTextColor="#C4C9D1"
          multiline={!!field.multiline}
          textAlignVertical={field.multiline ? 'top' : 'center'}
          autoCapitalize={field.multiline ? 'sentences' : 'words'}
          returnKeyType={field.multiline ? 'default' : 'done'}
          onSubmitEditing={field.multiline ? undefined : save}
          maxLength={field.max}
          autoFocus
        />
        {field.multiline && <Text style={styles.count}>{input.length} / {field.max}</Text>}
      </Card>
      <Hint>{hint}</Hint>
      <ErrorLine>{error}</ErrorLine>
      <MainButton label="Save changes" onPress={save} disabled={!changed || (field.required && !clean)} busy={busy} />
    </AccountPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  locked: { flexDirection: 'row', gap: 12, marginTop: 16, padding: 16, borderRadius: 16, backgroundColor: '#EEF5FF', borderWidth: 1, borderColor: '#D6E6FA' },
  lockedTitle: { fontSize: 14, fontWeight: '800', color: '#001941' },
  lockedText: { fontSize: 13, lineHeight: 19, color: '#5E646D', marginTop: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 14 },
  label: { fontSize: 13, fontWeight: '700', color: '#001941' },
  input: {
    marginHorizontal: 16, marginTop: 10, marginBottom: 16, borderRadius: 12, borderWidth: 1, borderColor: '#E1E6ED',
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, lineHeight: 20, fontWeight: '600', color: '#001941', backgroundColor: '#FFFFFF',
  },
  inputMulti: { minHeight: 160, fontWeight: '500', marginBottom: 6 },
  count: { alignSelf: 'flex-end', fontSize: 12, color: '#9CA3AF', paddingHorizontal: 16, paddingBottom: 12 },
});
