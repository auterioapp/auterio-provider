import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import ProblemIcon from '../components/ProblemIcon';
// PITWELL icons where drawn, Ionicons otherwise (components/AppIcon).
import AppIcon, { ICON } from '../components/AppIcon';
import useScrollToTop from '../hooks/useScrollToTop';
import SwipePager from '../components/SwipePager';
import { searchTimeLeft, splitRequests } from '../utils/requestTime';
import { tourRef } from '../components/ProviderTour';
import { tourExampleRequests } from '../utils/tourExamples';
import { getServiceMeta, formatMoney, getVehicleLabel, getRequestLocation, getRequestDistanceLabel, getServiceMode, getCityState } from '../utils/serviceUtils';

export default function RequestsScreen({ tourExample = false, requests, offers = [], onOpenOffer, acceptingId, filter, onFilterChange, onAccept, onDecline, onConfirm, onCounter, onScheduleAccept, onScheduleDecline, onSchedule, onOpen, allowScheduling, verificationStatus, refreshControl, scrollSignal, online = true, onGoOnline }) {
  const scrollRef = useScrollToTop(scrollSignal);
  // Requests for now (least time left first) and bookings waiting for an answer
  // (soonest first). Bookings only for shops (and "both"), or when there are some.
  const { now: nowRequests, bookings } = splitRequests(requests);
  const showBookings = allowScheduling || bookings.length > 0;
  // The time left on each request ticks on its own; every second while a price
  // waits for the customer (their countdown is in seconds).
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    if (!nowRequests.length && !offers.length) return undefined;
    const timer = setInterval(() => setClock(Date.now()), offers.length ? 1000 : 30_000);
    return () => clearInterval(timer);
  }, [nowRequests.length, offers.length]);
  // Prices sent and waiting for the customer first, then the requests.
  const nowItems = [...offers.map(job => ({ ...job, isOffer: true })), ...nowRequests];

  const renderList = (list, empty) => (
    <View style={styles.requestList}>
      {list.length ? list.map(order => (
        <RequestCard
          key={order.id}
          order={order}
          offer={!!order.isOffer}
          onOpenOffer={onOpenOffer}
          clock={clock}
          accepting={acceptingId === order.id}
          onAccept={onAccept}
          onDecline={onDecline}
          onConfirm={onConfirm}
          onCounter={onCounter}
          onScheduleAccept={onScheduleAccept}
          onSchedule={onSchedule}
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
  const nowList = !online && !nowItems.length ? (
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
  ) : renderList(nowItems, { icon: 'mail-open-outline', text: 'No new requests right now' });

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

      {/* The tour's examples (components/ProviderTour): drawn here only, not tappable. */}
      {tourExample && (
        <View ref={tourRef('requests-examples')} collapsable={false} pointerEvents="none" style={styles.requestList}>
          {tourExampleRequests(clock).map(order => (
            <View key={order.id}>
              <RequestCard order={order} clock={clock} accepting={false} onAccept={() => {}} onDecline={() => {}} onConfirm={() => {}} onCounter={() => {}}
                onScheduleAccept={() => {}} onSchedule={() => {}} onScheduleDecline={() => {}} onOpen={() => {}} allowScheduling verificationStatus="verified" />
              <View style={tourStyles.badge}><Text style={tourStyles.badgeText}>Example</Text></View>
            </View>
          ))}
        </View>
      )}

      {tourExample ? null : showBookings ? (
        <SwipePager
          tabs={[
            { key: 'now', label: 'Now', count: nowItems.length },
            { key: 'bookings', label: 'Bookings', count: bookings.length },
          ]}
          activeKey={filter === 'bookings' ? 'bookings' : 'now'}
          onChange={onFilterChange}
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

const tourStyles = StyleSheet.create({
  badge: { position: 'absolute', top: -9, left: 14, zIndex: 2, backgroundColor: '#001941', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
});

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
  mobile: { color: '#0053AD', bg: '#EAF2FC', icon: 'navigate-outline', label: 'Mobile Service', sub: 'On-site' },
  shop:   { color: '#008DDC', bg: '#EFF6FF', icon: 'business-outline',  label: 'In-Shop', sub: 'Customer drops off'     },
};

function RequestCard({ order, offer = false, onOpenOffer, clock, accepting, onAccept, onDecline, onConfirm, onCounter, onScheduleAccept, onScheduleDecline, onSchedule, onOpen, allowScheduling, verificationStatus }) {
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
  const timeLeft = isScheduled || offer ? null : searchTimeLeft(order, clock);
  // A price sent, waiting for the customer: their time left (2 minutes from the
  // offer, backend services/priceOffer), and the price offered.
  const offerAt = offer ? new Date(order.tracking?.priceOfferAt || order.acceptedAt || 0).getTime() : NaN;
  const offerSeconds = offer && !order.tracking?.priceOfferNoTimeout && offerAt > 0
    ? Math.max(0, Math.ceil((offerAt + 2 * 60_000 - clock) / 1000)) : null;
  const offered = order.payment?.providerPrice || {};
  const money = (n) => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const offerPrice = offered.work != null ? money(offered.work)
    : offered.workMin != null ? `${money(offered.workMin)}–${money(offered.workMax).slice(1)}` : null;
  // Only a verified provider can accept (the server refuses the rest): under review,
  // without documents or not approved, Accept is locked and the card says why.
  const locked = !!verificationStatus && verificationStatus !== 'verified';

  return (
    <View style={styles.cardShadow}>
    <TouchableOpacity
      style={styles.activeListCard}
      onPress={() => (offer ? onOpenOffer?.(order) : onOpen?.(order))}
      activeOpacity={0.86}
    >
      {/* As the Jobs card: the visit type and the time left (or the appointment) as
          pills; the problem's icon, its name, the vehicle and where; the price. No
          order number: a request gets one once it's accepted. */}
      <View style={styles.reqTop}>
        <View style={styles.reqContent}>
        <View style={styles.reqBadgeRow}>
          <View style={[styles.reqPill, { backgroundColor: mode.color + '18', borderColor: mode.color + '44' }]}>
            <Text style={[styles.reqPillText, { color: mode.color }]} numberOfLines={1}>{mode.label}</Text>
          </View>
          {offer ? (
            <View style={[styles.reqPill, styles.reqPillShrink, { backgroundColor: '#D9770618', borderColor: '#D9770644' }]}>
              <AppIcon name="time-outline" size={11} color={offerSeconds === 0 ? '#DC2626' : '#D97706'} />
              <Text style={[styles.reqPillText, { color: offerSeconds === 0 ? '#DC2626' : '#D97706' }]} numberOfLines={1}>
                {offerSeconds == null ? 'Waiting for customer'
                  : offerSeconds > 0 ? `Waiting for customer · ${Math.floor(offerSeconds / 60)}:${String(offerSeconds % 60).padStart(2, '0')}`
                  : 'Time ran out'}
              </Text>
            </View>
          ) : isScheduled ? (
            <View style={[styles.reqPill, styles.reqPillShrink, { backgroundColor: '#008DDC18', borderColor: '#008DDC44' }]}>
              <Text style={[styles.reqPillText, { color: '#008DDC' }]} numberOfLines={1}>
                {['Appointment', fmtScheduledTime(order.scheduledAt) || order.scheduledSlotLabel].filter(Boolean).join(' · ')}
              </Text>
            </View>
          ) : !!timeLeft?.text && (
            // How long the request stays open (as on Home); the last two minutes in orange.
            <View style={[styles.reqPill, styles.reqPillShrink, { backgroundColor: (timeLeft.soon ? '#EA580C' : '#5E646D') + '18', borderColor: (timeLeft.soon ? '#EA580C' : '#5E646D') + '44' }]}>
              <AppIcon name="time-outline" size={11} color={timeLeft.soon ? '#EA580C' : '#5E646D'} />
              <Text style={[styles.reqPillText, { color: timeLeft.soon ? '#EA580C' : '#5E646D' }]} numberOfLines={1}>{timeLeft.text}</Text>
            </View>
          )}
        </View>
        <View style={styles.reqMainRow}>
          <View style={[styles.reqAvatar, { backgroundColor: mode.bg }]}>
            <ProblemIcon order={order} fallback={icon} size={22} color={mode.color} />
          </View>
          <View style={styles.reqBody}>
            <Text style={styles.reqTitle} numberOfLines={1}>{title}</Text>
            {!!vehicle && (
              <View style={styles.reqMetaRow}>
                <AppIcon name="car-outline" size={12} color="#5E646D" />
                <Text style={styles.reqMetaText} numberOfLines={1}>{vehicle}</Text>
              </View>
            )}
            {!!location && (
              <View style={styles.reqMetaRow}>
                <AppIcon name={serviceMode === 'shop' ? 'business-outline' : 'location-outline'} size={12} color="#5E646D" />
                <Text style={styles.reqMetaText} numberOfLines={1}>{location}{serviceMode !== 'shop' && distance ? ` · ${distance}` : ''}</Text>
              </View>
            )}
          </View>
        </View>
        </View>
        {/* The price, centred on the card's height (pills and lines together). */}
        <View style={styles.reqAside}>
          <Text style={styles.reqPrice} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{offer ? (offerPrice || formatMoney(order)) : formatMoney(order)}</Text>
        </View>
      </View>

      {/* A Mobile Service request has no buttons on its card: Decline and Accept are in
          its details (a tap on the card). Bookings and In-Shop keep theirs. */}
      {!offer && (isScheduled || serviceMode === 'shop') && (
      <View style={styles.cardBtnRow}>
        {isScheduledPending ? (
          <>
            <TouchableOpacity style={styles.cardBtnDecline} activeOpacity={0.82} onPress={(e) => { e.stopPropagation(); onScheduleDecline && onScheduleDecline(order); }}>
              <Text style={styles.cardBtnDeclineText}>Decline</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cardBtnSchedule} activeOpacity={0.82} onPress={(e) => { e.stopPropagation(); onCounter && onCounter(order); }}>
              <AppIcon name="swap-horizontal-outline" size={14} color="#008DDC" />
              <Text style={styles.cardBtnScheduleText}>Suggest time</Text>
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
            {/* An In-Shop request: straight to picking the day and time for the visit.
                A Mobile Service request has nothing to schedule here. */}
            {allowScheduling && serviceMode === 'shop' && (
              <TouchableOpacity style={styles.cardBtnSchedule} activeOpacity={0.82} onPress={(e) => { e.stopPropagation(); (onSchedule || onOpen)?.(order); }}>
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
      )}
      {locked && !offer && (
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
  // The card's top, as the Jobs card (screens/JobsScreen jobCard*).
  reqTop: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 14 },
  reqContent: { flex: 1, minWidth: 0 },
  reqBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  reqPill: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 6, borderWidth: 1, paddingHorizontal: 7, paddingVertical: 2 },
  reqPillShrink: { flexShrink: 1, minWidth: 0 },
  reqPillText: { fontSize: 11, fontWeight: '700', flexShrink: 1 },
  reqMainRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  reqAvatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  reqBody: { flex: 1, minWidth: 0 },
  reqTitle: { color: '#001941', fontSize: 15, fontWeight: '700' },
  reqMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  reqMetaText: { color: '#5E646D', fontSize: 12, flexShrink: 1 },
  reqAside: { maxWidth: 120, alignItems: 'flex-end', flexShrink: 0 },
  reqPrice: { color: '#001941', fontSize: 19, lineHeight: 23, fontWeight: '800', textAlign: 'right' },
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
});
