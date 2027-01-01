import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AppIcon from '../components/AppIcon';
import { authorizedFetch } from '../apiClient';
import { API_URL } from '../constants';
import { useProvider } from '../ProviderContext';

const PERIODS = [
  { id: 'last30', label: 'Last 30 days' },
  { id: 'allTime', label: 'All time' },
];

// What each figure means and what helps, in a line (backend services/providerPerformance.js).
function rows(f) {
  const pct = (rate) => (rate == null ? '—' : `${rate}%`);
  return [
    {
      key: 'rating',
      icon: 'star-outline',
      label: 'Rating',
      value: f.rating.average == null ? '—' : f.rating.average.toFixed(1),
      sub: f.rating.count ? `${f.rating.count} review${f.rating.count === 1 ? '' : 's'}` : 'No reviews yet',
      tip: 'Customers rate each job when it’s done. Clear prices and arriving on time matter most.',
    },
    {
      key: 'completed',
      icon: 'checkmark-circle-outline',
      label: 'Completed jobs',
      value: String(f.completed),
      sub: f.completed ? 'Jobs finished and paid' : 'No completed jobs yet',
    },
    {
      key: 'acceptance',
      icon: 'hand-left-outline',
      label: 'Acceptance rate',
      value: pct(f.acceptance.rate),
      sub: f.acceptance.rate == null ? 'No requests answered yet' : `${f.acceptance.taken} taken, ${f.acceptance.declined} declined`,
      tip: 'Requests you took out of those you answered. Requests you let run out aren’t counted.',
    },
    {
      key: 'onTime',
      icon: 'time-outline',
      label: 'On-time arrivals',
      value: pct(f.onTime.rate),
      sub: f.onTime.rate == null ? 'No arrivals to check yet' : `${f.onTime.onTime} of ${f.onTime.checked} on time`,
      tip: 'Within the drive time you were given when you took the job, or the booking time, plus 10 minutes.',
    },
    {
      key: 'cancellations',
      icon: 'close-circle-outline',
      label: 'Cancellations',
      value: String(f.cancellations.count),
      sub: f.cancellations.rate == null ? 'No jobs taken yet' : `${f.cancellations.rate}% of jobs you took`,
      tip: 'Jobs you cancelled after taking them. If you can’t make it, decline the request instead.',
    },
  ];
}

// Profile → Performance: the provider's own figures from their orders, the last
// 30 days or all time. Typography as on Profile and App settings.
export default function PerformanceScreen({ visible, onClose }) {
  const { provider } = useProvider();
  const [modalVisible, setModalVisible] = useState(visible);
  const [period, setPeriod] = useState('last30');
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading'); // 'loading' | 'ready' | 'error'
  const slideAnim = useRef(new Animated.Value(Dimensions.get('window').width)).current;

  useEffect(() => {
    if (visible) {
      setModalVisible(true);
      Animated.timing(slideAnim, { toValue: 0, duration: 280, useNativeDriver: true }).start();
    } else {
      Animated.timing(slideAnim, { toValue: Dimensions.get('window').width, duration: 250, useNativeDriver: true }).start(() => setModalVisible(false));
    }
  }, [visible]);

  const load = () => {
    if (!provider?.id) return;
    setState('loading');
    authorizedFetch(`${API_URL}/profiles/${provider.id}/performance`)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error('failed'))))
      .then(json => { setData(json); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (visible) load(); }, [visible, provider?.id]);

  const figures = data?.[period];

  return (
    <Modal visible={modalVisible} animationType="none" transparent onRequestClose={onClose}>
      <Animated.View style={[styles.container, { transform: [{ translateX: slideAnim }] }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.7} accessibilityLabel="Back">
            <AppIcon name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Performance</Text>
          <View style={styles.headerRight} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.segment} accessibilityRole="tablist">
            {PERIODS.map(p => (
              <TouchableOpacity
                key={p.id}
                style={[styles.segmentItem, period === p.id && styles.segmentItemActive]}
                activeOpacity={0.84}
                onPress={() => setPeriod(p.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: period === p.id }}
              >
                <Text style={[styles.segmentText, period === p.id && styles.segmentTextActive]}>{p.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {state === 'loading' && !figures && <ActivityIndicator style={styles.loader} color="#0053AD" />}
          {state === 'error' && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>We couldn’t load your performance.</Text>
              <TouchableOpacity onPress={load} activeOpacity={0.8}><Text style={styles.retry}>Try again</Text></TouchableOpacity>
            </View>
          )}

          {!!figures && (
            <View style={styles.card}>
              {rows(figures).map((row, index) => (
                <View key={row.key} style={[styles.row, index > 0 && styles.rowBorder]}>
                  <View style={styles.rowIcon}>
                    <AppIcon name={row.icon} size={22} color="#0053AD" />
                  </View>
                  <View style={styles.rowText}>
                    <View style={styles.rowTop}>
                      <Text style={styles.rowLabel}>{row.label}</Text>
                      <Text style={styles.rowValue}>{row.value}</Text>
                    </View>
                    <Text style={styles.rowSub}>{row.sub}</Text>
                    {!!row.tip && <Text style={styles.rowTip}>{row.tip}</Text>}
                  </View>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F6F8' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 72, paddingBottom: 14 },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#001941', fontSize: 17, fontWeight: '700' },
  headerRight: { width: 36 },
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  segment: { flexDirection: 'row', backgroundColor: '#E9EDF2', borderRadius: 10, padding: 3, marginTop: 6, marginBottom: 14 },
  segmentItem: { flex: 1, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segmentItemActive: { backgroundColor: '#FFFFFF', shadowColor: '#0B2545', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segmentText: { color: '#5E646D', fontSize: 13, fontWeight: '600' },
  segmentTextActive: { color: '#001941', fontWeight: '700' },
  loader: { marginTop: 40 },
  errorBox: { alignItems: 'center', marginTop: 32, gap: 8 },
  errorText: { color: '#5E646D', fontSize: 13, fontWeight: '500' },
  retry: { color: '#0053AD', fontSize: 14, fontWeight: '700' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#ECEEF0', paddingHorizontal: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  // The icon sits within the title line (24 high, as the value), never above or below it.
  rowIcon: { width: 28, height: 24, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0 },
  rowTop: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowLabel: { flex: 1, color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '700' },
  rowValue: { color: '#001941', fontSize: 20, lineHeight: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  rowSub: { color: '#5E646D', fontSize: 12, lineHeight: 16, fontWeight: '500', marginTop: 2 },
  rowTip: { color: '#8A94A3', fontSize: 12, lineHeight: 16, fontWeight: '500', marginTop: 6 },
});
