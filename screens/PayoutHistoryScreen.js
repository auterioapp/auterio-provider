import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatCurrency } from '../utils/estimateUtils';

// Every payout from Stripe (GET /stripe/connect/payouts), by month with what
// arrived that month, each as on Earnings: weekly or instant, when it arrives or
// arrived, the amount and where it stands.
const STATUS = {
  paid: { text: 'Paid', color: '#16A34A' },
  in_transit: { text: 'In transit', color: '#0053AD' },
  pending: { text: 'Pending', color: '#5E646D' },
  failed: { text: 'Failed', color: '#DC2626' },
  canceled: { text: 'Cancelled', color: '#5E646D' },
};

// Pure: the payouts by the month they arrive, newest first.
export function payoutsByMonth(payouts = []) {
  const groups = [];
  for (const payout of [...payouts].sort((a, b) => new Date(b.arrivalDate) - new Date(a.arrivalDate))) {
    const month = new Date(payout.arrivalDate).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    let group = groups[groups.length - 1];
    if (!group || group.month !== month) { group = { month, items: [], total: 0 }; groups.push(group); }
    group.items.push(payout);
    if (!['failed', 'canceled'].includes(payout.status)) group.total += Number(payout.amount) || 0;
  }
  return groups;
}

export default function PayoutHistoryScreen({ visible, onClose, payouts = [] }) {
  const insets = useSafeAreaInsets();
  const groups = payoutsByMonth(payouts);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.7} accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Payout history</Text>
          <View style={styles.backBtn} />
        </View>

        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]} showsVerticalScrollIndicator={false}>
          {groups.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="wallet-outline" size={40} color="#C8CDD4" />
              <Text style={styles.emptyTitle}>No payouts yet</Text>
              <Text style={styles.emptyText}>What you earn goes out every Monday. You can also cash out sooner from Earnings.</Text>
            </View>
          ) : groups.map(group => (
            <View key={group.month} style={styles.group}>
              <View style={styles.groupHead}>
                <Text style={styles.groupTitle}>{group.month}</Text>
                <Text style={styles.groupTotal}>{formatCurrency(group.total)}</Text>
              </View>
              <View style={styles.card}>
                {group.items.map((payout, index) => {
                  const instant = payout.method === 'instant';
                  const status = STATUS[payout.status] || STATUS.pending;
                  const date = new Date(payout.arrivalDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                  return (
                    <View key={payout.id} style={[styles.row, index > 0 && styles.rowBorder]}>
                      <View style={styles.icon}>
                        <Ionicons name={instant ? 'flash-outline' : 'wallet-outline'} size={17} color="#0053AD" />
                      </View>
                      <View style={styles.info}>
                        <Text style={styles.title} numberOfLines={1}>{instant ? 'Instant cash out' : 'Weekly payout'}</Text>
                        <Text style={styles.meta} numberOfLines={1}>{payout.status === 'paid' ? 'Arrived' : 'Arrives'} {date}</Text>
                      </View>
                      <View style={styles.aside}>
                        <Text style={styles.amount}>{formatCurrency(payout.amount)}</Text>
                        <Text style={[styles.status, { color: status.color }]}>{status.text}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          ))}

          <View style={styles.info2}>
            <Ionicons name="information-circle-outline" size={18} color="#5E646D" />
            <Text style={styles.infoText}>Weekly payouts go out every Monday and usually reach your bank in 1–2 business days. Instant cash outs reach your debit card in minutes.</Text>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FBFCFE' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10 },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#001941', fontSize: 17, fontWeight: '800' },
  content: { paddingHorizontal: 16, paddingTop: 6 },
  empty: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 30, gap: 10 },
  emptyTitle: { color: '#001941', fontSize: 17, fontWeight: '700' },
  emptyText: { color: '#5E646D', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  group: { marginBottom: 18 },
  groupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, paddingHorizontal: 2 },
  groupTitle: { color: '#001941', fontSize: 15, fontWeight: '800' },
  groupTotal: { color: '#5E646D', fontSize: 13, fontWeight: '700' },
  card: { borderRadius: 16, borderWidth: 1, borderColor: '#EEF1F5', backgroundColor: '#FFFFFF', paddingHorizontal: 14, shadowColor: '#0B2545', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  icon: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#EAF2FC', alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, minWidth: 0 },
  title: { color: '#001941', fontSize: 13, fontWeight: '700' },
  meta: { color: '#5E646D', fontSize: 12, marginTop: 3 },
  aside: { alignItems: 'flex-end' },
  amount: { color: '#001941', fontSize: 13, fontWeight: '800' },
  status: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  info2: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: '#F2F5F9', borderRadius: 12, padding: 12, marginTop: 4 },
  infoText: { flex: 1, color: '#5E646D', fontSize: 12, lineHeight: 17 },
});
