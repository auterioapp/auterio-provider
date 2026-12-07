import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import ProblemIcon from '../components/ProblemIcon';
// PITWELL icons where drawn, Ionicons otherwise (components/AppIcon).
import AppIcon, { ICON } from '../components/AppIcon';
import useScrollToTop from '../hooks/useScrollToTop';
import SwipePager from '../components/SwipePager';
import { searchTimeLeft, splitRequests } from '../utils/requestTime';
import { getServiceMeta, formatMoney, getVehicleLabel, getRequestLocation, getRequestDistanceLabel, getServiceMode, getCityState } from '../utils/serviceUtils';

export default function RequestsScreen({ requests, acceptingId, filter, onFilterChange, onAccept, onDecline, onConfirm, onCounter, onScheduleAccept, onScheduleDecline, onOpen, allowScheduling, verificationStatus, refreshControl, scrollSignal, online = true, onGoOnline }) {
  const scrollRef = useScrollToTop(scrollSignal);
  // Requests for now (least time left first) and bookings waiting for an answer
  // (soonest first). Bookings only for shops (and "both"), or when there are some.
  const { now: nowRequests, bookings } = splitRequests(requests);
  const showBookings = allowScheduling || bookings.length > 0;
  // The time left on each request ticks on its own.
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    if (!nowRequests.length) return undefined;
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [nowRequests.length]);

  const renderList = (list, empty) => (
    <View style={styles.requestList}>
      {list.length ? list.map(order => (
        <RequestCard
          key={order.id}
          order={order}
          clock={clock}
          accepting={acceptingId === order.id}
          onAccept={onAccept}
          onDecline={onDecline}
          onConfirm={onConfirm}
          onCounter={onCounter}
          onScheduleAccept={onScheduleAccept}
          onScheduleDecline={onScheduleDecline}
          onOpen={onOpen}
          allowScheduling={allowScheduling}
          verificationStatus={verificationStatus}
        />
      )) : (
        <View style={styles.requestEmptyState}>
          <AppIcon name={empty.icon} size={28} color={ICON.muted} />
          <Text style={styles.requestEmptyText}>{empty.text}</Text>
        </View>
      )}
    </View>
  );
  // Offline: no new requests come in, so the list says that and how to change it.
  const nowList = !online && !nowRequests.length ? (
    <View style={styles.offlineState}>
      <View style={styles.offlineIcon}><AppIcon name="moon-outline" size={28} color="#EA580C" /></View>
      <Text style={styles.offlineTitle}>You're offline</Text>
      <Text style={styles.offlineText}>Go online to get new requests.</Text>
      {!!onGoOnline && (
        <TouchableOpacity style={styles.goOnlineBtn} activeOpacity={0.85} onPress={onGoOnline}>
          <AppIcon name="radio-outline" size={18} color="#FFFFFF" />
          <Text style={styles.goOnlineText}>Go online</Text>
        </TouchableOpacity>
      )}
    </View>
  ) : renderList(nowRequests, { icon: 'mail-open-outline', text: 'No new requests right now' });

  return (
    <ScrollView
      ref={scrollRef}
      style={[styles.container, styles.homeContainer]}
      contentContainerStyle={styles.requestsContent}
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
    >
      <View style={styles.requestsHeader}>
        <Text style={styles.requestsTitle}>Requests</Text>
      </View>

      {showBookings ? (
        <SwipePager
          tabs={[
            { key: 'now', label: `Now (${nowRequests.length})` },
            { key: 'bookings', label: `Bookings (${bookings.length})` },
          ]}
          activeKey={filter === 'bookings' ? 'bookings' : 'now'}
          onChange={onFilterChange}
          tabBarStyle={styles.requestTabs}
          tabStyle={styles.requestTab}
          tabTextStyle={styles.requestTabText}
          pagerStyle={styles.requestsSwipePager}
          pageStyle={styles.requestsSwipePage}
        >
          {nowList}
          {renderList(bookings, { icon: 'calendar-outline', text: 'No bookings waiting for an answer' })}
        </SwipePager>
      ) : nowList}
    </ScrollView>
  );
}

function fmtScheduledTime(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const h = d.getHours();
  const m = d.getMinutes();
  const p = h >= 12 ? 'PM' : 'AM';
  const displayH = h % 12 || 12;
  return `${months[d.getMonth()]} ${d.getDate()} · ${displayH}:${String(m).padStart(2,'0')} ${p}`;
}

const MODE_CONFIG = {
  mobile: { color: '#0053AD', bg: '#EAF2FC', icon: 'navigate-outline', label: 'Mobile', sub: 'On-site' },
  shop:   { color: '#008DDC', bg: '#EFF6FF', icon: 'business-outline',  label: 'Shop',   sub: 'Customer drops off'     },
};

function RequestCard({ order, clock, accepting, onAccept, onDecline, onConfirm, onCounter, onScheduleAccept, onScheduleDecline, onOpen, allowScheduling, verificationStatus }) {
  const serviceMeta = getServiceMeta(order);
  const icon = serviceMeta.icon;
  const title = serviceMeta.title;
  const vehicle = getVehicleLabel(order);
  const location = getCityState(getRequestLocation(order));
  const distance = getRequestDistanceLabel(order);
  const serviceMode = getServiceMode(order);
  const mode = MODE_CONFIG[serviceMode] || MODE_CONFIG.mobile;
  const isScheduledPending = order.status === 'scheduled_pending';
  const isScheduled = isScheduledPending || order.isScheduledRequest || order.status === 'scheduled';
  const timeLeft = isScheduled ? null : searchTimeLeft(order, clock);
  // Only a verified provider can accept (the server refuses the rest): under review,
  // without documents or not approved, Accept is locked and the card says why.
  const locked = !!verificationStatus && verificationStatus !== 'verified';

  return (
    <View style={styles.cardShadow}>
    <TouchableOpacity
      style={[styles.activeListCard, styles.neutralListCard, styles.requestCardWrap, isScheduled && styles.scheduledCardWrap]}
      onPress={() => onOpen && onOpen(order)}
      activeOpacity={0.86}
    >
      {/* Left mode stripe */}
      {!isScheduled && <View style={[styles.modeStripe, { backgroundColor: mode.color }]} />}

      {isScheduled && (
        <View style={styles.scheduledBanner}>
          <AppIcon name="calendar-outline" size={12} color="#008DDC" />
          <Text style={styles.scheduledBannerText}>Appointment Request</Text>
          <Text style={styles.scheduledBannerTime}>{fmtScheduledTime(order.scheduledAt)}</Text>
        </View>
      )}
      <View style={[styles.requestCardTop, !isScheduled && styles.requestCardTopStripe]}>
        <View style={[styles.activeListIcon, !isScheduled && { borderColor: mode.bg, backgroundColor: mode.bg }]}>
          <ProblemIcon order={order} fallback={icon} size={20} color={isScheduled ? '#008DDC' : mode.color} />
        </View>
        <View style={styles.activeListInfo}>
          <View style={styles.statusRow}>
            <Text style={[styles.neutralListStatus, isScheduled && { color: '#008DDC' }]}>
              {isScheduled ? 'APPOINTMENT' : 'NEW REQUEST'}
            </Text>
            {!isScheduled && (
              <View style={[styles.modeBadge, { backgroundColor: mode.bg }]}>
                <AppIcon name={mode.icon} size={11} color={mode.color} />
                <Text style={[styles.modeBadgeText, { color: mode.color }]} numberOfLines={1}>{mode.label} · {mode.sub}</Text>
              </View>
            )}
          </View>
          <Text style={styles.activeListTitle} numberOfLines={1}>{title}</Text>
          {!!vehicle && <Text style={styles.activeListVehicle} numberOfLines={1}>{vehicle}</Text>}
          <Text style={[styles.activeListAddress, serviceMode === 'shop' && { color: '#008DDC' }]} numberOfLines={1}>
            {location}{serviceMode !== 'shop' && distance ? ` · ${distance}` : ''}
          </Text>
        </View>
        <View style={styles.activeListAside}>
          <Text style={styles.neutralListPrice}>{formatMoney(order)}</Text>
          {isScheduled ? (
            <View style={styles.apptTimeBadge}>
              <Text style={styles.apptTimeBadgeText}>{order.scheduledSlotLabel || 'Scheduled'}</Text>
            </View>
          ) : (
            // How long the request stays open (as on Home); the last two minutes in orange.
            !!timeLeft?.text && (
              <View style={styles.activeListEtaRow}>
                <AppIcon name="time-outline" size={12} color={timeLeft.soon ? '#EA580C' : '#0053AD'} style={styles.activeListEtaIcon} />
                <Text style={[styles.neutralListEta, timeLeft.soon && styles.timeSoon]} numberOfLines={1}>{timeLeft.text}</Text>
              </View>
            )
          )}
        </View>
      </View>

      <View style={styles.cardBtnRow}>
        {isScheduledPending ? (
          <>
            <TouchableOpacity style={styles.cardBtnDecline} activeOpacity={0.82} onPress={(e) => { e.stopPropagation(); onScheduleDecline && onScheduleDecline(order); }}>
              <Text style={styles.cardBtnDeclineText}>Decline</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cardBtnSchedule} activeOpacity={0.82} onPress={(e) => { e.stopPropagation(); onCounter && onCounter(order); }}>
              <AppIcon name="swap-horizontal-outline" size={14} color="#008DDC" />
              <Text style={styles.cardBtnScheduleText}>Suggest Time</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cardBtnConfirm} activeOpacity={0.82} onPress={(e) => { e.stopPropagation(); onScheduleAccept && onScheduleAccept(order); }}>
              <AppIcon name="checkmark-circle-outline" size={14} color="#FFFFFF" />
              <Text style={styles.cardBtnConfirmText}>{accepting ? 'Confirming…' : 'Confirm'}</Text>
            </TouchableOpacity>
          </>
        ) : isScheduled ? (
          <>
            <TouchableOpacity style={styles.cardBtnDecline} activeOpacity={0.82} onPress={(e) => { e.stopPropagation(); onDecline && onDecline(order); }}>
              <Text style={styles.cardBtnDeclineText}>Decline</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cardBtnConfirm} activeOpacity={0.82} onPress={(e) => { e.stopPropagation(); onConfirm && onConfirm(order); }}>
              <AppIcon name="checkmark-circle-outline" size={14} color="#FFFFFF" />
              <Text style={styles.cardBtnConfirmText}>{accepting ? 'Confirming…' : 'Confirm'}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity style={styles.cardBtnDecline} activeOpacity={0.82} onPress={(e) => { e.stopPropagation(); onDecline && onDecline(order); }}>
              <Text style={styles.cardBtnDeclineText}>Decline</Text>
            </TouchableOpacity>
            {allowScheduling && (
              <TouchableOpacity style={styles.cardBtnSchedule} activeOpacity={0.82} onPress={(e) => { e.stopPropagation(); onOpen && onOpen(order); }}>
                <AppIcon name="calendar-outline" size={14} color="#008DDC" />
                <Text style={styles.cardBtnScheduleText}>Schedule</Text>
              </TouchableOpacity>
            )}
            {locked ? (
              <View style={styles.cardBtnLocked}>
                <AppIcon name="lock-closed" size={13} color={ICON.secondary} />
                <Text style={styles.cardBtnLockedText}>Accept</Text>
              </View>
            ) : (
              <TouchableOpacity style={styles.cardBtnAccept} activeOpacity={0.82} onPress={(e) => { e.stopPropagation(); onAccept && onAccept(order); }}>
                <Text style={styles.cardBtnAcceptText}>{accepting ? 'Accepting…' : 'Accept'}</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </View>
      {locked && (
        <View style={styles.verificationBanner}>
          <AppIcon name={verificationStatus === 'pending_review' ? 'time-outline' : 'shield-outline'} size={12} color="#D97706" />
          <Text style={styles.verificationBannerText}>
            {verificationStatus === 'pending_review'
              ? "Your account is under review. You can accept orders once it's approved."
              : 'Upload documents to accept orders'}
          </Text>
        </View>
      )}
    </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020C1A' },
  homeContainer: { backgroundColor: '#FBFCFE' },
  requestsContent: { paddingHorizontal: 15, paddingTop: 18, paddingBottom: 112, backgroundColor: '#FBFCFE' },
  requestsHeader: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  requestsTitle: { color: '#001941', fontSize: 30, lineHeight: 36, fontWeight: '800' },
  requestTabs: { height: 42, flexDirection: 'row', borderRadius: 21, backgroundColor: '#F5F6F7', borderWidth: 1, borderColor: '#ECEEF0', padding: 3, marginBottom: 12 },
  requestTab: { flex: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  requestTabText: { color: '#5E646D', fontSize: 14, fontWeight: '600' },
  requestsSwipePager: { minHeight: 520 },
  requestsSwipePage: { minHeight: 520 },
  requestList: { gap: 12 },
  offlineState: { minHeight: 300, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  offlineIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#FFF1E7', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  offlineTitle: { color: '#001941', fontSize: 18, fontWeight: '800' },
  offlineText: { color: '#5E646D', fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 4 },
  goOnlineBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#16A34A', borderRadius: 14, paddingHorizontal: 22, paddingVertical: 13, marginTop: 18 },
  goOnlineText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  requestEmptyState: { minHeight: 260, alignItems: 'center', justifyContent: 'center', gap: 8 },
  requestEmptyText: { color: '#7A8BA8', fontSize: 13, fontWeight: '700' },
  // White, as the cards on Home: rounded, with a soft shadow on the wrapper (the
  // card itself clips its corners, which on iOS would cut the shadow off).
  cardShadow: { borderRadius: 14, backgroundColor: '#FFFFFF', shadowColor: '#0B2545', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  activeListCard: { borderRadius: 14, borderWidth: 1, borderColor: '#EEF1F5', backgroundColor: '#FFFFFF', overflow: 'hidden', position: 'relative' },
  neutralListCard: {},
  requestCardWrap: { paddingTop: 10, paddingBottom: 0 },
  requestCardTop: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingBottom: 10 },
  cardBtnRow: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#ECEEF0' },
  cardBtnDecline: { flex: 1, paddingVertical: 13, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: '#ECEEF0' },
  cardBtnDeclineText: { color: '#EF4444', fontSize: 14, fontWeight: '700' },
  cardBtnSchedule: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 13, borderRightWidth: 1, borderRightColor: '#ECEEF0' },
  cardBtnScheduleText: { color: '#008DDC', fontSize: 14, fontWeight: '700' },
  cardBtnAccept: { flex: 1, paddingVertical: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#16A34A' },
  cardBtnAcceptText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  cardBtnLocked: { flex: 1, paddingVertical: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F6F9', flexDirection: 'row', gap: 5 },
  cardBtnLockedText: { color: '#9CA3AF', fontSize: 14, fontWeight: '700' },
  verificationBanner: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: 'rgba(217,119,6,0.06)', borderTopWidth: 1, borderTopColor: 'rgba(217,119,6,0.12)' },
  verificationBannerText: { flex: 1, color: '#D97706', fontSize: 12, fontWeight: '600' },
  cardBtnConfirm: { flex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 13, backgroundColor: '#008DDC' },
  cardBtnConfirmText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  scheduledCardWrap: { borderColor: '#BFDBFE', borderWidth: 1.5 },
  scheduledBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#EFF6FF', paddingHorizontal: 12, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#DBEAFE' },
  scheduledBannerText: { color: '#008DDC', fontSize: 12, fontWeight: '700', flex: 1 },
  scheduledBannerTime: { color: '#008DDC', fontSize: 12, fontWeight: '600' },
  apptTimeBadge: { backgroundColor: '#EFF6FF', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginTop: 4 },
  apptTimeBadgeText: { color: '#008DDC', fontSize: 12, fontWeight: '700' },
  modeStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  requestCardTopStripe: { paddingLeft: 13 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 1, flexShrink: 1 },
  modeBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2, flexShrink: 1, minWidth: 0 },
  modeBadgeText: { fontSize: 11, fontWeight: '700' },
  activeListIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6E8EB', alignItems: 'center', justifyContent: 'center' },
  activeListInfo: { flex: 1, minWidth: 0 },
  activeListTitle: { color: '#001941', fontSize: 17, lineHeight: 21, fontWeight: '800' },
  activeListVehicle: { color: '#5E646D', fontSize: 13, lineHeight: 17, fontWeight: '600', marginTop: 1 },
  activeListAddress: { color: '#5E646D', fontSize: 13, lineHeight: 17, fontWeight: '500', marginTop: 1 },
  activeListAside: { width: 98, maxWidth: 98, alignItems: 'flex-end', flexShrink: 0, overflow: 'hidden' },
  activeListEtaRow: { maxWidth: 98, alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 3, marginBottom: 4, overflow: 'hidden' },
  activeListEtaIcon: { flexShrink: 0 },
  neutralListStatus: { color: '#0053AD', fontSize: 11, lineHeight: 14, fontWeight: '800' },
  neutralListPrice: { color: '#0053AD', fontSize: 20, lineHeight: 24, fontWeight: '800', marginBottom: 6, maxWidth: 98, textAlign: 'right' },
  timeSoon: { color: '#EA580C' },
  neutralListEta: { color: '#0053AD', fontSize: 12, lineHeight: 15, fontWeight: '700', textAlign: 'right', flexShrink: 1, minWidth: 0, maxWidth: 82 },
});
