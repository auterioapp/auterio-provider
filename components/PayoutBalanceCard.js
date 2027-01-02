import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Linking, Modal, PanResponder, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { fetchJson } from '../apiClient';
import { API_URL } from '../constants';
import { useProvider } from '../ProviderContext';
import { formatCurrency } from '../utils/estimateUtils';
import BlueWaveFill from './BlueWaveFill';

// The top of Earnings (as in the design): what's available, what's still pending,
// the next free weekly payout (Mondays), and Cash out: an Instant Payout to the
// provider's debit card now, for a fee they pay (backend services/cashOut.js).
// The numbers are Stripe's, from GET /stripe/connect/payouts.
const dayLabel = (dateKey) => {
  if (!dateKey) return '—';
  const at = new Date(`${dateKey}T12:00:00`);
  const today = new Date();
  if (at.toDateString() === today.toDateString()) return 'Today';
  return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

// onInfo: told what Stripe said (the payouts list is used below it on Earnings too).
export default function PayoutBalanceCard({ refreshSignal, onInfo }) {
  const { provider } = useProvider();
  const [info, setInfo] = useState(null);
  const [failed, setFailed] = useState(false);
  const [sheet, setSheet] = useState(null); // null | 'confirm' | 'unavailable' | 'done'
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);
  const insets = useSafeAreaInsets();

  // The sheet rises from the bottom (320 ms, the app's ease) and closes with a tap
  // on the dimmed area or a swipe down; not while a cash out is being sent.
  const slide = useRef(new Animated.Value(600)).current;
  const sendingRef = useRef(false);
  sendingRef.current = sending;
  useEffect(() => {
    if (sheet) {
      slide.setValue(600);
      Animated.timing(slide, { toValue: 0, duration: 320, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }).start();
    }
  }, [sheet, slide]);
  const closeSheet = useCallback(() => {
    if (sendingRef.current) return;
    Animated.timing(slide, { toValue: 600, duration: 220, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }).start(() => setSheet(null));
  }, [slide]);
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => { if (g.dy > 0 && !sendingRef.current) slide.setValue(g.dy); },
    onPanResponderRelease: (_, g) => {
      if ((g.dy > 90 || g.vy > 0.8) && !sendingRef.current) closeSheet();
      else Animated.timing(slide, { toValue: 0, duration: 150, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }).start();
    },
  })).current;

  const load = useCallback(async () => {
    try {
      const data = await fetchJson(`${API_URL}/stripe/connect/payouts`);
      setInfo(data);
      onInfo?.(data);
      setFailed(false);
    } catch (_) {
      setFailed(true);
    }
  }, [onInfo]);

  useEffect(() => { load(); }, [load, refreshSignal]);

  const quote = info?.cashOut || null;
  const openCashOut = () => { setError(''); setSheet(quote ? 'confirm' : 'unavailable'); };

  const confirm = async () => {
    setSending(true);
    setError('');
    try {
      const result = await fetchJson(`${API_URL}/stripe/connect/cash-out`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expected: quote.payout }),
      });
      setSent(result?.payout?.amount ?? quote.payout);
      setSheet('done');
      load();
    } catch (e) {
      setError(e.message || "Couldn't cash out. Please try again.");
      load();
    }
    setSending(false);
  };

  // The provider's Stripe account, to add a debit card for Instant Payouts.
  const openStripe = async () => {
    try {
      const data = await fetchJson(`${API_URL}/stripe/connect/dashboard-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: provider.id }),
      });
      if (data?.url) Linking.openURL(data.url);
    } catch (_) {}
  };

  const balance = info?.balance;
  const notConnected = info && info.connected === false;

  return (
    <>
      <View style={styles.card}>
        <BlueWaveFill variant="balance" />
        <Text style={styles.label}>Available balance</Text>
        <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {balance ? formatCurrency(balance.available) : notConnected ? '$0.00' : failed ? '—' : ' '}
        </Text>
        {notConnected ? (
          <Text style={styles.note}>Set up payouts in Profile to get paid.</Text>
        ) : (
          <View style={styles.bottom}>
            <View style={styles.stat}>
              <View style={styles.statText}>
                <Text style={styles.statLabel} numberOfLines={1}>Pending balance</Text>
                <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{balance ? formatCurrency(balance.pending) : '—'}</Text>
              </View>
            </View>
            <View style={styles.divider} />
            <View style={styles.stat}>
              <View style={styles.statText}>
                <Text style={styles.statLabel} numberOfLines={1}>Next payout</Text>
                <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{dayLabel(info?.nextPayoutDate)}</Text>
              </View>
            </View>
            <TouchableOpacity style={[styles.cashBtn, !quote && styles.cashBtnOff]} activeOpacity={0.85} onPress={openCashOut} disabled={!info}>
              <Text style={styles.cashText}>Cash out</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <Modal visible={!!sheet} transparent animationType="fade" onRequestClose={closeSheet}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeSheet} accessibilityLabel="Close" />
          <Animated.View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8, transform: [{ translateY: slide }] }]} {...pan.panHandlers}>
            <View style={styles.handle} />
            {sheet === 'confirm' && quote && (
              <>
                <Text style={styles.sheetTitle}>Cash out now</Text>
                <Text style={styles.sheetText}>Sent to your debit card, usually within 30 minutes. The rest of your earnings still go out free on Monday.</Text>
                <View style={styles.rows}>
                  <Row label="From your balance" value={formatCurrency(quote.total)} />
                  <Row label="Instant fee" sub={`${quote.percent}%, min ${formatCurrency(quote.minFee)}`} value={`−${formatCurrency(quote.fee)}`} />
                  <View style={styles.rowDivider} />
                  <Row label="You get" value={formatCurrency(quote.payout)} strong />
                </View>
                {!!error && <Text style={styles.error}>{error}</Text>}
                <TouchableOpacity style={styles.primary} activeOpacity={0.88} onPress={confirm} disabled={sending}>
                  {sending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Cash out {formatCurrency(quote.payout)}</Text>}
                </TouchableOpacity>
                <TouchableOpacity style={styles.secondary} onPress={closeSheet} disabled={sending}>
                  <Text style={styles.secondaryText}>Not now</Text>
                </TouchableOpacity>
              </>
            )}
            {sheet === 'unavailable' && (
              <>
                <Text style={styles.sheetTitle}>Nothing to cash out yet</Text>
                <Text style={styles.sheetText}>
                  New earnings become available for instant cash out after Stripe clears them. Instant cash out also needs a debit card that supports it in your Stripe account.
                  {' '}Everything you earn goes out free on {dayLabel(info?.nextPayoutDate) === 'Today' ? 'Monday (today)' : `Monday, ${dayLabel(info?.nextPayoutDate)}`}.
                </Text>
                {/* One sheet for both cases (not cleared yet, or no card that supports it):
                    the server doesn't say which yet (pitwell-fleet/docs/backend-todo.md). */}
                <TouchableOpacity style={styles.primary} activeOpacity={0.88} onPress={openStripe}>
                  <Text style={styles.primaryText}>Open Stripe account</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.secondary} onPress={closeSheet}>
                  <Text style={styles.secondaryText}>OK</Text>
                </TouchableOpacity>
              </>
            )}
            {sheet === 'done' && (
              <>
                <Ionicons name="checkmark-circle" size={44} color="#16A34A" style={{ alignSelf: 'center' }} />
                <Text style={[styles.sheetTitle, { textAlign: 'center' }]}>{formatCurrency(sent || 0)} is on its way</Text>
                <Text style={[styles.sheetText, { textAlign: 'center' }]}>It usually reaches your debit card within 30 minutes.</Text>
                <TouchableOpacity style={styles.primary} activeOpacity={0.88} onPress={closeSheet}>
                  <Text style={styles.primaryText}>Done</Text>
                </TouchableOpacity>
              </>
            )}
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

function Row({ label, sub, value, strong }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLabelWrap}>
        <Text style={[styles.rowLabel, strong && styles.rowStrong]}>{label}</Text>
        {!!sub && <Text style={styles.rowSub}>{sub}</Text>}
      </View>
      <Text style={[styles.rowValue, strong && styles.rowStrong]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, overflow: 'hidden', paddingHorizontal: 18, paddingTop: 16, paddingBottom: 16, marginBottom: 14, backgroundColor: '#0053AD' },
  label: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  amount: { color: '#FFFFFF', fontSize: 34, lineHeight: 42, fontWeight: '800', marginTop: 2 },
  note: { color: '#FFFFFF', fontSize: 13, fontWeight: '600', marginTop: 6 },
  bottom: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 8 },
  // The two figures share what the button leaves and shrink on a narrow phone.
  stat: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1, minWidth: 0 },
  statText: { flexShrink: 1, minWidth: 0 },
  statLabel: { color: '#FFFFFF', fontSize: 11, fontWeight: '500' },
  statValue: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  divider: { width: 1, height: 24, backgroundColor: 'rgba(255,255,255,0.3)' },
  // Dimmed when there's nothing to cash out yet (a tap says why).
  cashBtn: { marginLeft: 'auto', flexShrink: 0, backgroundColor: '#FFFFFF', borderRadius: 16, paddingHorizontal: 11, paddingVertical: 8 },
  cashBtnOff: { opacity: 0.75 },
  cashText: { color: '#001941', fontSize: 12, fontWeight: '800' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,25,65,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 10, gap: 10 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: '#D5DAE1', marginBottom: 6 },
  sheetTitle: { color: '#001941', fontSize: 20, fontWeight: '800' },
  sheetText: { color: '#5E646D', fontSize: 14, lineHeight: 20 },
  rows: { backgroundColor: '#F2F5F9', borderRadius: 14, padding: 14, gap: 8, marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  rowLabelWrap: { flex: 1, minWidth: 0 },
  rowLabel: { color: '#5E646D', fontSize: 14 },
  rowSub: { color: '#8A94A3', fontSize: 12, marginTop: 1 },
  rowValue: { color: '#001941', fontSize: 14, fontWeight: '600' },
  rowStrong: { color: '#001941', fontSize: 16, fontWeight: '800' },
  rowDivider: { height: 1, backgroundColor: '#E1E6ED' },
  error: { color: '#DC2626', fontSize: 13, fontWeight: '600' },
  primary: { backgroundColor: '#0053AD', borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 6 },
  primaryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  secondary: { alignItems: 'center', paddingVertical: 8 },
  secondaryText: { color: '#5E646D', fontSize: 15, fontWeight: '700' },
});
