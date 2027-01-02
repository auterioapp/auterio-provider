import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, AppState, Dimensions, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Notifications from 'expo-notifications';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '../components/AppIcon';
import { MainButton } from '../components/account/AccountPage';
import { fetchJson } from '../apiClient';
import { API_URL } from '../constants';

// Profile → Documents: what Pitwell checks before a provider gets orders
// (backend services/providerVerification.js). Company: business registration
// and insurance; individual: photo ID and insurance; ASE is optional. A photo
// or a PDF up to 5 MB; insurance also needs the date it ends.

const MAX_BYTES = 5 * 1024 * 1024;
const ICONS = { business_registration: 'reader-outline', insurance: 'shield-checkmark-outline', photo_id: 'id-card-outline', ase: 'ribbon-outline' };
const HINT = {
  business_registration: 'Articles of organization, certificate of formation or a business license',
  insurance: 'General liability (garage) insurance: the policy page with your business name',
  photo_id: 'Driver license or state ID, the front side',
  ase: 'Any ASE certificate. Optional: customers see you are certified',
};
const STATUS = {
  approved: { text: 'Approved', color: '#16A34A', bg: '#ECFDF5' },
  pending: { text: 'In review', color: '#B45309', bg: '#FFF7ED' },
  rejected: { text: 'Upload again', color: '#DC2626', bg: '#FEF2F2' },
  expired: { text: 'Expired', color: '#DC2626', bg: '#FEF2F2' },
  missing: { text: 'Not uploaded', color: '#5E646D', bg: '#F2F4F7' },
};
const UPLOADED = { text: 'Uploaded', color: '#0053AD', bg: '#EAF2FC' };
const DEMO_ROWS = [
  { kind: 'business_registration', label: 'Business registration', required: true, status: 'approved', uploadedAt: '2026-03-02' },
  { kind: 'insurance', label: 'Insurance', required: true, status: 'approved', expiresAt: '2027-09-18', daysLeft: 264 },
  { kind: 'ase', label: 'ASE certificate', required: false, status: 'approved', uploadedAt: '2026-03-02' },
];
const fmtDay = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

// A dialog in the middle of the screen, drawn inside the Documents modal, not a second Modal: on iOS a
// Modal opened over a Modal could leave an invisible layer that swallowed every
// tap after it closed, and the photo / PDF pickers wouldn't open over it.
function Sheet({ visible, onClose, children }) {
  const [shown, setShown] = useState(visible);
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (visible) {
      setShown(true);
      Animated.timing(anim, { toValue: 1, duration: 220, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }).start();
    } else {
      Animated.timing(anim, { toValue: 0, duration: 150, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }).start(() => setShown(false));
    }
  }, [visible]);
  if (!shown) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View style={[styles.sheetBackdrop, { opacity: anim }]} pointerEvents="none" />
      {/* A tap outside the dialog closes it; the dialog keeps its own taps. */}
      <Pressable style={styles.sheetWrap} onPress={onClose} accessibilityLabel="Close">
        <Animated.View onStartShouldSetResponder={() => true} style={[styles.sheet, { opacity: anim, transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }]}>
          <TouchableOpacity style={styles.sheetClose} onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <AppIcon name="close" size={22} color="#5E646D" />
          </TouchableOpacity>
          {children}
        </Animated.View>
      </Pressable>
    </View>
  );
}

// The day an insurance policy ends: a month calendar, past days off.
function EndDateSheet({ visible, onCancel, onPick }) {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [picked, setPicked] = useState(null);
  useEffect(() => { if (visible) { setPicked(null); setYear(today.getFullYear()); setMonth(today.getMonth()); } }, [visible]);
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const isPast = (d) => new Date(year, month, d) < startOfToday;
  const isPicked = (d) => picked && picked.getFullYear() === year && picked.getMonth() === month && picked.getDate() === d;
  const step = (n) => { const m = month + n; setYear(y => y + Math.floor(m / 12)); setMonth(((m % 12) + 12) % 12); };
  const canBack = year > today.getFullYear() || month > today.getMonth();
  return (
    <Sheet visible={visible} onClose={onCancel}>
          <Text style={styles.sheetTitle}>When does this insurance end?</Text>
          <View style={styles.monthNav}>
            <TouchableOpacity onPress={() => canBack && step(-1)} style={[styles.navBtn, !canBack && { opacity: 0.3 }]} accessibilityLabel="Previous month">
              <AppIcon name="chevron-back" size={20} color="#001941" />
            </TouchableOpacity>
            <Text style={styles.monthLabel}>{new Date(year, month).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>
            <TouchableOpacity onPress={() => step(1)} style={styles.navBtn} accessibilityLabel="Next month">
              <AppIcon name="chevron-forward" size={20} color="#001941" />
            </TouchableOpacity>
          </View>
          <View style={styles.weekRow}>
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <Text key={i} style={styles.weekDay}>{d}</Text>)}
          </View>
          <View style={styles.daysGrid}>
            {cells.map((d, i) => (
              <TouchableOpacity
                key={i}
                style={styles.dayCell}
                disabled={!d || isPast(d)}
                onPress={() => setPicked(new Date(year, month, d, 12))}
                accessibilityLabel={d ? fmtDay(new Date(year, month, d)) : undefined}
              >
                {!!d && (
                  <View style={[styles.dayDot, isPicked(d) && styles.dayDotOn]}>
                    <Text style={[styles.dayText, isPast(d) && styles.dayTextOff, isPicked(d) && styles.dayTextOn]}>{d}</Text>
                  </View>
                )}
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity style={[styles.primaryBtn, !picked && { opacity: 0.4 }]} disabled={!picked} onPress={() => onPick(picked)} activeOpacity={0.85}>
            <Text style={styles.primaryBtnText}>{picked ? `Ends ${fmtDay(picked)}` : 'Pick the date'}</Text>
          </TouchableOpacity>
    </Sheet>
  );
}

// inline: drawn inside another screen's Modal (the bell) instead of its own, so it
// slides in over that screen; a Modal over a Modal froze taps on iOS.
// embedded: only the lists, inside another screen (the sign-up Documents step);
// the upload dialogs then open in a Modal of their own, and onSummary gets what
// the server says after each load.
export default function DocumentsScreen({ visible, onClose, providerId, isDemo, onChanged, inline, embedded, onSummary }) {
  const insets = useSafeAreaInsets();
  const [modalVisible, setModalVisible] = useState(visible);
  const slideAnim = useRef(new Animated.Value(Dimensions.get('window').width)).current;
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [busyKind, setBusyKind] = useState(null);
  const [dateFor, setDateFor] = useState(null); // { kind, file } waiting for the insurance end date
  const changed = useRef(false);

  useEffect(() => {
    if (visible) {
      setModalVisible(true);
      changed.current = false;
      Animated.timing(slideAnim, { toValue: 0, duration: 280, useNativeDriver: true }).start();
    } else {
      Animated.timing(slideAnim, { toValue: Dimensions.get('window').width, duration: 250, useNativeDriver: true }).start(() => setModalVisible(false));
    }
  }, [visible]);

  const load = useCallback(async () => {
    if (isDemo) { setData({ summary: { rows: DEMO_ROWS, missing: [], pending: [] }, verification: { status: 'verified' } }); return; }
    setLoadError(false);
    try {
      const next = await fetchJson(`${API_URL}/profiles/${providerId}/documents`);
      setData(next);
      onSummary?.(next?.summary || null);
    } catch {
      setLoadError(true);
    }
  }, [providerId, isDemo, onSummary]);
  useEffect(() => { if (visible || embedded) load(); }, [visible, embedded, load]);
  // While open, a review decision (push document_update / verification_update) or a
  // return to the app shows the new status without leaving the screen.
  useEffect(() => {
    if ((!visible && !embedded) || isDemo) return undefined;
    const pushSub = Notifications.addNotificationReceivedListener(n => {
      const type = n?.request?.content?.data?.type;
      if (type === 'document_update' || type === 'verification_update') load();
    });
    const appSub = AppState.addEventListener('change', state => { if (state === 'active') load(); });
    return () => { pushSub.remove(); appSub.remove(); };
  }, [visible, embedded, isDemo, load]);

  const close = () => { onClose?.(); if (changed.current) onChanged?.(); };

  const send = async (kind, file, expiresAt) => {
    setBusyKind(kind);
    try {
      await fetchJson(`${API_URL}/profiles/${providerId}/documents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, file: file.base64, fileName: file.name, ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}) }),
      });
      changed.current = true;
      await load();
    } catch (error) {
      Alert.alert('Not uploaded', error?.status === 413 ? 'The file is over 5 MB. Take a photo instead or pick a smaller PDF.' : (error?.message || 'Check your connection and try again.'));
    } finally {
      setBusyKind(null);
    }
  };

  // A picked file goes up at once; insurance first asks for its end date.
  const gotFile = (kind, file) => {
    if (!file) return;
    if (kind === 'insurance') setDateFor({ kind, file });
    else send(kind, file);
  };

  const fromCamera = async (kind) => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) { Alert.alert('Camera access needed', 'Enable camera access in your device settings to photograph the document.'); return; }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    gotFile(kind, await shrink(result));
  };
  const fromLibrary = async (kind) => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    gotFile(kind, await shrink(result));
  };
  // Readable but small: the long side 2000 px, JPEG.
  const shrink = async (result) => {
    const asset = result?.assets?.[0];
    if (result?.canceled || !asset?.uri) return null;
    const side = (asset.width || 0) >= (asset.height || 0) ? { width: Math.min(2000, asset.width || 2000) } : { height: Math.min(2000, asset.height || 2000) };
    const small = await ImageManipulator.manipulateAsync(asset.uri, [{ resize: side }], { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true });
    return { base64: small.base64, name: 'photo.jpg' };
  };
  const fromFiles = async (kind) => {
    const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    const asset = result?.assets?.[0];
    if (result?.canceled || !asset) return;
    if (asset.size && asset.size > MAX_BYTES) { Alert.alert('File too large', 'Pick a PDF under 5 MB, or take a photo of the document.'); return; }
    // The picker gives base64 only on the web; on a phone the file is read from its cache copy.
    let base64 = asset.base64;
    if (!base64) {
      try { base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 }); } catch { base64 = null; }
    }
    if (!base64) { Alert.alert('Could not read the file', 'Try another PDF or take a photo of the document.'); return; }
    gotFile(kind, { base64, name: asset.name || 'document.pdf' });
  };

  const withdraw = async (row) => {
    setBusyKind(row.kind);
    try {
      await fetchJson(`${API_URL}/profiles/${providerId}/documents/${row.id}`, { method: 'DELETE' });
      changed.current = true;
      await load();
    } catch (error) {
      Alert.alert('Not removed', error?.message || 'Check your connection and try again.');
    } finally {
      setBusyKind(null);
    }
  };

  // Android's alert holds three buttons at most, so the choices are a sheet.
  const [sourceFor, setSourceFor] = useState(null);
  const openRow = (row) => {
    if (isDemo) { Alert.alert(row.label, 'This is the demo account: documents are shown as an example.'); return; }
    if (!busyKind) setSourceFor(row);
  };
  // The picker opens once the sheet has gone (iOS won't show it over a closing modal).
  const choose = (fn) => {
    const row = sourceFor;
    setSourceFor(null);
    setTimeout(() => fn(row.kind).catch(() => Alert.alert('Could not open', 'Try again, or pick another way to add the document.')), 250);
  };

  const rows = data?.summary?.rows || [];
  const required = rows.filter(r => r.required);
  const optional = rows.filter(r => !r.required);
  const v = data?.verification || {};
  const missing = data?.summary?.missing?.length || 0;
  const banner = v.status === 'suspended'
    ? { tone: 'red', icon: 'pause-circle-outline', text: v.suspendReason === 'insurance_expired'
        ? 'Your insurance ended, so new requests are paused. Upload the new policy below: once we approve it, requests come back.'
        : `Your account is paused${v.suspendNote ? `: ${v.suspendNote}` : '.'} Finish your active jobs; new requests don’t reach you.` }
    : v.status === 'rejected'
      ? { tone: 'red', icon: 'alert-circle-outline', text: `Verification not approved${v.rejectReason ? `: ${v.rejectReason}` : '.'} Fix it here or in Profile, then send it again from Profile.` }
      : missing
        ? { tone: 'amber', icon: 'cloud-upload-outline', text: `Upload ${missing === 1 ? 'the required document' : `${missing} required documents`} to get verified and start receiving requests.` }
        : v.status === 'pending_review'
          ? { tone: 'amber', icon: 'time-outline', text: 'We are checking your profile and documents. We’ll notify you once it’s done.' }
          : null;

  const Row = ({ row, index }) => {
    // In sign-up nothing is checked until the profile is sent, so an upload just says so.
    const st = embedded && row.status === 'pending' ? UPLOADED : STATUS[row.status] || STATUS.missing;
    const busy = busyKind === row.kind;
    const meta = row.status === 'rejected' && row.note
      ? row.note
      : row.expiresAt
        ? (row.status === 'expired' || row.daysLeft < 0 ? `Ended ${fmtDay(row.expiresAt)}` : row.expiringSoon ? `Ends in ${row.daysLeft} ${row.daysLeft === 1 ? 'day' : 'days'} · ${fmtDay(row.expiresAt)}` : `Valid until ${fmtDay(row.expiresAt)}`)
        : row.status === 'missing' ? HINT[row.kind] : row.uploadedAt ? `Uploaded ${fmtDay(row.uploadedAt)}` : '';
    const metaColor = row.status === 'rejected' || row.status === 'expired' ? '#DC2626' : row.expiringSoon ? '#B45309' : '#5E646D';
    return (
      <TouchableOpacity style={[styles.row, index > 0 && styles.rowBorder]} activeOpacity={0.84} onPress={() => openRow(row)} accessibilityLabel={`${row.label}, ${st.text}`}>
        <View style={styles.iconBox}><AppIcon name={ICONS[row.kind] || 'document-text-outline'} size={22} color="#001941" /></View>
        <View style={styles.info}>
          <Text style={styles.docTitle}>{row.label}</Text>
          {/* A date stays on one line; a hint or a rejection note may take three. */}
          {!!meta && <Text style={[styles.docMeta, { color: metaColor }]} numberOfLines={(row.status === 'rejected' && row.note) || row.status === 'missing' ? 3 : 1}>{meta}</Text>}
        </View>
        {busy
          ? <ActivityIndicator color="#0053AD" />
          : <View style={[styles.pill, { backgroundColor: st.bg }]}><Text style={[styles.pillText, { color: st.color }]}>{st.text}</Text></View>}
      </TouchableOpacity>
    );
  };

  // Android back: a dialog first, then the screen.
  const back = () => (sourceFor ? setSourceFor(null) : dateFor ? setDateFor(null) : close());
  if (inline && !modalVisible) return null;
  // The lists, the same on the Documents screen and in the sign-up step.
  const lists = (
    <>
          {!data && !loadError && <ActivityIndicator style={{ marginTop: 40 }} color="#0053AD" />}
          {loadError && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>Couldn’t load your documents. Check your connection.</Text>
              <TouchableOpacity onPress={load} style={styles.retryBtn}><Text style={styles.retryText}>Try again</Text></TouchableOpacity>
            </View>
          )}
          {!!data && (
            <>
              {!!banner && !embedded && (
                <View style={[styles.banner, banner.tone === 'red' ? styles.bannerRed : styles.bannerAmber]}>
                  <AppIcon name={banner.icon} size={18} color={banner.tone === 'red' ? '#DC2626' : '#B45309'} />
                  <Text style={[styles.bannerText, { color: banner.tone === 'red' ? '#991B1B' : '#92400E' }]}>{banner.text}</Text>
                </View>
              )}
              <Text style={styles.sectionTitle}>Required</Text>
              <View style={styles.card}>{required.map((row, i) => <Row key={row.kind} row={row} index={i} />)}</View>
              {!!optional.length && (
                <>
                  <Text style={styles.sectionTitle}>Optional</Text>
                  <View style={styles.card}>{optional.map((row, i) => <Row key={row.kind} row={row} index={i} />)}</View>
                </>
              )}
              <Text style={styles.footerNote}>
                A clear photo or a PDF, up to 5 MB. Only the Pitwell team sees your documents. Identity, tax and bank details are checked by Stripe in Payout & Banking.
              </Text>
            </>
          )}
    </>
  );
  const dialogs = (
    <>
      <Sheet visible={!!sourceFor} onClose={() => setSourceFor(null)}>
          {!!sourceFor && (
            <>
                  <Text style={styles.sheetTitle}>{sourceFor.status === 'missing' ? 'Upload' : 'Replace'} {sourceFor.label.toLowerCase()}</Text>
              {[
                ['camera-outline', 'Take a photo', fromCamera],
                ['images-outline', 'Choose a photo', fromLibrary],
                ['document-outline', 'Choose a PDF', fromFiles],
              ].map(([icon, label, fn]) => (
                <TouchableOpacity key={label} style={styles.choice} activeOpacity={0.8} onPress={() => choose(fn)}>
                  <AppIcon name={icon} size={20} color="#0053AD" />
                  <Text style={styles.choiceText}>{label}</Text>
                </TouchableOpacity>
              ))}
              {sourceFor.status === 'pending' && !!sourceFor.id && (
                <TouchableOpacity style={styles.choice} activeOpacity={0.8} onPress={() => { const row = sourceFor; setSourceFor(null); withdraw(row); }}>
                  <AppIcon name="trash-outline" size={20} color="#DC2626" />
                  <Text style={[styles.choiceText, { color: '#DC2626' }]}>Remove this upload</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.cancelBtn} activeOpacity={0.8} onPress={() => setSourceFor(null)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </>
          )}
      </Sheet>
      <EndDateSheet
        visible={!!dateFor}
        onCancel={() => setDateFor(null)}
        onPick={(date) => { const job = dateFor; setDateFor(null); send(job.kind, job.file, date); }}
      />
    </>
  );
  if (embedded) {
    return (
      <View>
        {lists}
        <Modal visible={!!sourceFor || !!dateFor} animationType="none" transparent onRequestClose={back}>
          <View style={StyleSheet.absoluteFill}>{dialogs}</View>
        </Modal>
      </View>
    );
  }
  // One body either way (a wrapper component made here would remount it on every render).
  const body = (
    <>
      <Animated.View style={[styles.container, { transform: [{ translateX: slideAnim }] }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={close} style={styles.backBtn} activeOpacity={0.7} accessibilityLabel="Back">
            <AppIcon name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Documents</Text>
          <View style={styles.headerRight} />
        </View>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {lists}
        </ScrollView>
        {/* Each file is sent as soon as it's picked, so this only closes (as Save does elsewhere). */}
        <View style={[styles.doneBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <MainButton label="Done" onPress={close} busy={!!busyKind} />
        </View>
      </Animated.View>
      {dialogs}
    </>
  );
  return inline
    ? <View style={StyleSheet.absoluteFill}>{body}</View>
    : <Modal visible={modalVisible} animationType="none" transparent onRequestClose={back}>{body}</Modal>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F6F8' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 72, paddingBottom: 14, backgroundColor: '#F5F6F8' },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#001941', fontSize: 17, fontWeight: '700' },
  headerRight: { width: 36 },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  banner: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 12, borderWidth: 1, padding: 12, marginBottom: 8 },
  bannerAmber: { backgroundColor: 'rgba(217,119,6,0.06)', borderColor: 'rgba(217,119,6,0.22)' },
  bannerRed: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  bannerText: { flex: 1, fontSize: 13, lineHeight: 19 },
  sectionTitle: { color: '#5E646D', fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 8, paddingHorizontal: 4 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#ECEEF0', paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  iconBox: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#F2F5F9', borderWidth: 1, borderColor: '#ECEEF0', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  info: { flex: 1 },
  docTitle: { color: '#001941', fontSize: 15, fontWeight: '700', marginBottom: 3 },
  docMeta: { fontSize: 12.5, lineHeight: 17 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, flexShrink: 0 },
  pillText: { fontSize: 12, fontWeight: '700' },
  doneBar: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#F0F1F3', backgroundColor: '#FFFFFF' },
  footerNote: { color: '#5E646D', fontSize: 13, lineHeight: 20, marginTop: 18, paddingHorizontal: 4 },
  errorBox: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#ECEEF0', padding: 16, marginTop: 12, alignItems: 'flex-start', gap: 10 },
  errorText: { color: '#5E646D', fontSize: 14 },
  retryBtn: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#EFF6FF' },
  retryText: { color: '#0053AD', fontWeight: '700' },
  sheetWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  sheetBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,25,65,0.6)' },
  sheet: { backgroundColor: '#FFFFFF', borderRadius: 20, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12, maxWidth: 440, width: '100%', alignSelf: 'center', borderWidth: 1, borderColor: '#E3E7EE', shadowColor: '#001941', shadowOpacity: 0.28, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 16 },
  sheetClose: { position: 'absolute', top: 14, right: 14, width: 32, height: 32, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  cancelBtn: { height: 50, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  cancelText: { color: '#5E646D', fontSize: 16, fontWeight: '600' },
  sheetTitle: { color: '#001941', fontSize: 18, fontWeight: '800', paddingRight: 36, marginBottom: 12 },
  monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 6 },
  navBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  monthLabel: { color: '#001941', fontSize: 16, fontWeight: '700' },
  weekRow: { flexDirection: 'row', marginTop: 4 },
  weekDay: { flex: 1, textAlign: 'center', color: '#8A9099', fontSize: 12, fontWeight: '700' },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4, marginBottom: 14 },
  dayCell: { width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' },
  dayDot: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dayDotOn: { backgroundColor: '#0053AD' },
  dayText: { color: '#001941', fontSize: 15, fontWeight: '600' },
  dayTextOff: { color: '#C8CDD4' },
  dayTextOn: { color: '#FFFFFF' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 54, borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  choiceText: { color: '#001941', fontSize: 16, fontWeight: '600' },
  primaryBtn: { height: 50, borderRadius: 14, backgroundColor: '#0053AD', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
