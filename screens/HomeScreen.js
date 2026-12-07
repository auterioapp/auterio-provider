import { useEffect, useRef, useState } from 'react';
import ProblemIcon from '../components/ProblemIcon';
import { Alert, Animated, Easing, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Defs, Ellipse, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
// PITWELL icons where drawn, Ionicons otherwise (components/AppIcon).
import AppIcon, { ICON } from '../components/AppIcon';
import useScrollToTop from '../hooks/useScrollToTop';
import { getServiceMeta, formatMoney, getServiceMode, getRequestDistanceLabel, getCityState, getVehicleTypeLabel } from '../utils/serviceUtils';
import { finishedAt, formatCurrency, getProviderEarnings, getTodayCompletedStats, isPaidCancellation } from '../utils/estimateUtils';
import { useProvider } from '../ProviderContext';

const DEMO_INCOMING_REQUEST = {
  id: 'demo-request-001',
  status: 'pending',
  service: { issueName: 'Jump Start', serviceType: 'jump_start' },
  vehicle: { year: '2020', make: 'Honda', model: 'Civic', plate: 'ABC1234' },
  pickup: { address: '456 Oak Ave, San Francisco, CA 94102' },
  distance: '3.2 mi',
  eta: 'Est. 15 min',
  payment: { totalHeld: 89, dispatchFee: 0 },
  tracking: { mode: 'mobile' },
  customer: { name: 'Alex M.' },
  orderContext: { customerNote: 'Car won\'t start, battery seems dead.' },
};

const DEMO_BOOKING_REQUEST = {
  id: 'demo-request-002',
  status: 'pending',
  service: { issueName: 'Battery Replacement', serviceType: 'battery_replacement' },
  vehicle: { year: '2019', make: 'Toyota', model: 'Camry', plate: 'XYZ5678' },
  pickup: { address: '789 Pine St, San Francisco, CA 94103' },
  payment: { totalHeld: 145, dispatchFee: 0 },
  tracking: { mode: 'shop' },
  customer: { name: 'Sarah K.' },
  orderContext: { customerNote: 'Battery completely dead, needs full replacement.' },
  scheduledSlotLabel: 'Tomorrow, 10:00 AM',
};

const DEMO_SCHEDULE = [
  { time: '10:30 AM', title: 'Battery Jump', vehicle: 'Toyota Camry', eta: 'In 15 min' },
  { time: '12:15 PM', title: 'Tire Change', vehicle: 'Honda Accord', eta: 'In 2h' },
  { time: '2:00 PM', title: 'Diagnostics', vehicle: 'BMW X5', eta: 'In 3h 45m' },
];

function formatActivityDate(dateStr) {
  const d = new Date(dateStr);
  const now = new Date();
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `Today, ${time}`;
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function getRelativeTimeLabel(targetDate) {
  const diffMs = new Date(targetDate).getTime() - Date.now();
  if (diffMs <= 0) return 'Now';
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `In ${mins} min`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return m > 0 ? `In ${h}h ${m}min` : `In ${h}h`;
}

const DEMO_ACTIVITY = [
  { icon: 'wallet-outline', color: ICON.primary, title: 'Payment received', meta: 'Today, 8:45 AM', value: '$89.00' },
  { icon: 'star', color: ICON.star, title: 'New 5-star review', meta: 'Great service! Very professional.', value: '5.0' },
  { icon: 'checkmark-done', color: ICON.success, title: 'Job completed', meta: 'Battery Replacement - Job #12341', value: '$125.00' },
];

function ProfileSetupBanner({ onGoToProfile }) {
  return (
    <TouchableOpacity style={styles.setupBanner} activeOpacity={0.88} onPress={onGoToProfile}>
      <View style={styles.setupBannerIcon}>
        <AppIcon name="rocket-outline" size={20} color={ICON.primary} />
      </View>
      <View style={styles.setupBannerBody}>
        <Text style={styles.setupBannerTitle}>Finish setting up your profile</Text>
        <Text style={styles.setupBannerSub}>Add services & hours to start receiving orders</Text>
      </View>
      <View style={styles.setupBannerBtn}>
        <Text style={styles.setupBannerBtnText}>Set up</Text>
        <AppIcon name="chevron-forward" size={14} color={ICON.chevron} />
      </View>
    </TouchableOpacity>
  );
}

// The backend only offers requests to providers whose Stripe payouts are set up.
function PayoutsSetupBanner({ onGoToProfile }) {
  return (
    <TouchableOpacity style={styles.setupBanner} activeOpacity={0.88} onPress={onGoToProfile}>
      <View style={styles.setupBannerIcon}>
        <AppIcon name="card-outline" size={20} color={ICON.primary} />
      </View>
      <View style={styles.setupBannerBody}>
        <Text style={styles.setupBannerTitle}>Set up payouts to get requests</Text>
        <Text style={styles.setupBannerSub}>Add your bank account in Profile → Payouts</Text>
      </View>
      <View style={styles.setupBannerBtn}>
        <Text style={styles.setupBannerBtnText}>Set up</Text>
        <AppIcon name="chevron-forward" size={14} color={ICON.chevron} />
      </View>
    </TouchableOpacity>
  );
}

export default function HomeScreen({ online, setOnline, requests = [], requestAnim, acceptingId, pendingCount, activeJobs, completedOrders = [], scheduledJobs = [], onOpenRequest, onViewAll, allowScheduling, onAccept, onDecline, refreshControl, scrollSignal, verificationStatus, isDemo, profileComplete, payoutsEnabled = true, onGoToProfile, onGoToEarnings, onGoToJobs, unreadNotifications = 0, onOpenNotifications }) {
  const { provider } = useProvider();
  const scrollRef = useScrollToTop(scrollSignal);
  const todayStats = getTodayCompletedStats(completedOrders, provider?.commissionRate);
  const recentActivity = isDemo ? [] : [...completedOrders]
    .sort((a, b) => new Date(finishedAt(b) || 0) - new Date(finishedAt(a) || 0))
    .slice(0, 3)
    .map(order => {
      const meta = getServiceMeta(order);
      const amount = getProviderEarnings(order, null, order.additionalApprovals, null, provider?.commissionRate).netEarnings;
      // The service and its icon, the vehicle and when, and what the provider earned.
      const vehicle = [order.vehicle?.year, order.vehicle?.make, order.vehicle?.model].filter(Boolean).join(' ');
      return {
        key: order.id || order._id,
        order,
        fallbackIcon: meta.icon,
        title: meta.title,
        // A cancellation after setting off: what was paid is the service call fee.
        meta: [isPaidCancellation(order) ? 'Cancelled by customer' : vehicle, formatActivityDate(finishedAt(order))].filter(Boolean).join(' · '),
        value: `+${formatCurrency(amount)}`,
      };
    });
  const [showDemoRequest, setShowDemoRequest] = useState(true);
  const [showDemoBooking, setShowDemoBooking] = useState(true);
  const featuredRequest = requests[0] || null;
  const extraCount = requests.length - 1;
  const hasRealRequests = requests.length > 0;
  const showDemoPromo = isDemo && !hasRealRequests && !showDemoRequest && !showDemoBooking;
  const isLocked = !isDemo && verificationStatus !== 'verified';
  const status = isLocked
    ? (verificationStatus === 'pending_review'
      ? { icon: 'time-outline', color: '#EA580C', text: "Account under review. You can go online once it's approved." }
      : { icon: 'lock-closed', color: '#5E646D', text: 'Upload your documents in Profile to go online.' })
    : online
      ? { icon: 'checkmark-circle', color: '#16A34A', text: "You're online and ready for requests" }
      : { icon: 'moon-outline', color: '#EA580C', text: "You're offline. You won't get new requests." };

  return (
    <>
    <ScrollView ref={scrollRef} style={[styles.container, styles.homeContainer]} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
      {/* PITWELL with PROVIDER under the word, as on Welcome. */}
      <View style={styles.logoBlock} accessible accessibilityLabel="PITWELL Provider">
        <Image source={require('../assets/brand/pitwell_light.png')} style={styles.logo} resizeMode="contain" />
        <View style={styles.logoSub}>
          {'PROVIDER'.split('').map((letter, i) => <Text key={i} style={styles.logoSubLetter}>{letter}</Text>)}
        </View>
      </View>

      <View style={styles.header}>
        <View><Text style={[styles.title, styles.homeTitle]}>Dashboard</Text></View>
        <View style={styles.headerActions}>
          {/* Whether requests come in: the whole pill switches it, green when online. */}
          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="switch"
            accessibilityState={{ checked: online && !isLocked, disabled: isLocked }}
            accessibilityLabel={isLocked ? 'Locked until your account is verified' : online ? 'Online, receiving requests' : 'Offline'}
            onPress={isLocked ? () => Alert.alert(
              'Account not verified',
              verificationStatus === 'pending_review'
                ? 'Your account is under review. You can go online once it\'s approved.'
                : 'Upload your documents in Profile to activate your account and go online.'
            ) : () => setOnline(!online)}
          >
            <View style={[styles.onlinePill, online && !isLocked && styles.onlinePillActive, isLocked && styles.onlinePillLocked]}>
              {isLocked && <AppIcon name="lock-closed" size={13} color={ICON.secondary} />}
              <Text style={[styles.onlineText, online && !isLocked && styles.onlineTextActive]}>{isLocked ? 'Locked' : online ? 'Online' : 'Offline'}</Text>
              <OnlineToggle on={online && !isLocked} disabled={isLocked} />
            </View>
          </TouchableOpacity>
          {/* The bell: notifications (screens/NotificationsScreen), with the unread count. */}
          <TouchableOpacity style={styles.bellBtn} activeOpacity={0.84} onPress={onOpenNotifications} accessibilityLabel={`Notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ''}`}>
            <AppIcon name="notifications-outline" size={22} color="#001941" />
            {!!unreadNotifications && <View style={styles.badge}><Text style={styles.badgeText}>{unreadNotifications > 99 ? '99+' : unreadNotifications}</Text></View>}
          </TouchableOpacity>
        </View>
      </View>

      {/* What the switch means right now. */}
      <View style={styles.statusLine}>
        <AppIcon name={status.icon} size={18} color={status.color} />
        <Text style={styles.statusText}>{status.text}</Text>
      </View>

      {!profileComplete && !isDemo && <ProfileSetupBanner onGoToProfile={onGoToProfile} />}
      {profileComplete && !isDemo && verificationStatus === 'verified' && !payoutsEnabled && <PayoutsSetupBanner onGoToProfile={onGoToProfile} />}

      {!!featuredRequest && (
        <>
          <IncomingRequest
            order={featuredRequest}
            accepting={acceptingId === featuredRequest.id}
            onOpen={onOpenRequest}
            onAccept={onAccept}
            onDecline={onDecline}
            allowScheduling={allowScheduling}
          />
          {extraCount > 0 && (
            <TouchableOpacity style={styles.viewAllBtn} onPress={onViewAll} activeOpacity={0.84}>
              <Text style={styles.viewAllText}>View all requests</Text>
              <View style={styles.viewAllBadge}><Text style={styles.viewAllBadgeText}>{requests.length}</Text></View>
            </TouchableOpacity>
          )}
        </>
      )}

      {showDemoPromo && (
        <View style={styles.demoPromoWrap}>
          <Text style={styles.demoPromoHeading}>Preview incoming requests</Text>
          <TouchableOpacity style={styles.demoPromoCard} activeOpacity={0.86} onPress={() => setShowDemoRequest(true)}>
            <View style={[styles.demoPromoIcon, { backgroundColor: '#FFF0E6' }]}>
              <AppIcon name="navigate-outline" size={20} color="#0053AD" />
            </View>
            <View style={styles.demoPromoInfo}>
              <Text style={styles.demoPromoTitle}>Mobile request</Text>
              <Text style={styles.demoPromoSub}>Provider goes to the customer</Text>
            </View>
            <AppIcon name="chevron-forward" size={18} color="#0053AD" />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.demoPromoCard, styles.demoPromoCardBlue]} activeOpacity={0.86} onPress={() => setShowDemoBooking(true)}>
            <View style={[styles.demoPromoIcon, { backgroundColor: '#DBEAFE' }]}>
              <AppIcon name="business-outline" size={20} color="#008DDC" />
            </View>
            <View style={styles.demoPromoInfo}>
              <Text style={[styles.demoPromoTitle, { color: '#1D4ED8' }]}>Booking request</Text>
              <Text style={styles.demoPromoSub}>Customer brings car to shop</Text>
            </View>
            <AppIcon name="chevron-forward" size={18} color="#008DDC" />
          </TouchableOpacity>
        </View>
      )}

      {isDemo && !hasRealRequests && showDemoRequest && (
        <>
          <IncomingRequest
            order={DEMO_INCOMING_REQUEST}
            accepting={false}
            onOpen={() => onOpenRequest && onOpenRequest(DEMO_INCOMING_REQUEST)}
            onAccept={() => setShowDemoRequest(false)}
            onDecline={() => setShowDemoRequest(false)}
            allowScheduling={false}
          />
          <TouchableOpacity style={styles.dismissDemoBtn} onPress={() => setShowDemoRequest(false)} activeOpacity={0.8}>
            <AppIcon name="close-circle-outline" size={15} color={ICON.secondary} />
            <Text style={styles.dismissDemoText}>Dismiss demo</Text>
          </TouchableOpacity>
        </>
      )}

      {isDemo && !hasRealRequests && showDemoBooking && (
        <>
          <IncomingRequest
            order={DEMO_BOOKING_REQUEST}
            accepting={false}
            onOpen={() => onOpenRequest && onOpenRequest(DEMO_BOOKING_REQUEST)}
            onAccept={() => setShowDemoBooking(false)}
            onDecline={() => setShowDemoBooking(false)}
            allowScheduling={false}
          />
          <TouchableOpacity style={styles.dismissDemoBtn} onPress={() => setShowDemoBooking(false)} activeOpacity={0.8}>
            <AppIcon name="close-circle-outline" size={15} color={ICON.secondary} />
            <Text style={styles.dismissDemoText}>Dismiss demo</Text>
          </TouchableOpacity>
        </>
      )}

      {/* Today's revenue: what the provider earned today, the first thing they look for. */}
      <TouchableOpacity style={styles.revenueCard} activeOpacity={0.9} onPress={onGoToEarnings}>
        <RevenueFill />
        <View style={styles.revenueBody}>
          <Text style={styles.revenueLabel}>Today's Revenue</Text>
          <Text style={styles.revenueValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {isDemo ? '$1,240.00' : formatCurrency(todayStats.total)}
          </Text>
          <Text style={styles.revenueMeta}>
            {isDemo ? '8 jobs today' : todayStats.count ? `${todayStats.count} job${todayStats.count === 1 ? '' : 's'} today` : 'No jobs yet today'}
          </Text>
        </View>
        <View style={styles.revenueIcon}>
          <CoinsIcon size={26} color="#FFFFFF" />
        </View>
      </TouchableOpacity>

      <View style={styles.tiles}>
        <Tile title="New Requests" value={pendingCount} icon="file-document-plus-outline" tint="#0053AD" onPress={onViewAll} />
        <Tile title="Active Jobs" value={activeJobs} icon="car-outline" tint="#0053AD" onPress={() => onGoToJobs && onGoToJobs('active')} />
        <Tile title="Completed" value={isDemo ? 8 : todayStats.count} icon="check-bold" tint="#16A34A" valueColor="#16A34A" onPress={() => onGoToJobs && onGoToJobs('completed')} />
      </View>

      {/* Bookings are for shops (and "both"); a mobile-only provider has none. */}
      {(isDemo || allowScheduling || scheduledJobs.length > 0) && (
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Today's Schedule</Text>
        </View>
        {isDemo ? DEMO_SCHEDULE.map((item, index) => (
          <View key={item.time} style={[styles.scheduleRow, index < DEMO_SCHEDULE.length - 1 && styles.rowBorder]}>
            <Text style={styles.timeText}>{item.time}</Text>
            <View style={styles.timelineDot} />
            <View style={styles.scheduleInfo}>
              <Text style={styles.scheduleTitle}>{item.title}</Text>
              <Text style={styles.scheduleVehicle}>{item.vehicle}</Text>
            </View>
            <Text style={styles.etaText}>{item.eta}</Text>
          </View>
        )) : scheduledJobs.length ? scheduledJobs.map((job, index) => {
          const meta = getServiceMeta(job);
          const time = new Date(job.scheduledAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
          return (
            <View key={job.id || job._id || index} style={[styles.scheduleRow, index < scheduledJobs.length - 1 && styles.rowBorder]}>
              <Text style={styles.timeText}>{time}</Text>
              <View style={styles.timelineDot} />
              <View style={styles.scheduleInfo}>
                <Text style={styles.scheduleTitle}>{meta.title}</Text>
                <Text style={styles.scheduleVehicle}>{getVehicleTypeLabel(job)}</Text>
              </View>
              <Text style={styles.etaText}>{getRelativeTimeLabel(job.scheduledAt)}</Text>
            </View>
          );
        }) : (
          <View style={styles.emptyState}>
            <AppIcon name="calendar-outline" size={28} color="#C8CDD4" />
            <Text style={styles.emptyStateText}>No scheduled jobs yet</Text>
          </View>
        )}
        <TouchableOpacity style={styles.softBtn} activeOpacity={0.85} onPress={() => onGoToJobs && onGoToJobs('scheduled')}>
          <Text style={styles.softBtnText}>View Schedule</Text>
          <AppIcon name="chevron-forward" size={16} color="#0053AD" />
        </TouchableOpacity>
      </View>
      )}

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Activity</Text>
          {recentActivity.length > 0 && (
            <TouchableOpacity style={styles.linkRow} activeOpacity={0.7} onPress={() => onGoToJobs && onGoToJobs('completed')}>
              <Text style={styles.linkText}>View All</Text>
              <AppIcon name="chevron-forward" size={15} color="#0053AD" />
            </TouchableOpacity>
          )}
        </View>
        {isDemo ? DEMO_ACTIVITY.map((item, index) => (
          <View key={item.title} style={[styles.activityRow, index > 0 && styles.activityRowDivider]}>
            <View style={[styles.activityIcon, { backgroundColor: item.color + '20' }]}>
              <AppIcon name={item.icon} size={18} color={item.color} />
            </View>
            <View style={styles.activityInfo}>
              <Text style={styles.activityTitle}>{item.title}</Text>
              <Text style={styles.activityMeta}>{item.meta}</Text>
            </View>
            <Text style={[styles.activityValue, item.valueColor && { color: item.valueColor }]}>{item.value}</Text>
          </View>
        )) : recentActivity.length ? recentActivity.map((item, index) => (
          <View key={item.key} style={[styles.activityRow, index > 0 && styles.activityRowDivider]}>
            <View style={[styles.activityIcon, { backgroundColor: ICON.primary + '18' }]}>
              <ProblemIcon order={item.order} fallback={item.fallbackIcon} size={20} color={ICON.primary} />
            </View>
            <View style={styles.activityInfo}>
              <Text style={styles.activityTitle} numberOfLines={1}>{item.title}</Text>
              <Text style={styles.activityMeta} numberOfLines={1}>{item.meta}</Text>
            </View>
            <Text style={[styles.activityValue, styles.activityEarned]}>{item.value}</Text>
          </View>
        )) : (
          <View style={styles.emptyState}>
            <AppIcon name="time-outline" size={28} color="#C8CDD4" />
            <Text style={styles.emptyStateText}>No activity yet</Text>
          </View>
        )}
      </View>
    </ScrollView>

    </>
  );
}


const INCOMING_MODE = {
  mobile: { color: '#0053AD', borderColor: 'rgba(0,83,173,0.42)', icon: 'navigate-outline',  label: 'Mobile',  sub: 'Comes to you',   locIcon: 'location-outline'  },
  shop:   { color: '#008DDC', borderColor: 'rgba(0,141,220,0.35)',  icon: 'business-outline', label: 'Shop',    sub: 'Drop off',       locIcon: 'storefront-outline' },
};

// An open request is shown to providers for SEARCH_WINDOW_MS from the start of
// the search (or the customer's retry), then the server takes it down (backend
// jobs/orderTimeoutJob.js NO_PROVIDERS_AFTER_MS).
const SEARCH_WINDOW_MS = 10 * 60_000;
const SOON_MS = 2 * 60_000;

// "Just now" for the first minute, then "7 min left"; the last two minutes in orange.
function searchTimeLeft(order, now = Date.now()) {
  const started = [order.tracking?.searchStartedAt, order.payment?.authorizedAt, order.createdAt]
    .map(value => (value ? new Date(value).getTime() : NaN))
    .find(Number.isFinite);
  if (!Number.isFinite(started)) return { text: '', soon: false };
  const elapsed = now - started;
  if (elapsed < 60_000) return { text: 'Just now', soon: false };
  const left = SEARCH_WINDOW_MS - elapsed;
  if (left <= 60_000) return { text: '<1 min left', soon: true };
  return { text: `${Math.ceil(left / 60_000)} min left`, soon: left <= SOON_MS };
}

// A booking: when it is ("Tomorrow, 10:00 AM").
function bookingTimeLabel(order) {
  if (!order.scheduledAt) return order.scheduledSlotLabel || '';
  const at = new Date(order.scheduledAt);
  if (Number.isNaN(at.getTime())) return order.scheduledSlotLabel || '';
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  if (at.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (at.toDateString() === tomorrow.toDateString()) return `Tomorrow, ${time}`;
  return `${at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}

function IncomingRequest({ order, accepting, onOpen, onAccept, onDecline, allowScheduling }) {
  const serviceMeta = getServiceMeta(order);
  const isScheduledBooking = order.status === 'scheduled_pending' || order.isScheduledRequest || !!order.scheduledAt;
  const serviceMode = isScheduledBooking ? 'shop' : getServiceMode(order);
  const mode = INCOMING_MODE[serviceMode] || INCOMING_MODE.mobile;
  const address = getCityState(order.pickup?.address) || 'Location pending';
  const distance = getRequestDistanceLabel(order);
  const vehicle = [order.vehicle?.year, order.vehicle?.make, order.vehicle?.model].filter(Boolean).join(' ');
  const isShop = serviceMode === 'shop';
  // The time left ticks on its own.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (isScheduledBooking) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [isScheduledBooking]);
  const timeLabel = isScheduledBooking ? { text: bookingTimeLabel(order), soon: false } : searchTimeLeft(order, now);

  return (
    <TouchableOpacity
      style={[styles.incomingCard, { borderColor: mode.borderColor }]}
      onPress={() => onOpen && onOpen(order)}
      activeOpacity={0.88}
    >
      {/* Left mode stripe */}
      <View style={[styles.incomingStripe, { backgroundColor: mode.color }]} />

      <View style={styles.incomingTop}>
        <View style={styles.incomingLabelWrap}>
          <View style={[styles.newBadge, { backgroundColor: mode.color }]}>
            <Text style={styles.newBadgeText}>{isScheduledBooking ? 'APPOINTMENT' : mode.label.toUpperCase()}</Text>
          </View>
          <Text style={styles.incomingLabel}>{isScheduledBooking ? 'Booking Request' : 'New Request'}</Text>
        </View>
        <View style={styles.liveWrap}>
          {!!timeLabel.text && <Text style={[styles.justNow, timeLabel.soon && styles.timeSoon]}>{timeLabel.text}</Text>}
          <AppIcon name={isScheduledBooking ? 'calendar-outline' : 'radio-outline'} size={18} color={timeLabel.soon ? '#EA580C' : mode.color} />
        </View>
      </View>

      <View style={styles.incomingBody}>
        <View style={[styles.incomingIcon, { backgroundColor: mode.color + '18' }]}>
          <ProblemIcon order={order} fallback={serviceMeta.icon} size={25} color={mode.color} />
        </View>
        <View style={styles.incomingInfo}>
          <Text style={styles.incomingTitle} numberOfLines={1}>{serviceMeta.title}</Text>
          {!!vehicle && <Text style={styles.incomingVehicle} numberOfLines={1}>{vehicle}</Text>}
          <View style={styles.incomingMetaRow}>
            <AppIcon name={mode.locIcon} size={15} color="#B7C1D7" />
            <Text style={styles.incomingMeta} numberOfLines={1}>{address}</Text>
          </View>
          {!isShop && (
            <View style={styles.incomingMetaRow}>
              <AppIcon name="navigate-outline" size={15} color="#B7C1D7" />
              {!!distance && <Text style={styles.incomingMeta}>{distance}</Text>}
            </View>
          )}
        </View>
        <View style={styles.incomingPriceBox}>
          <Text
            style={[styles.incomingPrice, { color: mode.color }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {formatMoney(order)}
          </Text>
          <Text style={styles.incomingEta}>{order.eta || ''}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

// The revenue card's Royal Blue fill with a lighter wave across it.
function RevenueFill() {
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 60">
      <Defs>
        <LinearGradient id="rev" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#0067D1" />
          <Stop offset="1" stopColor="#003A8C" />
        </LinearGradient>
        <LinearGradient id="revWave" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#4FB3F0" stopOpacity="0" />
          <Stop offset="1" stopColor="#4FB3F0" stopOpacity="0.45" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="60" fill="url(#rev)" />
      <Path d="M40 60 C 60 52, 78 40, 100 22 L 100 60 Z" fill="url(#revWave)" />
      <Path d="M30 60 C 55 55, 80 46, 100 34" stroke="#7CCBF5" strokeOpacity="0.5" strokeWidth="0.6" fill="none" />
    </Svg>
  );
}

// Coins (a stack and one in front), drawn in white on the revenue card.
function CoinsIcon({ size = 24, color = '#FFFFFF' }) {
  const stroke = { stroke: color, strokeWidth: 1.7, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {/* The stack, back right */}
      <Ellipse cx="15" cy="5" rx="6" ry="2.4" {...stroke} />
      <Path d="M9 5v3.2c0 1.3 2.7 2.4 6 2.4s6-1.1 6-2.4V5" {...stroke} />
      <Path d="M9 8.2v3.2c0 1.3 2.7 2.4 6 2.4s6-1.1 6-2.4V8.2" {...stroke} />
      <Path d="M21 11.4v3.2c0 1.3-2.7 2.4-6 2.4" {...stroke} />
      {/* One in front, left */}
      <Ellipse cx="9" cy="13" rx="6" ry="2.4" {...stroke} />
      <Path d="M3 13v3.2c0 1.3 2.7 2.4 6 2.4s6-1.1 6-2.4V13" {...stroke} />
      <Path d="M3 16.2v3.2c0 1.3 2.7 2.4 6 2.4s6-1.1 6-2.4v-3.2" {...stroke} />
    </Svg>
  );
}

// A count with its icon (New Requests, Active Jobs, Completed), drawn as in the
// Home design: a document with a plus, a car from the front, a bold check.
function Tile({ title, value, icon, tint, valueColor = '#001941', onPress }) {
  return (
    <TouchableOpacity style={styles.tile} activeOpacity={0.85} onPress={onPress}>
      <View style={[styles.tileIcon, { backgroundColor: tint + '1A' }]}>
        <MaterialCommunityIcons name={icon} size={17} color={tint} />
      </View>
      <Text style={styles.tileTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{title}</Text>
      <Text style={[styles.tileValue, { color: valueColor }]}>{Number(value) || 0}</Text>
    </TouchableOpacity>
  );
}

// The pill's switch: grey and left when offline, green and right when online.
function OnlineToggle({ on, disabled }) {
  const x = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(x, { toValue: on ? 1 : 0, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [on, x]);
  return (
    <View style={[styles.toggleTrack, on && styles.toggleTrackOn, disabled && styles.toggleTrackOff]}>
      <Animated.View style={[styles.toggleThumb, { transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, 12] }) }] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020C1A' },
  homeContainer: { backgroundColor: '#FBFCFE' },
  homeTitle: { color: '#001941' },
  content: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 112 },
  header: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { color: '#fff', fontSize: 30, lineHeight: 36, fontWeight: '800' },
  // PITWELL logo (3000 × 512); PROVIDER spread under the word (28%–98% of the width).
  logoBlock: { width: 150, marginBottom: 14 },
  logo: { width: 150, height: 26 },
  logoSub: { marginLeft: 44, width: 100, marginTop: 1, flexDirection: 'row', justifyContent: 'space-between' },
  logoSubLetter: { color: '#008DDC', fontSize: 10, fontWeight: '800' },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  statusText: { flex: 1, color: '#5E646D', fontSize: 14, lineHeight: 19, fontWeight: '500' },
  revenueCard: { borderRadius: 18, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10, backgroundColor: '#0053AD', shadowColor: '#0053AD', shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  revenueBody: { flex: 1, minWidth: 0 },
  revenueLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', opacity: 0.95 },
  revenueValue: { color: '#FFFFFF', fontSize: 28, lineHeight: 34, fontWeight: '800', marginTop: 2 },
  revenueMeta: { color: '#D6E8FB', fontSize: 12, fontWeight: '600', marginTop: 2 },
  revenueIcon: { width: 46, height: 46, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', alignItems: 'center', justifyContent: 'center', marginLeft: 12 },
  tiles: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tile: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#EEF1F5', paddingHorizontal: 10, paddingVertical: 9, shadowColor: '#0B2545', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  tileIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  tileTitle: { color: '#001941', fontSize: 12, fontWeight: '700' },
  tileValue: { fontSize: 21, lineHeight: 26, fontWeight: '800', marginTop: 2 },
  softBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#EAF2FC', borderRadius: 12, paddingVertical: 12, marginTop: 6 },
  softBtnText: { color: '#0053AD', fontSize: 15, fontWeight: '700' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  onlinePill: { height: 34, borderRadius: 17, backgroundColor: '#F2F5F9', borderWidth: 1, borderColor: '#E1E6ED', flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 11, paddingRight: 4 },
  onlinePillActive: { backgroundColor: '#E9F8EF', borderColor: '#B8E6C8' },
  onlinePillLocked: { backgroundColor: '#F9FAFB', borderColor: '#E5E7EB' },
  onlineText: { color: '#5E646D', fontSize: 13, fontWeight: '700' },
  onlineTextActive: { color: '#15803D' },
  toggleTrack: { width: 34, height: 22, borderRadius: 11, backgroundColor: '#C9D0D9', justifyContent: 'center', paddingHorizontal: 3 },
  toggleTrackOn: { backgroundColor: '#16A34A' },
  toggleTrackOff: { opacity: 0.5 },
  toggleThumb: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  bellBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F5F6F7', borderWidth: 1, borderColor: '#E6E8EB', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -5, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#EF4444', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  greeting: { color: '#fff', fontSize: 19, lineHeight: 24, fontWeight: '700', marginBottom: 4 },
  incomingCard: { borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1.6, padding: 12, paddingLeft: 15, marginBottom: 10, shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 7 }, elevation: 4, overflow: 'hidden' },
  incomingStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  incomingModeText: { fontSize: 11, fontWeight: '700' },
  incomingBtnRow: { flexDirection: 'row', marginHorizontal: -12, marginTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(0,83,173,0.15)' },
  incomingBtnDecline: { flex: 1, paddingVertical: 11, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: 'rgba(0,83,173,0.15)' },
  incomingBtnDeclineText: { color: '#EF4444', fontSize: 13, fontWeight: '700' },
  incomingBtnSchedule: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 11, borderRightWidth: 1, borderRightColor: 'rgba(0,83,173,0.15)' },
  incomingBtnScheduleText: { color: '#7C3AED', fontSize: 13, fontWeight: '700' },
  incomingBtnAccept: { flex: 1, paddingVertical: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#16A34A' },
  incomingBtnAcceptText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  incomingTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  incomingLabelWrap: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1, minWidth: 0 },
  newBadge: { height: 17, borderRadius: 8, backgroundColor: '#001941', paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  newBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '700' },
  incomingLabel: { color: '#001941', fontSize: 14, fontWeight: '700' },
  liveWrap: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  justNow: { color: '#5E646D', fontSize: 12, fontWeight: '700' },
  timeSoon: { color: '#EA580C' },
  incomingBody: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  incomingIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  incomingInfo: { flex: 1, minWidth: 0 },
  incomingTitle: { color: '#001941', fontSize: 16, lineHeight: 20, fontWeight: '700', marginBottom: 1 },
  incomingVehicle: { color: '#5E646D', fontSize: 13, fontWeight: '600', marginBottom: 3 },
  incomingMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  incomingMeta: { color: '#5E646D', fontSize: 12, lineHeight: 16, fontWeight: '600', flex: 1 },
  incomingPriceBox: { width: 70, alignItems: 'flex-end' },
  incomingPrice: { color: '#0053AD', fontSize: 22, lineHeight: 26, fontWeight: '800' },
  incomingEta: { color: '#5E646D', fontSize: 10, lineHeight: 14, fontWeight: '700', textAlign: 'right' },
  incomingActions: { flexDirection: 'row', gap: 8 },
  reviewRequestBtn: { flex: 1, height: 40, borderRadius: 20, backgroundColor: '#0053AD', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  reviewRequestText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  viewAllBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#0053AD', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 10 },
  viewAllText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  viewAllBadge: { backgroundColor: 'rgba(255,255,255,0.25)', borderRadius: 10, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  viewAllBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  demoPromoWrap: { gap: 8, marginBottom: 10 },
  demoPromoHeading: { color: '#9CA3AF', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginLeft: 2, marginBottom: 2 },
  demoPromoCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFF7F0', borderRadius: 10, borderWidth: 1.5, borderColor: '#FDCBA6', paddingHorizontal: 14, paddingVertical: 13 },
  demoPromoCardBlue: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
  demoPromoIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  demoPromoInfo: { flex: 1 },
  demoPromoTitle: { color: '#001941', fontSize: 14, fontWeight: '700', marginBottom: 2 },
  demoPromoSub: { color: '#9CA3AF', fontSize: 12, fontWeight: '500' },
  dismissDemoBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 6, marginBottom: 4, marginTop: -4 },
  dismissDemoText: { color: '#9CA3AF', fontSize: 12, fontWeight: '600' },
  sectionCard: { borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#EEF1F5', padding: 16, marginBottom: 12, shadowColor: '#0B2545', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  sectionTitle: { color: '#001941', fontSize: 18, lineHeight: 23, fontWeight: '800' },
  linkText: { color: '#0053AD', fontSize: 14, fontWeight: '700' },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: '#E1E4E8' },
  timeText: { width: 78, color: '#001941', fontSize: 14, fontWeight: '600' },
  timelineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#0053AD' },
  scheduleRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 12 },
  scheduleInfo: { flex: 1, minWidth: 0 },
  scheduleTitle: { color: '#001941', fontSize: 14, fontWeight: '600', marginBottom: 3 },
  scheduleVehicle: { color: '#5E646D', fontSize: 12, fontWeight: '600' },
  etaText: { color: '#0053AD', fontSize: 13, fontWeight: '800' },
  activityRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  activityRowDivider: { borderTopWidth: 1, borderTopColor: '#F0F1F3', marginTop: 4, paddingTop: 12 },
  activityIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  activityInfo: { flex: 1, minWidth: 0 },
  activityTitle: { color: '#001941', fontSize: 13, fontWeight: '600' },
  activityMeta: { color: '#5E646D', fontSize: 11, marginTop: 3 },
  activityValue: { color: '#001941', fontSize: 13, fontWeight: '700' },
  activityEarned: { color: '#16A34A', fontSize: 14 },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 20, gap: 8 },
  emptyStateText: { color: '#5E646D', fontSize: 13, fontWeight: '500' },
  setupBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#EFF6FF', borderRadius: 10, borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: 14, paddingVertical: 12, marginBottom: 12 },
  setupBannerIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: '#DBEAFE', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  setupBannerBody: { flex: 1, minWidth: 0 },
  setupBannerTitle: { color: '#1D4ED8', fontSize: 13, fontWeight: '800', marginBottom: 2 },
  setupBannerSub: { color: '#3B82F6', fontSize: 11, fontWeight: '600' },
  setupBannerBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 0 },
  setupBannerBtnText: { color: '#008DDC', fontSize: 13, fontWeight: '800' },
});
