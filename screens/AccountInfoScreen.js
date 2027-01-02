import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Dimensions, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import ProviderLogo from '../components/ProviderLogo';
import ChangeContactScreen from './account/ChangeContactScreen';
import EditTextScreen from './account/EditTextScreen';
import ChangePasswordScreen from './account/ChangePasswordScreen';
import DeleteAccountScreen from './account/DeleteAccountScreen';
import PerformanceScreen from './PerformanceScreen';
import AppIcon from '../components/AppIcon';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authorizedFetch } from '../apiClient';
import { API_URL } from '../constants';
import { useProvider } from '../ProviderContext';

function formatPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  const d = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (d.length !== 10) return raw || '';
  return `+1 (${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

export default function AccountInfoScreen({ visible, onClose, isDemoAccount, onLogoChange, onProfileChange, onLogout }) {
  const { provider, updateProvider } = useProvider();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [shortId, setShortId] = useState('');
  const [verificationStatus, setVerificationStatus] = useState('unverified');
  // The required documents are sent: the business name is checked against them (backend routes/profiles.js).
  const [docsSent, setDocsSent] = useState(false);
  const [memberSince, setMemberSince] = useState('');
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState(null);
  const [logoBusy, setLogoBusy] = useState(false);
  // Whether the server has each contact confirmed by a code (GET /auth/me).
  const [emailVerified, setEmailVerified] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  // The screen open over this one: 'phone' | 'email' | 'verifyEmail' | 'business' | 'description' | 'password' | 'delete'.
  const [page, setPage] = useState(null);
  // The last one opened: a screen keeps showing it while it slides away
  // (with page null it would turn into another field mid-slide).
  const [lastPage, setLastPage] = useState(null);
  useEffect(() => { if (page) setLastPage(page); }, [page]);
  const shownPage = page || lastPage;
  // Full Name is edited right in its row (as the description).
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [nameSaving, setNameSaving] = useState(false);
  const [modalVisible, setModalVisible] = useState(visible);
  const slideAnim = useRef(new Animated.Value(Dimensions.get('window').width)).current;

  useEffect(() => {
    if (visible) {
      setModalVisible(true);
      Animated.timing(slideAnim, { toValue: 0, duration: 280, useNativeDriver: true }).start();
    } else {
      Animated.timing(slideAnim, { toValue: Dimensions.get('window').width, duration: 250, useNativeDriver: true }).start(() => {
        setModalVisible(false);
      });
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    Promise.all([
      isDemoAccount ? Promise.resolve(null) : authorizedFetch(`${API_URL}/profiles/${provider.id}`).then(response => response.ok ? response.json() : null).catch(() => null),
      AsyncStorage.getItem('providerUser'),
      AsyncStorage.getItem('@pricing_store'),
      isDemoAccount ? Promise.resolve(null) : authorizedFetch(`${API_URL}/auth/me`).then(response => response.ok ? response.json() : null).catch(() => null),
      isDemoAccount ? Promise.resolve(null) : authorizedFetch(`${API_URL}/profiles/${provider.id}/documents`).then(response => response.ok ? response.json() : null).catch(() => null),
    ]).then(([profile, userRaw, pricingRaw, account, docs]) => {
      setDocsSent(!!docs?.summary?.submitted);
      const user = { ...(userRaw ? JSON.parse(userRaw) : {}), ...(account || {}) };
      const pricing = pricingRaw ? JSON.parse(pricingRaw) : {};
      const serverBusinessName = (profile?.businessName || profile?.name || '').trim();
      setName(profile?.contactName || user.name || '');
      setEmail(user.email || '');
      setPhone(user.phone || '');
      setCompanyName(serverBusinessName || pricing.businessName || '');
      setShortId(profile?.shortId || '');
      setVerificationStatus(profile?.verificationStatus || 'unverified');
      setMemberSince(user.createdAt ? new Date(user.createdAt).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : '');
      setDescription(profile?.description || '');
      setLogoUrl(profile?.logoUrl || null);
      setEmailVerified(!!user.emailVerified);
      setPhoneVerified(user.phoneVerified !== false);
    }).catch(() => {});
  }, [visible]);

  // The logo (backend services/providerLogo.js): customers see it at once. Square,
  // 512 px JPEG, picked from the camera or the library; or removed.
  const sendLogo = async (result) => {
    const asset = result?.assets?.[0];
    if (result?.canceled || !asset?.uri) return;
    setLogoBusy(true);
    try {
      const side = Math.min(asset.width || 512, asset.height || 512);
      const actions = [];
      // The picker crops to a square on iOS; anything else is cropped to its middle.
      if (asset.width && asset.height && asset.width !== asset.height) {
        actions.push({ crop: { originX: Math.round((asset.width - side) / 2), originY: Math.round((asset.height - side) / 2), width: side, height: side } });
      }
      actions.push({ resize: { width: 512, height: 512 } });
      const small = await ImageManipulator.manipulateAsync(asset.uri, actions, { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      const response = await authorizedFetch(`${API_URL}/profiles/${provider.id}/logo`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file: small.base64 }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Could not save the logo');
      setLogoUrl(data.logoUrl || null);
      onLogoChange && onLogoChange(data.logoUrl || null);
    } catch (error) {
      Alert.alert('Logo not saved', error?.message || 'Check your connection and try again.');
    } finally {
      setLogoBusy(false);
    }
  };
  const removeLogo = async () => {
    setLogoBusy(true);
    try {
      const response = await authorizedFetch(`${API_URL}/profiles/${provider.id}/logo`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Could not remove the logo');
      setLogoUrl(null);
      onLogoChange && onLogoChange(null);
    } catch (error) {
      Alert.alert('Logo not removed', error?.message || 'Check your connection and try again.');
    } finally {
      setLogoBusy(false);
    }
  };
  const pickLogo = () => {
    if (isDemoAccount || logoBusy) return;
    const fromCamera = async () => {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) { Alert.alert('Camera access needed', 'Enable camera access in your device settings to take a photo of your logo.'); return; }
      sendLogo(await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 }));
    };
    const fromLibrary = async () => {
      sendLogo(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 }));
    };
    Alert.alert('Business logo', 'Customers see it next to your business name.', [
      { text: 'Take photo', onPress: fromCamera },
      { text: 'Choose from library', onPress: fromLibrary },
      ...(logoUrl ? [{ text: 'Remove logo', style: 'destructive', onPress: removeLogo }] : []),
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  // What a screen of Account Info saved: shown here, kept on the phone, told to Profile.
  const handleFieldSaved = async (patch) => {
    if (patch.description !== undefined) setDescription(patch.description);
    if (patch.emailVerified !== undefined) setEmailVerified(patch.emailVerified);
    if (patch.phone !== undefined) setPhoneVerified(true);
    if (patch.contactName !== undefined) setName(patch.contactName);
    if (patch.businessName !== undefined) setCompanyName(patch.businessName);
    if (patch.phone !== undefined) setPhone(patch.phone);
    if (patch.email !== undefined) setEmail(patch.email);
    const contextPatch = {};
    if (patch.contactName !== undefined) contextPatch.name = patch.contactName;
    if (patch.businessName !== undefined) { contextPatch.company = patch.businessName; contextPatch.initials = patch.businessName.slice(0, 2).toUpperCase(); }
    if (patch.phone !== undefined) contextPatch.phone = patch.phone;
    if (Object.keys(contextPatch).length) updateProvider(contextPatch);
    try {
      const raw = await AsyncStorage.getItem('providerUser');
      const user = raw ? JSON.parse(raw) : {};
      const next = { ...user };
      if (patch.contactName !== undefined) next.name = patch.contactName;
      if (patch.businessName !== undefined) next.companyName = patch.businessName;
      if (patch.phone !== undefined) next.phone = patch.phone;
      if (patch.email !== undefined) next.email = patch.email;
      if (patch.emailVerified !== undefined) next.emailVerified = patch.emailVerified;
      await AsyncStorage.setItem('providerUser', JSON.stringify(next));
    } catch (_) {}
    onProfileChange && onProfileChange(patch);
  };
  const nameChanged = !!nameDraft.trim() && nameDraft.trim().replace(/\s+/g, ' ') !== (name || '').trim();
  const saveName = async () => {
    const next = nameDraft.trim().replace(/\s+/g, ' ');
    if (!next || next === (name || '').trim()) { setEditingName(false); return; }
    setNameSaving(true);
    try {
      const response = await authorizedFetch(`${API_URL}/profiles/${provider.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactName: next }),
      });
      if (!response.ok) throw new Error(`Request failed: ${response.status}`);
      await handleFieldSaved({ contactName: next });
      setEditingName(false);
    } catch (_) {
      Alert.alert('Name not saved', 'Check your connection and try again.');
    } finally {
      setNameSaving(false);
    }
  };

  // A chevron: each field opens its own screen.
  const editRight = isDemoAccount ? null : <AppIcon name="chevron-forward" size={16} color="#8A94A3" />;
  const openEdit = (field) => { if (!isDemoAccount) setPage(field); };

  // "Verified" (green) or "Not verified" (grey), as the server has it.
  const contactBadge = (ok) => (
    <View style={[styles.contactBadge, ok && styles.contactBadgeOk]}>
      <Text style={[styles.contactBadgeText, ok && styles.contactBadgeTextOk]}>{ok ? 'Verified' : 'Not verified'}</Text>
    </View>
  );
  const contactRight = (ok) => (isDemoAccount ? contactBadge(ok) : <View style={styles.rightRow}>{contactBadge(ok)}{editRight}</View>);

  return (
    <Modal visible={modalVisible} animationType="none" transparent onRequestClose={onClose}>
      <Animated.View style={[styles.slideContainer, { transform: [{ translateX: slideAnim }] }]}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
            <AppIcon name="arrow-back" size={20} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Account info</Text>
          <View style={styles.closeBtn} />
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

          <View style={styles.heroRow}>
            {/* The logo: tap to add, change or remove it. */}
            <TouchableOpacity activeOpacity={0.8} onPress={pickLogo} disabled={isDemoAccount} accessibilityRole="button" accessibilityLabel={logoUrl ? 'Change business logo' : 'Add business logo'}>
              <ProviderLogo logoUrl={logoUrl} style={styles.heroAvatar} fallback={<AppIcon name="camera-outline" size={26} color="#5E646D" />} />
              <View style={styles.heroAvatarBadge}>
                {logoBusy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <AppIcon name={logoUrl ? 'create-outline' : 'add'} size={13} color="#FFFFFF" />}
              </View>
            </TouchableOpacity>
            <View style={styles.heroInfo}>
              <View style={styles.heroNameRow}>
                <Text style={styles.heroName} numberOfLines={1}>{companyName || provider.company}</Text>
                <View style={[
                  styles.verifBadge,
                  verificationStatus === 'verified' && styles.verifBadgeVerified,
                  verificationStatus === 'pending_review' && styles.verifBadgePending,
                ]}>
                  {/* The status in words; no shield (the verified mark is by the name on Profile). */}
                  {verificationStatus === 'pending_review' && <AppIcon name="time-outline" size={11} color="#D97706" />}
                  <Text style={[
                    styles.verifBadgeText,
                    verificationStatus === 'verified' && styles.verifBadgeTextVerified,
                    verificationStatus === 'pending_review' && styles.verifBadgeTextPending,
                  ]}>
                    {verificationStatus === 'verified' ? 'Verified' : verificationStatus === 'pending_review' ? 'Under review' : 'Unverified'}
                  </Text>
                </View>
              </View>
              {!!memberSince && <Text style={styles.heroMemberSince} numberOfLines={1}>Member since {memberSince}</Text>}
            </View>
          </View>

          <Text style={styles.sectionLabel}>Personal information</Text>
          <View style={styles.fieldGroup}>
            {editingName ? (
              <View style={styles.fieldRow}>
                <View style={styles.fieldIcon}>
                  <AppIcon name="person-outline" size={18} color="#5E646D" />
                </View>
                <View style={styles.fieldContent}>
                  <Text style={styles.fieldLabel}>Full name</Text>
                  <TextInput
                    style={styles.nameInput}
                    value={nameDraft}
                    onChangeText={setNameDraft}
                    placeholder="Your name"
                    placeholderTextColor="#C4C9D1"
                    autoCapitalize="words"
                    autoCorrect={false}
                    maxLength={80}
                    returnKeyType="done"
                    onSubmitEditing={saveName}
                    editable={!nameSaving}
                    autoFocus
                  />
                </View>
                {/* Save once the name is changed. */}
                <TouchableOpacity style={styles.textBtn} activeOpacity={0.7} onPress={saveName} disabled={nameSaving || !nameChanged} accessibilityRole="button" accessibilityLabel="Save name">
                  {nameSaving ? <ActivityIndicator size="small" color="#0053AD" /> : <Text style={[styles.textBtnLabel, !nameChanged && styles.textBtnLabelOff]}>Save</Text>}
                </TouchableOpacity>
              </View>
            ) : (
              <FieldRow icon="person-outline" label="Full name" value={name || provider.name} right={editRight} onPress={() => { if (!isDemoAccount) { setNameDraft(name || provider.name || ''); setEditingName(true); } }} />
            )}
            <View style={styles.sep} />
            <FieldRow icon="mail-outline" label="Email" value={email} right={contactRight(emailVerified)} onPress={() => openEdit('email')} />
            {!emailVerified && !!email && !isDemoAccount && (
              <TouchableOpacity style={styles.verifyRow} activeOpacity={0.7} onPress={() => setPage('verifyEmail')} accessibilityRole="button">
                <Text style={styles.verifyText}>Verify this email with a code</Text>
                <AppIcon name="chevron-forward" size={15} color="#0053AD" />
              </TouchableOpacity>
            )}
            <View style={styles.sep} />
            <FieldRow icon="call-outline" label="Phone" value={formatPhone(phone || provider.phone)} right={contactRight(phoneVerified)} onPress={() => openEdit('phone')} />
          </View>
          <Text style={styles.fieldHint}>You sign in with your email and password. To change the email or phone, we first send a code to your current number.</Text>

          <Text style={[styles.sectionLabel, { marginTop: 24 }]}>Business information</Text>
          <View style={styles.fieldGroup}>
            <FieldRow
              icon="briefcase-outline"
              label="Business name"
              value={companyName}
              right={editRight}
              onPress={() => openEdit('business')}
              iconMid
            />
            <View style={styles.sep} />
            <FieldRow
              icon="document-text-outline"
              label="Business description (optional)"
              value={description || 'Add a description'}
              right={editRight}
              onPress={() => openEdit('description')}
            />
            <View style={styles.sep} />
            <FieldRow
              icon="finger-print-outline"
              label="Provider ID"
              value={isDemoAccount ? provider.id : shortId}
              mono
            />
          </View>

          <Text style={[styles.sectionLabel, { marginTop: 24 }]}>Performance</Text>
          <View style={styles.fieldGroup}>
            <TouchableOpacity style={styles.fieldRow} activeOpacity={0.7} onPress={() => setPage('performance')} accessibilityRole="button">
              <View style={styles.fieldIcon}>
                <AppIcon name="profile-performance" size={18} color="#5E646D" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.navRowLabel}>Performance</Text>
                <Text style={styles.navRowSub}>Rating, reviews, acceptance</Text>
              </View>
              <AppIcon name="chevron-forward" size={16} color="#8A94A3" />
            </TouchableOpacity>
          </View>

          <Text style={[styles.sectionLabel, { marginTop: 24 }]}>Security</Text>
          <View style={styles.fieldGroup}>
            <TouchableOpacity
              style={styles.fieldRow}
              activeOpacity={0.7}
              onPress={() => openEdit('password')}
            >
              <View style={styles.fieldIcon}>
                <AppIcon name="lock-closed-outline" size={18} color="#5E646D" />
              </View>
              <Text style={styles.navRowLabel}>Change password</Text>
              <AppIcon name="chevron-forward" size={16} color="#8A94A3" />
            </TouchableOpacity>
          </View>

          {!isDemoAccount && (
            // A plain red link at the bottom, no card: rare and final, so quiet.
            <TouchableOpacity style={styles.deleteLink} activeOpacity={0.6} onPress={() => setPage('delete')} hitSlop={8} accessibilityRole="button">
              <Text style={styles.deleteText}>Delete account</Text>
            </TouchableOpacity>
          )}

        </ScrollView>
      </KeyboardAvoidingView>
      </Animated.View>
      <ChangeContactScreen
        visible={page === 'phone' || page === 'email' || page === 'verifyEmail'}
        mode={shownPage === 'email' || shownPage === 'verifyEmail' ? shownPage : 'phone'}
        currentPhone={phone || provider.phone}
        currentEmail={email}
        onSaved={handleFieldSaved}
        onClose={() => setPage(null)}
      />
      <EditTextScreen
        visible={page === 'business' || page === 'description'}
        mode={shownPage === 'description' ? 'description' : 'business'}
        providerId={provider.id}
        shortId={shortId}
        value={shownPage === 'description' ? description : companyName}
        verified={verificationStatus === 'verified' || verificationStatus === 'suspended'}
        docsSent={docsSent}
        onSaved={handleFieldSaved}
        onClose={() => setPage(null)}
      />
      <PerformanceScreen visible={page === 'performance'} onClose={() => setPage(null)} isDemo={isDemoAccount} />
      <ChangePasswordScreen visible={page === 'password'} onClose={() => setPage(null)} phone={phone || provider.phone} onSignedOut={() => { setPage(null); onClose && onClose(); onLogout && onLogout(); }} />
      <DeleteAccountScreen
        visible={page === 'delete'}
        accountPhone={phone || provider.phone}
        onDeleted={() => { setPage(null); onClose && onClose(); onLogout && onLogout(); }}
        onClose={() => setPage(null)}
      />
    </Modal>
  );
}

function FieldRow({ icon, label, value, mono, hint, right, iconTop, iconMid, onPress }) {
  const Row = onPress && right ? TouchableOpacity : View;
  return (
    <View>
      <Row style={[styles.fieldRow, !!hint && styles.fieldRowNoBottomPad]} {...(Row === TouchableOpacity ? { onPress, activeOpacity: 0.7, accessibilityRole: 'button', accessibilityLabel: `Change ${label}` } : {})}>
        <View style={[styles.fieldIcon, iconTop && styles.fieldIconTop, iconMid && styles.fieldIconMid]}>
          <AppIcon name={icon} size={18} color="#5E646D" />
        </View>
        <View style={styles.fieldContent}>
          <Text style={styles.fieldLabel}>{label}</Text>
          <Text style={[styles.fieldValue, mono && styles.fieldValueMono]} numberOfLines={1}>{value || '—'}</Text>
        </View>
        {right}
      </Row>
      {!!hint && <Text style={styles.fieldRowHintFull}>{hint}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  rightRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  contactBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, backgroundColor: '#F3F4F6' },
  contactBadgeOk: { backgroundColor: '#ECFDF5' },
  contactBadgeText: { fontSize: 11, fontWeight: '700', color: '#6B7280' },
  contactBadgeTextOk: { color: '#16A34A' },
  verifyRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 52, paddingRight: 16, paddingBottom: 12, marginTop: -6 },
  verifyText: { fontSize: 13, fontWeight: '700', color: '#0053AD' },
  slideContainer: { flex: 1, backgroundColor: '#F5F6F8' },
  container: { flex: 1, backgroundColor: '#F5F6F8' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 72, paddingBottom: 14, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#F0F1F3' },
  closeBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#001941' },

  content: { padding: 20, paddingBottom: 40 },

  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 28 },
  heroAvatar: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: '#E9EBF0', alignItems: 'center', justifyContent: 'center',
  },
  heroAvatarBadge: {
    position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: '#0053AD',
    borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
  },
  heroInfo: { flex: 1, minWidth: 0 },
  heroNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroName: { fontSize: 19, fontWeight: '700', color: '#001941', flexShrink: 1 },
  heroMemberSince: { fontSize: 12, color: '#9CA3AF', marginTop: 6 },

  verifBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20, backgroundColor: '#F2F5F9', borderWidth: 1, borderColor: '#E5E7EB' },
  verifBadgeVerified: { backgroundColor: 'rgba(22,163,74,0.08)', borderColor: 'rgba(22,163,74,0.2)' },
  verifBadgePending: { backgroundColor: 'rgba(217,119,6,0.08)', borderColor: 'rgba(217,119,6,0.2)' },
  verifBadgeText: { fontSize: 11, fontWeight: '700', color: '#9CA3AF' },
  verifBadgeTextVerified: { color: '#16A34A' },
  verifBadgeTextPending: { color: '#D97706' },

  sectionLabel: { fontSize: 11, fontWeight: '700', color: '#5E646D', marginBottom: 8 },
  fieldHint: { fontSize: 12, color: '#9CA3AF', marginTop: 6, marginBottom: 4, lineHeight: 16 },

  fieldGroup: {
    backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#ECEEF0', overflow: 'hidden',
    shadowColor: '#001941', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1,
  },
  sep: { height: 1, backgroundColor: '#F0F1F3', marginLeft: 52 },

  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  fieldRowNoBottomPad: { paddingBottom: 4 },
  fieldIcon: { width: 22, alignItems: 'center' },
  fieldIconTop: { alignSelf: 'flex-start', marginTop: 2 },
  fieldIconMid: { alignSelf: 'flex-start', marginTop: 10 },
  fieldContent: { flex: 1, minWidth: 0 },
  fieldLabel: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: '#5E646D', marginBottom: 2 },
  fieldValue: { fontSize: 14, lineHeight: 18, fontWeight: '700', color: '#001941' },
  nameInput: { fontSize: 14, lineHeight: 18, fontWeight: '700', color: '#001941', paddingVertical: 0, paddingHorizontal: 0 },
  textBtn: { minWidth: 44, height: 32, alignItems: 'flex-end', justifyContent: 'center', paddingLeft: 8 },
  textBtnLabel: { fontSize: 15, fontWeight: '600', color: '#0053AD' },
  textBtnLabelOff: { color: '#C4C9D1' },
  fieldValueMono: { fontSize: 14, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', letterSpacing: 0.5 },
  fieldRowHintFull: { fontSize: 11, color: '#9CA3AF', lineHeight: 14, paddingHorizontal: 16, paddingBottom: 14 },
  navRowLabel: { flex: 1, fontSize: 14, lineHeight: 18, fontWeight: '700', color: '#001941' },
  navRowSub: { fontSize: 12, lineHeight: 16, color: '#5E646D', marginTop: 2 },
  deleteLink: { alignSelf: 'center', marginTop: 28, paddingVertical: 8, paddingHorizontal: 12 },
  deleteText: { color: '#DC2626', fontSize: 14, lineHeight: 18, fontWeight: '700' },
});
