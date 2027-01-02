import { Fragment, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
// PITWELL icons where drawn, Ionicons otherwise (components/AppIcon).
import AppIcon, { ICON } from '../components/AppIcon';
import useScrollToTop from '../hooks/useScrollToTop';
import PayoutHistoryScreen from './PayoutHistoryScreen';
import PayoutBalanceCard from '../components/PayoutBalanceCard';
import EarningsChart from '../components/EarningsChart';
import RevenueBreakdownScreen from './RevenueBreakdownScreen';
import { finishedAt, formatCurrency, getProviderEarnings, isPaidCancellation } from '../utils/estimateUtils';
import { getServiceMeta } from '../utils/serviceUtils';
import { useProvider } from '../ProviderContext';
import { tourRef } from '../components/ProviderTour';
import ProblemIcon from '../components/ProblemIcon';
import { shortWhen } from '../utils/requestTime';

// The three figures under the chart share a row, a third each: a sum shows its
// size, not its cents, so all three stay one size and never cut off. Under
// $1,000 with cents ($845.50), then whole dollars ($12,346), from $100,000 short
// ($123.5K, $1.3M). The exact sums are in the total above the chart and the transactions.
export function compactMoney(value) {
  const n = Number(value) || 0;
  if (Math.abs(n) >= 1000000) return `$${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  if (Math.abs(n) >= 100000) return `$${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  if (Math.abs(n) >= 1000) return `$${Math.round(n).toLocaleString('en-US')}`;
  return formatCurrency(n);
}

const EARN_PERIODS = ['Today', 'This week', 'This month'];

const CHART_DATA = {
  Today: {
    values: [0, 85, 0, 140, 0, 220, 0],
    labels: ['9AM', '10AM', '11AM', '12PM', '1PM', '2PM', '3PM'],
    chartMax: 250,
    axisLabels: ['$250', '$125', '$60', '$0'],
    activeLabel: '2PM',
    total: '$445.00',
    trend: '+3 jobs vs yesterday',
    trendUp: true,
    kpis: [
      { label: 'Completed jobs', value: '3',    icon: 'briefcase-outline', color: '#0053AD', bg: 'rgba(0,83,173,0.10)' },
      { label: 'Avg ticket',     value: '$148', icon: 'ticket-outline',    color: '#008DDC', bg: 'rgba(0,141,220,0.10)' },
      { label: 'Online hours',   value: '6h',   icon: 'time-outline',      color: '#16A34A', bg: 'rgba(22,163,74,0.10)' },
    ],
  },
  'This week': {
    values: [620, 1180, 760, 1120, 960, 1320, 1500],
    labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    chartMax: 1500,
    axisLabels: ['$1.5K', '$1K', '$500', '$0'],
    activeLabel: 'Sun',
    total: '$4,285.00',
    trend: '18% vs last week',
    trendUp: true,
    kpis: [
      { label: 'Completed jobs', value: '42',   icon: 'briefcase-outline', color: '#0053AD', bg: 'rgba(0,83,173,0.10)' },
      { label: 'Avg ticket',     value: '$102', icon: 'ticket-outline',    color: '#008DDC', bg: 'rgba(0,141,220,0.10)' },
      { label: 'Online hours',   value: '34h',  icon: 'time-outline',      color: '#16A34A', bg: 'rgba(22,163,74,0.10)' },
    ],
  },
  'This month': {
    values: [2100, 1800, 2400, 1950, 2800, 3100, 3020],
    labels: ['Jun 1', '5', '9', '13', '17', '21', '25'],
    chartMax: 3200,
    axisLabels: ['$3.2K', '$2.1K', '$1.1K', '$0'],
    activeLabel: '21',
    total: '$17,170.00',
    trend: '12% vs last month',
    trendUp: true,
    kpis: [
      { label: 'Completed jobs', value: '168',  icon: 'briefcase-outline', color: '#0053AD', bg: 'rgba(0,83,173,0.10)' },
      { label: 'Avg ticket',     value: '$102', icon: 'ticket-outline',    color: '#008DDC', bg: 'rgba(0,141,220,0.10)' },
      { label: 'Online hours',   value: '136h', icon: 'time-outline',      color: '#16A34A', bg: 'rgba(22,163,74,0.10)' },
    ],
  },
};

// What the provider earned (after the platform fee, a paid cancellation's fee
// included), by period, for the chart: Today in 3-hour blocks from 6 AM, This
// Week by day from Monday, This Month in 5-day parts. activeIndex: "now".
// When a period starts (Monday for the week, as payouts and the chart).
function periodStart(name, now = new Date()) {
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  if (name === 'This week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (name === 'This month') start.setDate(1);
  return start;
}

// Pure: the payouts sent in a period (not failed or cancelled), in dollars.
function paidOutIn(payouts, name, now = new Date()) {
  const start = periodStart(name, now);
  return (payouts || [])
    .filter(p => !['failed', 'canceled'].includes(p.status) && new Date(p.createdAt) >= start)
    .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
}

function buildRealData(completedOrders, commissionRate, now = new Date()) {
  const earnedOf = (o) => getProviderEarnings(o, null, o.additionalApprovals, null, commissionRate).netEarnings;
  const startOfToday = new Date(now); startOfToday.setHours(0, 0, 0, 0);
  const startOfWeek = new Date(startOfToday); startOfWeek.setDate(startOfToday.getDate() - ((startOfToday.getDay() + 6) % 7)); // Monday
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthName = now.toLocaleDateString('en-US', { month: 'short' });

  const periods = {
    Today: { start: startOfToday, labels: ['6A', '9A', '12P', '3P', '6P', '9P'], index: (d) => Math.max(0, Math.min(5, Math.floor((d.getHours() - 6) / 3))) },
    'This week': { start: startOfWeek, labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], index: (d) => (d.getDay() + 6) % 7 },
    'This month': {
      start: startOfMonth,
      labels: Array.from({ length: Math.ceil(daysInMonth / 5) > 6 ? 6 : Math.ceil(daysInMonth / 5) }, (_, i) => (i === 0 ? `${monthName} 1` : String(i * 5 + 1))),
      index: (d) => Math.min(5, Math.floor((d.getDate() - 1) / 5)),
    },
  };

  const fmt = (n) => (n >= 1000 ? `$${(n / 1000).toFixed(1)}K` : `$${n.toFixed(0)}`);
  const makeKpis = (orders, total) => [
    { label: 'Completed jobs', value: String(orders.length), raw: orders.length, icon: 'briefcase-outline', color: '#0053AD', bg: 'rgba(0,83,173,0.10)' },
    { label: 'Avg ticket', value: orders.length ? formatCurrency(total / orders.length) : '$0.00', raw: orders.length ? total / orders.length : 0, icon: 'ticket-outline', color: '#008DDC', bg: 'rgba(0,141,220,0.10)' },
    { label: 'Total earned', value: fmt(total), icon: 'cash-outline', color: '#16A34A', bg: 'rgba(22,163,74,0.10)' },
  ];

  const result = {};
  for (const [name, period] of Object.entries(periods)) {
    const values = period.labels.map(() => 0);
    const orders = completedOrders.filter(o => {
      const at = new Date(finishedAt(o));
      return at >= period.start && at <= now;
    });
    for (const o of orders) {
      const slot = period.index(new Date(finishedAt(o)));
      if (slot >= 0 && slot < values.length) values[slot] += earnedOf(o);
    }
    const rounded = values.map(v => Math.round(v * 100) / 100);
    const total = rounded.reduce((acc, v) => acc + v, 0);
    result[name] = {
      values: rounded,
      labels: period.labels,
      activeIndex: period.index(now),
      total: formatCurrency(total),
      trend: `${orders.length} job${orders.length === 1 ? '' : 's'}`,
      trendUp: orders.length > 0,
      kpis: makeKpis(orders, total),
    };
  }
  return result;
}

// tourExample: the app tour shows the demo figures, marked Example (components/ProviderTour).
const tourStyles = StyleSheet.create({
  badge: { position: 'absolute', top: -9, left: 14, zIndex: 2, backgroundColor: '#001941', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
});

export default function EarningsScreen({ refreshControl, scrollSignal, tourExample = false, isDemo: isDemoAccount = true, completedOrders = [], onOpenJob, onViewAllJobs }) {
  const { provider } = useProvider();
  const scrollRef = useScrollToTop(scrollSignal);
  const [revenueOpen, setRevenueOpen] = useState(false);
  const [period, setPeriod] = useState('This week');
  // Stripe's balance and payouts (from the balance card above): what was paid out in the period.
  const [payoutInfo, setPayoutInfo] = useState(null);
  const [payoutHistoryOpen, setPayoutHistoryOpen] = useState(false);
  const [showPeriodDrop, setShowPeriodDrop] = useState(false);

  const isDemo = isDemoAccount || tourExample;
  const activeData = isDemo ? CHART_DATA : buildRealData(completedOrders, provider?.commissionRate);
  const chartData = activeData[period] || activeData['This week'];
  // The third figure: what went out to the bank or card in the period (Stripe
  // payouts on their way or arrived), instead of repeating the total above.
  // As the design: blue icons on light blue squares.
  const BLUE = '#0053AD';
  const figures = isDemo ? chartData.kpis : [
    { label: 'Jobs', value: (Number(chartData.kpis[0].raw) || 0).toLocaleString('en-US'), icon: 'tab-jobs-outline', color: BLUE },
    { label: 'Avg. per job', value: compactMoney(chartData.kpis[1].raw), icon: 'tab-earnings-outline', color: BLUE },
    { label: 'Paid out', value: compactMoney(paidOutIn(payoutInfo?.payouts, period)), icon: 'profile-payout', color: BLUE },
  ];


  const transactions = isDemo ? [
    { title: 'Jump Start', vehicle: 'Toyota Camry', when: '10:30 AM', amount: '+$85.00' },
    { title: 'Tire Change', vehicle: 'Honda Accord', when: '12:15 PM', amount: '+$140.00' },
    { title: 'Diagnostics', vehicle: 'BMW X5', when: '2:00 PM', amount: '+$220.00' },
    { title: 'Towing', vehicle: 'Ford F-150', when: 'Dec 31', amount: '+$310.00' },
  ] : [...completedOrders]
    .sort((x, y) => new Date(finishedAt(y) || 0) - new Date(finishedAt(x) || 0))
    .slice(0, 5)
    .map(o => {
      const vehicle = [o.vehicle?.year, o.vehicle?.make, o.vehicle?.model].filter(Boolean).join(' ');
      return {
        order: o,
        title: getServiceMeta(o).title,
        vehicle,
        when: shortWhen(finishedAt(o)),
        amount: `+${formatCurrency(getProviderEarnings(o, null, o.additionalApprovals, null, provider?.commissionRate).netEarnings)}`,
        cancelled: isPaidCancellation(o),
      };
    });

  // Stripe's payouts (from the balance card): the latest three, what kind, when
  // they arrive or arrived, and how they stand.
  const PAYOUT_STATUS = {
    paid: { text: 'Paid', color: '#16A34A' },
    in_transit: { text: 'In transit', color: '#0053AD' },
    pending: { text: 'Pending', color: '#5E646D' },
    failed: { text: 'Failed', color: '#DC2626' },
    canceled: { text: 'Cancelled', color: '#5E646D' },
  };
  const realPayouts = (payoutInfo?.payouts || []).slice(0, 3).map(p => {
    const arrives = new Date(p.arrivalDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const status = PAYOUT_STATUS[p.status] || PAYOUT_STATUS.pending;
    return {
      id: p.id,
      instant: p.method === 'instant',
      date: p.method === 'instant' ? 'Instant cash out' : 'Weekly payout',
      meta: `${p.status === 'paid' ? 'Arrived' : 'Arrives'} ${arrives}`,
      amount: formatCurrency(p.amount),
      status,
    };
  });

  const payouts = [
    { date: 'Jun 18, 2024', meta: 'Bank deposit', amount: '$1,750.00' },
    { date: 'Jun 11, 2024', meta: 'Bank deposit', amount: '$2,040.00' },
    { date: 'Jun 4, 2024', meta: 'Bank deposit', amount: '$1,890.00' },
  ];

  return (
    <View style={styles.container}>
    <ScrollView ref={scrollRef} style={styles.flex1} contentContainerStyle={styles.earningsContent} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
      <View style={styles.earningsHeader}>
        <Text style={styles.earningsTitle}>Earnings</Text>
      </View>

      {/* Available and pending, the next weekly payout, and Cash out (components/PayoutBalanceCard). */}
      {!isDemo && <PayoutBalanceCard refreshSignal={scrollSignal} onInfo={setPayoutInfo} />}

      <View style={styles.earningsChartWrapper} ref={tourRef('earnings-examples')} collapsable={false} pointerEvents={tourExample ? 'none' : 'auto'}>
        {tourExample && <View style={tourStyles.badge}><Text style={tourStyles.badgeText}>Example</Text></View>}
        <View style={styles.earningsChartCard}>
          <View style={styles.earningsChartTop}>
            {/* As the design: the block's name, then what was earned in the period
                (chosen on the right). They open Revenue Breakdown; the bars below
                choose a day. */}
            <TouchableOpacity activeOpacity={0.7} onPress={() => setRevenueOpen(true)} accessibilityRole="button" accessibilityLabel="See breakdown">
              <Text style={styles.earningsOverviewTitle}>Earnings overview</Text>
              <Text style={styles.earningsChartValue}>{chartData.total}</Text>
              <View style={styles.earningsTrendRow}>
                <Text style={styles.earningsBreakdownLink}>See breakdown</Text>
                <AppIcon name="chevron-forward" size={13} color="#0053AD" />
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.earningsPeriodBtn}
              activeOpacity={0.84}
              onPress={() => setShowPeriodDrop(v => !v)}
            >
              <Text style={styles.earningsPeriodText}>{period}</Text>
              <AppIcon name={showPeriodDrop ? 'chevron-up' : 'chevron-down'} size={13} color="#001941" />
            </TouchableOpacity>
          </View>
          {/* The bars by day (hour blocks, parts of the month), as in the design. */}
          <EarningsChart values={chartData.values} labels={chartData.labels} activeIndex={chartData.activeIndex ?? -1} />
          {/* The period's figures, inside the card under the chart (as the design). */}
          <View style={[styles.earningsKpiCard, styles.earningsKpiInCard]}>
            {/* No box of their own: across the chart card's width, the first at its
                left edge, the last at its right, thin lines between them. */}
            {figures.map((item, index) => (
              <Fragment key={item.label}>
              <View style={[styles.earningsKpiItem, index === 0 && styles.earningsKpiFirst, index === figures.length - 1 && styles.earningsKpiLast]}>
                {/* As the figures on Home: the line icon on its own, no square. */}
                <View style={styles.earningsKpiIcon}>
                  <AppIcon name={item.icon} size={26} color={item.color} />
                </View>
                <View style={styles.earningsKpiText}>
                  <Text style={styles.earningsKpiValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{item.value}</Text>
                  <Text style={styles.earningsKpiLabel} numberOfLines={2}>{item.label}</Text>
                </View>
              </View>
              </Fragment>
            ))}
          </View>
        </View>

        {showPeriodDrop && (
          <View style={styles.chartPeriodDropdown}>
            {EARN_PERIODS.map(p => (
              <TouchableOpacity
                key={p}
                style={[styles.chartPeriodOption, p === period && styles.chartPeriodOptionActive]}
                activeOpacity={0.8}
                onPress={() => { setPeriod(p); setShowPeriodDrop(false); }}
              >
                <Text style={[styles.chartPeriodOptionText, p === period && styles.chartPeriodOptionTextActive]}>{p}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>



      {/* (Total earned and Withdraw gave way to the balance card above.) */}

<EarningsListSection title="Recent transactions" onViewAll={isDemo ? undefined : onViewAllJobs}>
        {transactions.length > 0
          ? transactions.map((item, i) => (
            <EarningsTransaction
              key={item.order?.id || item.order?._id || item.title + item.when}
              {...item}
              first={i === 0}
              // A cancelled job has nothing to open (as in Jobs).
              onPress={!isDemo && !item.cancelled && onOpenJob ? () => onOpenJob(item.order) : undefined}
            />
          ))
          : <View style={styles.emptyTransactions}><AppIcon name="receipt-outline" size={22} color={ICON.muted} /><Text style={styles.emptyTransactionsText}>No completed jobs yet</Text></View>
        }
      </EarningsListSection>

      <EarningsListSection title="Payout history" onViewAll={!isDemo && realPayouts.length ? () => setPayoutHistoryOpen(true) : undefined}>
        {isDemo
          ? payouts.map((item, i) => <PayoutRow key={item.date} {...item} first={i === 0} />)
          : realPayouts.length
            ? realPayouts.map((item, i) => <PayoutRow key={item.id} {...item} first={i === 0} />)
            : <View style={styles.emptyTransactions}><AppIcon name="wallet-outline" size={22} color={ICON.muted} /><Text style={styles.emptyTransactionsText}>No payouts yet</Text></View>
        }
      </EarningsListSection>

    </ScrollView>
      <PayoutHistoryScreen visible={payoutHistoryOpen} onClose={() => setPayoutHistoryOpen(false)} payouts={payoutInfo?.payouts || []} />
      <RevenueBreakdownScreen visible={revenueOpen} onClose={() => setRevenueOpen(false)} isDemo={isDemo} completedOrders={completedOrders} />
    </View>
  );
}


// A list as in the design: its name and View all above, the rows in a white card.
function EarningsListSection({ title, onViewAll, children }) {
  return (
    <View style={styles.earningsListBlock}>
      <View style={styles.earningsListHeader}>
        <Text style={styles.earningsListTitle}>{title}</Text>
        {!!onViewAll && (
          <TouchableOpacity activeOpacity={0.7} onPress={onViewAll} style={styles.earningsViewAllRow}>
            <Text style={styles.earningsViewAll}>View all</Text>
            <AppIcon name="chevron-forward" size={14} color="#0053AD" />
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.earningsListCard}>{children}</View>
    </View>
  );
}

// A job in Recent transactions, as Recent activity on Home: its problem icon,
// the service over the vehicle (a paid cancellation says so), what the provider
// earned over when. Opens the job.
function EarningsTransaction({ order, title, vehicle, when, amount, cancelled, first, onPress }) {
  const Row = onPress ? TouchableOpacity : View;
  const sub = [vehicle, cancelled && 'Cancelled, call fee'].filter(Boolean).join(' · ');
  return (
    <>
      {!first && <View style={styles.txDivider} />}
      <Row style={styles.txRow} activeOpacity={0.84} onPress={onPress}>
        <View style={styles.txIcon}>
          <ProblemIcon order={order} fallback="construct-outline" size={20} color="#0053AD" />
        </View>
        <View style={styles.earningsTransactionInfo}>
          <Text style={styles.txTitle} numberOfLines={1}>{title}</Text>
          {!!sub && <Text style={styles.txSub} numberOfLines={1}>{sub}</Text>}
        </View>
        <View style={styles.txRight}>
          <Text style={styles.txAmount}>{amount}</Text>
          {!!when && <Text style={styles.txWhen}>{when}</Text>}
        </View>
        {!!onPress && <AppIcon name="chevron-forward" size={16} color={ICON.chevron} />}
      </Row>
    </>
  );
}

// A payout, as a transaction row: weekly or instant, when it arrives, the amount
// and where it stands (Paid, In transit, Failed).
function PayoutRow({ date, meta, amount, status, instant, first }) {
  return (
    <View style={[styles.earningsTransactionRow, !first && styles.earningsTransactionBorder]}>
      <View style={styles.earningsTransactionIcon}>
        <AppIcon name={instant ? 'flash-outline' : 'wallet-outline'} size={17} color={ICON.primary} />
      </View>
      <View style={styles.earningsTransactionInfo}>
        <Text style={styles.earningsTransactionTitle} numberOfLines={1}>{date}</Text>
        <Text style={styles.earningsTransactionMeta} numberOfLines={1}>{meta}</Text>
      </View>
      <View style={styles.payoutAside}>
        <Text style={[styles.earningsTransactionAmount, styles.payoutAmount]}>{amount}</Text>
        {!!status && <Text style={[styles.payoutStatus, { color: status.color }]}>{status.text}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FBFCFE' },
  flex1: { flex: 1 },
  earningsContent: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 112, backgroundColor: '#FBFCFE' },
  emptyTransactions: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 16, paddingHorizontal: 4 },
  emptyTransactionsText: { color: '#5E646D', fontSize: 13, fontWeight: '500' },
  earningsHeader: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 },
  earningsTitle: { color: '#001941', fontSize: 30, lineHeight: 36, fontWeight: '800' },
  earningsChartWrapper: { position: 'relative', zIndex: 20, marginBottom: 8 },
  earningsChartCard: { borderRadius: 16, borderWidth: 1, borderColor: '#EEF1F5', backgroundColor: '#FFFFFF', padding: 14, shadowColor: '#0B2545', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  chartPeriodDropdown: { position: 'absolute', top: 48, right: 10, backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#ECEEF0', overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 8, minWidth: 130, zIndex: 30 },
  chartPeriodOption: { paddingHorizontal: 16, paddingVertical: 12 },
  chartPeriodOptionActive: { backgroundColor: '#EAF2FC' },
  chartPeriodOptionText: { color: '#374151', fontSize: 14, fontWeight: '500' },
  chartPeriodOptionTextActive: { color: '#0053AD', fontWeight: '700' },
  earningsChartTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 3 },
  earningsChartLabel: { color: '#5E646D', fontSize: 12, lineHeight: 15, fontWeight: '700' },
  earningsOverviewTitle: { color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '600' },
  earningsChartValue: { color: '#001941', fontSize: 19, lineHeight: 24, fontWeight: '600', marginTop: 3 },
  earningsTrendRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  earningsTrendText: { color: '#16A34A', fontSize: 11, lineHeight: 14, fontWeight: '700' },
  earningsBreakdownLink: { color: '#0053AD', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  earningsPeriodBtn: { height: 28, borderRadius: 14, borderWidth: 1, borderColor: '#E1E4E8', backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9 },
  earningsPeriodText: { color: '#001941', fontSize: 11, lineHeight: 14, fontWeight: '700' },
  earningsChartArea: { height: 82, justifyContent: 'space-between', marginTop: 1, paddingLeft: 1 },
  earningsChartGridRow: { height: 16, flexDirection: 'row', alignItems: 'center', gap: 7 },
  earningsChartAxis: { width: 31, color: '#5E646D', fontSize: 9, lineHeight: 12, fontWeight: '600' },
  earningsChartGridLine: { flex: 1, height: 1, backgroundColor: '#ECEEF0' },
  earningsBarsLayer: { position: 'absolute', left: 42, right: 0, bottom: 7, height: 61, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 7 },
  earningsBarColumn: { width: 20, alignItems: 'center', justifyContent: 'flex-end' },
  earningsBarFill: { width: 5, borderRadius: 4, backgroundColor: '#0053AD' },
  earningsDaysRow: { marginLeft: 42, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 1, marginTop: 3 },
  earningsDayText: { color: '#5E646D', fontSize: 9, lineHeight: 12, fontWeight: '700' },
  earningsDayActive: { color: '#0053AD' },
  earningsKpiCard: { minHeight: 50, borderRadius: 8, borderWidth: 1, borderColor: '#ECEEF0', backgroundColor: '#F2F5F9', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, marginBottom: 8 },
  earningsKpiInCard: { marginTop: 16, marginBottom: 0, marginHorizontal: 0, paddingHorizontal: 0, paddingVertical: 0, borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent', shadowOpacity: 0, elevation: 0 },
  earningsKpiFirst: { justifyContent: 'flex-start', paddingLeft: 0 },
  earningsKpiLast: { justifyContent: 'flex-end', paddingRight: 0 },
  earningsKpiItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 4 },
  earningsKpiIcon: { width: 28, height: 34, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  earningsKpiText: { flexShrink: 1, minWidth: 0 },
  earningsKpiValue: { color: '#001941', fontSize: 16, lineHeight: 20, fontWeight: '800' },
  earningsKpiLabel: { color: '#5E646D', fontSize: 11, lineHeight: 14, fontWeight: '500', marginTop: 1 },
  breakdownBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 10, borderWidth: 1, borderColor: '#ECEEF0', paddingHorizontal: 14, paddingVertical: 12, marginBottom: 10 },
  breakdownBtnText: { color: '#001941', fontSize: 14, fontWeight: '700' },
  nextPayoutRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  nextPayoutText: { color: '#5E646D', fontSize: 10, lineHeight: 13, fontWeight: '600' },
  earningsListBlock: { marginTop: 12, marginBottom: 16 },
  earningsListCard: { borderRadius: 16, borderWidth: 1, borderColor: '#EEF1F5', backgroundColor: '#FFFFFF', paddingHorizontal: 14, shadowColor: '#0B2545', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  earningsListHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10, paddingHorizontal: 2 },
  earningsListTitle: { color: '#001941', fontSize: 16, lineHeight: 21, fontWeight: '700' },
  earningsViewAllRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  payoutAside: { alignItems: 'flex-end', flexShrink: 0 },
  payoutAmount: { color: '#001941' },
  payoutStatus: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  earningsTransactionBorder: { borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  earningsViewAll: { color: '#0053AD', fontSize: 13, lineHeight: 17, fontWeight: '600' },
  earningsTransactionRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  earningsTransactionIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#EAF2FC', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  earningsTransactionInfo: { flex: 1, minWidth: 0 },
  // Recent transactions, as Recent activity on Home.
  txRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  txDivider: { height: StyleSheet.hairlineWidth, backgroundColor: '#E1E4E8', marginLeft: 52 },
  txIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#F3F6FA', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  txTitle: { color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '600' },
  txSub: { color: '#5E646D', fontSize: 12, lineHeight: 16, marginTop: 2 },
  txRight: { alignItems: 'flex-end', marginLeft: 8 },
  txAmount: { color: '#16A34A', fontSize: 14, lineHeight: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  txWhen: { color: '#8A94A3', fontSize: 12, lineHeight: 16, marginTop: 2 },
  earningsTransactionTitle: { color: '#001941', fontSize: 13, lineHeight: 17, fontWeight: '700' },
  earningsTransactionMeta: { color: '#5E646D', fontSize: 12, lineHeight: 16, fontWeight: '500', marginTop: 3 },
  earningsTransactionAmount: { color: '#16A34A', fontSize: 13, lineHeight: 17, fontWeight: '800', flexShrink: 0 },
});
