import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AppIcon from '../components/AppIcon';
import { authorizedFetch } from '../apiClient';
import { API_URL } from '../constants';
import { useProvider } from '../ProviderContext';
import ReviewsScreen from './ReviewsScreen';

const pct = (rate) => (rate == null ? '—' : `${rate}%`);

// Every figure all time (backend services/providerPerformance.js), one list; where
// how it's going now helps, the last 30 days on a line of its own in the block.
function rows(all, recent) {
  return [
    {
      key: 'rating',
      icon: 'star-outline',
      label: 'Rating',
      value: all.rating.average == null ? '—' : all.rating.average.toFixed(1),
      sub: all.rating.count ? `${all.rating.count} review${all.rating.count === 1 ? '' : 's'}` : 'No reviews yet',
      tip: 'Customers rate each job when it’s done. Clear prices and arriving on time matter most.',
      opensReviews: true,
    },
    {
      key: 'completed',
      icon: 'checkmark-circle-outline',
      label: 'Completed jobs',
      value: String(all.completed),
      sub: all.completed ? 'Jobs finished and paid' : 'No completed jobs yet',
      recent: all.completed ? `${recent.completed} in the last 30 days` : null,
    },
    {
      key: 'acceptance',
      icon: 'hand-left-outline',
      label: 'Acceptance rate',
      value: pct(all.acceptance.rate),
      sub: all.acceptance.rate == null ? 'No requests answered yet' : `${all.acceptance.taken} taken, ${all.acceptance.declined} declined`,
      recent: recent.acceptance.rate != null ? `${recent.acceptance.rate}% in the last 30 days` : null,
      tip: 'Requests you took out of those you answered. Requests you let run out aren’t counted.',
    },
    {
      key: 'onTime',
      icon: 'time-outline',
      label: 'On-time arrivals',
      value: pct(all.onTime.rate),
      sub: all.onTime.rate == null ? 'No arrivals to check yet' : `${all.onTime.onTime} of ${all.onTime.checked} on time`,
      recent: recent.onTime.rate != null ? `${recent.onTime.rate}% in the last 30 days` : null,
      tip: 'Within the drive time you were given when you took the job, or the booking time, plus 10 minutes.',
    },
    {
      key: 'cancellations',
      icon: 'close-circle-outline',
      label: 'Cancellations',
      value: String(all.cancellations.count),
      sub: all.cancellations.rate == null ? 'No jobs taken yet' : `${all.cancellations.rate}% of jobs you took`,
      recent: all.cancellations.rate != null ? `${recent.cancellations.count} in the last 30 days` : null,
      tip: 'Jobs you cancelled after taking them. If you can’t make it, decline the request instead.',
    },
  ];
}

// Profile → Performance: the provider's own figures from their orders. The
// rating opens Reviews (over this screen). Typography as on Profile and App settings.
export default function PerformanceScreen({ visible, onClose, isDemo }) {
  const { provider } = useProvider();
  const [modalVisible, setModalVisible] = useState(visible);
  const [reviewsOpen, setReviewsOpen] = useState(false);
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

  const ready = !!data?.allTime && !!data?.last30;

  const renderRows = (list) => (
    <View style={styles.card}>
      {list.map((row, index) => {
        const Row = row.opensReviews ? TouchableOpacity : View;
        const press = row.opensReviews ? { onPress: () => setReviewsOpen(true), activeOpacity: 0.84, accessibilityRole: 'button', accessibilityHint: 'Opens your reviews' } : {};
        return (
          <Row key={row.key} style={[styles.row, index > 0 && styles.rowBorder]} {...press}>
            <View style={styles.rowIcon}>
              <AppIcon name={row.icon} size={22} color="#0053AD" />
            </View>
            <View style={styles.rowText}>
              <View style={styles.rowTop}>
                <Text style={styles.rowLabel}>{row.label}</Text>
                <Text style={styles.rowValue}>{row.value}</Text>
                {row.opensReviews && <AppIcon name="chevron-forward" size={16} color="#C8CDD4" />}
              </View>
              <Text style={styles.rowSub}>{row.sub}</Text>
              {!!row.recent && <Text style={styles.rowRecent}>{row.recent}</Text>}
              {!!row.tip && <Text style={styles.rowTip}>{row.tip}</Text>}
            </View>
          </Row>
        );
      })}
    </View>
  );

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
          {state === 'loading' && !ready && <ActivityIndicator style={styles.loader} color="#0053AD" />}
          {state === 'error' && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>We couldn’t load your performance.</Text>
              <TouchableOpacity onPress={load} activeOpacity={0.8}><Text style={styles.retry}>Try again</Text></TouchableOpacity>
            </View>
          )}

          {ready && (
            <View style={styles.list}>{renderRows(rows(data.allTime, data.last30))}</View>
          )}
        </ScrollView>
        <ReviewsScreen visible={reviewsOpen} onClose={() => setReviewsOpen(false)} isDemo={isDemo} />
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
  list: { marginTop: 12 },
  rowRecent: { color: '#0053AD', fontSize: 12, lineHeight: 16, fontWeight: '600', marginTop: 2 },
  loader: { marginTop: 40 },
  errorBox: { alignItems: 'center', marginTop: 32, gap: 8 },
  errorText: { color: '#5E646D', fontSize: 13, fontWeight: '500' },
  retry: { color: '#0053AD', fontSize: 14, fontWeight: '700' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#ECEEF0', paddingHorizontal: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 16 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  // The icon sits within the title line (24 high, as the value), never above or below it.
  rowIcon: { width: 28, height: 24, marginTop: 3, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0 },
  rowTop: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowLabel: { flex: 1, color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '700' },
  rowValue: { color: '#001941', fontSize: 20, lineHeight: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  rowSub: { color: '#5E646D', fontSize: 12, lineHeight: 16, fontWeight: '500', marginTop: 4 },
  rowTip: { color: '#8A94A3', fontSize: 12, lineHeight: 16, fontWeight: '500', marginTop: 8 },
});
