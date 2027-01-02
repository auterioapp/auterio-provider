import { useEffect, useRef, useState } from 'react';
import ProblemIcon from '../components/ProblemIcon';
import { Alert, Animated, Easing, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Defs, Ellipse, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
// PITWELL icons where drawn, Ionicons otherwise (components/AppIcon).
import AppIcon, { ICON } from '../components/AppIcon';
import useScrollToTop from '../hooks/useScrollToTop';
import { getServiceMeta, formatMoney, getServiceMode, getRequestDistanceLabel, getCityState, getVehicleTypeLabel } from '../utils/serviceUtils';
import { finishedAt, formatCurrency, getProviderEarnings, getTodayCompletedStats } from '../utils/estimateUtils';
import { useProvider } from '../ProviderContext';
import { bookingTimeLabel, searchTimeLeft, shortWhen, splitRequests } from '../utils/requestTime';
import BlueWaveFill from '../components/BlueWaveFill';
import { tourRef } from '../components/ProviderTour';
import OnlinePill from '../components/OnlinePill';
import BellButton from '../components/BellButton';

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

// Until the profile is sent for review: how much of the registration is done.
function ProfileSetupBanner({ onGoToProfile, registration }) {
  const all = registration && registration.done === registration.total;
  return (
    <TouchableOpacity style={styles.setupBanner} activeOpacity={0.88} onPress={onGoToProfile} accessibilityRole="button">
      <View style={styles.setupBannerIcon}>
        <AppIcon name="rocket-outline" size={20} color={ICON.primary} />
      </View>
      <View style={styles.setupBannerBody}>
        <Text style={styles.setupBannerTitle}>Finish registration</Text>
        <Text style={styles.setupBannerSub}>{registration ? (all ? 'All set: send your profile for review' : `${registration.done} of ${registration.total} done · then we review it`) : 'A few steps, then we review your profile'}</Text>
      </View>
      <View style={styles.setupBannerBtn}>
        <Text style={styles.setupBannerBtnText}>{all ? 'Send' : 'Continue'}</Text>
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

export default function HomeScreen({ online, setOnline, requests = [], requestAnim, acceptingId, pendingCount, activeJobs, activeJobList = [], completedOrders = [], scheduledJobs = [], onOpenRequest, onViewAll, allowScheduling, onAccept, onDecline, refreshControl, scrollSignal, verificationStatus, isDemo, profileComplete, registration = null, payoutsEnabled = true, onGoToProfile, onFinishRegistration, onSetUpPayouts, tourExample = false, tourOffer = false, onStartTour, onGoToEarnings, onGoToJobs, unreadNotifications = 0, onOpenNotifications }) {
  const { provider } = useProvider();
  const scrollRef = useScrollToTop(scrollSignal);
  const todayStats = getTodayCompletedStats(completedOrders, provider?.commissionRate);
  // Under today's money: what's still coming today (active jobs and today's
  // bookings), else yesterday, else this week (Monday on, as on Earnings).
  const rate = provider?.commissionRate;
  const earned = (order) => getProviderEarnings(order, null, order.additionalApprovals, null, rate).netEarnings || 0;
  const inProgress = [...activeJobList, ...scheduledJobs].reduce((acc, order) => acc + earned(order), 0);
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const yesterdayStart = new Date(dayStart); yesterdayStart.setDate(dayStart.getDate() - 1);
  const weekStart = new Date(dayStart); weekStart.setDate(dayStart.getDate() - ((dayStart.getDay() + 6) % 7));
  const earnedBetween = (from, to) => completedOrders
    .filter(o => { const d = new Date(finishedAt(o)); return d >= from && (!to || d < to); })
    .reduce((acc, o) => acc + earned(o), 0);
  const yesterdayTotal = earnedBetween(yesterdayStart, dayStart);
  const weekTotal = earnedBetween(weekStart, null);
  const revenueNote = isDemo ? '+ $380.00 in progress'
    : !online ? 'You\'re offline — go online to get requests'
      : inProgress > 0 ? `+ ${formatCurrency(inProgress)} in progress`
        : yesterdayTotal > 0 ? `Yesterday ${formatCurrency(yesterdayTotal)}`
          : weekTotal > 0 ? `This week ${formatCurrency(weekTotal)}`
            : 'No jobs yet today';
  // New requests: the one that runs out first, ticking.
  const [clock, setClock] = useState(Date.now());
  const waitingNow = splitRequests(requests).now;
  useEffect(() => {
    if (!waitingNow.length) return undefined;
    const timer = setInterval(() => setClock(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [waitingNow.length]);
  const firstLeft = waitingNow.length ? searchTimeLeft(waitingNow[0], clock) : null;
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
        meta: vehicle,
        when: shortWhen(finishedAt(order)),
        value: `+${formatCurrency(amount)}`,
      };
    });
  const [showDemoRequest, setShowDemoRequest] = useState(true);
  const [showDemoBooking, setShowDemoBooking] = useState(true);
  // On Home: the request for now with the least time left; the rest, and bookings, in Requests.
  const { now: nowRequests, bookings: bookingRequests } = splitRequests(requests);
  const featuredRequest = nowRequests[0] || null;
  const hasRealRequests = requests.length > 0;
  const showDemoPromo = isDemo && !hasRealRequests && !showDemoRequest && !showDemoBooking;
  // The same rule as Availability in Profile: a finished profile and a verified
  // account before going online.
  // Not sent for review yet (App.js registration, from ProfileScreen).
  const needsSetup = !isDemo && (!!registration || !profileComplete);
  // Approved but no payouts yet: requests can't reach them (the backend holds them back).
  const needsPayouts = !isDemo && !needsSetup && verificationStatus === 'verified' && !payoutsEnabled;
  const isLocked = !isDemo && (verificationStatus !== 'verified' || needsSetup || needsPayouts);
  const status = isLocked
    ? needsSetup
      ? { icon: 'construct-outline', color: '#EA580C', text: 'Finish your registration to go online.' }
      : needsPayouts
      ? { icon: 'card-outline', color: '#EA580C', text: 'You’re approved. Set up payouts to go online.' }
      : (verificationStatus === 'pending_review'
      ? { icon: 'time-outline', color: '#EA580C', text: "Account under review. You can go online once it's approved." }
      : verificationStatus === 'suspended'
      ? { icon: 'pause-circle-outline', color: '#DC2626', text: 'Account paused. Finish your active jobs; see Profile for why.' }
      : verificationStatus === 'rejected'
      ? { icon: 'alert-circle-outline', color: '#DC2626', text: 'Verification not approved. See Profile for what to fix.' }
      : { icon: 'lock-closed', color: '#5E646D', text: 'Upload your documents in Profile to go online.' })
    : online
      ? { icon: 'checkmark-circle', color: '#16A34A', text: "You're online and ready for requests" }
      : { icon: 'moon-outline', color: '#EA580C', text: "You're offline. You won't get new requests." };

  return (
    <>
    <ScrollView ref={scrollRef} style={[styles.container, styles.homeContainer]} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
      {/* The logo on the left; the online switch and the bell across from it. */}
      <View style={styles.header}>
      {/* PITWELL with PROVIDER under the word, as on Welcome. */}
      <View style={styles.logoBlock} accessible accessibilityLabel="PITWELL Provider">
        <Image source={require('../assets/brand/pitwell_light.png')} style={styles.logo} resizeMode="contain" />
        <View style={styles.logoSub}>
          {'PROVIDER'.split('').map((letter, i) => <Text key={i} style={styles.logoSubLetter}>{letter}</Text>)}
        </View>
      </View>
        <View style={styles.headerActions}>
          {/* Whether requests come in (components/OnlinePill). */}
          <View ref={tourRef('online')} collapsable={false}>
          <OnlinePill
            online={online}
            locked={isLocked}
            onPress={needsSetup ? () => (onFinishRegistration || onGoToProfile)?.() : needsPayouts ? () => (onSetUpPayouts || onGoToProfile)?.() : isLocked ? () => Alert.alert(
              verificationStatus === 'suspended' ? 'Account paused' : verificationStatus === 'rejected' ? 'Not approved' : 'Account not verified',
              verificationStatus === 'pending_review'
                ? "Your account is under review. You can go online once it's approved."
                : verificationStatus === 'suspended'
                ? "New requests are paused. Your active jobs work as usual. Open Profile to see why."
                : verificationStatus === 'rejected'
                ? 'Open Profile to see what to fix, then send it again.'
                : 'Upload your documents in Profile to activate your account and go online.',
              verificationStatus === 'pending_review'
                ? [{ text: 'OK' }]
                : [{ text: 'Not now', style: 'cancel' }, { text: 'Open profile', onPress: () => onGoToProfile && onGoToProfile() }]
            ) : () => setOnline(!online)}
          />
          </View>
          {/* The bell: notifications (screens/NotificationsScreen), with the unread count. */}
          <BellButton unread={unreadNotifications} onPress={onOpenNotifications} />
        </View>
      </View>

      {/* What the switch means right now. */}
      <View style={styles.statusLine}>
        <AppIcon name={status.icon} size={18} color={status.color} />
        <Text style={styles.statusText}>{status.text}</Text>
      </View>

      {/* After "Later" on the tour's first card (components/ProviderTour). */}
      {tourOffer && (
        <TouchableOpacity style={styles.setupBanner} activeOpacity={0.88} onPress={onStartTour} accessibilityRole="button">
          <View style={styles.setupBannerIcon}>
            <AppIcon name="information-circle-outline" size={20} color={ICON.primary} />
          </View>
          <View style={styles.setupBannerBody}>
            <Text style={styles.setupBannerTitle}>Take the tour</Text>
            <Text style={styles.setupBannerSub}>A 1-minute look at how Pitwell works</Text>
          </View>
          <View style={styles.setupBannerBtn}>
            <Text style={styles.setupBannerBtnText}>Start</Text>
            <AppIcon name="chevron-forward" size={14} color={ICON.chevron} />
          </View>
        </TouchableOpacity>
      )}

      {needsSetup && <ProfileSetupBanner registration={registration} onGoToProfile={onFinishRegistration || onGoToProfile} />}
      {profileComplete && !isDemo && verificationStatus === 'verified' && !payoutsEnabled && <PayoutsSetupBanner onGoToProfile={onSetUpPayouts || onGoToProfile} />}

      {/* Today's revenue: what the provider earned today, the first thing they look for. */}
      <TouchableOpacity style={[styles.revenueCard, !online && !isDemo && styles.revenueCardOffline]} activeOpacity={0.9} onPress={onGoToEarnings}>
        <BlueWaveFill />
        <View style={styles.revenueBody}>
          <Text style={styles.revenueLabel}>Today's revenue</Text>
          <Text style={styles.revenueValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {isDemo ? '$1,240.00' : formatCurrency(todayStats.total)}
          </Text>
          <Text style={[styles.revenueMeta, !online && !isDemo && styles.revenueMetaOffline]} numberOfLines={1}>{revenueNote}</Text>
        </View>
        {/* The coins on their own gradient square, over the wave (as in the design). */}
        <View style={styles.revenueIcon}>
          <Svg style={StyleSheet.absoluteFill} viewBox="0 0 10 10" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="revIcon" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#66A6EE" />
                <Stop offset="0.45" stopColor="#2F86E8" />
                <Stop offset="1" stopColor="#0756BB" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="10" height="10" fill="url(#revIcon)" />
          </Svg>
          <CoinsIcon size={30} color="#FFFFFF" />
        </View>
      </TouchableOpacity>

      {/* As the figures on Earnings: one card, three equal columns with thin lines
          between them, the number first; each opens its place. */}
      <View style={styles.tiles}>
        <Tile title="New requests" value={pendingCount} icon="tab-requests-outline" tint="#0053AD" alert={pendingCount > 0} note={firstLeft?.text && firstLeft.text !== 'Just now' ? firstLeft.text : ''} noteSoon={!!firstLeft?.soon} onPress={() => onViewAll && onViewAll()} />
        <View style={styles.tileLine} />
        <Tile title="Active jobs" value={activeJobs} icon="tab-jobs-outline" tint="#0053AD" onPress={() => onGoToJobs && onGoToJobs('active')} />
        <View style={styles.tileLine} />
        <Tile title="Done today" value={isDemo ? 8 : todayStats.count} icon="home-done-today" tint="#16A34A" valueColor="#16A34A" onPress={() => onGoToJobs && onGoToJobs('completed')} />
      </View>

      {/* The tour's example request: drawn here only, nothing on the server. */}
      {tourExample && (
        <View ref={tourRef('example')} collapsable={false} pointerEvents="none">
          <IncomingRequest order={DEMO_INCOMING_REQUEST} accepting={false} onOpen={() => {}} onAccept={() => {}} onDecline={() => {}} allowScheduling={false} />
          <View style={styles.exampleBadge}><Text style={styles.exampleBadgeText}>Example</Text></View>
        </View>
      )}

      {/* A new request (and bookings waiting, the demo previews) under the day's figures. */}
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
          {nowRequests.length > 1 && (
            <TouchableOpacity style={styles.viewAllBtn} onPress={() => onViewAll && onViewAll('now')} activeOpacity={0.84}>
              <Text style={styles.viewAllText}>View all requests</Text>
              <View style={styles.viewAllBadge}><Text style={styles.viewAllBadgeText}>{nowRequests.length}</Text></View>
            </TouchableOpacity>
          )}
        </>
      )}

      {/* Bookings waiting for an answer: a line to them in Requests. */}
      {bookingRequests.length > 0 && (
        <TouchableOpacity style={styles.bookingsLine} onPress={() => onViewAll && onViewAll('bookings')} activeOpacity={0.85}>
          <View style={styles.bookingsIcon}><AppIcon name="calendar-outline" size={18} color="#008DDC" /></View>
          <Text style={styles.bookingsText}>
            {bookingRequests.length} booking{bookingRequests.length === 1 ? '' : 's'} waiting for your answer
          </Text>
          <AppIcon name="chevron-forward" size={18} color="#008DDC" />
        </TouchableOpacity>
      )}

      {showDemoPromo && (
        <View style={styles.demoPromoWrap}>
          <Text style={styles.demoPromoHeading}>Preview incoming requests</Text>
          <TouchableOpacity style={styles.demoPromoCard} activeOpacity={0.86} onPress={() => setShowDemoRequest(true)}>
            <View style={[styles.demoPromoIcon, { backgroundColor: '#FFF0E6' }]}>
              <AppIcon name="navigate-outline" size={20} color="#0053AD" />
            </View>
            <View style={styles.demoPromoInfo}>
              <Text style={styles.demoPromoTitle}>Mobile Service request</Text>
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

      {/* Only when there are bookings (none: the block is hidden, not an empty card). */}
      {(isDemo || scheduledJobs.length > 0) && (
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Today's schedule</Text>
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
          <Text style={styles.softBtnText}>View schedule</Text>
          <AppIcon name="chevron-forward" size={16} color="#0053AD" />
        </TouchableOpacity>
      </View>
      )}

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent activity</Text>
          {recentActivity.length > 0 && (
            <TouchableOpacity style={styles.linkRow} activeOpacity={0.7} onPress={() => onGoToJobs && onGoToJobs('completed')}>
              <Text style={styles.linkText}>View all</Text>
              <AppIcon name="chevron-forward" size={14} color="#0053AD" />
            </TouchableOpacity>
          )}
        </View>
        {/* Rows of one height, a hairline from the text on (not under the icon);
            the amount and when it was, right-aligned, on the right. */}
        {isDemo ? DEMO_ACTIVITY.map((item, index) => (
          <View key={item.title}>
            {index > 0 && <View style={styles.activityDivider} />}
            <View style={styles.activityRow}>
              <View style={styles.activityIcon}>
                <AppIcon name={item.icon} size={20} color={item.color} />
              </View>
              <View style={styles.activityInfo}>
                <Text style={styles.activityTitle} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.activityMeta} numberOfLines={1}>{item.meta}</Text>
              </View>
              <View style={styles.activityRight}>
                <Text style={[styles.activityValue, item.valueColor && { color: item.valueColor }]}>{item.value}</Text>
              </View>
            </View>
          </View>
        )) : recentActivity.length ? recentActivity.map((item, index) => (
          <View key={item.key}>
            {index > 0 && <View style={styles.activityDivider} />}
            <View style={styles.activityRow}>
              <View style={styles.activityIcon}>
                <ProblemIcon order={item.order} fallback={item.fallbackIcon} size={20} color={ICON.primary} />
              </View>
              <View style={styles.activityInfo}>
                <Text style={styles.activityTitle} numberOfLines={1}>{item.title}</Text>
                {!!item.meta && <Text style={styles.activityMeta} numberOfLines={1}>{item.meta}</Text>}
              </View>
              <View style={styles.activityRight}>
                <Text style={[styles.activityValue, styles.activityEarned]}>{item.value}</Text>
                {!!item.when && <Text style={styles.activityWhen}>{item.when}</Text>}
              </View>
            </View>
          </View>
        )) : (
          // No finished jobs yet: what will show here, and how to get there.
          <View style={styles.activityEmpty}>
            <View style={styles.activityEmptyIcon}>
              <AppIcon name="receipt" size={24} color="#8A94A3" />
            </View>
            <Text style={styles.activityEmptyTitle}>No completed jobs yet</Text>
            <Text style={styles.activityEmptyText}>
              {online ? 'Jobs you finish and what you earn will show up here.' : 'Go online to get requests. Jobs you finish will show up here.'}
            </Text>
          </View>
        )}
      </View>
    </ScrollView>

    </>
  );
}


const INCOMING_MODE = {
  mobile: { color: '#0053AD', borderColor: 'rgba(0,83,173,0.42)', icon: 'navigate-outline',  label: 'Mobile Service', sub: 'On-site',   locIcon: 'location-outline'  },
  shop:   { color: '#008DDC', borderColor: 'rgba(0,141,220,0.35)',  icon: 'business-outline', label: 'Shop',    sub: 'Customer drops off',       locIcon: 'storefront-outline' },
};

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
            <Text style={styles.newBadgeText}>{isScheduledBooking ? 'Appointment' : mode.label}</Text>
          </View>
          <Text style={styles.incomingLabel}>{isScheduledBooking ? 'Booking request' : 'New request'}</Text>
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
          {/* As the Jobs and Requests cards: the vehicle, then where (and how far), each with its small icon. */}
          {!!vehicle && (
            <View style={styles.incomingMetaRow}>
              <AppIcon name="car-outline" size={12} color="#5E646D" />
              <Text style={styles.incomingMeta} numberOfLines={1}>{vehicle}</Text>
            </View>
          )}
          <View style={styles.incomingMetaRow}>
            <AppIcon name={mode.locIcon} size={12} color="#5E646D" />
            <Text style={styles.incomingMeta} numberOfLines={1}>{address}{!isShop && distance ? ` · ${distance}` : ''}</Text>
          </View>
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
// alert: something waits for the provider (new requests): the tile stands out,
// with note under its title (the time left to answer).
function Tile({ title, value, icon, tint, valueColor = '#001941', onPress, alert, note, noteSoon }) {
  return (
    <TouchableOpacity style={[styles.tile, alert && styles.tileAlert]} activeOpacity={0.7} onPress={onPress}>
      {/* As the rows on Profile: the line icon on its own, no square behind it. */}
      <View style={styles.tileIcon}>
        <AppIcon name={icon} size={26} color={tint} />
      </View>
      <View style={styles.tileText}>
        <Text style={[styles.tileValue, { color: alert ? tint : valueColor }]}>{Number(value) || 0}</Text>
        <Text style={[styles.tileTitle, alert && styles.tileTitleAlert]} numberOfLines={2}>{title}</Text>
        {!!note && <Text style={[styles.tileNote, noteSoon && styles.tileNoteSoon]} numberOfLines={1}>{note}</Text>}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  exampleBadge: { position: 'absolute', top: -9, left: 14, zIndex: 2, backgroundColor: '#001941', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  exampleBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  container: { flex: 1, backgroundColor: '#020C1A' },
  homeContainer: { backgroundColor: '#FBFCFE' },
  homeTitle: { color: '#001941' },
  content: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 112 },
  header: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title: { color: '#fff', fontSize: 26, lineHeight: 32, fontWeight: '800' },
  // PITWELL logo (3000 × 512); PROVIDER spread under the word (28%–98% of the width).
  logoBlock: { width: 128 },
  logo: { width: 128, height: 22 },
  logoSub: { marginLeft: 38, width: 85, marginTop: 1, flexDirection: 'row', justifyContent: 'space-between' },
  logoSubLetter: { color: '#008DDC', fontSize: 9, fontWeight: '800' },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  statusText: { flex: 1, color: '#5E646D', fontSize: 14, lineHeight: 19, fontWeight: '500' },
  revenueCard: { borderRadius: 20, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 22, marginBottom: 12, backgroundColor: '#0053AD', shadowColor: '#0053AD', shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  revenueBody: { flex: 1, minWidth: 0 },
  revenueLabel: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', opacity: 0.95 },
  revenueValue: { color: '#FFFFFF', fontSize: 38, lineHeight: 46, fontWeight: '800', marginTop: 4 },
  revenueMeta: { color: '#D6E8FB', fontSize: 13, fontWeight: '600', marginTop: 4 },
  revenueCardOffline: { opacity: 0.62 },
  revenueMetaOffline: { color: '#FFFFFF', fontWeight: '700' },
  revenueIcon: { width: 56, height: 56, borderRadius: 15, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)', alignItems: 'center', justifyContent: 'center', marginLeft: 12 },
  tiles: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#EEF1F5', paddingVertical: 14, paddingHorizontal: 6, marginBottom: 12, shadowColor: '#0B2545', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  tileLine: { width: 1, alignSelf: 'stretch', marginVertical: 2, backgroundColor: '#E1E4E8' },
  tile: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 4 },
  tileText: { flexShrink: 1, minWidth: 0 },
  tileIcon: { width: 28, height: 36, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { color: '#5E646D', fontSize: 11, lineHeight: 14, fontWeight: '500', marginTop: 0 },
  tileAlert: { backgroundColor: '#EEF5FF', borderRadius: 10, paddingVertical: 8, marginVertical: -8 },
  tileTitleAlert: { color: '#0053AD', fontWeight: '700' },
  tileNote: { color: '#0053AD', fontSize: 10, lineHeight: 13, fontWeight: '700', marginTop: 1 },
  tileNoteSoon: { color: '#D97706' },
  tileValue: { fontSize: 24, lineHeight: 28, fontWeight: '800' },
  softBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#EAF2FC', borderRadius: 12, paddingVertical: 12, marginTop: 6 },
  softBtnText: { color: '#0053AD', fontSize: 15, fontWeight: '700' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  greeting: { color: '#fff', fontSize: 19, lineHeight: 24, fontWeight: '700', marginBottom: 4 },
  incomingCard: { borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1.6, padding: 12, paddingLeft: 15, marginBottom: 10, shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 7 }, elevation: 4, overflow: 'hidden' },
  incomingStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  incomingModeText: { fontSize: 11, fontWeight: '700' },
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
  incomingMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  incomingMeta: { color: '#5E646D', fontSize: 12, lineHeight: 16, flexShrink: 1 },
  incomingPriceBox: { width: 70, alignItems: 'flex-end' },
  incomingPrice: { color: '#0053AD', fontSize: 22, lineHeight: 26, fontWeight: '800' },
  incomingEta: { color: '#5E646D', fontSize: 10, lineHeight: 14, fontWeight: '700', textAlign: 'right' },
  incomingActions: { flexDirection: 'row', gap: 8 },
  reviewRequestBtn: { flex: 1, height: 40, borderRadius: 20, backgroundColor: '#0053AD', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  reviewRequestText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  viewAllBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#0053AD', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 10 },
  bookingsLine: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#CFE6F7', paddingHorizontal: 12, paddingVertical: 11, marginBottom: 12 },
  bookingsIcon: { width: 32, height: 32, borderRadius: 9, backgroundColor: '#E6F4FC', alignItems: 'center', justifyContent: 'center' },
  bookingsText: { flex: 1, color: '#001941', fontSize: 14, fontWeight: '700' },
  viewAllText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  viewAllBadge: { backgroundColor: 'rgba(255,255,255,0.25)', borderRadius: 10, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  viewAllBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  demoPromoWrap: { gap: 8, marginBottom: 10 },
  demoPromoHeading: { color: '#9CA3AF', fontSize: 11, fontWeight: '700', marginLeft: 2, marginBottom: 2 },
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
  // As the list titles on Earnings.
  sectionTitle: { color: '#001941', fontSize: 16, lineHeight: 21, fontWeight: '700' },
  linkText: { color: '#0053AD', fontSize: 13, fontWeight: '600' },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: '#E1E4E8' },
  timeText: { width: 78, color: '#001941', fontSize: 14, fontWeight: '600' },
  timelineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#0053AD' },
  scheduleRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 12 },
  scheduleInfo: { flex: 1, minWidth: 0 },
  scheduleTitle: { color: '#001941', fontSize: 14, fontWeight: '600', marginBottom: 3 },
  scheduleVehicle: { color: '#5E646D', fontSize: 12, fontWeight: '600' },
  etaText: { color: '#0053AD', fontSize: 13, fontWeight: '800' },
  activityRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  activityDivider: { height: StyleSheet.hairlineWidth, backgroundColor: '#E1E4E8', marginLeft: 52 },
  activityIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#F3F6FA', alignItems: 'center', justifyContent: 'center' },
  activityInfo: { flex: 1, minWidth: 0 },
  activityEmpty: { alignItems: 'center', paddingTop: 14, paddingBottom: 10, paddingHorizontal: 16 },
  activityEmptyIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#F3F6FA', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  activityEmptyTitle: { color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  activityEmptyText: { color: '#5E646D', fontSize: 12, lineHeight: 17, marginTop: 4, textAlign: 'center', maxWidth: 260 },
  activityRight: { alignItems: 'flex-end', marginLeft: 8 },
  activityWhen: { color: '#8A94A3', fontSize: 12, lineHeight: 16, marginTop: 2 },
  activityTitle: { color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '600' },
  activityMeta: { color: '#5E646D', fontSize: 12, lineHeight: 16, marginTop: 2 },
  activityValue: { color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  activityEarned: { color: '#16A34A' },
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
