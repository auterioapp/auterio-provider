import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Dimensions, Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '../components/AppIcon';
import { MainButton } from '../components/account/AccountPage';
import { authorizedFetch } from '../apiClient';
import { API_URL } from '../constants';
import { useProvider } from '../ProviderContext';
import { loadPricing } from '../utils/pricingStore';
import { deviceTimeZone } from '../utils/timeZone';

const INITIAL_DAYS = [
  { id: 'mon', label: 'Monday',    enabled: true,  startH: 8,  startM: 0,  startP: 'AM', endH: 6,  endM: 0,  endP: 'PM' },
  { id: 'tue', label: 'Tuesday',   enabled: true,  startH: 8,  startM: 0,  startP: 'AM', endH: 6,  endM: 0,  endP: 'PM' },
  { id: 'wed', label: 'Wednesday', enabled: true,  startH: 8,  startM: 0,  startP: 'AM', endH: 6,  endM: 0,  endP: 'PM' },
  { id: 'thu', label: 'Thursday',  enabled: true,  startH: 8,  startM: 0,  startP: 'AM', endH: 6,  endM: 0,  endP: 'PM' },
  { id: 'fri', label: 'Friday',    enabled: true,  startH: 8,  startM: 0,  startP: 'AM', endH: 6,  endM: 0,  endP: 'PM' },
  { id: 'sat', label: 'Saturday',  enabled: false, startH: 9,  startM: 0,  startP: 'AM', endH: 3,  endM: 0,  endP: 'PM' },
  { id: 'sun', label: 'Sunday',    enabled: false, startH: 9,  startM: 0,  startP: 'AM', endH: 3,  endM: 0,  endP: 'PM' },
];

const SLOT_OPTIONS = [
  { value: 30,  label: '30 min' },
  { value: 60,  label: '1 hr' },
  { value: 90,  label: '1.5 hr' },
  { value: 120, label: '2 hr' },
];

function fmt(h, m, p) {
  return `${h}:${m.toString().padStart(2, '0')} ${p}`;
}

function apiTimeToUI(t) {
  const [hh, mm] = t.split(':').map(Number);
  const p = hh >= 12 ? 'PM' : 'AM';
  const h = hh % 12 || 12;
  return { h, m: mm, p };
}

function uiTimeToApi(h, m, p) {
  let hh = h % 12;
  if (p === 'PM') hh += 12;
  return `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getHoursSummary(days, { always = false } = {}) {
  if (always) return 'Open 24/7';
  const enabled = days.filter(d => d.enabled);
  if (!enabled.length) return 'No active days';
  const first = enabled[0];
  const timeStr = `${fmt(first.startH, first.startM, first.startP)} – ${fmt(first.endH, first.endM, first.endP)}`;
  const monToFri = ['mon','tue','wed','thu','fri'];
  const allWeekdays = monToFri.every(id => {
    const d = days.find(x => x.id === id);
    return d && d.enabled && d.startH === first.startH && d.startM === first.startM && d.startP === first.startP && d.endH === first.endH && d.endM === first.endM && d.endP === first.endP;
  });
  const noWeekend = !days.find(d => d.id === 'sat')?.enabled && !days.find(d => d.id === 'sun')?.enabled;
  if (allWeekdays && noWeekend && enabled.length === 5) return `Mon–Fri ${timeStr}`;
  return `${enabled.length} day${enabled.length !== 1 ? 's' : ''} · ${timeStr}`;
}

// The server's { mon: { enabled, open, close }, … } as the screen's rows, and back.
function daysFromApi(apiDays, base = INITIAL_DAYS) {
  return base.map(day => {
    const d = apiDays?.[day.id];
    if (!d) return day;
    const start = apiTimeToUI(d.open);
    const end = apiTimeToUI(d.close);
    return { ...day, enabled: d.enabled, startH: start.h, startM: start.m, startP: start.p, endH: end.h, endM: end.m, endP: end.p };
  });
}
function daysToApi(days) {
  const apiDays = {};
  days.forEach(day => {
    apiDays[day.id] = {
      enabled: day.enabled,
      open: uiTimeToApi(day.startH, day.startM, day.startP),
      close: uiTimeToApi(day.endH, day.endM, day.endP),
    };
  });
  return apiDays;
}

// A switch row: a label, a line under it, the switch on the right.
function SwitchRow({ label, note, value, onChange }) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.flex}>
        <Text style={styles.switchLabel}>{label}</Text>
        {!!note && <Text style={styles.switchNote}>{note}</Text>}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ false: '#E6E8EB', true: '#16A34A' }} thumbColor="#FFFFFF" />
    </View>
  );
}

// The seven days, each with a switch and its hours (tap to change them).
function DayList({ days, setDays, editingId, setEditingId, idPrefix }) {
  const toggle = (id) => setDays(prev => prev.map(d => d.id === id ? { ...d, enabled: !d.enabled } : d));
  return (
    <View style={styles.card}>
      {days.map((day, index) => {
        const key = `${idPrefix}-${day.id}`;
        return (
          <View key={day.id} style={[styles.dayRow, index > 0 && styles.rowBorder]}>
            <View style={styles.dayTop}>
              <Switch
                value={day.enabled}
                onValueChange={() => toggle(day.id)}
                trackColor={{ false: '#E6E8EB', true: '#16A34A' }}
                thumbColor="#FFFFFF"
              />
              <Text style={[styles.dayLabel, !day.enabled && styles.dayLabelOff]}>{day.label}</Text>
              {day.enabled ? (
                <TouchableOpacity
                  style={styles.timeRange}
                  activeOpacity={0.84}
                  onPress={() => setEditingId(editingId === key ? null : key)}
                >
                  <Text style={styles.timeText}>{fmt(day.startH, day.startM, day.startP)} – {fmt(day.endH, day.endM, day.endP)}</Text>
                  <AppIcon name={editingId === key ? 'chevron-up' : 'chevron-down'} size={14} color="#0053AD" />
                </TouchableOpacity>
              ) : (
                <Text style={styles.closedText}>Closed</Text>
              )}
            </View>

            {editingId === key && day.enabled && (
              <View style={styles.pickerRow}>
                <TimeColumn
                  label="Start"
                  h={day.startH} m={day.startM} p={day.startP}
                  onChange={({ h, m, p }) => setDays(prev =>
                    prev.map(d => d.id === day.id ? { ...d, startH: h, startM: m, startP: p } : d)
                  )}
                />
                <View style={styles.pickerDivider} />
                <TimeColumn
                  label="End"
                  h={day.endH} m={day.endM} p={day.endP}
                  onChange={({ h, m, p }) => setDays(prev =>
                    prev.map(d => d.id === day.id ? { ...d, endH: h, endM: m, endP: p } : d)
                  )}
                />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

function stepHour(h, dir) {
  let n = h + dir;
  if (n < 1) n = 12;
  if (n > 12) n = 1;
  return n;
}

function stepMinute(m, dir) {
  let n = m + dir * 30;
  if (n < 0) n = 30;
  if (n > 30) n = 0;
  return n;
}

function TimeColumn({ label, h, m, p, onChange }) {
  return (
    <View style={styles.col}>
      <Text style={styles.colLabel}>{label}</Text>
      <View style={styles.timeBox}>
        <View style={styles.spinnerGroup}>
          <TouchableOpacity onPress={() => onChange({ h: stepHour(h, 1), m, p })} style={styles.arrowBtn} activeOpacity={0.7}>
            <AppIcon name="chevron-up" size={20} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.timeNum}>{h}</Text>
          <TouchableOpacity onPress={() => onChange({ h: stepHour(h, -1), m, p })} style={styles.arrowBtn} activeOpacity={0.7}>
            <AppIcon name="chevron-down" size={20} color="#001941" />
          </TouchableOpacity>
        </View>

        <Text style={styles.timeSep}>:</Text>

        <View style={styles.spinnerGroup}>
          <TouchableOpacity onPress={() => onChange({ h, m: stepMinute(m, 1), p })} style={styles.arrowBtn} activeOpacity={0.7}>
            <AppIcon name="chevron-up" size={20} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.timeNum}>{m.toString().padStart(2, '0')}</Text>
          <TouchableOpacity onPress={() => onChange({ h, m: stepMinute(m, -1), p })} style={styles.arrowBtn} activeOpacity={0.7}>
            <AppIcon name="chevron-down" size={20} color="#001941" />
          </TouchableOpacity>
        </View>

        <View style={styles.ampmGroup}>
          <TouchableOpacity
            style={[styles.ampmBtn, p === 'AM' && styles.ampmBtnActive]}
            activeOpacity={0.8}
            onPress={() => onChange({ h, m, p: 'AM' })}
          >
            <Text style={[styles.ampmText, p === 'AM' && styles.ampmTextActive]}>AM</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.ampmBtn, p === 'PM' && styles.ampmBtnActive]}
            activeOpacity={0.8}
            onPress={() => onChange({ h, m, p: 'PM' })}
          >
            <Text style={[styles.ampmText, p === 'PM' && styles.ampmTextActive]}>PM</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

// providerType: the business type from the server profile (Profile passes it);
// without it, the one saved on this phone.
export default function WorkingHoursScreen({ visible, onClose, onSave, providerType: typeFromProfile }) {
  const insets = useSafeAreaInsets();
  const { provider } = useProvider();
  const [hasAppointments, setHasAppointments] = useState(false);
  // 'mobile' | 'shop' | 'both': what the screen asks for (see the render).
  const [providerType, setProviderType] = useState('mobile');
  const [days, setDays] = useState(INITIAL_DAYS);
  // Roadside hours: around the clock, or (Mobile & Shop) their own days.
  const [mobileAlways, setMobileAlways] = useState(false);
  const [mobileSame, setMobileSame] = useState(true);
  const [mobileDays, setMobileDays] = useState(INITIAL_DAYS);
  const [slotDuration, setSlotDuration] = useState(60);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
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
    if (visible) {
      loadPricing().then(p => {
        // Towing only works like a mobile service here (roadside hours).
        const raw = typeFromProfile || p.providerType || 'mobile';
        const pt = raw === 'tow' ? 'mobile' : raw;
        setProviderType(pt);
        setHasAppointments(pt === 'shop' || pt === 'both');
      });
      loadSchedule();
    }
  }, [visible]);

  async function loadSchedule() {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await authorizedFetch(`${API_URL}/schedules/${provider.id}`);
      const data = await res.json();
      const newDays = daysFromApi(data.days);
      setDays(newDays);
      setMobileAlways(!!data.mobileAlways);
      setMobileSame(!data.mobileDays);
      setMobileDays(data.mobileDays ? daysFromApi(data.mobileDays) : newDays);
      setSlotDuration(data.slotDuration || 60);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const body = { days: daysToApi(days), timezone: deviceTimeZone() };
      if (hasAppointments) body.slotDuration = slotDuration;
      // Roadside hours: a shop has none; Mobile uses its days; Mobile & Shop its own
      // days unless they're the shop's.
      if (providerType !== 'shop') {
        body.mobileAlways = mobileAlways;
        body.mobileDays = providerType === 'both' && !mobileSame && !mobileAlways ? daysToApi(mobileDays) : null;
      }
      const res = await authorizedFetch(`${API_URL}/schedules/${provider.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        Alert.alert('Couldn\'t save hours', data.error || 'Check your connection and try again.');
        return;
      }
      onSave?.(days, { always: providerType === 'mobile' && mobileAlways });
      Alert.alert('Saved', 'Schedule updated.');
      onClose();
    } catch {
      Alert.alert('Error', 'Could not save schedule. Check your connection.');
    } finally {
      setSaving(false);
    }
  }


  return (
    <Modal visible={modalVisible} animationType="none" transparent onRequestClose={onClose}>
      <Animated.View style={[styles.container, { transform: [{ translateX: slideAnim }] }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.7}>
            <AppIcon name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Working hours</Text>
          {/* Save is at the bottom, as in the other setup screens. */}
          <View style={styles.backBtn} />
        </View>

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#0053AD" />
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            {loadError && (
              <View style={styles.errorBanner}>
                <AppIcon name="alert-circle-outline" size={16} color="#DC2626" />
                <Text style={styles.errorBannerText}>Couldn't load your saved hours — showing defaults. Close and reopen to retry.</Text>
              </View>
            )}
            {/* Mobile: when they take roadside requests (24/7, or by day).
                Shop: the shop's hours, when customers can book.
                Mobile & Shop: the shop's hours, then the roadside ones (the same by default). */}
            <Text style={styles.sectionNote}>
              {providerType === 'mobile'
                ? 'When you take roadside requests. At the end of your day you go offline on your own.'
                : providerType === 'shop'
                  ? 'When your shop is open. Customers can book only during these hours.'
                  : 'When your shop is open, and when you take roadside requests.'}
            </Text>

            {providerType === 'mobile' ? (
              <>
                <Text style={styles.sectionTitle}>Request hours</Text>
                <View style={styles.card}>
                  <SwitchRow label="Open 24/7" note="Take requests at any time; you're never switched offline." value={mobileAlways} onChange={setMobileAlways} />
                </View>
                {!mobileAlways && <DayList days={days} setDays={setDays} editingId={editingId} setEditingId={setEditingId} idPrefix="main" />}
              </>
            ) : (
              <>
                <Text style={styles.sectionTitle}>Shop hours</Text>
                <DayList days={days} setDays={setDays} editingId={editingId} setEditingId={setEditingId} idPrefix="main" />
              </>
            )}

            {hasAppointments && (
              <>
                <Text style={styles.sectionTitle}>Appointment slot duration</Text>
                <Text style={styles.sectionSubNote}>How long each booked appointment takes.</Text>
                <View style={styles.slotRow}>
                  {SLOT_OPTIONS.map(opt => (
                    <TouchableOpacity
                      key={opt.value}
                      style={[styles.slotChip, slotDuration === opt.value && styles.slotChipActive]}
                      activeOpacity={0.8}
                      onPress={() => setSlotDuration(opt.value)}
                    >
                      <Text style={[styles.slotChipText, slotDuration === opt.value && styles.slotChipTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            {providerType === 'both' && (
              <>
                <Text style={styles.sectionTitle}>Mobile service hours</Text>
                <View style={styles.card}>
                  <SwitchRow label="Open 24/7" note="Take roadside requests at any time." value={mobileAlways} onChange={setMobileAlways} />
                  {!mobileAlways && (
                    <View style={styles.rowBorder}>
                      <SwitchRow
                        label="Same as shop hours"
                        value={mobileSame}
                        onChange={(same) => { setMobileSame(same); if (!same) setMobileDays(days); }}
                      />
                    </View>
                  )}
                </View>
                {!mobileAlways && !mobileSame && <DayList days={mobileDays} setDays={setMobileDays} editingId={editingId} setEditingId={setEditingId} idPrefix="mobile" />}
              </>
            )}

            <View style={styles.infoCard}>
              <Text style={styles.infoText}>
                {providerType === 'mobile'
                  ? 'Requests reach you only while you\'re online. After your hours, many providers add an after-hours fee (Pricing).'
                  : providerType === 'shop'
                    ? 'Slot duration sets how many appointments can be booked per day.'
                    : 'Shop hours are for bookings; mobile hours for roadside requests, and you go offline when they end.'}
              </Text>
            </View>
          </ScrollView>
        )}
        {!loading && (
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <MainButton label="Save changes" onPress={handleSave} busy={saving} />
          </View>
        )}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F6F8' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 72, paddingBottom: 14 },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#001941', fontSize: 17, fontWeight: '700' },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#F0F1F3', backgroundColor: '#FFFFFF' },
  loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  sectionNote: { color: '#5E646D', fontSize: 13, lineHeight: 20, marginBottom: 14 },
  errorBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#FBEAEA', borderWidth: 1, borderColor: 'rgba(220,38,38,0.2)', borderRadius: 10, padding: 12, marginBottom: 14 },
  errorBannerText: { flex: 1, color: '#B42318', fontSize: 12.5, lineHeight: 17, fontWeight: '600' },
  sectionTitle: { color: '#001941', fontSize: 13, fontWeight: '700', marginBottom: 8, marginTop: 4 },
  sectionSubNote: { color: '#5E646D', fontSize: 13, marginBottom: 10, marginTop: -4 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#ECEEF0', paddingHorizontal: 16, marginBottom: 20 },
  dayRow: { paddingVertical: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  dayTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dayLabel: { color: '#001941', fontSize: 15, fontWeight: '600', flex: 1 },
  dayLabelOff: { color: '#9CA3AF' },
  timeRange: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  timeText: { color: '#0053AD', fontSize: 13, fontWeight: '700' },
  closedText: { color: '#9CA3AF', fontSize: 13, fontWeight: '600' },

  pickerRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, backgroundColor: '#F5F6F8', borderRadius: 12, padding: 12 },
  pickerDivider: { width: 1, backgroundColor: '#E5E7EB', alignSelf: 'stretch', marginHorizontal: 12 },
  col: { flex: 1, alignItems: 'center' },
  colLabel: { color: '#5E646D', fontSize: 12, fontWeight: '700', marginBottom: 10 },
  timeBox: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  spinnerGroup: { alignItems: 'center', gap: 4 },
  arrowBtn: { padding: 4 },
  timeNum: { color: '#001941', fontSize: 22, fontWeight: '800', minWidth: 30, textAlign: 'center' },
  timeSep: { color: '#001941', fontSize: 22, fontWeight: '800', marginBottom: 2 },
  ampmGroup: { gap: 6, marginLeft: 4 },
  ampmBtn: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8, backgroundColor: '#E5E7EB' },
  ampmBtnActive: { backgroundColor: '#0053AD' },
  ampmText: { color: '#5E646D', fontSize: 12, fontWeight: '700' },
  ampmTextActive: { color: '#FFFFFF' },

  slotRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  slotChip: { flex: 1, paddingVertical: 12, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#ECEEF0', alignItems: 'center' },
  slotChipActive: { borderColor: '#0053AD', backgroundColor: '#EAF2FC' },
  slotChipText: { color: '#5E646D', fontSize: 14, fontWeight: '600' },
  slotChipTextActive: { color: '#0053AD', fontWeight: '700' },

  flex: { flex: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  switchLabel: { color: '#001941', fontSize: 15, fontWeight: '600' },
  switchNote: { color: '#5E646D', fontSize: 12, lineHeight: 16, marginTop: 2 },
  infoCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#ECEEF0', paddingHorizontal: 14, paddingVertical: 12 },
  infoText: { flex: 1, color: '#5E646D', fontSize: 13, lineHeight: 18 },
});
