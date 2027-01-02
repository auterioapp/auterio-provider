import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, AppState, Dimensions, Easing, Linking, Modal, PanResponder, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { stopEnRouteSharing } from './backgroundLocation';
import * as Device from 'expo-device';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ProviderTour, { tourRef } from './components/ProviderTour';
import * as SecureStore from 'expo-secure-store';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import WelcomeScreen from './screens/WelcomeScreen';
import AuthScreen from './screens/AuthScreen';
import BusinessInfoScreen from './screens/BusinessInfoScreen';
import PhoneCodeScreen from './screens/PhoneCodeScreen';
import HomeScreen from './screens/HomeScreen';
import EarningsScreen from './screens/EarningsScreen';
import ProfileScreen from './screens/ProfileScreen';
import RequestsScreen from './screens/RequestsScreen';
import RequestDetailScreen from './screens/RequestDetailScreen';
import ShopRequestDetailScreen from './screens/ShopRequestDetailScreen';
import { getServiceMode } from './utils/serviceUtils';
import JobsScreen from './screens/JobsScreen';
import JobDetailScreen from './screens/JobDetailScreen';
import { getJobProgressIndex } from './utils/jobUtils';
import { isPaidCancellation } from './utils/estimateUtils';
const DROP_EASING = Easing.bezier(0.22, 1, 0.36, 1);
// iOS 26: the drop is real Liquid Glass, as on a switch; elsewhere white glass drawn by hand.
const LIQUID_GLASS = isLiquidGlassAvailable();
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { API_URL, TAB_BAR_PADDING, TAB_INDICATOR_EXTRA_WIDTH, TAB_INDICATOR_DROP_SCALE, TABS, ACTIVE_SHOP_STATUSES } from './constants';

import { getServiceMeta, getRequestLocation, getBackendStatusFromWorkflowStage, jobStatusRank, getDiagnosisSchema } from './utils/serviceUtils';
import { loadPricing, savePricing, DEFAULT_PRICING } from './utils/pricingStore';
import { loadTaxRate } from './utils/taxRate';
import { setAuthFailureHandler as setApiAuthFailureHandler } from './apiClient';
import { ProviderContextProvider, useProvider } from './ProviderContext';
import styles from './appStyles';
import { pulseTabChange } from './utils/haptics';
import { fetchJson, setAuthToken, setRefreshToken, setOnAuthFailure } from './jobApiClient';
import JobPopupScreen from './screens/JobPopupScreen';
import NotificationsScreen from './screens/NotificationsScreen';
import { loadUnreadCount, markNotificationsRead } from './utils/notificationsApi';
import Tab from './components/Tab';
import DeclineBookingModal from './components/modals/DeclineBookingModal';
import CounterOfferModal from './components/modals/CounterOfferModal';
import AppointmentModal from './components/modals/AppointmentModal';

const DEMO_EMAIL = 'auterioapp@gmail.com';

Text.defaultProps = Text.defaultProps || {};
Text.defaultProps.allowFontScaling = false;

// Show new requests and updates as banners even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

async function registerPushToken(providerId) {
  if (!Device.isDevice) return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    console.log('Push notifications disabled: no EAS projectId (set EAS_PROJECT_ID).');
    return;
  }
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return;
    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    const pushToken = tokenData.data;
    await fetchJson(`${API_URL}/profiles/${providerId}/push-token`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pushToken }),
    });
  } catch (e) {
    console.log('Push token registration failed:', e.message);
  }
}


// order.shopStatus only ever exists locally (set by updateShopStep while the app is
// open) — it is never persisted to the backend. Whenever a job is (re)built from a
// fresh server response (initial load, polling), shopStatus is missing and must be
// derived from the real order.status, otherwise ShopRequestDetailScreen falls back
// to 'scheduled' and shows stale step buttons even though work has already started.
const SHOP_STATUS_FROM_ORDER_STATUS = {
  arrived: 'checked_in',
  inspection: 'inspection',
  estimate_sent: 'waiting_approval',
  estimate_approved: 'in_progress',
  in_progress: 'in_progress',
  completed: 'completed',
};

// jobWorkflows[job.id] (the step on the job and what was entered on it: answers,
// estimate lines, notes) is kept on this phone per provider (@job_workflows_<id>),
// so a restart opens the same step with the same entries. Missing (another phone,
// or the customer moved the order on), or behind the order's real status, the step
// comes from the status instead.
const MOBILE_STAGE_FROM_STATUS = {
  en_route: 'route',
  arrived: 'arrived',
  inspection: 'diagnosis',
  estimate_sent: 'approval',
  in_progress: 'working',
};


// The step a swipe back leads to (JobPopupScreen goBack); steps without one
// (waiting for the customer, working, completing) don't swipe.
const JOB_PREVIOUS_STAGE = { route: 'accepted', arrived: 'route', diagnosis: 'arrived', estimate: 'diagnosis' };

// The diagnosis as the customer reads it: each answered check as { label, value }
// in words, and the measured value with its unit. Unanswered checks are left out.
function diagnosisInWords(job, workflow) {
  if (!job) return {};
  const schema = getDiagnosisSchema(job) || {};
  const answers = workflow.diagnosisAnswers || {};
  const checks = (schema.checks || [])
    .map(check => {
      const option = (check.options || []).find(item => item.value === answers[check.key]);
      return option ? { key: check.key, label: check.label, value: option.label } : null;
    })
    .filter(Boolean);
  const reading = String(workflow.batteryVoltage || '').trim();
  const metric = schema.metric && reading
    ? { label: schema.metric.label, value: reading, unit: schema.metric.unit || '' }
    : null;
  return { checks, ...(metric ? { metric } : {}) };
}

function normalizeOrderToJob(order) {
  const serviceMeta = getServiceMeta(order);
  const requestId = order.id || order._id || `local-${Date.now()}`;
  const number = order.number || String(requestId).replace(/\D/g, '').slice(-5) || '12345';
  const customerName = order.customer?.name || order.contactInfo?.name || 'Customer';
  const initials = customerName.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase() || 'CU';
  // A job priced with this provider's rates (payment.providerPrice) shows that price.
  const offered = order.payment?.providerPrice;
  const total = Number(order.payment?.total || offered?.work || offered?.workMin || order.payment?.totalHeld || order.payment?.priceMax || order.price || order.total || 0);
  const shopStatus = order.shopStatus || (getServiceMode(order) === 'shop' ? SHOP_STATUS_FROM_ORDER_STATUS[order.status] : undefined);
  // approvedTotal/approveOptional/estimateApprovedAt/additionalApprovals live under
  // orderContext on the backend but are read as top-level job fields in the provider
  // UI — same fallback pattern as shopStatus, otherwise they vanish on every poll.
  const approvedTotal = order.approvedTotal ?? order.orderContext?.approvedTotal ?? null;
  const approveOptional = order.approveOptional ?? order.orderContext?.approveOptional ?? null;
  const estimateApprovedAt = order.estimateApprovedAt || order.orderContext?.estimateApprovedAt || null;
  const additionalApprovals = order.additionalApprovals || order.orderContext?.additionalApprovals || [];

  return {
    ...order,
    id: requestId,
    number,
    status: order.status && order.status !== 'pending' ? order.status : 'accepted',
    shopStatus,
    approvedTotal,
    approveOptional,
    estimateApprovedAt,
    additionalApprovals,
    eta: order.tracking?.eta || order.eta || null,
    accent: order.accent || '#0053AD',
    icon: order.icon || serviceMeta.icon,
    customer: {
      id: order.customer?.id || null,
      name: customerName,
      initials,
      phone: order.customer?.phone || order.contactInfo?.phone || '',
      email: order.customer?.email || order.contactInfo?.email || '',
      phoneVerified: !!order.customer?.phoneVerified,
    },
    service: {
      ...(order.service || {}),
      type: order.service?.type || serviceMeta.title,
      icon: order.service?.icon || serviceMeta.icon,
    },
    vehicle: {
      make: order.vehicle?.make || '',
      model: order.vehicle?.model || '',
      year: order.vehicle?.year || '',
      vin: order.vehicle?.vin,
      color: order.vehicle?.color || '',
      plate: order.vehicle?.plate || '',
      powertrain: order.vehicle?.powertrain,
    },
    pickup: {
      ...(order.pickup || {}),
      address: order.pickup?.address || getRequestLocation(order),
    },
    payment: {
      ...(order.payment || {}),
      total,
    },
    customerNote: order.customerNote || order.orderContext?.customerNote || 'No note provided',
    createdAt: order.acceptedAt || order.createdAt || order.date || new Date().toISOString(),
  };
}

function isBookingOrder(order) {
  return !!order && (
    order.status === 'scheduled_pending' ||
    order.status === 'scheduled' ||
    order.status === 'confirmed' ||
    order.isScheduledRequest ||
    !!order.scheduledAt
  );
}

const DEMO_JOBS = [
  { id: 'demo-job-001', status: 'on_the_way', eta: '12 min', icon: 'car-outline', service: { type: 'Oil Change' }, vehicle: { year: '2021', make: 'Toyota', model: 'Camry' }, pickup: { address: '142 Maple St, Austin TX' }, payment: { total: 89 }, distance: '3.2 mi' },
  { id: 'demo-job-002', status: 'waiting_approval', icon: 'construct-outline', service: { type: 'Brake Inspection' }, vehicle: { year: '2019', make: 'Honda', model: 'Civic' }, pickup: { address: '78 Oak Ave, Austin TX' }, payment: { total: 210 }, distance: '1.8 mi' },
  { id: 'demo-job-003', status: 'inspection', icon: 'flash-outline', service: { type: 'Battery Replacement' }, vehicle: { year: '2020', make: 'Ford', model: 'F-150' }, pickup: { address: '500 Congress Ave, Austin TX' }, payment: { total: 145 }, distance: '5.1 mi' },
  { id: 'demo-job-004', status: 'scheduled', appointmentTime: 'Tomorrow, 10:00 AM', icon: 'calendar-outline', service: { type: 'Full Service' }, vehicle: { year: '2022', make: 'BMW', model: '3 Series' }, pickup: { address: '310 Lamar Blvd, Austin TX' }, payment: { total: 320 } },
  { id: 'demo-job-005', status: 'scheduled', appointmentTime: 'Thu, Jul 10 · 2:00 PM', icon: 'calendar-outline', service: { type: 'Tire Rotation' }, vehicle: { year: '2018', make: 'Chevrolet', model: 'Silverado' }, pickup: { address: '900 S 1st St, Austin TX' }, payment: { total: 60 } },
  { id: 'demo-job-006', status: 'completed', icon: 'checkmark-circle-outline', service: { type: 'AC Diagnostics' }, vehicle: { year: '2017', make: 'Nissan', model: 'Altima' }, pickup: { address: '25 W 6th St, Austin TX' }, payment: { total: 175 }, distance: '2.4 mi' },
  { id: 'demo-job-007', status: 'completed', icon: 'checkmark-circle-outline', service: { type: 'Engine Tune-Up' }, vehicle: { year: '2016', make: 'Hyundai', model: 'Elantra' }, pickup: { address: '602 E 11th St, Austin TX' }, payment: { total: 230 }, distance: '4.0 mi' },
];

function AppInner() {
  const { provider, updateProvider, resetProvider, applyProviderUser } = useProvider();
  const [authState, setAuthState] = useState('loading');
  const pendingBusinessType = useRef('mobile');
  const pendingCredentials = useRef(null);
  const [businessInfoLoading, setBusinessInfoLoading] = useState(false);
  // Sign-up: the business answers wait here while the phone code is entered.
  const pendingBusiness = useRef(null);
  const [signupDevCode, setSignupDevCode] = useState(null);
  // The Home switch, kept on the server (PATCH /profiles/:id/online): offline,
  // no new open requests reach the provider, as a list or a push. Shown at once,
  // put back if the server didn't take it.
  const [online, setOnlineState] = useState(false);
  const setOnline = (value) => {
    const next = !!value;
    // No requests reach a provider without payouts (backend push.js, PATCH /online
    // refuses it too), so going online waits for them, from every switch.
    if (next && !isDemo && verificationStatus === 'verified' && !payoutsEnabled) {
      Alert.alert('Set up payouts', 'Add your bank account to get paid, then you can go online.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Set up', onPress: openPayouts },
      ]);
      return;
    }
    setOnlineState(next);
    if (isDemo || !provider.id) return;
    fetchJson(`${API_URL}/profiles/${provider.id}/online`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ online: next }),
    })
      .then(() => loadRequests())
      .catch((error) => {
        setOnlineState(!next);
        // 409: the server says why (not approved yet, or no payouts).
        showToast(error?.status === 409 && error?.message ? error.message : next ? "Couldn't go online. Check your connection." : "Couldn't go offline. Check your connection.", 'error');
      });
  };
  const [providerLiveCoord, setProviderLiveCoord] = useState(null);
  const [activeScreen, setActiveScreen] = useState('home');
  const [activeTab, setActiveTab] = useState('home');
  const [previewTab, setPreviewTab] = useState('home');
  const [screenResetNonce, setScreenResetNonce] = useState(0);
  const [tabBarWidth, setTabBarWidth] = useState(0);
  const [jobsInitialTab, setJobsInitialTab] = useState(null);
  // Requests' tab: 'now' (requests for now) or 'bookings' (appointments waiting for an answer).
  const [requestFilter, setRequestFilter] = useState('now');
  const [requests, setRequests] = useState([]);
  const [requestsLoaded, setRequestsLoaded] = useState(false);
  const [acceptedJobs, setAcceptedJobs] = useState([]);
  // Background location (backgroundLocation.js) only while a job is on the way.
  const anyJobOnTheWay = acceptedJobs.some(job => job.status === 'en_route');
  useEffect(() => { if (!anyJobOnTheWay) stopEnRouteSharing(); }, [anyJobOnTheWay]);
  const [acceptedRequestIds, setAcceptedRequestIds] = useState([]);
  const dismissedRealIdsRef = useRef([]);
  const [acceptingId, setAcceptingId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [selectedJob, setSelectedJob] = useState(null);
  // The bell: its feed and how many are unread (backend routes/notifications.js).
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [providerType, setProviderType] = useState('mobile');
  const providerTypeRef = useRef('mobile');
  // Offers Towing (Services): a shop with a tow truck gets open tow requests too.
  const towingRef = useRef(false);
  const [counterModalOrder, setCounterModalOrder] = useState(null);
  const [declineModalOrder, setDeclineModalOrder] = useState(null);
  const [allowScheduling, setAllowScheduling] = useState(false);
  const [appointmentOrder, setAppointmentOrder] = useState(null);
  const [jobWorkflows, setJobWorkflows] = useState({});
  // Where this provider's workflows are kept on the phone (null: signed out, or demo).
  const workflowsKeyRef = useRef(null);
  const loadSavedWorkflows = async (providerId) => {
    const key = `@job_workflows_${providerId}`;
    workflowsKeyRef.current = key;
    try {
      const saved = JSON.parse(await AsyncStorage.getItem(key) || '{}');
      // What happened since the app started wins over what was saved.
      if (saved && typeof saved === 'object') setJobWorkflows(current => ({ ...saved, ...current }));
    } catch {}
  };
  // Saved a moment after each change (several changes in a row: one write).
  useEffect(() => {
    const key = workflowsKeyRef.current;
    if (!key) return undefined;
    const timer = setTimeout(() => {
      AsyncStorage.setItem(key, JSON.stringify(jobWorkflows)).catch(() => {});
    }, 400);
    return () => clearTimeout(timer);
  }, [jobWorkflows]);
  // Highest step a job has reached: its status on the server or a step sent since.
  const sentJobRank = useRef({});
  const reachedJobRank = (jobId) => {
    const job = selectedJob && String(selectedJob.id) === String(jobId) ? selectedJob : null;
    return Math.max(jobStatusRank(job?.status), sentJobRank.current[jobId] ?? -1);
  };
  // The open job's "back one step" (JobPopupScreen fills it in), for the Android
  // back button and the swipe to the previous step.
  const jobBackRef = useRef(null);
  // Swiping right shows the previous step, like the Jobs tabs (SwipePager): it
  // lies to the left of the current one in a paging ScrollView. Landing on it
  // makes it the current step (jobBackRef), and the pager moves back under it.
  const jobPagerRef = useRef(null);
  const [jobPagerWidth, setJobPagerWidth] = useState(0);
  const jobPagerHasPrevious = useRef(false);
  const keepJobPagerOnCurrent = () => {
    if (jobPagerWidth) jobPagerRef.current?.scrollTo({ x: jobPagerHasPrevious.current ? jobPagerWidth : 0, animated: false });
  };
  const getJobWorkflowFor = (job) => {
    const existing = jobWorkflows[job?.id];
    const fallbackStage = MOBILE_STAGE_FROM_STATUS[job?.status];
    if (existing?.stage) {
      const stageStatus = getBackendStatusFromWorkflowStage(existing.stage);
      const behind = fallbackStage && stageStatus && jobStatusRank(job.status) > jobStatusRank(stageStatus);
      return behind ? { ...existing, stage: fallbackStage } : existing;
    }
    return fallbackStage ? { ...existing, stage: fallbackStage } : (existing || {});
  };
  const [toastMsg, setToastMsg] = useState(null);
  // 'success' (green check), 'error' (orange alert) or 'info' (blue i).
  const [toastKind, setToastKind] = useState('success');
  const toastAnim = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef(null);
  const requestAnim = useRef(new Animated.Value(0)).current;
  const tabIndicatorX = useRef(new Animated.Value(0)).current;
  const tabIndicatorDrop = useRef(new Animated.Value(1)).current;
  // The drop, as on a switch: under the finger the plate swells (height too)
  // and turns to white glass; it stretches with the speed and settles on release.
  const tabIndicatorLift = useRef(new Animated.Value(1)).current;
  const tabIndicatorGlass = useRef(new Animated.Value(0)).current;
  // Liquid Glass can't fade by opacity: its style switches, animated by the system.
  const [tabGlassOn, setTabGlassOn] = useState(false);
  // The icon under the drop grows a little, as under a lens: how much (0 at rest),
  // spread by the drop's position, so the finger's move re-renders nothing.
  const tabIconZoom = useRef(new Animated.Value(0)).current;
  const tabDragIndex = useRef(null);
  const tabIsDragging = useRef(false);
  const tabBarRef = useRef(null);
  const tabBarPageX = useRef(0);
  const tabIndicatorPosition = useRef(0);
  const tabIndicatorTarget = useRef(0);
  const tabDragFrame = useRef(null);
  const appStateRef = useRef(AppState.currentState);

  const [isDemo, setIsDemo] = useState(false);
  const [completedOrders, setCompletedOrders] = useState([]);

  const dashboardRequests = requests;
  // A price the customer hasn't taken yet stays in Requests (with its countdown), not
  // in Jobs: the job is the provider's only once the customer accepts.
  const offerJobs = useMemo(() => acceptedJobs.filter(job => job.status === 'awaiting_customer'), [acceptedJobs]);
  const jobsTaken = useMemo(() => acceptedJobs.filter(job => job.status !== 'awaiting_customer'), [acceptedJobs]);
  const providerJobs = useMemo(() => isDemo ? [...DEMO_JOBS, ...jobsTaken] : [...jobsTaken, ...completedOrders], [jobsTaken, completedOrders, isDemo]);
  const activeJobList = useMemo(() => providerJobs.filter(job =>
    ACTIVE_SHOP_STATUSES.includes(job.shopStatus) ||
    (job.status !== 'completed' && job.status !== 'scheduled' && job.status !== 'confirmed' && job.status !== 'proposed' && job.status !== 'cancelled' && job.status !== 'declined')
  ), [providerJobs]);
  const activeJobs = activeJobList.length;
  const pendingCount = dashboardRequests.length;
  const todayScheduledJobs = useMemo(() => {
    if (isDemo) return [];
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setDate(end.getDate() + 1);
    return acceptedJobs
      .filter(job => ['scheduled', 'confirmed', 'proposed'].includes(job.status) && job.scheduledAt)
      .filter(job => { const d = new Date(job.scheduledAt); return d >= start && d < end; })
      .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  }, [acceptedJobs, isDemo]);
  const tabWidth = tabBarWidth ? (tabBarWidth - TAB_BAR_PADDING * 2) / TABS.length : 0;
  // The menu's animation nodes, made once per size: nodes rebuilt on a render (the
  // glass switching on under the finger) lose a running animation.
  const tabNodes = useMemo(() => {
    const w = tabWidth || 1;
    const lit = TABS.map((_, i) => tabIndicatorX.interpolate({ inputRange: [(i - 1) * w, (i - 0.35) * w, (i + 0.35) * w, (i + 1) * w], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }));
    const near = TABS.map((_, i) => tabIndicatorX.interpolate({ inputRange: [(i - 1) * w, i * w, (i + 1) * w], outputRange: [0, 1, 0], extrapolate: 'clamp' }));
    return {
      lit,
      scale: near.map(n => Animated.add(1, Animated.multiply(tabIconZoom, n))),
      base: tabIndicatorGlass.interpolate({ inputRange: [0, 1], outputRange: [1, LIQUID_GLASS ? 0.45 : 0] }),
      plate: [{ translateX: Animated.subtract(tabIndicatorX, TAB_INDICATOR_EXTRA_WIDTH / 2) }, { scaleX: tabIndicatorDrop }, { scaleY: tabIndicatorLift }],
    };
  }, [tabWidth]); // eslint-disable-line react-hooks/exhaustive-deps
  const isLightVisible = !!selectedRequest || (!selectedRequest && (activeScreen === 'home' || activeScreen === 'requests' || activeScreen === 'jobs' || activeScreen === 'earnings' || activeScreen === 'profile'));
  const [verificationStatus, setVerificationStatus] = useState('unverified');
  const [profileComplete, setProfileComplete] = useState(false);
  // Mirrors profile.payoutsEnabled; the backend withholds requests until Stripe payouts are set up.
  const [payoutsEnabled, setPayoutsEnabled] = useState(true);
  const profileCompleteRef = useRef(false);

  // What's left of the registration ({ done, total }, from ProfileScreen), or null
  // once it's sent. The Home banner shows it; the banner and a blocked action
  // open Finish registration (ProfileScreen finishSignal).
  const [registration, setRegistration] = useState(null);
  // The app tour (components/ProviderTour): asked once after sign-up; "Later"
  // leaves a card on Home; Help & Support replays it. Kept on the phone only.
  const TOUR_KEY = '@provider_tour_v1';
  const [tour, setTour] = useState(null); // null | 'ask' | 'run'
  const [tourOffer, setTourOffer] = useState(false);
  const [tourExample, setTourExample] = useState(false);
  const endTour = (how) => {
    setTour(null);
    setTourExample(false);
    AsyncStorage.setItem(TOUR_KEY, how === 'later' ? 'later' : 'done').catch(() => {});
    setTourOffer(how === 'later');
    selectTabAt(0);
    if (how === 'finish') setTimeout(openFinishRegistration, 350);
  };
  // The tour is for sign-up: once approved (verified, or suspended after it) it's
  // gone everywhere: not asked, no Home card, no replay in Profile (2027-01-02).
  const approved = verificationStatus === 'verified' || verificationStatus === 'suspended';
  useEffect(() => { if (approved) { setTour(null); setTourExample(false); setTourOffer(false); } }, [approved]);
  // Once in the app (not a demo account): ask about the tour, or keep the Home card.
  useEffect(() => {
    if (authState !== 'app' || !provider?.id || isDemo || approved) return;
    let live = true;
    AsyncStorage.getItem(TOUR_KEY).then(v => {
      if (!live) return;
      if (!v) setTimeout(() => live && setTour(t => t || 'ask'), 900);
      else setTourOffer(v === 'later');
    }).catch(() => {});
    return () => { live = false; };
  }, [authState, provider?.id, isDemo, approved]);
  const [finishSignal, setFinishSignal] = useState(0);
  const openFinishRegistration = () => { setActiveScreen('profile'); setActiveTab('profile'); setFinishSignal(n => n + 1); };
  // After the approval: Profile → Payouts (ProfileScreen payoutsSignal).
  const [payoutsSignal, setPayoutsSignal] = useState(0);
  const openPayouts = () => { setActiveScreen('profile'); setActiveTab('profile'); setPayoutsSignal(n => n + 1); };

  const loadProviderJobsFromBackend = async (providerId) => {
    try {
      const data = await fetchJson(`${API_URL}/orders/provider/${providerId}`);
      if (!Array.isArray(data)) return;
      const active = data.filter(o =>
        ['awaiting_customer', 'accepted', 'confirmed', 'scheduled', 'en_route', 'arrived', 'inspection', 'estimate_sent', 'estimate_approved', 'in_progress'].includes(o.status)
      );
      // Done: completed, and cancelled after setting off with the service call fee paid.
      const done = data.filter(o => o.status === 'completed' || isPaidCancellation(o));
      setAcceptedJobs(active.map(o => normalizeOrderToJob(o)));
      const activeIds = new Set(active.map(o => String(o.id || o._id)));
      setJobWorkflows(current => {
        const kept = Object.fromEntries(Object.entries(current).filter(([id]) => activeIds.has(String(id))));
        return Object.keys(kept).length === Object.keys(current).length ? current : kept;
      });
      setAcceptedRequestIds(active.map(o => String(o.id || o._id)));
      setCompletedOrders(done.map(o => normalizeOrderToJob(o)));
    } catch (e) {
      console.log('Load provider jobs error:', e.message);
    }
  };

  useEffect(() => {
    const init = async () => {
      // Migrate token from AsyncStorage to SecureStore (one-time, for existing users)
      const legacy = await AsyncStorage.getItem('providerToken').catch(() => null);
      if (legacy) {
        await SecureStore.setItemAsync('providerToken', legacy).catch(() => {});
        await AsyncStorage.removeItem('providerToken').catch(() => {});
      }

      const [token, refreshTok, entries] = await Promise.all([
        SecureStore.getItemAsync('providerToken'),
        SecureStore.getItemAsync('providerRefreshToken'),
        AsyncStorage.multiGet(['providerUser', '@setup_completed_v1', '@provider_verification_status']),
      ]);
      return { token, refreshTok, entries };
    };

    init().then(async ({ token, refreshTok, entries }) => {
      let user = null;
      try {
        user = entries[0][1] ? JSON.parse(entries[0][1]) : null;
      } catch {
        user = null;
      }
      const setupDone = entries[1][1] === 'true';
      const savedStatus = entries[2][1] || 'unverified';
      const demo = (user?.email || '').toLowerCase() === DEMO_EMAIL;
      // A token without the account it belongs to (on iPhone the token outlives
      // a reinstall, the saved account doesn't): signed out, to sign in again,
      // rather than running as someone else's id.
      if (token && !demo && !user?._id) {
        await Promise.all([
          SecureStore.deleteItemAsync('providerToken'),
          SecureStore.deleteItemAsync('providerRefreshToken'),
        ]).catch(() => {});
        setAuthState('welcome');
        return;
      }
      if (token) {
        setAuthToken(token);
        setRefreshToken(refreshTok || null);
        setOnAuthFailure(handleLogout);
        applyProviderUser(user);
        const providerId = demo ? 'provider-demo-001' : user._id;
        setIsDemo(demo);
        // The demo account is always online (App Store / Google Play review).
        if (demo) setOnlineState(true);
        setVerificationStatus(demo ? 'verified' : savedStatus);
        let serverSetupDone = false;
        let needsBusinessInfo = false;
        if (!demo) {
          try {
            const profile = await fetchJson(`${API_URL}/profiles/${providerId}`);
            const businessName = (profile?.businessName || profile?.name || '').trim();
            if (businessName) {
              updateProvider({ company: businessName, initials: businessName.slice(0, 2).toUpperCase() });
            }
            if (profile?.contactName) updateProvider({ name: profile.contactName });
            serverSetupDone = profile?.setupCompleted === true;
            needsBusinessInfo = !businessName || !String(profile?.contactName || '').trim();
          } catch {}
          loadSavedWorkflows(providerId);
          loadProviderJobsFromBackend(providerId);
          registerPushToken(providerId);
        }
        // Quick sign-up: the rest of the registration is done from inside the app
        // (Profile → Finish registration).
        if (needsBusinessInfo) setAuthState('business-info-existing');
        else setAuthState('app');
      } else {
        setAuthState('welcome');
      }
    });
  }, []);

  const handleLogin = async (token, refreshTok, user, isRegister) => {
    // The server always sends the account's id; without it nothing would be this
    // provider's, so the sign-in stops here.
    if ((user?.email || '').toLowerCase() !== DEMO_EMAIL && !user?._id) {
      Alert.alert("Couldn't sign in", 'Please try again.');
      return;
    }
    const normalizedToken = token || 'logged_in';
    setAuthToken(normalizedToken);
    setRefreshToken(refreshTok || null);
    setOnAuthFailure(handleLogout);
    await SecureStore.setItemAsync('providerToken', normalizedToken);
    if (refreshTok) await SecureStore.setItemAsync('providerRefreshToken', refreshTok);
    if (user) await AsyncStorage.setItem('providerUser', JSON.stringify(user));
    if (isRegister) {
      // Fresh account — wipe all previous user's local data before applying new user
      resetProvider();
      setProfileComplete(false);
      profileCompleteRef.current = false;
      setAcceptedJobs([]);
      setCompletedOrders([]);
      setAcceptedRequestIds([]);
      await Promise.all([
        AsyncStorage.removeItem('@setup_completed_v1'),
        AsyncStorage.removeItem('@provider_verification_status'),
        AsyncStorage.removeItem('@warranty_policy'),
        AsyncStorage.removeItem('@service_radius'),
        savePricing({
          ...DEFAULT_PRICING,
          providerType: pendingBusinessType.current || 'mobile',
          businessName: user?.companyName || user?.name || '',
        }),
      ]);
    }
    applyProviderUser(user);
    const demo = (user?.email || '').toLowerCase() === DEMO_EMAIL;
    const providerId = demo ? 'provider-demo-001' : user._id;
    setIsDemo(demo);
    if (demo) setOnlineState(true);
    setVerificationStatus(demo ? 'verified' : 'unverified');
    if (!demo) {
      loadSavedWorkflows(providerId);
      loadProviderJobsFromBackend(providerId);
      registerPushToken(providerId);
      // Ensure provider profile exists in DB (creates it if new), then sync name
      const profileName = (user?.companyName || user?.name || '').trim();
      fetchJson(`${API_URL}/profiles/${providerId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(profileName ? {
            name: profileName,
            businessName: profileName,
            contactName: user?.name || '',
            businessKind: user?.businessKind || 'company',
            initials: profileName.slice(0, 2).toUpperCase(),
          } : {}),
        }),
      }).catch(() => {});
    }
    if (demo) {
      setAuthState('app');
    } else {
      const setupDone = await AsyncStorage.getItem('@setup_completed_v1');
      let serverSetupDone = false;
      let needsBusinessInfo = false;
      try {
        const profile = await fetchJson(`${API_URL}/profiles/${providerId}`);
        serverSetupDone = profile?.setupCompleted === true;
        needsBusinessInfo = !String(profile?.businessName || profile?.name || '').trim()
          || !String(profile?.contactName || '').trim();
      } catch {}
      if (!isRegister && needsBusinessInfo) setAuthState('business-info-existing');
      else setAuthState('app');
    }
  };

  const handleLogout = async () => {
    // End this device's session on the server first (best-effort, capped so an
    // offline logout isn't held up), with the failure handler off so a rejected
    // token here doesn't re-enter logout.
    setOnAuthFailure(null);
    await Promise.race([
      fetchJson(`${API_URL}/auth/logout`, { method: 'POST' }).catch(() => {}),
      new Promise(resolve => setTimeout(resolve, 3000)),
    ]);
    setAuthToken(null);
    setRefreshToken(null);
    setOnAuthFailure(null);
    setIsDemo(false);
    setVerificationStatus('unverified');
    workflowsKeyRef.current = null;
    setJobWorkflows({});
    setCompletedOrders([]);
    setAcceptedJobs([]);
    setAcceptedRequestIds([]);
    setProfileComplete(false);
    profileCompleteRef.current = false;
    resetProvider();
    await Promise.all([
      SecureStore.deleteItemAsync('providerToken'),
      SecureStore.deleteItemAsync('providerRefreshToken'),
      AsyncStorage.removeItem('providerUser'),
      AsyncStorage.removeItem('@setup_completed_v1'),
      AsyncStorage.removeItem('@provider_verification_status'),
      AsyncStorage.removeItem('@warranty_policy'),
      AsyncStorage.removeItem('@service_radius'),
      savePricing({ ...DEFAULT_PRICING }),
    ]);
    setAuthState('welcome');
  };

  const beginProviderRegistration = async (credentials) => {
    pendingCredentials.current = credentials;
    setAuthState('business-info');
  };

  // Sign-up's last step: the phone is checked (not on another account) and
  // texted a code (POST /auth/otp/request).
  // phoneNumber: 10 digits from the screen; the server and SMS take +1XXXXXXXXXX
  // (as the customer app sends it, so accounts match).
  const sendSignupCode = async (phoneNumber) => {
    const phone = `+1${String(phoneNumber).replace(/\D/g, '').slice(-10)}`;
    const check = await fetch(`${API_URL}/auth/register-provider/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    const checked = await check.json().catch(() => ({}));
    if (!check.ok) throw new Error(checked.error || "Couldn't reach PITWELL. Check your connection and try again.");
    if (pendingCredentials.current) pendingCredentials.current.phone = phone;
    const response = await fetch(`${API_URL}/auth/otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Couldn't reach PITWELL. Check your connection and try again.");
    setSignupDevCode(data.devCode || null);
  };

  // Business answers in: on to the phone and its code.
  const completeProviderRegistration = async ({ kind, businessName, name }) => {
    if (!pendingCredentials.current) {
      setAuthState('register');
      return;
    }
    pendingBusiness.current = { kind, businessName, name };
    setAuthState('verify-phone');
  };

  // The code in: the account is created (the server checks the code first).
  const createProviderAccount = async (code) => {
    const credentials = pendingCredentials.current;
    const business = pendingBusiness.current;
    if (!credentials?.phone || !business) {
      setAuthState('register');
      return;
    }
    const displayBusinessName = business.kind === 'individual' ? business.name : business.businessName;
    const response = await fetch(`${API_URL}/auth/register-provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: credentials.phone,
        email: credentials.email,
        password: credentials.password,
        code,
        contactName: business.name,
        companyName: displayBusinessName,
        businessKind: business.kind,
        // The sign-up screen says "By continuing, you agree to…" (legal.js).
        acceptedTerms: true,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Could not create account');
    pendingCredentials.current = null;
    pendingBusiness.current = null;
    setSignupDevCode(null);
    await handleLogin(data.token, data.refreshToken, data.user, true);
  };

  const completeExistingBusinessInfo = async ({ kind, businessName, name }) => {
    setBusinessInfoLoading(true);
    try {
      const displayBusinessName = kind === 'individual' ? name : businessName;
      await fetchJson(`${API_URL}/profiles/${provider.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: displayBusinessName,
          businessName: displayBusinessName,
          contactName: name,
          businessKind: kind,
          initials: displayBusinessName.slice(0, 2).toUpperCase(),
        }),
      });
      updateProvider({ company: displayBusinessName, name, initials: displayBusinessName.slice(0, 2).toUpperCase() });
      const storedUserRaw = await AsyncStorage.getItem('providerUser');
      const storedUser = storedUserRaw ? JSON.parse(storedUserRaw) : {};
      await AsyncStorage.setItem('providerUser', JSON.stringify({
        ...storedUser,
        name,
        companyName: displayBusinessName,
        businessKind: kind,
      }));
      const pricing = await loadPricing();
      await savePricing({ ...pricing, businessName: displayBusinessName });
      setAuthState('app');
    } catch (error) {
      Alert.alert('Could not save business information', error.message || 'Please try again.');
    } finally {
      setBusinessInfoLoading(false);
    }
  };

  useEffect(() => {
    setApiAuthFailureHandler(handleLogout);
    return () => setApiAuthFailureHandler(null);
  }, []);

  // Pulls fresh business name/contact/verification status/type from the backend —
  // the app never polls this on its own, so without an explicit call the UI can sit
  // on a stale verificationStatus indefinitely (e.g. after an admin approves the
  // account elsewhere) until the app is fully restarted.
  // The service-call fee customers are charged (and held at booking) is profile.dispatch
  // on the server, and only the provider sets it (Pricing). The phone keeps the server's
  // value, none included: a default on the phone is never sent (it once put $49 on new accounts).
  const reconcileServiceCallFee = async (profile) => {
    const pricing = await loadPricing();
    const localFee = Number.parseFloat(pricing.serviceCallFee) || 0;
    const serverFee = Number(profile?.dispatch) || 0;
    if (Math.abs(serverFee - localFee) >= 0.01) {
      await savePricing({ ...pricing, serviceCallFee: serverFee.toFixed(2) });
    }
  };

  const syncProviderProfile = useCallback(async () => {
    // The tax rate for estimate previews (utils/taxRate.js); not awaited.
    loadTaxRate();
    const pricing = await loadPricing();
    let pt = pricing.providerType || 'mobile';
    if (!isDemo) {
      try {
        const data = await fetchJson(`${API_URL}/profiles/${provider.id}`);
        const businessName = (data?.businessName || data?.name || '').trim();
        if (businessName) updateProvider({ company: businessName, initials: businessName.slice(0, 2).toUpperCase() });
        if (data?.contactName) updateProvider({ name: data.contactName });
        if (data?.verificationStatus) {
          setVerificationStatus(data.verificationStatus);
          AsyncStorage.setItem('@provider_verification_status', data.verificationStatus);
        }
        if (typeof data?.payoutsEnabled === 'boolean') setPayoutsEnabled(data.payoutsEnabled);
        // Offline stays offline after a restart.
        if (typeof data?.online === 'boolean') setOnlineState(data.online);
        towingRef.current = Array.isArray(data?.services) && data.services.includes('Towing');
        await reconcileServiceCallFee(data);
        // Server is the source of truth for business type — local cache drifts after logout/login.
        if (data?.type && data.type !== pt) {
          pt = data.type;
          await savePricing({ ...pricing, providerType: pt, ...(businessName ? { businessName } : {}) });
        } else if (businessName) {
          await savePricing({ ...pricing, businessName });
        }
      } catch {}
    }
    setProviderType(pt);
    providerTypeRef.current = pt;
    // A shop takes bookings, so Shop and Mobile & Shop do; Mobile doesn't. (No separate switch.)
    const scheduling = pt === 'shop' || pt === 'both';
    setAllowScheduling(scheduling);
  }, [isDemo, provider.id, updateProvider]);

  // For listeners registered once (push, the bell's poll).
  const syncProviderProfileRef = useRef(null);
  syncProviderProfileRef.current = syncProviderProfile;

  useEffect(() => {
    if (authState !== 'app') return;
    syncProviderProfile().then(loadRequests);
  }, [authState, syncProviderProfile]);

  useEffect(() => {
    if (authState !== 'app') return;
    const sub = AppState.addEventListener('change', next => {
      if (appStateRef.current.match(/inactive|background/) && next === 'active') {
        syncProviderProfile();
      }
      appStateRef.current = next;
    });
    return () => sub.remove();
  }, [authState, syncProviderProfile]);

  useEffect(() => {
    if (activeScreen !== 'profile') {
      loadPricing().then(p => {
        const pt = p.providerType || 'mobile';
        setProviderType(pt);
        providerTypeRef.current = pt;
        const scheduling = pt === 'shop' || pt === 'both';
        setAllowScheduling(scheduling);
      });
    }
  }, [activeScreen]);

  useEffect(() => {
    if (!dashboardRequests.length) { requestAnim.setValue(0); return; }
    requestAnim.setValue(0);
    Animated.spring(requestAnim, { toValue: 1, tension: 74, friction: 10, useNativeDriver: true }).start();
  }, [dashboardRequests.length > 0]);

  const loadRequests = async () => {
    if (verificationStatus === 'unverified') { setRequests([]); return; }
    const type = providerTypeRef.current;
    // Open requests: on-site work (mobile, both, towing only), and tow calls for a shop with a tow truck.
    const isMobile = type !== 'shop' || towingRef.current;
    const isShop = type === 'shop' || type === 'both';
    try {
      const [availableData, scheduledPendingData, scheduledData] = await Promise.all([
        isMobile ? fetchJson(`${API_URL}/orders/provider/available?providerId=${provider.id}`) : Promise.resolve([]),
        isShop   ? fetchJson(`${API_URL}/orders?status=scheduled_pending`)                     : Promise.resolve([]),
        isShop   ? fetchJson(`${API_URL}/orders?status=scheduled`)                             : Promise.resolve([]),
      ]);

      const dismissed = dismissedRealIdsRef.current;

      const onDemandOrders = isMobile && Array.isArray(availableData)
        ? availableData.filter(o =>
            o.status === 'pending' &&
            !acceptedRequestIds.includes(String(o.id || o._id)) &&
            !dismissed.includes(String(o.id || o._id))
          )
        : [];

      const bookingOrders = isShop && Array.isArray(scheduledPendingData)
        ? scheduledPendingData.filter(o =>
            o.status === 'scheduled_pending' &&
            String(o.provider?.id) === String(provider.id) &&
            !dismissed.includes(String(o.id || o._id))
          )
        : [];

      const scheduledOrders = isShop && Array.isArray(scheduledData)
        ? scheduledData.filter(o =>
            o.status === 'scheduled' &&
            !dismissed.includes(String(o.id || o._id))
          ).map(o => ({ ...o, isScheduledRequest: true }))
        : [];

      const all = [...bookingOrders, ...scheduledOrders, ...onDemandOrders].sort((a, b) => {
        const aTime = new Date(a.createdAt || a.date || 0).getTime() || 0;
        const bTime = new Date(b.createdAt || b.date || 0).getTime() || 0;
        return bTime - aTime;
      });
      setRequests(all);
    } catch (error) {
      console.log('Load requests error:', error.message);
    } finally {
      setRequestsLoaded(true);
    }
  };

  useEffect(() => {
    if (!online || verificationStatus === 'unverified') {
      if (verificationStatus === 'unverified') setRequests([]);
      return undefined;
    }
    const timer = setInterval(loadRequests, 3000);
    return () => clearInterval(timer);
  }, [online, acceptedRequestIds, verificationStatus, provider.id]);

  // Only once signed in: before that (Welcome, sign-in, sign-up, after a sign-out)
  // provider.id is the default and there's no token to send.
  useEffect(() => {
    if (authState !== 'app' || isDemo || !provider.id) return;
    const timer = setInterval(() => loadProviderJobsFromBackend(provider.id), 10000);
    return () => clearInterval(timer);
  }, [authState, isDemo, provider.id]);

  // While the customer is deciding on this provider's price the order is checked
  // every 5 s: accepted → the job opens as theirs; another provider chosen or the
  // offer expired → it leaves the list. A demo provider too: their offers are real
  // orders of demo customers (the made-up demo jobs never wait for a customer).
  const waitingIds = acceptedJobs.filter(job => job.status === 'awaiting_customer').map(job => String(job.id)).join(',');
  useEffect(() => {
    if (!provider.id || !waitingIds) return undefined;
    const ids = waitingIds.split(',');
    const check = async () => {
      for (const id of ids) {
        let order = null;
        try {
          order = await fetchJson(`${API_URL}/orders/${id}`);
        } catch (error) {
          if (error?.status !== 403 && error?.status !== 404) continue;
        }
        if (order?.status === 'awaiting_customer') continue;
        const stillMine = order && String(order.provider?.id || '') === String(provider.id) && order.status !== 'cancelled';
        if (stillMine) {
          const job = addAcceptedJob(order, { status: order.status });
          setSelectedJob(prev => (prev && String(prev.id) === id ? job : prev));
          showToast('The customer accepted your price. You can head out.');
        } else {
          setAcceptedJobs(current => current.filter(job => String(job.id) !== id));
          setAcceptedRequestIds(current => current.filter(item => item !== id));
          setSelectedJob(prev => (prev && String(prev.id) === id ? null : prev));
          showToast(order?.tracking?.searchReason === 'offer_expired'
            ? 'The customer didn\'t confirm your price in time.'
            : 'The customer chose another provider.', 'info');
        }
      }
    };
    const timer = setInterval(check, 5000);
    return () => clearInterval(timer);
  }, [provider.id, waitingIds]);

  // While online and doing mobile work, periodically share the provider's live position so
  // customer search can prefer it over the static geocoded business address. Foreground only —
  // stops as soon as the provider goes offline or the app is backgrounded.
  useEffect(() => {
    if (authState !== 'app' || isDemo || !online || providerType === 'shop' || !provider.id) return undefined;
    let cancelled = false;
    const pingLocation = async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted' || cancelled) return;
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (cancelled) return;
        setProviderLiveCoord({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        await fetchJson(`${API_URL}/profiles/${provider.id}/location`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat: position.coords.latitude, lng: position.coords.longitude }),
        });
      } catch (error) {
        console.log('Location ping error:', error.message);
      }
    };
    pingLocation();
    const timer = setInterval(pingLocation, 60000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [authState, isDemo, online, providerType, provider.id]);

  // Tapping a notification opens the matching part of the app. Kept in a ref so the
  // listener (registered once) always calls the current render's handlers.
  const openFromNotificationRef = useRef(null);
  openFromNotificationRef.current = (data) => {
    if (data?.notificationId) {
      markNotificationsRead([data.notificationId]).then(setUnreadNotifications).catch(() => {});
    }
    if (!data?.type) return;
    if (data.type === 'new_order') {
      selectTabAt(Math.max(0, TABS.findIndex(t => t.key === 'requests')));
      loadRequests();
    } else if (['estimate_approved', 'estimate_declined', 'change_request', 'order_status', 'order_cancelled', 'order_confirmed', 'order_released'].includes(data.type)) {
      selectTabAt(Math.max(0, TABS.findIndex(t => t.key === 'jobs')));
      loadProviderJobsFromBackend(provider.id);
    } else if (data.type === 'document_update') {
      syncProviderProfile();
      openDocuments();
    } else if (data.type === 'finish_registration') {
      syncProviderProfile();
      openFinishRegistration();
    } else if (data.type === 'verification_update' && data.status === 'verified') {
      // "You're approved": next is payouts (Profile shows the step).
      syncProviderProfile();
      selectTabAt(Math.max(0, TABS.findIndex(t => t.key === 'profile')));
    } else if (data.type === 'verification_update' || data.type === 'auto_offline' || data.type === 'presence_offline') {
      syncProviderProfile();
    } else if (data.type === 'presence_check') {
      // "Still taking requests?" (backend services/presence.js): opening the app is the answer.
      showToast("Thanks, you're still online.");
    } else if (data.type === 'new_review') {
      openReviews();
    }
  };

  // Same ref trick for the foreground listener below: reload with current state.
  const refreshAfterCancelRef = useRef(null);
  refreshAfterCancelRef.current = () => {
    loadRequests();
    if (provider.id) loadProviderJobsFromBackend(provider.id);
  };

  useEffect(() => {
    if (isDemo || authState !== 'app') return undefined;
    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) {
      Notifications.clearLastNotificationResponse();
      openFromNotificationRef.current?.(lastResponse.notification.request.content.data);
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      openFromNotificationRef.current?.(response.notification.request.content.data);
    });
    return () => subscription.remove();
  }, [isDemo, authState]);

  useEffect(() => {
    if (isDemo) return;
    const subscription = Notifications.addNotificationReceivedListener(notification => {
      const data = notification.request.content.data;
      // It's in the feed too: the bell's count goes up.
      refreshUnreadRef.current?.();
      // A review decision shows at once, without a tap on the notification.
      if (['verification_update', 'document_update'].includes(data?.type)) syncProviderProfileRef.current?.();
      if (data?.type === 'proposal_accepted' && data?.orderId) {
        setAcceptedJobs(current => current.map(job =>
          String(job.id) === String(data.orderId) ? { ...job, status: 'scheduled' } : job
        ));
        showToast('Customer accepted your proposal!');
      }
      if (data?.type === 'estimate_approved' && data?.orderId) {
        setAcceptedJobs(current => current.map(job =>
          String(job.id) === String(data.orderId) ? { ...job, shopStatus: 'in_progress' } : job
        ));
        showToast('Customer approved the estimate!');
      }
      // The customer answered a repair price: head out, or the job is gone.
      if (data?.type === 'order_confirmed' && data?.orderId) {
        setAcceptedJobs(current => current.map(job =>
          String(job.id) === String(data.orderId) ? { ...job, status: 'accepted' } : job
        ));
        showToast('The customer confirmed your price. You can head out.');
      }
      if (data?.type === 'order_released') {
        refreshAfterCancelRef.current?.();
        showToast(notification.request.content.title || 'The customer chose another provider.', 'info');
      }
      // Working hours over (backend jobs/autoOfflineJob.js): the switch shows Offline.
      if (data?.type === 'auto_offline') {
        setOnlineState(false);
        showToast("Your working hours are over. You're offline now.", 'info');
      }
      // Switched offline because the phone was silent (backend services/presence.js).
      if (data?.type === 'presence_offline') {
        setOnlineState(false);
        showToast("You're offline now. Go online to keep taking requests.", 'info');
      }
      // The customer cancelled: refresh so the job leaves the list right away.
      if (data?.type === 'order_cancelled') {
        refreshAfterCancelRef.current?.();
        showToast('The customer cancelled an order.', 'info');
      }
    });
    return () => subscription.remove();
  }, [isDemo]);

  // The bell's unread count: on sign-in, every 30 s, and back in the app.
  const refreshUnreadRef = useRef(null);
  const lastUnreadRef = useRef(null);
  refreshUnreadRef.current = () => {
    if (isDemo || authState !== 'app') return;
    loadUnreadCount().then(count => {
      // Something new in the bell may be a review decision: the profile is read again.
      if (lastUnreadRef.current != null && Number(count) > lastUnreadRef.current) syncProviderProfileRef.current?.();
      lastUnreadRef.current = Number(count) || 0;
      setUnreadNotifications(count);
    }).catch(() => {});
  };
  useEffect(() => {
    if (isDemo || authState !== 'app') return undefined;
    refreshUnreadRef.current();
    const timer = setInterval(() => refreshUnreadRef.current?.(), 30_000);
    const sub = AppState.addEventListener('change', next => { if (next === 'active') refreshUnreadRef.current?.(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [isDemo, authState]);

  // The server can switch them offline while the app is open (working hours over,
  // "Still taking requests?", phone unreachable) and the push saying so may never
  // come (no notifications): the switch re-reads the server every 30 s while open,
  // and so does the payouts state (the Set up payouts card).
  useEffect(() => {
    if (isDemo || authState !== 'app' || !provider?.id) return undefined;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      fetchJson(`${API_URL}/profiles/${provider.id}`)
        .then(data => {
          if (typeof data?.online === 'boolean') setOnlineState(data.online);
          // Payouts too: Stripe onboarding finishes outside the app.
          if (typeof data?.payoutsEnabled === 'boolean') setPayoutsEnabled(data.payoutsEnabled);
        })
        .catch(() => {});
    }, 30_000);
    return () => clearInterval(timer);
  }, [isDemo, authState, provider?.id]);

  // A notification opened from the bell: to the request, the job, reviews or the
  // profile. False when it's gone (a request someone else took, a job no longer listed).
  // A document notification opens Profile → Documents (ProfileScreen documentsSignal):
  // Documents slides in over whatever is on screen, and the tab moves to Profile
  // under it once it covers the screen, so Profile never flashes first.
  const [documentsSignal, setDocumentsSignal] = useState(0);
  const openDocuments = () => {
    setDocumentsSignal(n => n + 1);
    setTimeout(() => selectTabAt(Math.max(0, TABS.findIndex(t => t.key === 'profile'))), 320);
  };
  // A review notification opens Reviews the same way (ProfileScreen reviewsSignal).
  const [reviewsSignal, setReviewsSignal] = useState(0);
  const openReviews = () => {
    setReviewsSignal(n => n + 1);
    setTimeout(() => selectTabAt(Math.max(0, TABS.findIndex(t => t.key === 'profile'))), 320);
  };
  const openNotification = (item) => {
    const orderId = item?.orderId ? String(item.orderId) : null;
    const afterClose = (fn) => { setNotificationsOpen(false); setTimeout(fn, 350); };
    switch (item?.type) {
      case 'new_order': {
        const request = requests.find(r => String(r.id || r._id) === orderId);
        if (!request) { loadRequests(); return false; }
        afterClose(() => setSelectedRequest(request));
        return true;
      }
      case 'document_update':
        syncProviderProfile();
        afterClose(openDocuments);
        return true;
      case 'new_review':
        afterClose(openReviews);
        return true;
      case 'verification_update':
        syncProviderProfile();
        afterClose(() => selectTabAt(Math.max(0, TABS.findIndex(t => t.key === 'profile'))));
        return true;
      default: {
        if (!orderId) return true;
        const job = providerJobs.find(j => String(j.id || j._id) === orderId);
        if (provider.id) loadProviderJobsFromBackend(provider.id);
        if (item.type === 'order_released' || item.type === 'order_cancelled') {
          afterClose(() => selectTabAt(Math.max(0, TABS.findIndex(t => t.key === 'jobs'))));
          return true;
        }
        if (!job) return false;
        afterClose(() => setSelectedJob(job));
        return true;
      }
    }
  };

  // Every shop step that changes the order is sent to the backend. The step is
  // shown right away and rolled back if the server refuses it, so the provider
  // never sees a step the customer (and billing) doesn't. 'estimate' is a local
  // drafting step and has no server status.
  const SHOP_STEP_TO_ORDER_STATUS = {
    checked_in: 'arrived',
    inspection: 'inspection',
    waiting_approval: 'estimate_sent',
    in_progress: 'in_progress',
    completed: 'completed',
  };

  const updateShopStep = (order, newShopStatus, extra = {}) => {
    const jobId = String(order.id || order._id);
    let previousShopStatus = order.shopStatus;
    setAcceptedJobs(current => current.map(job => {
      if (String(job.id) !== jobId) return job;
      previousShopStatus = job.shopStatus;
      return { ...job, shopStatus: newShopStatus, ...extra };
    }));

    const isReal = jobId && !jobId.startsWith('demo');
    const status = SHOP_STEP_TO_ORDER_STATUS[newShopStatus];
    // Adding photos, notes or extra work while the server already has the job in
    // progress doesn't change the order status. Checked against the server status,
    // not the local step: the estimate_approved push moves the local step without
    // telling the server.
    const unchanged = status === 'in_progress' && order.status === 'in_progress';
    if (!isReal || !status || unchanged) {
      if (newShopStatus === 'waiting_approval' && extra?.estimate) showToast('Estimate sent to customer');
      if (newShopStatus === 'completed') showToast('Job completed!');
      return;
    }

    const body = { status };
    if (status === 'estimate_sent') body.estimate = extra.estimate;
    if (status === 'completed') {
      body.serviceDetails = {
        providerNotes: extra.workSummary || order.workSummary || '',
        noteForCustomer: extra.workCustomerNote || order.workCustomerNote || '',
        photos: (extra.workPhotos || order.workPhotos || []).filter(photo => photo?.saved).length,
      };
    }

    fetchJson(`${API_URL}/orders/${jobId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((updated) => {
      if (updated?.status) {
        setAcceptedJobs(current => current.map(job => (String(job.id) === jobId ? { ...job, status: updated.status } : job)));
        setSelectedJob(prev => (prev && String(prev.id) === jobId ? { ...prev, status: updated.status } : prev));
      }
      if (status === 'estimate_sent') showToast('Estimate sent to customer');
      if (status === 'completed') {
        showToast('Job completed!');
        loadProviderJobsFromBackend(provider.id);
      }
    }).catch((error) => {
      console.log('Shop step sync error:', error.message);
      setAcceptedJobs(current => current.map(job => (String(job.id) === jobId ? { ...job, shopStatus: previousShopStatus } : job)));
      setSelectedJob(prev => (prev && String(prev.id) === jobId ? { ...prev, shopStatus: previousShopStatus } : prev));
      showToast(error?.status === 409 || error?.status === 400 || error?.status === 403
        ? error.message
        : 'Could not save this step — check your connection and try again', 'error');
    });
  };

  // Server refusals (400/403/409) carry a message meant for the provider; anything
  // else is most likely the connection.
  const actionErrorMessage = (error, fallback) => (
    [400, 403, 409].includes(error?.status) && error.message ? error.message : fallback
  );

  // Puts a request back in the list after the server refused an action on it.
  const restoreRequest = (realId) => {
    dismissedRealIdsRef.current = dismissedRealIdsRef.current.filter(id => id !== realId);
    loadRequests();
  };

  const cancelShopJob = async (order) => {
    const orderId = order.id || order._id;
    const isReal = orderId && !String(orderId).startsWith('demo');
    if (isReal) {
      try {
        await fetchJson(`${API_URL}/orders/${orderId}/cancel`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: 'Cancelled by provider' }),
        });
      } catch (e) {
        // The job is still active on the server, so it stays in the list.
        showToast(actionErrorMessage(e, 'Could not cancel this job — check your connection and try again'), 'error');
        return;
      }
    }
    setAcceptedJobs(current => current.filter(job => String(job.id) !== String(orderId)));
    setAcceptedRequestIds(current => current.filter(id => String(id) !== String(orderId)));
  };

  const addAcceptedJob = (order, patch = {}) => {
    const nextJob = normalizeOrderToJob({ ...order, ...patch });
    const orderId = String(order.id || order._id || nextJob.id);
    setAcceptedRequestIds(current => current.includes(orderId) ? current : [...current, orderId]);
    setAcceptedJobs(current => [nextJob, ...current.filter(job => String(job.id) !== String(nextJob.id))]);
    setRequests(current => current.filter(item => String(item.id || item._id) !== orderId));
    return nextJob;
  };

  const guardProfileComplete = () => {
    if (isDemo) return true;
    if (profileCompleteRef.current && !registration) {
      if (verificationStatus === 'pending_review') {
        Alert.alert('On review', 'We’re checking your profile. You can take orders once it’s approved.');
        return false;
      }
      if (verificationStatus === 'rejected' || verificationStatus === 'suspended') {
        Alert.alert(verificationStatus === 'rejected' ? 'Not approved' : 'Account paused', 'Open Profile to see why.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Profile', onPress: () => { setActiveScreen('profile'); setActiveTab('profile'); } },
        ]);
        return false;
      }
      if (verificationStatus === 'verified' && !payoutsEnabled) {
        Alert.alert('Set up payouts', 'Add your bank account to get paid, then you can take orders.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Set up', onPress: openPayouts },
        ]);
        return false;
      }
      return true;
    }
    Alert.alert(
      'Finish your registration',
      'Complete your profile and send it for review. Once it’s approved, you can take orders.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Continue', onPress: openFinishRegistration },
      ]
    );
    return false;
  };

  const acceptOrder = async (order) => {
    if (!guardProfileComplete()) return;
    const orderId = String(order.id || order._id);
    setAcceptingId(order.id);
    const nextJob = addAcceptedJob(order, { status: 'accepted', acceptedAt: new Date().toISOString() });
    try {
      const acceptedOrder = await fetchJson(`${API_URL}/orders/${order.id}/accept`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: {
            id: provider.id, name: provider.company,
            type: order.provider?.type || 'Mobile Service Provider',
            phone: provider.phone, initials: provider.initials,
            rating: provider.rating, eta: provider.eta, color: '#0053AD',
          },
        }),
      });
      // A repair waits for the customer to accept this provider's price first.
      const serverJob = acceptedOrder ? addAcceptedJob(acceptedOrder, { status: acceptedOrder.status === 'awaiting_customer' ? 'awaiting_customer' : 'accepted' }) : null;
      loadRequests();
      // The server's job (its offer time, for the countdown while the customer decides).
      if (acceptedOrder?.status === 'awaiting_customer') return serverJob || { ...nextJob, status: 'awaiting_customer' };
      return nextJob;
    } catch (error) {
      // Rollback optimistic update
      setAcceptedJobs(current => current.filter(j => String(j.id) !== orderId));
      setAcceptedRequestIds(current => current.filter(id => id !== orderId));
      setRequests(current =>
        current.some(r => String(r.id || r._id) === orderId) ? current : [order, ...current]
      );
      loadRequests();
      if (error?.status === 403 && /payouts/i.test(error.message || '')) setPayoutsEnabled(false);
      showToast(
        error?.status === 409
          ? 'This order was already taken by another provider.'
          : error?.status === 403
            ? error.message
            : 'Could not accept order. Please try again.',
        'error'
      );
    } finally {
      setAcceptingId(null);
    }
  };

  const confirmScheduledOrder = async (order) => {
    if (!guardProfileComplete()) return;
    const realId = String(order.id || order._id);
    setAcceptingId(order.id);
    dismissedRealIdsRef.current = [...dismissedRealIdsRef.current, realId];
    setRequests(c => c.filter(item => String(item.id || item._id) !== realId));
    try {
      await fetchJson(`${API_URL}/orders/${realId}/confirm-schedule`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: {
            id: provider.id, name: provider.company,
            type: order.provider?.type || 'Auto Repair Shop',
            phone: provider.phone, initials: provider.initials,
            rating: provider.rating, eta: provider.eta, color: '#0053AD',
          },
        }),
      });
      addAcceptedJob(order, { status: 'scheduled', acceptedAt: new Date().toISOString() });
      return true;
    } catch (error) {
      restoreRequest(realId);
      showToast(actionErrorMessage(error, 'Could not confirm booking. Please try again.'), 'error');
    } finally {
      setAcceptingId(null);
    }
  };

  const acceptScheduledBooking = async (order) => {
    if (!guardProfileComplete()) return;
    const realId = String(order.id || order._id);
    setAcceptingId(order.id);
    dismissedRealIdsRef.current = [...dismissedRealIdsRef.current, realId];
    setRequests(c => c.filter(item => String(item.id || item._id) !== realId));
    setSelectedRequest(null);
    try {
      await fetchJson(`${API_URL}/orders/${realId}/schedule-accept`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
      });
      addAcceptedJob(order, { status: 'confirmed', acceptedAt: new Date().toISOString() });
      return true;
    } catch (e) {
      restoreRequest(realId);
      showToast(e?.status === 409
        ? 'This booking was already handled.'
        : actionErrorMessage(e, 'Could not confirm booking. Please try again.'), 'error');
    } finally {
      setAcceptingId(null);
    }
  };

  const declineScheduledBooking = async (order, note) => {
    const realId = String(order.id || order._id);
    try {
      dismissedRealIdsRef.current = [...dismissedRealIdsRef.current, realId];
      setRequests(c => c.filter(item => String(item.id || item._id) !== realId));
      setSelectedRequest(null);
      setDeclineModalOrder(null);
      await fetchJson(`${API_URL}/orders/${realId}/schedule-decline`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerNote: note || null }),
      });
    } catch (e) {
      restoreRequest(realId);
      showToast(actionErrorMessage(e, 'Could not decline this booking — it\'s back in your requests.'), 'error');
    }
  };

  const counterScheduledBooking = async (order, counterDate, counterSlot, note) => {
    const realId = String(order.id || order._id);
    try {
      dismissedRealIdsRef.current = [...dismissedRealIdsRef.current, realId];
      setRequests(c => c.filter(item => String(item.id || item._id) !== realId));
      setSelectedRequest(null);
      setCounterModalOrder(null);
      await fetchJson(`${API_URL}/orders/${realId}/schedule-counter`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ counterDate, counterSlot, providerNote: note || null }),
      });
      showToast('New time sent to the customer');
    } catch (e) {
      restoreRequest(realId);
      showToast(actionErrorMessage(e, 'Could not send the new time — the booking is back in your requests.'), 'error');
    }
  };

  const dismissRequest = (order) => {
    const realId = String(order.id || order._id || '');
    if (realId) dismissedRealIdsRef.current = [...dismissedRealIdsRef.current, realId];
    setRequests(c => c.filter(item => String(item.id || item._id) !== realId));
    if (!realId) return;
    if (realId) {
      fetchJson(`${API_URL}/orders/${realId}/decline`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: provider.id }),
      }).catch((e) => {
        // 409: the request was already taken or closed — hiding it is right.
        if (e?.status === 409) return;
        restoreRequest(realId);
        showToast(actionErrorMessage(e, 'Could not decline this request — it\'s back in your list.'), 'error');
      });
    }
  };

  const showToast = (msg, kind = 'success') => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastMsg(msg);
    setToastKind(kind);
    Animated.spring(toastAnim, { toValue: 1, useNativeDriver: true, tension: 80, friction: 10 }).start();
    toastTimer.current = setTimeout(() => {
      Animated.timing(toastAnim, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => setToastMsg(null));
    }, 3000);
  };

  const scheduleOrder = async (order, appointmentTime) => {
    if (!guardProfileComplete()) return;
    const orderId = String(order.id || order._id);
    try {
      setAcceptingId(order.id);
      const nextJob = addAcceptedJob(order, { status: 'proposed', appointmentTime, acceptedAt: new Date().toISOString() });
      await fetchJson(`${API_URL}/orders/${order.id}/accept`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: {
            id: provider.id, name: provider.company,
            type: order.provider?.type || 'Mobile Service Provider',
            phone: provider.phone, initials: provider.initials,
            rating: provider.rating, eta: provider.eta, color: '#0053AD',
          },
          appointmentTime,
        }),
      });
      return nextJob;
    } catch (error) {
      // Same rollback as acceptOrder: the order goes back to the requests list.
      setAcceptedJobs(current => current.filter(j => String(j.id) !== orderId));
      setAcceptedRequestIds(current => current.filter(id => id !== orderId));
      loadRequests();
      showToast(error?.status === 409
        ? 'This order was already taken by another provider.'
        : actionErrorMessage(error, 'Could not schedule this order. Please try again.'), 'error');
    } finally {
      setAcceptingId(null);
    }
  };

  // Times the server records as a job moves on (routes/orders.js getTimestampForStatus).
  const JOB_STEP_STAMPS = ['acceptedAt', 'enRouteAt', 'arrivedAt', 'estimateSentAt', 'estimateApprovedAt', 'startedAt', 'completedAt'];
  // Resolves to false when the server refused or couldn't be reached (anything else:
  // sent, or nothing to send). quiet: the screen says so itself, no toast.
  // onError: called with the server's reason when it refused the step (400/403/409),
  // so the screen can say why instead of "check your connection".
  const updateJobWorkflow = (jobId, patch, { quiet = false, onError } = {}) => {
    setJobWorkflows(current => ({
      ...current,
      [jobId]: { ...(current[jobId] || {}), ...patch },
    }));

    const nextStatus = getBackendStatusFromWorkflowStage(patch?.stage);
    if (!nextStatus) return;
    // A step's status goes to the server once, the first time the job reaches it;
    // going back and forward again only changes the screen. Location updates and
    // a (revised) estimate are always sent.
    const isNewStep = jobStatusRank(nextStatus) > reachedJobRank(jobId);
    if (!isNewStep && !patch?.providerLocation && !patch?.estimate) return;
    // The position goes out only while the job is on the way: back on the route
    // screen after Arrived (a swipe back), "en_route" would be refused by the
    // server ("Cannot move order from arrived to en_route") every 5 seconds.
    if (patch?.providerLocation && !isNewStep && reachedJobRank(jobId) > jobStatusRank(nextStatus)) return;
    const rankBefore = sentJobRank.current[jobId];
    const rankSent = jobStatusRank(nextStatus);
    if (isNewStep) sentJobRank.current[jobId] = rankSent;

    const currentWorkflow = { ...(jobWorkflows[jobId] || {}), ...patch };
    const body = { status: nextStatus, estimate: patch?.estimate };
    if (patch?.providerLocation) body.providerLocation = patch.providerLocation;

    if (nextStatus === 'completed') {
      body.serviceDetails = {
        servicesPerformed: (currentWorkflow.estimateItems || []).map(i => i.label).filter(Boolean),
        providerNotes: currentWorkflow.workSummary || '',
        noteForCustomer: currentWorkflow.workCustomerNote || '',
        // The photos themselves are on the server (POST /orders/:id/work-photos).
        photos: (currentWorkflow.workPhotos || []).filter(photo => photo?.saved).length,
        duration: currentWorkflow.workDuration || null,
        // The provider's own warranty, or none (Services → Warranty); never a default promise.
        warranty: currentWorkflow.warranty || null,
        // The odometer at completion, optional: the warranty's miles count from it.
        odometer: currentWorkflow.odometer || null,
        diagnosisResults: {
          batteryVoltage: currentWorkflow.batteryVoltage || null,
          diagnosisNotes: currentWorkflow.diagnosisNotes || '',
          answers: currentWorkflow.diagnosisAnswers || {},
          // The same results in words, for the customer's Service Details
          // ("Battery condition: Weak", "Tire pressure: 105 PSI"): only what was checked.
          ...diagnosisInWords(acceptedJobs.find(job => String(job.id) === String(jobId)), currentWorkflow),
        },
      };
    }

    return fetchJson(`${API_URL}/orders/${jobId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((updated) => {
      // The server stamps each step (arrivedAt shows in the job's header).
      if (!updated || typeof updated !== 'object') return;
      const stamps = {};
      for (const key of JOB_STEP_STAMPS) if (updated[key]) stamps[key] = updated[key];
      if (updated.status) stamps.status = updated.status;
      // The estimate as the server saved it (totals recomputed there) is what the job shows.
      if (updated.orderContext) stamps.orderContext = updated.orderContext;
      const merge = job => (job && String(job.id) === String(jobId) ? { ...job, ...stamps } : job);
      setAcceptedJobs(current => current.map(merge));
      setSelectedJob(merge);
      return true;
    }).catch((error) => {
      console.log('Job status sync error:', error.message);
      // The server didn't take this step: it isn't "sent", so tapping it again sends it.
      // (Left alone if a later step has been sent since.)
      if (isNewStep && sentJobRank.current[jobId] === rankSent) {
        if (rankBefore === undefined) delete sentJobRank.current[jobId];
        else sentJobRank.current[jobId] = rankBefore;
      }
      if (!quiet) showToast('Could not save — check your connection and try again', 'error');
      onError?.([400, 403, 409].includes(error?.status) && error?.message ? error.message : null);
      return false;
    });
  };

  const snapTabIndicator = (index) => {
    if (!tabWidth) return;
    stopTabDragLoop();
    tabIndicatorX.stopAnimation();
    tabIndicatorDrop.stopAnimation();
    tabIndicatorLift.stopAnimation();
    tabIndicatorGlass.stopAnimation();
    tabIconZoom.stopAnimation();
    setTabGlassOn(false);
    const targetX = index * tabWidth;
    tabIndicatorTarget.current = targetX;
    const to = (value, toValue, duration) => Animated.timing(value, { toValue, duration, easing: DROP_EASING, useNativeDriver: true });
    Animated.parallel([
      to(tabIndicatorX, targetX, 320),
      // Stretched on the way, a little squeezed on landing, then its own size.
      Animated.sequence([to(tabIndicatorDrop, TAB_INDICATOR_DROP_SCALE, 150), to(tabIndicatorDrop, 0.95, 150), to(tabIndicatorDrop, 1, 150)]),
      Animated.sequence([to(tabIndicatorLift, 1.08, 150), to(tabIndicatorLift, 1.03, 150), to(tabIndicatorLift, 1, 150)]),
      to(tabIconZoom, 0, 320),
      // Grey again as soon as the finger is off.
      to(tabIndicatorGlass, 0, 150),
    ]).start(({ finished }) => {
      if (finished) tabIndicatorPosition.current = targetX;
    });
  };

  // The finger is down: the plate swells into the drop.
  // The swelling starts after the one render a press makes (the glass on): a render
  // that lands after a native animation has ended puts its view back to the value
  // JS holds, so the icons grew only every other time.
  const [tabPressNonce, setTabPressNonce] = useState(0);
  const pressTabDrop = () => {
    if (LIQUID_GLASS) setTabGlassOn(true);
    setTabPressNonce(n => n + 1);
  };
  useEffect(() => {
    if (!tabPressNonce || !tabIsDragging.current) return;
    const to = (value, toValue) => Animated.timing(value, { toValue, duration: 150, easing: DROP_EASING, useNativeDriver: true });
    Animated.parallel([to(tabIndicatorDrop, 1.24), to(tabIndicatorLift, 1.38), to(tabIndicatorGlass, 1), to(tabIconZoom, 0.24)], { stopTogether: false }).start();
  }, [tabPressNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const getTabIndexFromX = (x) => {
    if (!tabWidth) return TABS.findIndex(tab => tab.key === activeTab);
    const safeX = Number.isFinite(x) ? x : TAB_BAR_PADDING + tabWidth * (Math.max(0, TABS.findIndex(tab => tab.key === activeTab)) + 0.5);
    const innerX = Math.max(0, Math.min(safeX - TAB_BAR_PADDING, tabWidth * TABS.length - 1));
    return Math.max(0, Math.min(TABS.length - 1, Math.floor(innerX / tabWidth)));
  };

  const getTabLocalX = (event) => {
    const pageX = event?.nativeEvent?.pageX;
    if (Number.isFinite(pageX) && Number.isFinite(tabBarPageX.current)) {
      return pageX - tabBarPageX.current;
    }
    return event?.nativeEvent?.locationX;
  };

  const updateTabBarMeasure = () => {
    requestAnimationFrame(() => {
      tabBarRef.current?.measure((x, y, width, height, pageX) => {
        if (Number.isFinite(pageX)) tabBarPageX.current = pageX;
      });
    });
  };

  const stopTabDragLoop = () => {
    if (tabDragFrame.current) {
      cancelAnimationFrame(tabDragFrame.current);
      tabDragFrame.current = null;
    }
  };

  const refreshApp = async () => {
    if (refreshing) return;
    pulseTabChange();
    setRefreshing(true);
    try {
      await Promise.all([loadRequests(), syncProviderProfile()]);
      if (isDemo) {
        setAcceptedJobs(current => current.map(job => {
          if (job.status === 'proposed') return { ...job, status: 'scheduled' };
          if (job.shopStatus === 'waiting_approval') return { ...job, shopStatus: 'in_progress' };
          return job;
        }));
      }
    } finally {
      setRefreshing(false);
    }
  };

  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={refreshApp}
      tintColor="#0053AD"
      colors={['#0053AD']}
      progressBackgroundColor="#FFFFFF"
    />
  );

  const runTabDragLoop = () => {
    const nextX = tabIndicatorTarget.current;
    const currentX = tabIndicatorPosition.current;
    const delta = nextX - currentX;
    const smoothedX = Math.abs(delta) < 0.25 ? nextX : currentX + delta * 0.24;
    tabIndicatorPosition.current = smoothedX;
    tabIndicatorX.setValue(smoothedX);
    if (tabIsDragging.current && tabWidth && Math.abs(delta) > 1) {
      tabIndicatorDrop.setValue(1.24 + Math.min(Math.abs(delta) / tabWidth, 1) * 0.24);
    }
    tabDragFrame.current = requestAnimationFrame(runTabDragLoop);
  };

  const startTabDragLoop = () => {
    stopTabDragLoop();
    tabDragFrame.current = requestAnimationFrame(runTabDragLoop);
  };

  const moveIndicatorWithFinger = (x) => {
    if (!tabWidth) return;
    const safeX = Number.isFinite(x) ? x : TAB_BAR_PADDING + tabWidth * ((tabDragIndex.current ?? TABS.findIndex(tab => tab.key === activeTab)) + 0.5);
    const maxX = (TABS.length - 1) * tabWidth;
    const nextX = Math.max(0, Math.min(safeX - TAB_BAR_PADDING - tabWidth / 2, maxX));
    tabIndicatorTarget.current = nextX;
  };

  const selectTabAt = (index) => {
    const tab = TABS[index] || TABS[0];
    tabDragIndex.current = index;
    setActiveTab(tab.key);
    setPreviewTab(tab.key);
    if (tab.screen) setActiveScreen(tab.screen);
    setScreenResetNonce(current => current + 1);
    snapTabIndicator(index);
  };

  const previewTabTouch = (event) => {
    const x = event.nativeEvent.locationX;
    const index = getTabIndexFromX(x);
    tabDragIndex.current = index;
    setPreviewTab((TABS[index] || TABS[0]).key);
  };

  const moveTabTouch = (event) => {
    tabIsDragging.current = true;
    const x = event.nativeEvent.locationX;
    tabIndicatorX.stopAnimation();
    previewTabTouch(event);
    moveIndicatorWithFinger(x);
  };

  const releaseTabTouch = (event) => {
    const locationX = event?.nativeEvent?.locationX;
    const index = Number.isFinite(locationX) ? getTabIndexFromX(locationX) : tabDragIndex.current;
    tabIsDragging.current = false;
    stopTabDragLoop();
    Animated.timing(tabIndicatorDrop, {
      toValue: 1,
      duration: 140,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    selectTabAt(index ?? Math.max(0, TABS.findIndex(tab => tab.key === activeTab)));
  };

  const cancelTabTouch = () => {
    tabIsDragging.current = false;
    stopTabDragLoop();
    const index = Math.max(0, TABS.findIndex(tab => tab.key === activeTab));
    tabDragIndex.current = index;
    setPreviewTab(activeTab);
    snapTabIndicator(index);
  };

  const tabPanResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: () => true,
    onPanResponderGrant: (event) => {
      tabIsDragging.current = true;
      tabIndicatorX.stopAnimation();
      const activeIndex = Math.max(0, TABS.findIndex(tab => tab.key === activeTab));
      tabIndicatorPosition.current = activeIndex * tabWidth;
      tabIndicatorTarget.current = tabIndicatorPosition.current;
      startTabDragLoop();
      pressTabDrop();
      const x = getTabLocalX(event);
      // No setPreviewTab here: the tabs light up from the drop's position.
      tabDragIndex.current = getTabIndexFromX(x);
      moveIndicatorWithFinger(x);
    },
    onPanResponderMove: (event) => {
      // Nothing re-renders while the finger moves (that made the drop stop at
      // every icon); the tab lights up on release.
      const x = getTabLocalX(event);
      tabDragIndex.current = getTabIndexFromX(x);
      moveIndicatorWithFinger(x);
    },
    onPanResponderRelease: (event) => {
      const x = getTabLocalX(event);
      const index = Number.isFinite(x) ? getTabIndexFromX(x) : tabDragIndex.current;
      tabIsDragging.current = false;
      selectTabAt(index ?? Math.max(0, TABS.findIndex(tab => tab.key === activeTab)));
    },
    onPanResponderTerminate: cancelTabTouch,
    onShouldBlockNativeResponder: () => true,
  }), [activeTab, tabWidth]);

  if (authState === 'loading') {
    return (
      <View style={styles.authLoadingScreen}>
        <ActivityIndicator size="large" color="#0053AD" />
      </View>
    );
  }

  if (authState === 'welcome') {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <WelcomeScreen onSignIn={() => setAuthState('login')} onSignUp={() => setAuthState('register')} />
      </SafeAreaProvider>
    );
  }

  if (authState === 'login' || authState === 'register') {
    return (
      <SafeAreaProvider>
        <AuthScreen
          mode={authState}
          onLogin={(token, refreshTok, user) => handleLogin(token, refreshTok, user, authState === 'register')}
          onRegisterCredentials={authState === 'register' ? beginProviderRegistration : undefined}
          onSwitchToRegister={() => setAuthState('register')}
          onBack={() => setAuthState('welcome')}
        />
      </SafeAreaProvider>
    );
  }

  if (authState === 'business-info' || authState === 'business-info-existing') {
    return (
      <SafeAreaProvider>
        <BusinessInfoScreen
          loading={businessInfoLoading}
          onBack={() => authState === 'business-info-existing' ? handleLogout() : setAuthState('register')}
          onContinue={authState === 'business-info-existing' ? completeExistingBusinessInfo : completeProviderRegistration}
        />
      </SafeAreaProvider>
    );
  }

  if (authState === 'verify-phone') {
    return (
      <SafeAreaProvider>
        <PhoneCodeScreen
          initialPhone={pendingCredentials.current?.phone || ''}
          devCode={signupDevCode}
          onSendCode={sendSignupCode}
          onSubmit={createProviderAccount}
          onBack={() => setAuthState('business-info')}
        />
      </SafeAreaProvider>
    );
  }


  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.safe, isLightVisible && styles.homeSafe]} edges={['top', 'left', 'right']}>
        <StatusBar style={isLightVisible ? 'dark' : 'light'} backgroundColor={isLightVisible ? '#FFFFFF' : '#020C1A'} />

        <View style={styles.screenSlot}>
          <View style={activeScreen !== 'home' ? styles.screenHidden : styles.screenVisible}>
            <HomeScreen
              online={online}
              setOnline={setOnline}
              requests={dashboardRequests}
              requestAnim={requestAnim}
              acceptingId={acceptingId}
              pendingCount={pendingCount}
              activeJobs={activeJobs}
              activeJobList={activeJobList}
              completedOrders={completedOrders}
              scheduledJobs={todayScheduledJobs}
              onOpenRequest={setSelectedRequest}
              onViewAll={(tab) => { if (tab === 'now' || tab === 'bookings') setRequestFilter(tab); selectTabAt(Math.max(0, TABS.findIndex(t => t.key === 'requests'))); }}
              allowScheduling={allowScheduling}
              onAccept={acceptOrder}
              onDecline={dismissRequest}
              refreshControl={refreshControl}
              scrollSignal={screenResetNonce}
              verificationStatus={verificationStatus}
              isDemo={isDemo}
              profileComplete={profileComplete}
              registration={registration}
              payoutsEnabled={payoutsEnabled}
              onGoToProfile={() => { setActiveScreen('profile'); setActiveTab('profile'); }}
              onFinishRegistration={openFinishRegistration}
              onSetUpPayouts={openPayouts}
              tourExample={tourExample}
              tourOffer={tourOffer && !tour && !approved}
              onStartTour={() => setTour('run')}
              onGoToEarnings={() => selectTabAt(TABS.findIndex(t => t.key === 'earnings'))}
              onGoToJobs={(tab) => { setJobsInitialTab({ tab, nonce: Date.now() }); selectTabAt(TABS.findIndex(t => t.key === 'jobs')); }}
              unreadNotifications={unreadNotifications}
              onOpenNotifications={() => setNotificationsOpen(true)}
            />
          </View>
          <View style={activeScreen !== 'requests' ? styles.screenHidden : styles.screenVisible}>
            <RequestsScreen
              tourExample={tourExample}
              requests={dashboardRequests}
              offers={offerJobs}
              onOpenOffer={setSelectedJob}
              acceptingId={acceptingId}
              filter={requestFilter}
              onFilterChange={setRequestFilter}
              onAccept={acceptOrder}
              onDecline={dismissRequest}
              onConfirm={confirmScheduledOrder}
              onScheduleAccept={acceptScheduledBooking}
              onScheduleDecline={(order) => setDeclineModalOrder(order)}
              onCounter={(order) => setCounterModalOrder(order)}
              onSchedule={setAppointmentOrder}
              onOpen={setSelectedRequest}
              allowScheduling={allowScheduling}
              verificationStatus={verificationStatus}
              refreshControl={refreshControl}
              scrollSignal={screenResetNonce}
              online={online}
              onGoOnline={verificationStatus === 'verified' || isDemo ? () => setOnline(true) : undefined}
            />
          </View>
          <View style={activeScreen !== 'jobs' ? styles.screenHidden : styles.screenVisible}>
            <JobsScreen tourJobs={tourExample ? DEMO_JOBS.filter(j => ['on_the_way', 'waiting_approval', 'inspection'].includes(j.status)) : null} jobs={providerJobs} jobWorkflows={jobWorkflows} onOpen={setSelectedJob} refreshControl={refreshControl} scrollSignal={screenResetNonce} providerType={providerType} isDemo={isDemo} initialTabSignal={jobsInitialTab} />
          </View>
          <View style={activeScreen !== 'earnings' ? styles.screenHidden : styles.screenVisible}>
            <EarningsScreen
              tourExample={tourExample}
              refreshControl={refreshControl}
              scrollSignal={screenResetNonce}
              isDemo={isDemo}
              completedOrders={completedOrders}
              onOpenJob={setSelectedJob}
              onViewAllJobs={() => { setJobsInitialTab({ tab: 'completed', nonce: Date.now() }); selectTabAt(TABS.findIndex(t => t.key === 'jobs')); }}
            />
          </View>
          <View style={activeScreen !== 'profile' ? styles.screenHidden : styles.screenVisible}>
            <ProfileScreen onPayoutsClosed={syncProviderProfile} online={online} setOnline={setOnline} refreshControl={refreshControl} scrollSignal={screenResetNonce} documentsSignal={documentsSignal} reviewsSignal={reviewsSignal} finishSignal={finishSignal} payoutsSignal={payoutsSignal} payoutsEnabled={payoutsEnabled} onReplayTour={approved ? undefined : () => setTour('run')} onRegistration={setRegistration} onLogout={handleLogout} verificationStatus={verificationStatus} setVerificationStatus={setVerificationStatus} onProfileComplete={(val) => { profileCompleteRef.current = val; setProfileComplete(val); }} />
          </View>
        </View>

        <View pointerEvents="none" style={[styles.tabBarBackdrop, { backgroundColor: isLightVisible ? '#FFFFFF' : '#020C1A' }]} />

        <View
          ref={tabBarRef}
          style={styles.tabBar}
          {...tabPanResponder.panHandlers}
          onLayout={(event) => {
            const width = event.nativeEvent.layout.width;
            setTabBarWidth(width);
            updateTabBarMeasure();
            if (tabIsDragging.current) return;
            const index = Math.max(0, TABS.findIndex(tab => tab.key === activeTab));
            const nextX = index * ((width - TAB_BAR_PADDING * 2) / TABS.length);
            tabIndicatorPosition.current = nextX;
            tabIndicatorTarget.current = nextX;
            tabIndicatorX.setValue(nextX);
          }}
        >
          {!!tabWidth && (
            <Animated.View
              pointerEvents="none"
              style={[styles.tabIndicator, { backgroundColor: 'transparent', width: tabWidth + TAB_INDICATOR_EXTRA_WIDTH, transform: tabNodes.plate }]}
            >
              {/* The grey plate pales under the finger; the glass lens lies under the icons, so they stay sharp. */}
              <Animated.View style={[styles.tabIndicatorBase, { opacity: tabNodes.base }]} />
              {LIQUID_GLASS
                ? <GlassView style={styles.tabIndicatorLiquid} glassEffectStyle={{ style: tabGlassOn ? 'clear' : 'none', animate: true, animationDuration: 0.15 }} colorScheme="light" />
                : <Animated.View style={[styles.tabIndicatorGlass, { opacity: tabIndicatorGlass }]} />}
            </Animated.View>
          )}
          {TABS.map((tab, index) => (
            <Animated.View key={tab.key} ref={tourRef('tab-' + tab.key)} pointerEvents="none" style={[styles.tabZoomCell, { transform: [{ scale: tabNodes.scale[index] }] }]}>
            <Tab
              icon={tab.icon}
              label={tab.label}
              active={previewTab === tab.key}
              lit={tabWidth ? tabNodes.lit[index] : undefined}
              badge={tab.key === 'requests' ? pendingCount : tab.key === 'jobs' ? activeJobs : undefined}
            />
            </Animated.View>
          ))}
        </View>

        <ProviderTour
          visible={!!tour}
          mode={tour || 'ask'}
          onTab={(key) => selectTabAt(Math.max(0, TABS.findIndex(t => t.key === key)))}
          showExample={setTourExample}
          onEnd={endTour}
        />

        <NotificationsScreen
          visible={notificationsOpen}
          onClose={() => setNotificationsOpen(false)}
          onOpen={openNotification}
          onUnreadChange={setUnreadNotifications}
          providerId={provider.id}
          isDemo={isDemo}
          onDocumentsChanged={syncProviderProfile}
        />

        <Modal
          visible={!!selectedRequest}
          animationType="slide"
          onRequestClose={() => setSelectedRequest(null)}
        >
          <View style={styles.requestModalOverlay}>
            <View style={styles.requestModalSheet}>
              {!!selectedRequest && (isBookingOrder(selectedRequest) || getServiceMode(selectedRequest) === 'shop') ? (
                <ShopRequestDetailScreen
                  order={selectedRequest}
                  accepting={acceptingId === selectedRequest.id}
                  onBack={() => setSelectedRequest(null)}
                  onAccept={async (o) => {
                    const confirmed = o.status === 'scheduled_pending'
                      ? await acceptScheduledBooking(o)
                      : await confirmScheduledOrder(o);
                    setSelectedRequest(null);
                    // A refusal already said why (its own toast).
                    if (confirmed) showToast('Booking confirmed — check the Jobs tab');
                  }}
                  onSchedule={(o) => { setSelectedRequest(null); setAppointmentOrder(o); }}
                  onDecline={(o) => {
                    dismissRequest(o);
                    setSelectedRequest(null);
                  }}
                />
              ) : !!selectedRequest && (
                <RequestDetailScreen
                  order={selectedRequest}
                  accepting={acceptingId === selectedRequest.id}
                  providerType={providerType}
                  providerLiveCoord={providerLiveCoord}
                  onBack={() => setSelectedRequest(null)}
                  onAccept={async (o) => {
                    if (o.status === 'scheduled_pending') {
                      setSelectedRequest(null);
                      if (!(await acceptScheduledBooking(o))) return;
                    } else {
                      const job = await acceptOrder(o);
                      setSelectedRequest(null);
                      // Not accepted (refused, or the profile isn't set up): that was said already.
                      if (!job) return;
                      // A price offer: the customer accepts it before the job is theirs.
                      if (job?.status === 'awaiting_customer') {
                        setSelectedJob(job);
                        showToast('Price sent. Waiting for the customer to confirm.');
                        return;
                      }
                    }
                    showToast('Request accepted — check the Jobs tab');
                  }}
                  onSchedule={(o) => { setSelectedRequest(null); setAppointmentOrder(o); }}
                  onDecline={(o) => {
                    if (o.status === 'scheduled_pending') {
                      setSelectedRequest(null);
                      setDeclineModalOrder(o);
                    } else {
                      dismissRequest(o);
                      setSelectedRequest(null);
                    }
                  }}
                  refreshControl={refreshControl}
                />
              )}
            </View>
          </View>
        </Modal>

        <AppointmentModal
          order={appointmentOrder}
          onClose={() => { setSelectedRequest(appointmentOrder); setAppointmentOrder(null); }}
          onConfirm={async (order, appointmentTime) => {
            setAppointmentOrder(null);
            if (await scheduleOrder(order, appointmentTime)) showToast('Proposal sent — waiting for customer confirmation');
          }}
        />

        <Modal
          visible={!!selectedJob}
          animationType="slide"
          onRequestClose={() => (jobBackRef.current ? jobBackRef.current() : setSelectedJob(null))}
        >
          <View style={styles.requestModalOverlay}>
            <View style={styles.requestModalSheet}>
              {!!selectedJob && (selectedJob.status === 'proposed' || getServiceMode(selectedJob) === 'shop' || !!selectedJob.shopStatus) ? (
                <ShopRequestDetailScreen
                  order={selectedJob}
                  isAccepted
                  isProposed={selectedJob.status === 'proposed'}
                  onBack={() => setSelectedJob(null)}
                  onSchedule={(o) => { setSelectedJob(null); setAppointmentOrder(o); }}
                  onStepChange={(o, nextStatus, extra) => {
                    updateShopStep(o, nextStatus, extra);
                    setSelectedJob(prev => prev ? { ...prev, shopStatus: nextStatus, ...extra } : prev);
                  }}
                  onCancel={async (o) => {
                    setSelectedJob(null);
                    await cancelShopJob(o);
                  }}
                />
              ) : !!selectedJob && (
                (() => {
                  const workflow = getJobWorkflowFor(selectedJob);
                  const previousStage = JOB_PREVIOUS_STAGE[workflow.stage];
                  jobPagerHasPrevious.current = !!previousStage && !!jobPagerWidth;
                  const popupProps = {
                    job: selectedJob,
                    onBack: () => setSelectedJob(null),
                    onCancel: async (o) => {
                      setSelectedJob(null);
                      await cancelShopJob(o);
                    },
                    refreshControl,
                    providerLiveCoord,
                    reachedRank: reachedJobRank(selectedJob.id),
                    // "Back to Requests" on the waiting screen: closes it and opens Requests.
                    onGoToRequests: () => { setSelectedJob(null); selectTabAt(Math.max(0, TABS.findIndex(t => t.key === 'requests'))); },
                    // The provider took their price back: the job is gone from their list.
                    onOfferWithdrawn: (o) => {
                      const id = String(o.id);
                      setAcceptedJobs(current => current.filter(job => String(job.id) !== id));
                      setAcceptedRequestIds(current => current.filter(item => item !== id));
                      setSelectedJob(null);
                      showToast('Offer withdrawn. The request went back to other providers.', 'info');
                    },
                  };
                  return (
                    <ScrollView
                      ref={jobPagerRef}
                      horizontal
                      pagingEnabled
                      nestedScrollEnabled
                      directionalLockEnabled
                      decelerationRate="fast"
                      bounces={false}
                      scrollEnabled={jobPagerHasPrevious.current}
                      showsHorizontalScrollIndicator={false}
                      style={{ flex: 1 }}
                      onLayout={event => setJobPagerWidth(event.nativeEvent.layout.width)}
                      onContentSizeChange={keepJobPagerOnCurrent}
                      onMomentumScrollEnd={(event) => {
                        if (jobPagerHasPrevious.current && event.nativeEvent.contentOffset.x < jobPagerWidth / 2) {
                          jobBackRef.current?.();
                        }
                        keepJobPagerOnCurrent();
                      }}
                    >
                      {jobPagerHasPrevious.current && (
                        <View key={`previous-${previousStage}`} style={{ width: jobPagerWidth }} pointerEvents="none">
                          <JobPopupScreen
                            {...popupProps}
                            workflow={{ ...workflow, stage: previousStage === 'accepted' ? undefined : previousStage }}
                            onWorkflowChange={() => {}}
                          />
                        </View>
                      )}
                      <View key="current" style={{ width: jobPagerWidth || Dimensions.get('window').width }}>
                        <JobPopupScreen
                          {...popupProps}
                          workflow={workflow}
                          onWorkflowChange={(patch, options) => updateJobWorkflow(selectedJob.id, patch, options)}
                          backRef={jobBackRef}
                        />
                      </View>
                    </ScrollView>
                  );
                })()
              )}
            </View>
          </View>
        </Modal>

        {/* ── Decline Booking Modal ── */}
        <DeclineBookingModal
          order={declineModalOrder}
          onClose={() => setDeclineModalOrder(null)}
          onConfirm={(order, note) => declineScheduledBooking(order, note)}
        />

        {/* ── Counter Offer Modal ── */}
        <CounterOfferModal
          order={counterModalOrder}
          onClose={() => setCounterModalOrder(null)}
          onConfirm={(order, counterDate, counterSlot, note) => counterScheduledBooking(order, counterDate, counterSlot, note)}
        />

        {!!toastMsg && (
          <Animated.View style={[toastStyles.toast, {
            opacity: toastAnim,
            transform: [{ translateY: toastAnim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
          }]}>
            <Ionicons
              name={toastKind === 'error' ? 'alert-circle' : toastKind === 'info' ? 'information-circle' : 'checkmark-circle'}
              size={24}
              color={toastKind === 'error' ? '#F97316' : toastKind === 'info' ? '#60A5FA' : '#22C55E'}
            />
            <Text style={toastStyles.text}>{toastMsg}</Text>
          </Animated.View>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

export default function App() {
  return (
    <ProviderContextProvider>
      <AppInner />
    </ProviderContextProvider>
  );
}

const toastStyles = StyleSheet.create({
  toast: { position: 'absolute', bottom: 90, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#001941', borderRadius: 28, paddingVertical: 16, paddingHorizontal: 22, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
  // flex: 1 lets a long message wrap inside the toast instead of running off its edge.
  text: { flex: 1, color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});

