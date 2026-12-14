import { useEffect, useRef, useState } from 'react';
import ProblemIcon from '../components/ProblemIcon';
import AppIcon from '../components/AppIcon';
import { ActivityIndicator, Alert, Animated, Dimensions, Image, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { GestureHandlerRootView, PanGestureHandler, State as GestureState } from 'react-native-gesture-handler';
import { RequestInfoRow } from './RequestDetailScreen';
import { JobStepper } from './JobDetailScreen';
import { useProvider } from '../ProviderContext';
import { invoiceFromOrder, paymentBadge } from '../utils/invoiceData';
import ServiceTimeline from '../components/ServiceTimeline';
import InvoiceModal from '../components/InvoiceModal';
import { shareInvoicePdf } from '../components/invoicePdf';
import styles from '../appStyles';
import { fetchJson } from '../jobApiClient';
import useDriveRoute from '../utils/useDriveRoute';
import { startEnRouteSharing } from '../backgroundLocation';
import { pulseTabChange } from '../utils/haptics';
import { API_URL, JOB_STEPS } from '../constants';
import { getJobProgressIndex } from '../utils/jobUtils';
import { formatMoney, getServiceMeta, getServiceFlowSchema, getDiagnosisSchema, getProviderIntakeItems, isTowingService, getDropoffAddress, getVehicleVin, getAcceptedAtLabel, getVehicleDisplayParts, hasKnownVin, stripCountryFromAddress, getArrivedAtLabel, jobStatusRank, roadMilesBetween, driveMinutesFor, getCityState, getRequestLocation, getRequestDistanceLabel } from '../utils/serviceUtils';
import { getRecommendedServicesFromDiagnosis, getDemoEstimate, getEstimateCatalog, getEstimatePriceCheck, sumAmounts, formatCurrency, getInvoiceData, getProviderEarnings, closedJobLabel } from '../utils/estimateUtils';
import { loadPricing } from '../utils/pricingStore';
import { estimateTaxRate, taxRateLabel } from '../utils/taxRate';
import OrderPhotos from '../components/OrderPhotos';
import JobRouteMap from '../components/JobRouteMap';

// Saved photos come back as /api/... paths and need the auth header to load.
const SERVER_URL = API_URL.replace(/\/api\/?$/, '');

// The provider's warranty (Services → Warranty, '@warranty_policy'), or null when
// they offer none or never chose one: nothing is promised for them.
async function loadWarrantyPolicy() {
  try {
    const saved = JSON.parse(await AsyncStorage.getItem('@warranty_policy') || 'null');
    return saved && (saved.days || saved.miles) ? saved : null;
  } catch {
    return null;
  }
}

// "90-day / 4,000-mile warranty on parts and labor", or null without a warranty.
function warrantyLine(warranty) {
  if (!warranty || (!warranty.days && !warranty.miles)) return null;
  const parts = [
    warranty.days ? (warranty.days === 365 ? '1-year' : `${warranty.days}-day`) : null,
    warranty.miles ? `${Number(warranty.miles).toLocaleString('en-US')}-mile` : null,
  ].filter(Boolean);
  return `${parts.join(' / ')} warranty on parts and labor`;
}

// How often the provider's position goes to the customer while on the way.
const SEND_EVERY_MS = 5000;

function metersBetween(a, b) {
  const R = 6371000;
  const toRad = (deg) => deg * Math.PI / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function JobPopupScreen({ job, workflow = {}, onWorkflowChange, onBack, onCancel, onOfferWithdrawn, onGoToRequests, refreshControl, providerLiveCoord, reachedRank = -1, backRef }) {
  const { provider } = useProvider();
  const serviceMeta = getServiceMeta(job);
  const [routeOpen, setRouteOpen] = useState(workflow.stage === 'route');

  // While on the way, the provider's position goes to the server every 5 seconds
  // or 20 meters (order.tracking.providerLatitude/Longitude/Heading): the customer
  // watches them drive on the map and gets the ETA from the server's route.
  // Foreground only for now (this screen open).
  useEffect(() => {
    if (!routeOpen) return undefined;
    let cancelled = false;
    let subscription = null;
    let lastSent = 0;
    const send = (coords) => {
      const now = Date.now();
      if (cancelled || now - lastSent < SEND_EVERY_MS) return;
      lastSent = now;
      onWorkflowChange?.({
        stage: 'route',
        providerLocation: {
          latitude: coords.latitude,
          longitude: coords.longitude,
          // Degrees from north while moving; -1 / null when the phone can't tell.
          ...(Number.isFinite(coords.heading) && coords.heading >= 0 ? { heading: coords.heading } : {}),
        },
      });
    };
    (async () => {
      try {
        // A build with background location: the task shares it, app open or not.
        if (await startEnRouteSharing(job.id)) return;
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted' || cancelled) return;
        const first = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        send(first.coords);
        if (cancelled) return;
        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: SEND_EVERY_MS, distanceInterval: 20 },
          (position) => send(position.coords),
        );
        if (cancelled) subscription.remove();
      } catch (error) {
        console.log('Provider location send error:', error.message);
      }
    })();
    return () => { cancelled = true; subscription?.remove(); };
  }, [routeOpen]);
  const [arrivedOpen, setArrivedOpen] = useState(workflow.stage === 'arrived');
  const [diagnosisOpen, setDiagnosisOpen] = useState(workflow.stage === 'diagnosis');
  // Job Details: the customer's note and photos, folded (as on RequestDetailScreen).
  const [noteOpen, setNoteOpen] = useState(false);
  const [reportedOpen, setReportedOpen] = useState(false);
  const [estimateSending, setEstimateSending] = useState(false);
  // The custom item just added in the Add window ("Added: Tire Plug").
  const [lastCustomAdded, setLastCustomAdded] = useState(null);
  // While typing, the pinned bottom button steps aside so it can't cover the field.
  const [keyboardShown, setKeyboardShown] = useState(false);
  const diagnosisScrollRef = useRef(null);
  const diagnosisNotesYRef = useRef(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setKeyboardShown(true));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardShown(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const [notePhotoCount, setNotePhotoCount] = useState(0);
  const [estimateOpen, setEstimateOpen] = useState(workflow.stage === 'estimate');
  const [approvalOpen, setApprovalOpen] = useState(workflow.stage === 'approval');
  const [estimateDeclinedOpen, setEstimateDeclinedOpen] = useState(workflow.stage === 'estimate_declined');
  // When the customer must answer the estimate by (server, services/estimateWindow.js); none at a shop.
  const [estimateDueAt, setEstimateDueAt] = useState(job.orderContext?.estimateExpiresAt || null);
  // The provider gave the customer 10 more minutes (once per estimate; the server's stamp).
  const [estimateExtendedAt, setEstimateExtendedAt] = useState(job.orderContext?.estimateExtendedAt || null);
  const [estimateExtending, setEstimateExtending] = useState(false);
  // Seconds left for the customer to answer, counted down on the waiting screen.
  const [estimateSecondsLeft, setEstimateSecondsLeft] = useState(null);
  // The declined screen: the order as the server has it now (the customer asking
  // again, the time to pick it up, the job closed by itself), and its countdown.
  const [declinedOrder, setDeclinedOrder] = useState(null);
  const [reopenSecondsLeft, setReopenSecondsLeft] = useState(null);
  const [estimateResending, setEstimateResending] = useState(false);
  const [workOpen, setWorkOpen] = useState(workflow.stage === 'working');
  const [completeOpen, setCompleteOpen] = useState(workflow.stage === 'complete_review' || workflow.stage === 'invoice');
  // Back one step (the screens checked in the same order they render): only the
  // screen changes, the order's status on the server never goes back. Waiting for
  // the customer's answer, working and completing have no step to go back to.
  const goBack = () => {
    if (estimateOpen) { setEstimateOpen(false); setDiagnosisOpen(true); onWorkflowChange?.({ stage: 'diagnosis' }); return; }
    if (estimateDeclinedOpen || approvalOpen || workOpen || completeOpen) { onBack(); return; }
    if (diagnosisOpen) { setDiagnosisOpen(false); setArrivedOpen(true); onWorkflowChange?.({ stage: 'arrived' }); return; }
    if (arrivedOpen) { setArrivedOpen(false); setRouteOpen(true); onWorkflowChange?.({ stage: 'route' }); return; }
    if (routeOpen) { setRouteOpen(false); onWorkflowChange?.({ stage: 'accepted' }); return; }
    onBack();
  };
  if (backRef) backRef.current = goBack;
  useEffect(() => () => { if (backRef) backRef.current = null; }, []);
  const [estimateItems, setEstimateItems] = useState(workflow.estimateItems || []);
  const [estimateRemovedItems, setEstimateRemovedItems] = useState(workflow.estimateRemovedItems || []);
  const [estimatePickerOpen, setEstimatePickerOpen] = useState(false);
  const [estimatePickerMode, setEstimatePickerMode] = useState('labor');
  const [estimateItemScope, setEstimateItemScope] = useState('required');
  const [estimatePreviewOpen, setEstimatePreviewOpen] = useState(false);
  const [completeInvoicePreviewOpen, setCompleteInvoicePreviewOpen] = useState(false);
  // Final review photo grid: four square tiles and three 8pt gaps fill its width exactly.
  const [photoGridWidth, setPhotoGridWidth] = useState(0);
  const [completedInvoicePreviewOpen, setCompletedInvoicePreviewOpen] = useState(false);
  const [completedServiceDetailsOpen, setCompletedServiceDetailsOpen] = useState(false);
  const [customerProfileOpen, setCustomerProfileOpen] = useState(false);
  const [jobActionsOpen, setJobActionsOpen] = useState(false);
  const [customerStats, setCustomerStats] = useState(null);
  const [customerStatsLoading, setCustomerStatsLoading] = useState(false);
  const cpPanX = useRef(new Animated.Value(0)).current;
  const openCustomerProfile = () => {
    cpPanX.setValue(Dimensions.get('window').width);
    setCustomerProfileOpen(true);
    const customerId = job.customer?.id;
    if (!customerId) { setCustomerStats(null); return; }
    setCustomerStatsLoading(true);
    fetchJson(`${API_URL}/orders/customer-stats/${customerId}`)
      .then(setCustomerStats)
      .catch(() => setCustomerStats(null))
      .finally(() => setCustomerStatsLoading(false));
  };
  // A finished job shows whether the customer came back to this provider, so
  // their history with them is loaded with it.
  useEffect(() => {
    const customerId = job.customer?.id;
    if (job.status !== 'completed' || !customerId) return;
    fetchJson(`${API_URL}/orders/customer-stats/${customerId}`).then(setCustomerStats).catch(() => {});
  }, [job.status, job.customer?.id]);
  const closeCustomerProfile = (velocity = 1200) => {
    Animated.spring(cpPanX, {
      toValue: Dimensions.get('window').width,
      velocity,
      bounciness: 0,
      useNativeDriver: true,
    }).start(() => {
      setCustomerProfileOpen(false);
    });
  };
  const onCpGestureEvent = Animated.event(
    [{ nativeEvent: { translationX: cpPanX } }],
    { useNativeDriver: true }
  );
  const onCpHandlerStateChange = (event) => {
    if (event.nativeEvent.oldState === GestureState.ACTIVE) {
      const { translationX, velocityX } = event.nativeEvent;
      if (translationX > 90 || velocityX > 700) {
        closeCustomerProfile(Math.max(velocityX, 1200));
      } else {
        Animated.spring(cpPanX, { toValue: 0, velocity: velocityX, useNativeDriver: true, bounciness: 0 }).start();
      }
    }
  };
  const [estimateSearch, setEstimateSearch] = useState('');
  const [customEstimateName, setCustomEstimateName] = useState('');
  const [customEstimateHours, setCustomEstimateHours] = useState('');
  const [customEstimateAmount, setCustomEstimateAmount] = useState('');
  const [additionalApprovals, setAdditionalApprovals] = useState((job.additionalApprovals || workflow.additionalApprovals || []).filter(item => item.kind === 'required'));
  const [changeRequestOpen, setChangeRequestOpen] = useState(false);
  const [changeRequestName, setChangeRequestName] = useState('');
  const [changeRequestReason, setChangeRequestReason] = useState('');
  const [changeRequestAmount, setChangeRequestAmount] = useState('');
  // The photo that shows why extra work is needed: { uri, saving | id | failed },
  // uploaded as taken (POST /orders/:id/evidence-photos), sent with the request.
  const [changeRequestPhoto, setChangeRequestPhoto] = useState(null);
  // Labor or a part (with how many): the customer sees which, and Service Details groups them.
  const [changeRequestType, setChangeRequestType] = useState('labor');
  const [changeRequestQty, setChangeRequestQty] = useState('1');
  // Photos of the finished work: { uri, saving | saved | failed }, uploaded as taken
  // (POST /orders/:id/work-photos). Older workflows kept text labels; those are dropped.
  const [workPhotos, setWorkPhotos] = useState((workflow.workPhotos || []).filter(photo => photo && typeof photo === 'object'));
  // Empty until the provider writes them: the summary and the note go to the customer.
  const [workSummary, setWorkSummary] = useState(workflow.workSummary || '');
  const [workCustomerNote, setWorkCustomerNote] = useState(workflow.workCustomerNote || '');
  // Empty until the provider checks: a preset answer would reach the customer as a result.
  const [diagnosisAnswers, setDiagnosisAnswers] = useState(workflow.diagnosisAnswers || {});
  const [batteryVoltage, setBatteryVoltage] = useState(workflow.batteryVoltage || '');
  const [providerTypeCached, setProviderTypeCached] = useState('mobile');
  const [workTimer, setWorkTimer] = useState(0);
  // The job's workflow keeps the photos (and their saved state) across screens.
  useEffect(() => {
    if (workPhotos.length) onWorkflowChange?.({ workPhotos });
  }, [workPhotos]);
  const takeEvidencePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Camera access needed', 'Enable camera access in your device settings to add photos.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
      const asset = result.assets?.[0];
      if (result.canceled || !asset?.uri) return;
      const side = (asset.width || 0) >= (asset.height || 0) ? { width: 1200 } : { height: 1200 };
      const small = await ImageManipulator.manipulateAsync(asset.uri, [{ resize: side }], {
        compress: 0.6, format: ImageManipulator.SaveFormat.JPEG, base64: true,
      });
      setChangeRequestPhoto({ uri: small.uri, saving: true });
      try {
        const saved = await fetchJson(`${API_URL}/orders/${job.id}/evidence-photos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: small.base64 }),
        });
        setChangeRequestPhoto({ uri: small.uri, id: saved?.id });
      } catch (uploadError) {
        setChangeRequestPhoto({ uri: small.uri, failed: true });
        Alert.alert('Photo not saved', uploadError?.message || 'Check your connection and take it again.');
      }
    } catch (error) {
      console.log('Camera error:', error.message);
    }
  };
  const addWorkPhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Camera access needed', 'Enable camera access in your device settings to add photos.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
      const asset = result.assets?.[0];
      if (result.canceled || !asset?.uri) return;
      pulseTabChange();
      // Shrunk like the arrival photos, then saved on the server right away.
      const side = (asset.width || 0) >= (asset.height || 0) ? { width: 1200 } : { height: 1200 };
      const small = await ImageManipulator.manipulateAsync(asset.uri, [{ resize: side }], {
        compress: 0.6, format: ImageManipulator.SaveFormat.JPEG, base64: true,
      });
      const key = `work-${Date.now()}`;
      const update = (patch) => setWorkPhotos(current => current.map(photo => (photo.key === key ? { key, uri: small.uri, ...patch } : photo)));
      setWorkPhotos(current => [...current, { key, uri: small.uri, saving: true }]);
      try {
        const saved = await fetchJson(`${API_URL}/orders/${job.id}/work-photos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: small.base64 }),
        });
        // The server's id, so the photo can be removed later.
        update({ saved: true, id: saved?.id });
      } catch (uploadError) {
        update({ failed: true });
        Alert.alert('Photo not saved', uploadError?.message || 'Check your connection and take it again.');
      }
    } catch (error) {
      console.log('Camera error:', error.message);
    }
  };
  // Removes a work photo here and on the server (DELETE /orders/:id/work-photos/:photoId);
  // one that never saved is only dropped from the list.
  const removeWorkPhoto = (photo) => {
    Alert.alert('Remove this photo?', 'The customer won\'t see it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            if (photo.id) await fetchJson(`${API_URL}/orders/${job.id}/work-photos/${photo.id}`, { method: 'DELETE' });
            setWorkPhotos(current => current.filter(item => item.key !== photo.key));
          } catch (error) {
            Alert.alert('Photo not removed', error?.message || 'Check your connection and try again.');
          }
        },
      },
    ]);
  };
  const updateWorkSummary = (value) => {
    setWorkSummary(value);
    onWorkflowChange?.({ stage: completeOpen ? 'complete_review' : 'working', workSummary: value, workCustomerNote, workPhotos, additionalApprovals });
  };
  useEffect(() => { loadPricing().then(p => { const t = p.providerType || 'mobile'; setProviderTypeCached(t); }); }, []);
  useEffect(() => {
    if (!workOpen) return;
    const approvedAt = job.estimateApprovedAt ?? workflow.estimateApprovedAt;
    const startTs = approvedAt && !isNaN(new Date(approvedAt).getTime())
      ? new Date(approvedAt).getTime()
      : Date.now();
    const tick = () => setWorkTimer(Math.floor((Date.now() - startTs) / 1000));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [workOpen, job.estimateApprovedAt, workflow.estimateApprovedAt]);
  const formatWorkTimer = (s) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };
  useEffect(() => {
    if (!workOpen || !job.id) return;
    const interval = setInterval(async () => {
      try {
        const order = await fetchJson(`${API_URL}/orders/${job.id}`);
        const liveApprovals = order?.orderContext?.additionalApprovals;
        if (!Array.isArray(liveApprovals)) return;
        setAdditionalApprovals(prev => {
          const hasChange = liveApprovals.some(live => {
            const local = prev.find(p => p.id === live.id);
            return local && local.status !== live.status;
          });
          return hasChange ? liveApprovals.filter(item => item.kind === 'required') : prev;
        });
      } catch {}
    }, 8000);
    return () => clearInterval(interval);
  }, [workOpen, job.id]);

  useEffect(() => {
    if (!approvalOpen || !job.id) return;
    const interval = setInterval(async () => {
      try {
        const order = await fetchJson(`${API_URL}/orders/${job.id}`);
        const step = order?.tracking?.currentStep;
        setEstimateDueAt(order?.orderContext?.estimateExpiresAt || null);
        setEstimateExtendedAt(order?.orderContext?.estimateExtendedAt || null);
        if (step === 'estimate_approved') {
          clearInterval(interval);
          setApprovalOpen(false);
          setWorkOpen(true);
          onWorkflowChange?.({
            stage: 'working',
            estimateItems,
            estimateRemovedItems,
            estimateApprovedAt: order?.orderContext?.estimateApprovedAt || 'Approved just now',
            approveOptional: order?.orderContext?.approveOptional ?? false,
            approvedTotal: order?.orderContext?.approvedTotal ?? null,
            additionalApprovals,
          });
        } else if (step === 'estimate_declined') {
          clearInterval(interval);
          setApprovalOpen(false);
          setEstimateDeclinedOpen(true);
          onWorkflowChange?.({ stage: 'estimate_declined', declineReason: order?.orderContext?.declineReason, declinedBy: order?.orderContext?.estimateDeclinedBy || null });
        }
      } catch {}
    }, 8000);
    return () => clearInterval(interval);
  }, [approvalOpen]);
  useEffect(() => {
    const at = Date.parse(estimateDueAt || '');
    if (!approvalOpen || !Number.isFinite(at)) { setEstimateSecondsLeft(null); return undefined; }
    const tick = () => setEstimateSecondsLeft(Math.max(0, Math.round((at - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [approvalOpen, estimateDueAt]);
  useEffect(() => {
    if (!estimateDeclinedOpen || !job.id) return undefined;
    let stopped = false;
    const load = async () => {
      try {
        const order = await fetchJson(`${API_URL}/orders/${job.id}`);
        if (stopped || !order) return;
        setDeclinedOrder(order);
        // Closed (by the server once the time ran out, or elsewhere): back to the jobs.
        if (order.status === 'cancelled') {
          stopped = true;
          const bySystem = order.orderContext?.cancelledBy === 'system';
          Alert.alert('Job closed', bySystem
            ? 'Nobody picked the estimate up again, so the job closed. The service call fee was collected.'
            : 'This job is closed.');
          onBack?.();
        }
      } catch {}
    };
    load();
    const interval = setInterval(load, 8000);
    return () => { stopped = true; clearInterval(interval); };
  }, [estimateDeclinedOpen, job.id]);
  const reopenUntil = (declinedOrder?.orderContext || job.orderContext || {}).estimateReopenUntil || null;
  useEffect(() => {
    const at = Date.parse(reopenUntil || '');
    if (!estimateDeclinedOpen || !Number.isFinite(at)) { setReopenSecondsLeft(null); return undefined; }
    const tick = () => setReopenSecondsLeft(Math.max(0, Math.round((at - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [estimateDeclinedOpen, reopenUntil]);
  // "+10 min": more time for the customer, once per estimate. The server answers
  // with the order and its new deadline, or says why not.
  const extendEstimateTime = async () => {
    if (estimateExtending || !job.id) return;
    setEstimateExtending(true);
    try {
      const order = await fetchJson(`${API_URL}/orders/${job.id}/estimate-extend`, { method: 'PATCH' });
      setEstimateDueAt(order?.orderContext?.estimateExpiresAt || estimateDueAt);
      setEstimateExtendedAt(order?.orderContext?.estimateExtendedAt || new Date().toISOString());
    } catch (e) {
      Alert.alert('Time not added', [400, 403, 404, 409].includes(e?.status) && e?.message ? e.message : 'Check your connection and try again.');
    } finally {
      setEstimateExtending(false);
    }
  };
  // Waiting for the customer to take this provider's price: the time they have
  // (2 minutes from the offer, backend services/priceOffer OFFER_TIMEOUT_MS; none
  // for a demo order without timers), and taking the price back.
  const offerWaiting = job.status === 'awaiting_customer';
  const [offerNow, setOfferNow] = useState(Date.now());
  const [offerWithdrawing, setOfferWithdrawing] = useState(false);
  useEffect(() => {
    if (!offerWaiting) return undefined;
    const timer = setInterval(() => setOfferNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [offerWaiting]);
  const withdrawOffer = () => {
    if (offerWithdrawing || !job.id) return;
    Alert.alert('Withdraw your price?', 'The request goes back to other providers nearby, and you won\'t see it again.', [
      { text: 'Keep waiting', style: 'cancel' },
      { text: 'Withdraw', style: 'destructive', onPress: async () => {
        setOfferWithdrawing(true);
        try {
          await fetchJson(`${API_URL}/orders/${job.id}/price-withdraw`, { method: 'PATCH' });
          onOfferWithdrawn?.(job);
        } catch (e) {
          Alert.alert('Not withdrawn', [400, 403, 404, 409].includes(e?.status) && e?.message ? e.message : 'Check your connection and try again.');
        } finally {
          setOfferWithdrawing(false);
        }
      } },
    ]);
  };
  const [diagnosisNotes, setDiagnosisNotes] = useState(workflow.diagnosisNotes || '');
  const [arrivedChecklist, setArrivedChecklist] = useState(workflow.arrivedChecklist || {
    photos: false,
    complaint: false,
    notes: false,
  });
  const [arrivedChecklistData, setArrivedChecklistData] = useState(workflow.arrivedChecklistData || {
    photos: '',
    complaint: '',
    notes: '',
  });
  const [requiredPhotos, setRequiredPhotos] = useState(workflow.requiredPhotos || {
    front: null,
    vin: null,
    odometer: null,
    problem: null,
  });
  const [activeChecklistItem, setActiveChecklistItem] = useState(null);
  const [photoToken, setPhotoToken] = useState(null);
  // Arrival photos and notes live on the server (POST /orders/:id/arrival-photos,
  // PATCH /orders/:id/arrival-notes): what was saved comes back after a restart.
  useEffect(() => {
    if (!job?.id) return undefined;
    let cancelled = false;
    SecureStore.getItemAsync('providerToken').then(token => { if (!cancelled) setPhotoToken(token); }).catch(() => {});
    fetchJson(`${API_URL}/orders/${job.id}/photos?kind=arrival`)
      .then((list) => {
        if (cancelled || !Array.isArray(list) || !list.length) return;
        setRequiredPhotos(current => {
          const next = { ...current };
          list.forEach(photo => { if (photo.slot && !next[photo.slot]?.uri) next[photo.slot] = { uri: photo.url, saved: true }; });
          return next;
        });
      })
      .catch(() => {});
    const notes = job.arrival?.notes;
    if (notes) {
      setArrivedChecklistData(current => (current.notes ? current : { ...current, notes }));
      setArrivedChecklist(current => ({ ...current, notes: true }));
    }
    return () => { cancelled = true; };
  }, [job?.id]);
  const [checklistDraft, setChecklistDraft] = useState('');
  const [notesSaving, setNotesSaving] = useState(false);
  const [navigationChoiceOpen, setNavigationChoiceOpen] = useState(false);
  const currentStepIndex = getJobProgressIndex(job.status);
  const isCompleted = job.status === 'completed' || workflow.stage === 'completed';
  const address = stripCountryFromAddress(job.pickup?.address) || 'Location pending';
  const isTowing = isTowingService(job);
  const dropoffAddress = getDropoffAddress(job);
  const customerMapCoord = (job.pickup?.latitude != null && job.pickup?.longitude != null)
    ? { latitude: Number(job.pickup.latitude), longitude: Number(job.pickup.longitude) }
    : null;
  // Where the provider is: this phone's own position while heading out (below),
  // else the last one the server has, else the app's minute-by-minute ping.
  const [myCoord, setMyCoord] = useState(null);
  const providerMapCoord = myCoord
    || ((job.tracking?.providerLatitude != null && job.tracking?.providerLongitude != null)
      ? { latitude: Number(job.tracking.providerLatitude), longitude: Number(job.tracking.providerLongitude) }
      : providerLiveCoord);
  // Road miles and drive time as on the request card (utils roadMilesBetween,
  // backend pricing.tripEstimate): the straight line × 1.25, at 40 mph.
  // The real drive by road with traffic (server, Google Routes) while heading
  // to the customer; the estimate until it answers or when it can't.
  const headingOut = ['accepted', 'en_route'].includes(job.status);
  // While heading out, the provider's dot moves on the map as they do (every 20 m).
  // Only shown here; what goes to the customer is sent on the way (below).
  useEffect(() => {
    if (!headingOut || isCompleted) return undefined;
    let cancelled = false;
    let subscription = null;
    // heading: degrees from north while moving (-1 / null when the phone can't tell).
    const set = (coords) => { if (!cancelled) setMyCoord({ latitude: coords.latitude, longitude: coords.longitude, heading: Number.isFinite(coords.heading) && coords.heading >= 0 ? coords.heading : null }); };
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted' || cancelled) return;
        const first = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        set(first.coords);
        if (cancelled) return;
        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval: 20 },
          (position) => set(position.coords),
        );
        if (cancelled) subscription.remove();
      } catch (error) {
        console.log('Job map position error:', error.message);
      }
    })();
    return () => { cancelled = true; subscription?.remove(); };
  }, [headingOut, isCompleted]);

  // Arrived: checked against where the provider really is. More than 300 m from
  // the customer's pin asks first (a tap too early, or not there yet); it doesn't
  // block, as the pin can be off (the car on the shoulder, behind the building).
  // The position goes with the step, so the server records how far they were.
  const ARRIVED_NEAR_M = 300;
  const markArrived = async () => {
    const goArrived = (here) => {
      setRouteOpen(false);
      setArrivedOpen(true);
      onWorkflowChange?.({ stage: 'arrived', ...(here ? { providerLocation: { latitude: here.latitude, longitude: here.longitude } } : {}) });
    };
    // Already arrived before (back on this screen to look): just go on.
    if (reachedRank >= jobStatusRank('arrived')) { goArrived(null); return; }
    let here = myCoord;
    try {
      const fresh = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise(resolve => setTimeout(() => resolve(null), 4000)),
      ]);
      if (fresh?.coords) here = { latitude: fresh.coords.latitude, longitude: fresh.coords.longitude };
    } catch {}
    const meters = here && customerMapCoord ? metersBetween(here, customerMapCoord) : null;
    // No position (no GPS, no permission) or close enough: arrived.
    if (meters == null || meters <= ARRIVED_NEAR_M) { goArrived(here); return; }
    const away = meters >= 1609 ? `${(meters / 1609.344).toFixed(1)} mi` : `${Math.round(meters / 10) * 10} m`;
    Alert.alert(
      'Not at the customer yet?',
      `You're ${away} from the customer's location. Mark as arrived anyway?`,
      [
        { text: 'Not yet', style: 'cancel' },
        { text: "I'm here", onPress: () => goArrived(here) },
      ],
    );
  };
  const route = useDriveRoute(job.id, providerMapCoord, { enabled: headingOut });
  const estimateMi = roadMilesBetween(providerMapCoord, customerMapCoord);
  const liveRoadMi = route && headingOut ? route.miles : estimateMi;
  const liveEta = route && headingOut ? `${route.minutes} min` : (estimateMi != null ? `~${driveMinutesFor(estimateMi)} min` : null);
  const mapPoints = [customerMapCoord, providerMapCoord].filter(Boolean);
  const jobMapRegion = mapPoints.length ? (() => {
    const lats = mapPoints.map(p => p.latitude);
    const lngs = mapPoints.map(p => p.longitude);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max(0.02, (maxLat - minLat) * 1.8),
      longitudeDelta: Math.max(0.02, (maxLng - minLng) * 1.8),
    };
  })() : null;
  const vin = getVehicleVin(job);
  const hasVin = hasKnownVin(job);
  const vehicleDisplayParts = getVehicleDisplayParts(job);
  // Color and plate, shown on the way to help find the vehicle ("White · ABC123").
  const vehicleLookFor = [job.vehicle?.color, job.vehicle?.plate].map(v => String(v || '').trim()).filter(Boolean).join(' · ');
  const phone = job.customer?.phone || '';
  // Call or text the customer; without their number, say so instead of doing nothing.
  const contactCustomer = (scheme) => {
    if (phone) Linking.openURL(`${scheme}:${phone}`);
    else Alert.alert('Phone unavailable', "The customer's phone number isn't available.");
  };
  const customerNote = job.customerNote || 'No note provided';
  const acceptedLabel = getAcceptedAtLabel(job);
  const arrivedAtLabel = getArrivedAtLabel(job);
  const jobDuration = (() => {
    const start = job.acceptedAt ? new Date(job.acceptedAt).getTime() : null;
    const end = job.completedAt && job.completedAt !== 'Completed just now' ? new Date(job.completedAt).getTime() : Date.now();
    if (!start || isNaN(start)) return null;
    const mins = Math.round((end - start) / 60000);
    if (mins < 60) return `${mins} min`;
    const h = Math.floor(mins / 60), m = mins % 60;
    return m > 0 ? `${h}h ${m}min` : `${h}h`;
  })();
  const customerFirstName = (job.customer?.name || 'customer').split(' ')[0] || 'customer';
  const intakeRows = getProviderIntakeItems(job)
    .filter(item => item.value !== undefined && item.value !== null && String(item.value).trim())
    .map((item, index) => ({
      key: `intake-${item.key || index}`,
      icon: 'help-circle-outline',
      color: '#0053AD',
      label: item.label,
      value: String(item.value),
    }));
  // What the customer reported (as in Job Details before setting off), on the Arrived
  // and Diagnosis screens: folded to the problem and a summary; tap for their answers,
  // note and photos. Open or folded is the same on both.
  const renderCustomerReported = () => (
      <View style={styles.arrivedReportedCard}>
        <TouchableOpacity
          style={styles.arrivedReportedHeader}
          onPress={() => setReportedOpen(value => !value)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityState={{ expanded: reportedOpen }}
        >
          <View style={styles.arrivedReportedHeaderText}>
            <Text style={styles.arrivedReportedLabel}>Customer reported</Text>
            <Text style={styles.arrivedReportedTitle}>{job.service?.issueName || job.service?.type || 'Service'}</Text>
            {!reportedOpen && (
              <Text style={styles.arrivedReportedSummary} numberOfLines={1}>
                {[
                  intakeRows.length && `${intakeRows.length} answer${intakeRows.length === 1 ? '' : 's'}`,
                  !!job.customerNote && 'note',
                  notePhotoCount && `${notePhotoCount} photo${notePhotoCount === 1 ? '' : 's'}`,
                ].filter(Boolean).join(' · ') || 'No details'}
              </Text>
            )}
          </View>
          <Ionicons name={reportedOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#5E646D" />
        </TouchableOpacity>
        {reportedOpen && intakeRows.map((row, index) => (
          <View key={row.key} style={[styles.arrivedReportedRow, index === 0 && styles.arrivedReportedRowFirst]}>
            <Text style={styles.arrivedReportedRowLabel} numberOfLines={2}>{row.label}</Text>
            <Text style={styles.arrivedReportedRowValue} numberOfLines={2}>{row.value}</Text>
          </View>
        ))}
        {reportedOpen && !!job.customerNote && (
          <Text style={styles.arrivedReportedNote}>“{job.customerNote}”</Text>
        )}
        {/* Mounted while folded too, so the count is known. */}
        <View style={!reportedOpen && styles.foldHidden}>
          <OrderPhotos orderId={job.id} bare onCount={setNotePhotoCount} />
        </View>
      </View>
  );
  // What the provider keeps, as on the new request card (RequestDetailScreen):
  // the customer's total less the platform commission.
  const jobTotal = Number(job.payment?.total || 0);
  const estimatedEarnings = Math.max(0, jobTotal - Math.round(jobTotal * (provider?.commissionRate ?? 0.15) * 100) / 100);
  const locationDetailRows = [
    { key: 'pickup', icon: 'location-outline', color: '#7C3AED', label: isTowing ? 'Pickup Location' : 'Service Location', value: address },
    ...(isTowing ? [{ key: 'dropoff', icon: 'flag-outline', color: '#EF4444', label: 'Drop-off Location', value: dropoffAddress }] : []),
    ...(!isCompleted ? [
      { key: 'distance', icon: 'trail-sign-outline', color: '#42D463', label: 'Distance', value: liveRoadMi != null ? `${liveRoadMi.toFixed(1)} mi away` : (job.distance || '—') },
      { key: 'earnings', icon: 'cash-outline', color: '#EAB308', label: 'Est. Earnings', value: estimatedEarnings > 0 ? formatCurrency(estimatedEarnings) : '—' },
    ] : []),
  ];
  const openNavigationApp = async (provider) => {
    const destination = encodeURIComponent(address);
    const urls = {
      google: {
        app: `comgooglemaps://?daddr=${destination}&directionsmode=driving`,
        web: `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`,
      },
      apple: {
        app: `maps://?daddr=${destination}&dirflg=d`,
        web: `http://maps.apple.com/?daddr=${destination}&dirflg=d`,
      },
      waze: {
        app: `waze://?q=${destination}&navigate=yes`,
        web: `https://waze.com/ul?q=${destination}&navigate=yes`,
      },
    };
    const target = urls[provider] || urls.google;
    setNavigationChoiceOpen(false);
    const canOpenApp = await Linking.canOpenURL(target.app);
    Linking.openURL(canOpenApp ? target.app : target.web);
  };

  // The customer hasn't accepted this provider's price yet: wait (App.js checks
  // every 5 s and opens or closes the job), or take the price back. No order
  // number (it's not theirs yet) and no address (given once the customer accepts).
  if (offerWaiting) {
    const offered = job.payment?.providerPrice || {};
    const offeredText = offered.work != null
      ? formatCurrency(offered.work)
      : (offered.workMin != null ? `${formatCurrency(offered.workMin)}–${formatCurrency(offered.workMax).slice(1)}` : null);
    const offerAt = new Date(job.tracking?.priceOfferAt || job.acceptedAt || 0).getTime();
    const hasLimit = !job.tracking?.priceOfferNoTimeout && Number.isFinite(offerAt) && offerAt > 0;
    const secondsLeft = hasLimit ? Math.max(0, Math.ceil((offerAt + 2 * 60_000 - offerNow) / 1000)) : null;
    const offerCity = getCityState(getRequestLocation(job));
    const offerDistance = getRequestDistanceLabel(job);
    const offerPlace = [offerCity, offerDistance].filter(Boolean).join(' · ');
    const clock = secondsLeft != null ? `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}` : null;
    return (
      <View style={styles.requestDetailShell}>
        <View style={styles.requestDetailHeader}>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={styles.requestHeaderIconBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color="#001941" />
          </TouchableOpacity>
          <View style={styles.jobPopupHeaderTextWrap}>
            <Text style={styles.jobPopupHeaderTitle} numberOfLines={1}>{serviceMeta.title}</Text>
          </View>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={[styles.requestHeaderIconBtn, styles.requestHeaderCloseBtn]} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color="#001941" />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.offerWaitContent} showsVerticalScrollIndicator={false}>
          {/* A clock in two soft rings. */}
          <View style={styles.offerWaitHalo}>
            <View style={styles.offerWaitHaloInner}>
              <AppIcon name="time-outline" size={44} color="#001941" />
            </View>
          </View>
          <Text style={styles.offerWaitTitle}>Awaiting Customer Confirmation</Text>
          <Text style={styles.offerWaitText}>Your offer has been sent. We'll notify you when the customer makes a decision.</Text>

          <View style={styles.offerWaitCard}>
            {/* The problem as on every job card (Jobs): its icon in a round plate, the name, the vehicle. */}
            <View style={styles.offerWaitMainRow}>
              <View style={styles.offerWaitAvatar}>
                <ProblemIcon order={job} fallback={serviceMeta.icon} size={22} color="#0053AD" />
              </View>
              <View style={styles.offerWaitBody}>
                <Text style={styles.offerWaitService} numberOfLines={1}>{serviceMeta.title}</Text>
                {!!vehicleDisplayParts.main && (
                  <View style={styles.offerWaitMetaRow}>
                    <AppIcon name="car-outline" size={12} color="#5E646D" />
                    <Text style={styles.offerWaitMeta} numberOfLines={1}>{vehicleDisplayParts.main}</Text>
                  </View>
                )}
                {/* Where, without the street: the address comes once the customer accepts. */}
                {!!offerPlace && (
                  <View style={styles.offerWaitMetaRow}>
                    <AppIcon name="location-outline" size={12} color="#5E646D" />
                    <Text style={styles.offerWaitMeta} numberOfLines={1}>{offerPlace}</Text>
                  </View>
                )}
              </View>
            </View>
            {!!offeredText && (
              <View style={[styles.offerWaitRow, styles.offerWaitRowFirst]}>
                <Text style={styles.offerWaitLabel}>Your offer</Text>
                <Text style={styles.offerWaitPrice}>{offeredText}</Text>
              </View>
            )}
            <View style={[styles.offerWaitRow, !offeredText && styles.offerWaitRowFirst]}>
              <Text style={styles.offerWaitLabel}>Status</Text>
              {/* How long the customer has left (2 minutes from the offer); then it goes to others. */}
              <View style={[styles.offerWaitPill, secondsLeft === 0 && styles.offerWaitPillOver]}>
                <AppIcon name="time-outline" size={15} color={secondsLeft === 0 ? '#DC2626' : '#B45309'} />
                <Text style={[styles.offerWaitPillText, secondsLeft === 0 && styles.offerWaitPillTextOver]} numberOfLines={1}>
                  {secondsLeft == null ? 'Pending confirmation' : secondsLeft > 0 ? `Pending · ${clock} left` : 'Time ran out'}
                </Text>
              </View>
            </View>
          </View>

          <TouchableOpacity style={styles.offerBackBtn} onPress={onGoToRequests || onBack} activeOpacity={0.88} accessibilityRole="button">
            <Text style={styles.offerBackText}>Back to Requests</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.offerWithdrawBtn, offerWithdrawing && { opacity: 0.6 }]} onPress={withdrawOffer} disabled={offerWithdrawing} activeOpacity={0.85} accessibilityRole="button">
            <Text style={styles.offerWithdrawText}>{offerWithdrawing ? 'Withdrawing…' : 'Withdraw Offer'}</Text>
          </TouchableOpacity>
          <Text style={styles.offerWaitFoot}>You'll be notified when the customer responds.</Text>
        </ScrollView>
      </View>
    );
  }

  if (estimateOpen) {
    const workingIndex = Math.max(0, JOB_STEPS.findIndex(step => step.key === 'inspection'));
    const estimate = getDemoEstimate(diagnosisAnswers, batteryVoltage, estimateItems, estimateRemovedItems, job, { includeServiceCallFee: true });
    const estimateCatalog = getEstimateCatalog(estimatePickerMode, job);
    const filteredEstimateCatalog = estimateCatalog.filter(item => {
      const query = estimateSearch.trim().toLowerCase();
      if (!query) return true;
      return `${item.label} ${item.category || ''}`.toLowerCase().includes(query);
    });
    // scope: which card it was opened from (Required Service or Recommended Services).
    const openEstimatePicker = (mode = 'labor', scope = 'required') => {
      pulseTabChange();
      setEstimatePickerMode(mode);
      setEstimateSearch('');
      setEstimateItemScope(scope);
      setLastCustomAdded(null);
      setCustomEstimateName('');
      setCustomEstimateHours('');
      setCustomEstimateAmount('');
      setEstimatePickerOpen(true);
    };
    const addEstimateItem = (item) => {
      pulseTabChange();
      const nextItems = [...estimateItems, { ...item, scope: estimateItemScope, id: `${item.type}-${estimateItemScope}-${item.label}-${Date.now()}` }];
      setEstimateItems(nextItems);
      onWorkflowChange?.({ stage: 'estimate', estimateItems: nextItems, estimateRemovedItems });
      setCustomEstimateName('');
      setCustomEstimateHours('');
      setCustomEstimateAmount('');
    };
    const findAddedCatalogItem = (item) => estimateItems.find(
      added => added.type === item.type && added.label === item.label && added.scope === estimateItemScope
    );
    const customAmount = Number.parseFloat(String(customEstimateAmount || '').replace(',', '.'));
    const customHours = Number.parseFloat(String(customEstimateHours || '').replace(',', '.'));
    const customPriceCheck = getEstimatePriceCheck(estimatePickerMode, customEstimateName, customAmount);
    const canAddCustomEstimate = customEstimateName.trim()
      && Number.isFinite(customAmount)
      && customAmount > 0
      && (estimatePickerMode === 'parts' || (Number.isFinite(customHours) && customHours > 0));
    const addCustomEstimateItem = () => {
      if (!canAddCustomEstimate) return;
      addEstimateItem({
        type: estimatePickerMode === 'parts' ? 'parts' : 'labor',
        label: customEstimateName.trim(),
        hours: estimatePickerMode === 'labor' ? `${customHours.toFixed(1)} hr` : undefined,
        amount: Math.round(customAmount * 100) / 100,
        category: 'Custom',
        priceWarning: customPriceCheck.warning,
      });
      setLastCustomAdded(customEstimateName.trim());
    };
    // Everything of this kind in this card: what "Done · 2 added" counts.
    const addedHereCount = estimateItems.filter(added =>
      added.scope === estimateItemScope && added.type === (estimatePickerMode === 'parts' ? 'parts' : 'labor')).length;
    const removeEstimateItem = (item) => {
      pulseTabChange();
      const nextItems = estimateItems.filter(current => current.id !== item.id);
      const nextRemovedItems = item.source === 'custom'
        ? estimateRemovedItems
        : [...new Set([...estimateRemovedItems, item.id])];
      setEstimateItems(nextItems);
      setEstimateRemovedItems(nextRemovedItems);
      onWorkflowChange?.({ stage: 'estimate', estimateItems: nextItems, estimateRemovedItems: nextRemovedItems });
    };
    // The waiting screen only once the server has the estimate; otherwise the
    // provider stays here, the job back on this step, and sends it again.
    const sendEstimateToCustomer = async () => {
      if (estimateSending) return;
      let refusal = null;
      pulseTabChange();
      setEstimateSending(true);
      const sent = await onWorkflowChange?.({
        stage: 'approval',
        estimateItems,
        estimateRemovedItems,
        estimate: {
          labor: estimate.laborSubtotal,
          parts: estimate.partsSubtotal,
          laborItems: estimate.labor,
          partsItems: estimate.parts,
          optionalLabor: estimate.optionalLabor,
          optionalParts: estimate.optionalParts,
          fees: estimate.fees,
          laborSubtotal: estimate.laborSubtotal,
          partsSubtotal: estimate.partsSubtotal,
          subtotal: estimate.subtotal,
          tax: estimate.tax,
          total: estimate.total,
          optionalSubtotal: estimate.optionalSubtotal,
          optionalTax: estimate.optionalTax,
          totalIfApproved: estimate.totalIfApproved,
        },
      }, { quiet: true, onError: (message) => { refusal = message; } });
      setEstimateSending(false);
      if (sent === false) {
        onWorkflowChange?.({ stage: 'estimate' });
        Alert.alert('Estimate not sent', refusal || 'Check your connection and try again.');
        return;
      }
      setEstimateOpen(false);
      setApprovalOpen(true);
    };
    return (
      <View style={styles.requestDetailShell}>
        <View style={styles.requestDetailHeader}>
          <TouchableOpacity onPress={goBack} activeOpacity={0.8} style={styles.requestHeaderIconBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color="#001941" />
          </TouchableOpacity>
          {/* On site: the arrival time, as on the Arrived and Diagnosis screens. */}
          <View style={styles.jobPopupHeaderTextWrap}>
            <Text style={styles.jobPopupHeaderTitle}>Job #{job.number}</Text>
            {arrivedAtLabel ? (
              <View style={styles.jobPopupArrivedRow}>
                <Text style={styles.jobPopupArrivedTextLarge}>{arrivedAtLabel}</Text>
              </View>
            ) : (
              <Text style={styles.jobPopupAcceptedText}>{acceptedLabel}</Text>
            )}
          </View>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={[styles.requestHeaderIconBtn, styles.requestHeaderCloseBtn]} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color="#001941" />
          </TouchableOpacity>
        </View>

        <ScrollView style={[styles.container, styles.requestDetailScroll]} contentContainerStyle={styles.estimateContent} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
          <View style={styles.jobProgressCard}>
            <JobStepper steps={JOB_STEPS} currentIndex={workingIndex} />
          </View>

          <Text style={styles.arrivedPageTitle}>Build Estimate</Text>
          <Text style={styles.arrivedPageSubtitle}>Review requested service and add recommendations.</Text>

          {/* Required: the work and parts the job needs. The price the customer
              accepted is locked. Fees are shown in the Estimate Summary. */}
          <View style={styles.reqCard}>
            <View style={styles.reqCardHeader}>
              <Ionicons name="construct-outline" size={20} color="#001941" />
              <Text style={styles.reqCardTitle}>Required Service</Text>
              {job.payment?.providerPrice?.work != null && <Text style={styles.reqCardChip}>From original request</Text>}
            </View>
            {(() => {
              const rows = [
                ...estimate.labor.map(item => ({ ...item, kind: 'labor', sub: item.hours ? `Labor · ${item.hours}` : 'Labor' })),
                ...estimate.parts.map(item => ({ ...item, kind: 'part', sub: 'Part' })),
              ];
              return rows.map((item, index) => (
                <EstimateItemRow
                  key={`${item.id || item.label}-${index}`}
                  label={item.label}
                  sub={item.sub}
                  amount={item.amount}
                  priceWarning={item.priceWarning}
                  first={index === 0}
                  onRemove={item.locked ? undefined : () => removeEstimateItem(item)}
                />
              ));
            })()}
            <View style={styles.reqAddRow}>
              <TouchableOpacity style={styles.recAddBtn} activeOpacity={0.84} onPress={() => openEstimatePicker('labor')}>
                <Ionicons name="add-circle-outline" size={15} color="#0053AD" />
                <Text style={styles.recAddText}>Add Labor</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.recAddBtn} activeOpacity={0.84} onPress={() => openEstimatePicker('parts')}>
                <Ionicons name="add-circle-outline" size={15} color="#0053AD" />
                <Text style={styles.recAddText}>Add Parts</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Recommended: extra work the customer may approve or skip. */}
          <View style={styles.reqCard}>
            <View style={styles.reqCardHeader}>
              <Ionicons name="sparkles-outline" size={20} color="#001941" />
              <Text style={styles.reqCardTitle}>Recommended Services</Text>
              <Text style={styles.recCardChip}>Optional</Text>
            </View>
            <Text style={styles.recCardSubtitle}>Extra work the customer can approve or skip.</Text>
            {[
              ...estimate.optionalLabor.map(item => ({ ...item, kind: 'labor', sub: item.hours ? `Labor · ${item.hours}` : 'Labor' })),
              ...estimate.optionalParts.map(item => ({ ...item, kind: 'part', sub: 'Part' })),
            ].map((item, index) => (
              <EstimateItemRow
                key={`${item.id}-${index}`}
                label={item.label}
                sub={item.sub}
                amount={item.amount}
                priceWarning={item.priceWarning}
                first={index === 0}
                onRemove={() => removeEstimateItem(item)}
              />
            ))}
            <View style={styles.reqAddRow}>
              <TouchableOpacity style={styles.recAddBtn} activeOpacity={0.84} onPress={() => openEstimatePicker('labor', 'optional')}>
                <Ionicons name="add-circle-outline" size={15} color="#0053AD" />
                <Text style={styles.recAddText}>Add Labor</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.recAddBtn} activeOpacity={0.84} onPress={() => openEstimatePicker('parts', 'optional')}>
                <Ionicons name="add-circle-outline" size={15} color="#0053AD" />
                <Text style={styles.recAddText}>Add Parts</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* The totals: one Total, or with recommendations the required total and
              the total if the customer approves them too. No $0.00 lines. */}
          <View style={styles.reqCard}>
            <View style={styles.reqCardHeader}>
              <Ionicons name="calculator-outline" size={20} color="#001941" />
              <Text style={styles.reqCardTitle}>Estimate Summary</Text>
            </View>
            {/* Work and parts, then the fees: the service call fee (or, already in the
                price the customer accepted, "included") and the provider's surcharges. */}
            <SummaryLine label="Required service" amount={estimate.subtotal - estimate.fees.filter(fee => !fee.included).reduce((sum, fee) => sum + (Number(fee.amount) || 0), 0)} />
            {estimate.fees.map((fee, index) => (
              fee.included
                ? <SummaryLine key={`fee-${index}`} label="Service call fee" value="Included" muted />
                : <SummaryLine key={`fee-${index}`} label={fee.label === 'Service Call Fee' ? 'Service call fee' : fee.label} amount={fee.amount} />
            ))}
            <SummaryLine label={`Tax (${taxRateLabel(estimateTaxRate(estimate))})`} amount={estimate.tax} />
            {estimate.optionalSubtotal > 0 && (
              <>
                <SummaryLine label="Required total" amount={estimate.total} strong />
                <SummaryLine label="Recommended services" amount={estimate.optionalSubtotal} />
                {estimate.optionalTax > 0 && <SummaryLine label="Recommended tax" amount={estimate.optionalTax} />}
              </>
            )}
            <View style={styles.sumTotalRow}>
              <Text style={styles.sumTotalLabel}>{estimate.optionalSubtotal > 0 ? 'Total if approved' : 'Total'}</Text>
              <Text style={styles.sumTotalAmount}>{formatCurrency(estimate.optionalSubtotal > 0 ? estimate.totalIfApproved : estimate.total)}</Text>
            </View>
          </View>

          <TouchableOpacity style={styles.previewEstimateBtn} activeOpacity={0.84} onPress={() => { pulseTabChange(); setEstimatePreviewOpen(true); }}>
            <Ionicons name="eye-outline" size={18} color="#0053AD" />
            <Text style={styles.previewEstimateText}>Preview Estimate</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.startInspectionBtn, estimateSending && styles.startInspectionBtnDisabled]} activeOpacity={estimateSending ? 1 : 0.86} disabled={estimateSending} onPress={sendEstimateToCustomer}>
            <Text style={[styles.startInspectionText, estimateSending && styles.startInspectionTextDisabled]}>{estimateSending ? 'Sending…' : 'Send Estimate to Customer'}</Text>
          </TouchableOpacity>

          <View style={styles.estimateApprovalNote}>
            <Ionicons name="lock-closed-outline" size={14} color="#5E646D" />
            <Text style={styles.estimateApprovalText}>Customer approval required to start work</Text>
          </View>
        </ScrollView>

        <Modal visible={estimatePreviewOpen} transparent animationType="fade" onRequestClose={() => setEstimatePreviewOpen(false)}>
          <CustomerEstimatePreview job={job} estimate={estimate} onClose={() => setEstimatePreviewOpen(false)} />
        </Modal>

        <Modal visible={estimatePickerOpen} transparent animationType="fade" onRequestClose={() => setEstimatePickerOpen(false)}>
          {/* Above the keyboard, as the notes window on the Arrived screen. */}
          <KeyboardAvoidingView
            style={styles.checklistKeyboardAvoider}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
          >
          <View style={styles.estimatePickerOverlay}>
            <TouchableOpacity style={styles.navChoiceBackdrop} activeOpacity={1} onPress={() => setEstimatePickerOpen(false)} />
            <View style={styles.estimatePickerCard}>
              <View style={styles.navChoiceHeader}>
                <Text style={styles.navChoiceTitle}>{`Add ${estimateItemScope === 'optional' ? 'Recommended' : 'Required'} ${estimatePickerMode === 'labor' ? 'Labor' : 'Part'}`}</Text>
                <TouchableOpacity style={styles.noteCloseBtn} activeOpacity={0.8} onPress={() => setEstimatePickerOpen(false)}>
                  <Ionicons name="close" size={20} color="#001941" />
                </TouchableOpacity>
              </View>

              <View style={styles.estimateSearchBox}>
                <Ionicons name="search-outline" size={16} color="#5E646D" />
                <TextInput
                  style={styles.estimateSearchInput}
                  value={estimateSearch}
                  onChangeText={setEstimateSearch}
                  placeholder={estimatePickerMode === 'labor' ? 'Search labor' : 'Search parts'}
                  placeholderTextColor="#5E646D"
                />
              </View>

              {/* Required or Recommended: set by the card the window was opened from. */}

              <View style={styles.customEstimateBox}>
                <Text style={styles.customEstimateTitle}>{estimatePickerMode === 'labor' ? 'Custom labor' : 'Custom part'}</Text>
                <TextInput
                  style={styles.customEstimateInput}
                  value={customEstimateName}
                  onChangeText={setCustomEstimateName}
                  placeholder={estimatePickerMode === 'labor' ? 'Labor name' : 'Part name'}
                  placeholderTextColor="#5E646D"
                />
                <View style={styles.customEstimateRow}>
                  {estimatePickerMode === 'labor' && (
                    <TextInput
                      style={[styles.customEstimateInput, styles.customEstimateSmallInput]}
                      value={customEstimateHours}
                      onChangeText={setCustomEstimateHours}
                      placeholder="Hours"
                      placeholderTextColor="#5E646D"
                      keyboardType="decimal-pad"
                    />
                  )}
                  <TextInput
                    style={[styles.customEstimateInput, styles.customEstimateSmallInput]}
                    value={customEstimateAmount}
                    onChangeText={setCustomEstimateAmount}
                    placeholder={estimatePickerMode === 'labor' ? 'Labor price' : 'Part price'}
                    placeholderTextColor="#5E646D"
                    keyboardType="decimal-pad"
                  />
                </View>
                {!!customPriceCheck.warning && (
                  <View style={styles.priceWarningBox}>
                    <Ionicons name="alert-circle-outline" size={15} color="#0053AD" />
                    <Text style={styles.priceWarningText}>Above typical range {formatCurrency(customPriceCheck.min)}-{formatCurrency(customPriceCheck.max)}</Text>
                  </View>
                )}
                <TouchableOpacity style={[styles.customEstimateAddBtn, !canAddCustomEstimate && styles.startInspectionBtnDisabled]} activeOpacity={canAddCustomEstimate ? 0.84 : 1} disabled={!canAddCustomEstimate} onPress={addCustomEstimateItem}>
                  <Text style={[styles.customEstimateAddText, !canAddCustomEstimate && styles.startInspectionTextDisabled]}>{estimateItemScope === 'optional' ? 'Add Recommended' : 'Add Required'}</Text>
                </TouchableOpacity>
                {!!lastCustomAdded && (
                  <View style={styles.customAddedRow}>
                    <Ionicons name="checkmark-circle" size={15} color="#16A34A" />
                    <Text style={styles.customAddedText} numberOfLines={1}>Added: {lastCustomAdded}</Text>
                  </View>
                )}
              </View>

              {/* Shorter while typing, so the search and the custom item stay in view. */}
              <ScrollView style={[styles.estimatePickerList, keyboardShown && styles.estimatePickerListTyping]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                {filteredEstimateCatalog.map(item => {
                  const addedItem = findAddedCatalogItem(item);
                  return (
                    // A checkbox list: tap to add (checked, "Added"), tap again to take it out.
                    <TouchableOpacity
                      key={`${item.type}-${item.label}`}
                      style={[styles.estimatePickerRow, addedItem && styles.estimatePickerRowChecked]}
                      activeOpacity={0.84}
                      onPress={() => (addedItem ? removeEstimateItem(addedItem) : addEstimateItem(item))}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: !!addedItem }}
                    >
                      <View style={[styles.estimatePickerCheck, addedItem && styles.estimatePickerCheckOn]}>
                        {addedItem && <Ionicons name="checkmark" size={15} color="#FFFFFF" />}
                      </View>
                      <View style={styles.estimatePickerRowInfo}>
                        <Text style={styles.estimatePickerRowTitle}>{item.label}</Text>
                        <Text style={styles.estimatePickerRowMeta}>
                          {item.type === 'labor' ? `${item.hours || '1.0 hr'} labor` : item.category || 'Part'}
                          {addedItem && <Text style={styles.estimatePickerAdded}>  ·  Added</Text>}
                        </Text>
                      </View>
                      <Text style={styles.estimatePickerPrice}>{formatCurrency(item.amount)}</Text>
                    </TouchableOpacity>
                  );
                })}
                {!filteredEstimateCatalog.length && (
                  <View style={styles.estimatePickerEmpty}>
                    <Text style={styles.requestEmptyText}>No items found</Text>
                  </View>
                )}
              </ScrollView>

              <TouchableOpacity style={styles.estimatePickerDone} activeOpacity={0.86} onPress={() => setEstimatePickerOpen(false)}>
                <Text style={styles.estimatePickerDoneText}>{addedHereCount ? `Done · ${addedHereCount} added` : 'Done'}</Text>
              </TouchableOpacity>
            </View>
          </View>
          </KeyboardAvoidingView>
        </Modal>
      </View>
    );
  }

  if (estimateDeclinedOpen) {
    // As the server has it now (polled every 8 s), else what the job brought.
    const context = declinedOrder?.orderContext || job.orderContext || {};
    const declineReason = context.declineReason || workflow.declineReason || 'No reason provided';
    // Declined by the server: no answer in time (services/estimateWindow.js).
    const noAnswer = (context.estimateDeclinedBy || workflow.declinedBy) === 'system';
    const isShop = providerTypeCached === 'shop';
    const feeLabel = isShop ? 'Diagnostic fee' : 'Service call fee';
    const feeAmount = isShop
      ? formatMoney(job.payment?.dispatchFee || job.payment?.totalHeld || 75)
      : formatMoney(job.payment?.dispatchFee || job.payment?.totalHeld || job.payment?.priceMin || 45);
    const windowOpen = reopenSecondsLeft == null || reopenSecondsLeft > 0;
    // After no answer the estimate goes out again once (server: estimateWindow.resendRefusal).
    const resendUsed = noAnswer && (Number(context.noAnswerResends) || 0) >= 1;
    const canSendAgain = windowOpen && !resendUsed;
    const customerAsked = noAnswer && !!context.estimateRequestedAt;
    const timeLeft = reopenSecondsLeft != null
      ? `${Math.floor(reopenSecondsLeft / 60)}:${String(reopenSecondsLeft % 60).padStart(2, '0')}`
      : null;
    // "Resend Estimate": the one the server has, as it is, with a new time to answer.
    const resendEstimate = async () => {
      const sentEstimate = context.estimate || job.orderContext?.estimate;
      if (estimateResending || !sentEstimate) return;
      pulseTabChange();
      setEstimateResending(true);
      let refusal = null;
      const sent = await onWorkflowChange?.(
        { stage: 'approval', estimateItems, estimateRemovedItems, estimate: sentEstimate },
        { quiet: true, onError: (message) => { refusal = message; } }
      );
      setEstimateResending(false);
      if (sent === false) {
        onWorkflowChange?.({ stage: 'estimate_declined' });
        Alert.alert('Estimate not sent', refusal || 'Check your connection and try again.');
        return;
      }
      setEstimateDueAt(null);
      setEstimateExtendedAt(null);
      fetchJson(`${API_URL}/orders/${job.id}`).then(order => setEstimateDueAt(order?.orderContext?.estimateExpiresAt || null)).catch(() => {});
      setEstimateDeclinedOpen(false);
      setApprovalOpen(true);
    };
    return (
      <View style={styles.requestDetailShell}>
        <View style={styles.requestDetailHeader}>
          <TouchableOpacity onPress={goBack} activeOpacity={0.8} style={styles.requestHeaderIconBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color="#001941" />
          </TouchableOpacity>
          <View style={styles.jobPopupHeaderTextWrap}>
            <Text style={styles.jobPopupHeaderTitle}>Job #{job.number}</Text>
            <Text style={styles.jobPopupAcceptedText}>{acceptedLabel}</Text>
          </View>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={[styles.requestHeaderIconBtn, styles.requestHeaderCloseBtn]} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color="#001941" />
          </TouchableOpacity>
        </View>
        <ScrollView style={styles.requestDetailScroll} contentContainerStyle={styles.requestDetailContent} showsVerticalScrollIndicator={false}>
          <View style={styles.declinedNoticeCard}>
            <View style={[styles.declinedNoticeIcon, noAnswer && styles.declinedNoticeIconMuted]}>
              <Ionicons name={noAnswer ? 'time' : 'close-circle'} size={32} color={noAnswer ? '#5E646D' : '#DC2626'} />
            </View>
            <Text style={styles.declinedNoticeTitle}>{noAnswer ? "Customer didn't answer" : 'Estimate Declined'}</Text>
            <Text style={styles.declinedNoticeSubtitle}>
              {noAnswer ? `${customerFirstName} didn't answer your estimate in time.` : 'The customer has declined your estimate.'}
            </Text>
          </View>

          {customerAsked && canSendAgain && (
            <View style={styles.declinedAskedCard}>
              <Ionicons name="notifications-outline" size={18} color="#0053AD" />
              <Text style={styles.declinedAskedText}>{customerFirstName} asked for the estimate again.</Text>
            </View>
          )}

          {!noAnswer && (
            <View style={styles.declinedReasonCard}>
              <Text style={styles.declinedReasonLabel}>Reason from customer</Text>
              <Text style={styles.declinedReasonValue}>{declineReason}</Text>
            </View>
          )}

          {/* The job closes by itself when this runs out (services/estimateWindow.js). */}
          {timeLeft != null && (
            <View style={styles.approvalTimerCard}>
              <Ionicons name="time-outline" size={18} color={reopenSecondsLeft > 0 ? '#B45309' : '#DC2626'} />
              <View style={styles.approvalTimerInfo}>
                <Text style={styles.approvalTimerTitle}>{reopenSecondsLeft > 0 ? `Closes in ${timeLeft}` : 'Closing the job…'}</Text>
                <Text style={styles.approvalTimerSub}>The job closes by itself and the {feeLabel.toLowerCase()} is charged.</Text>
              </View>
            </View>
          )}

          <View style={styles.declinedFeeCard}>
            <View style={styles.declinedFeeRow}>
              <Ionicons name="card-outline" size={18} color="#16A34A" />
              <Text style={styles.declinedFeeLabel}>{feeLabel}</Text>
              <Text style={styles.declinedFeeAmount}>{feeAmount}</Text>
            </View>
            <Text style={styles.declinedFeeNote}>Charged to the customer when the job closes.</Text>
          </View>

          <Text style={styles.declinedActionsTitle}>What would you like to do?</Text>

          {canSendAgain ? (
            <>
              {noAnswer && (
                <TouchableOpacity
                  style={[styles.declinedResendBtn, estimateResending && styles.approvalExtendBtnBusy]}
                  activeOpacity={0.86}
                  disabled={estimateResending}
                  onPress={resendEstimate}
                >
                  <Ionicons name="paper-plane-outline" size={20} color="#FFFFFF" />
                  <Text style={styles.declinedResendBtnText}>{estimateResending ? 'Sending…' : 'Resend Estimate'}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.declinedReviseBtn}
                activeOpacity={0.86}
                onPress={() => {
                  setEstimateDeclinedOpen(false);
                  setEstimateOpen(true);
                  onWorkflowChange?.({ stage: 'estimate', estimateItems, estimateRemovedItems });
                }}
              >
                <Ionicons name="create-outline" size={20} color="#0053AD" />
                <Text style={styles.declinedReviseBtnText}>Send Revised Estimate</Text>
              </TouchableOpacity>
              {noAnswer && <Text style={styles.declinedOnceNote}>You can send it again once.</Text>}
            </>
          ) : (
            <Text style={styles.declinedOnceNote}>{resendUsed ? "You can't resend the estimate again." : 'The time to send it again ran out.'}</Text>
          )}

          <TouchableOpacity
            style={styles.declinedCloseBtn}
            activeOpacity={0.86}
            onPress={() => {
              fetchJson(`${API_URL}/orders/${job.id}/cancel`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cancelledBy: 'provider', reason: noAnswer ? 'Customer did not answer the estimate' : 'Customer declined estimate' }),
              })
                .then(() => onBack?.())
                // Still open on the server: stay here so the provider can retry.
                .catch((e) => Alert.alert('Job not closed', [400, 403, 409].includes(e?.status) ? e.message : 'Check your connection and try again.'));
            }}
          >
            <Ionicons name="checkmark-done-outline" size={20} color="#5E646D" />
            <Text style={styles.declinedCloseBtnText}>Close Job</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  if (approvalOpen) {
    const workingIndex = Math.max(0, JOB_STEPS.findIndex(step => step.key === 'inspection'));
    const estimate = getDemoEstimate(diagnosisAnswers, batteryVoltage, estimateItems, estimateRemovedItems, job);
    // The estimate as the server saved it, once its answer is back; this phone's copy until then.
    const sentEstimate = job.orderContext?.estimate || estimate;
    const sentTotal = sentEstimate.optionalSubtotal > 0 ? sentEstimate.totalIfApproved : sentEstimate.total;
    // When it went out, as the server stamped it (each send, a revised one too):
    // "Sent just now" for the first minute, then the time ("Sent Dec 12, 2:14 PM" another day).
    const sentLabel = (() => {
      const at = new Date(job.orderContext?.estimateSentAt || job.estimateSentAt || '');
      if (Number.isNaN(at.getTime()) || Date.now() - at.getTime() < 60000) return 'Sent just now';
      const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      if (at.toDateString() === new Date().toDateString()) return `Sent ${time}`;
      return `Sent ${at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
    })();
    return (
      <View style={styles.requestDetailShell}>
        <View style={styles.requestDetailHeader}>
          <TouchableOpacity onPress={goBack} activeOpacity={0.8} style={styles.requestHeaderIconBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color="#001941" />
          </TouchableOpacity>
          <View style={styles.jobPopupHeaderTextWrap}>
            <Text style={styles.jobPopupHeaderTitle}>Job #{job.number}</Text>
            <Text style={styles.jobPopupAcceptedText}>{acceptedLabel}</Text>
          </View>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={[styles.requestHeaderIconBtn, styles.requestHeaderCloseBtn]} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color="#001941" />
          </TouchableOpacity>
        </View>

        <ScrollView style={[styles.container, styles.requestDetailScroll]} contentContainerStyle={styles.approvalContent} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
          <View style={styles.jobProgressCard}>
            <JobStepper steps={JOB_STEPS} currentIndex={workingIndex} />
          </View>

          <View style={styles.approvalHero}>
            <View style={styles.approvalClock}>
              <Ionicons name="time" size={34} color="#FFFFFF" />
            </View>
            <Text style={styles.approvalTitle}>Waiting Customer Approval</Text>
            <Text style={styles.approvalSubtitle}>We've sent the estimate to {customerFirstName}.</Text>
          </View>

          {/* The time the customer has left, and "+10 min" once (e.g. they're nearby). */}
          {estimateSecondsLeft != null && (
            <View style={styles.approvalTimerCard}>
              <Ionicons name="time-outline" size={18} color={estimateSecondsLeft > 0 ? '#B45309' : '#DC2626'} />
              <View style={styles.approvalTimerInfo}>
                <Text style={styles.approvalTimerTitle}>
                  {estimateSecondsLeft > 0
                    ? `${customerFirstName} has ${Math.floor(estimateSecondsLeft / 60)}:${String(estimateSecondsLeft % 60).padStart(2, '0')} to answer`
                    : 'Time to answer ran out'}
                </Text>
                <Text style={styles.approvalTimerSub}>
                  {estimateSecondsLeft > 0
                    ? (estimateExtendedAt ? 'Extended by 10 min. No answer by then counts as declined.' : 'No answer by then counts as declined.')
                    : 'The estimate is being declined.'}
                </Text>
              </View>
              {estimateSecondsLeft > 0 && !estimateExtendedAt && (
                <TouchableOpacity
                  style={[styles.approvalExtendBtn, estimateExtending && styles.approvalExtendBtnBusy]}
                  activeOpacity={0.84}
                  disabled={estimateExtending}
                  onPress={extendEstimateTime}
                  accessibilityRole="button"
                  accessibilityLabel="Give the customer 10 more minutes"
                >
                  <Text style={styles.approvalExtendText}>{estimateExtending ? '…' : '+10 min'}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <TouchableOpacity style={styles.approvalEstimateCard} activeOpacity={0.86} onPress={() => { pulseTabChange(); setEstimatePreviewOpen(true); }}>
            <View style={styles.approvalEstimateTop}>
              <View>
                <Text style={styles.approvalCardLabel}>Estimate Sent</Text>
                <Text style={styles.approvalAmount}>{formatCurrency(sentTotal)}</Text>
                <Text style={styles.approvalSentTime}>{sentLabel}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#5E646D" />
            </View>
            <View style={styles.approvalViewRow}>
              <Ionicons name="eye-outline" size={15} color="#5E646D" />
              <Text style={styles.approvalViewText}>View Estimate</Text>
            </View>
          </TouchableOpacity>

          <View style={styles.approvalNextCard}>
            <Text style={styles.approvalNextTitle}>What happens next?</Text>
            <View style={styles.approvalNextRow}>
              <Ionicons name="ellipse-outline" size={15} color="#EAB308" />
              <Text style={styles.approvalNextText}>{customerFirstName} will review and approve the estimate.</Text>
            </View>
            <View style={styles.approvalNextRow}>
              <Ionicons name="ellipse-outline" size={15} color="#EAB308" />
              <Text style={styles.approvalNextText}>You'll be notified as soon as we get a response.</Text>
            </View>
            <View style={styles.approvalNextRow}>
              <Ionicons name="ellipse-outline" size={15} color="#EAB308" />
              <Text style={styles.approvalNextText}>After the customer approves the estimate, you can start the work.</Text>
            </View>
          </View>

          <View style={styles.approvalActions}>
            <TouchableOpacity style={styles.approvalEditBtn} activeOpacity={0.86} onPress={() => { pulseTabChange(); setApprovalOpen(false); setEstimateOpen(true); onWorkflowChange?.({ stage: 'estimate' }); }}>
              <Text style={styles.approvalEditText}>Edit Estimate</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.approvalCallBtn} activeOpacity={0.86} onPress={() => phone && Linking.openURL(`tel:${phone}`)}>
              <Text style={styles.approvalCallText}>Call Customer</Text>
            </TouchableOpacity>
          </View>

        </ScrollView>

        <Modal visible={estimatePreviewOpen} transparent animationType="fade" onRequestClose={() => setEstimatePreviewOpen(false)}>
          <CustomerEstimatePreview job={job} estimate={estimate} onClose={() => setEstimatePreviewOpen(false)} />
        </Modal>
      </View>
    );
  }

  if (workOpen) {
    const workingIndex = Math.max(0, JOB_STEPS.findIndex(step => step.key === 'inspection'));
    const estimate = getDemoEstimate(diagnosisAnswers, batteryVoltage, estimateItems, estimateRemovedItems, job);
    // job.approveOptional/approvedTotal are restored from orderContext in normalizeOrderToJob
    // and are reliable regardless of whether this screen's approvalOpen polling ever ran.
    // workflow.* is ephemeral local state — only trust it if the job-level value is missing.
    const approveOptional = job.approveOptional ?? workflow.approveOptional ?? false;
    const originalTotal = job.approvedTotal ?? workflow.approvedTotal ?? (approveOptional ? estimate.totalIfApproved : estimate.total);
    // Prefer the persisted, actually-sent estimate for the "Full Estimate" preview over the
    // locally recomputed one, which resets whenever diagnosisAnswers/estimateItems aren't restored.
    const persistedEstimate = job.orderContext?.estimate || null;
    const previewEstimate = persistedEstimate ? {
      ...persistedEstimate,
      labor: persistedEstimate.laborItems || [],
      parts: persistedEstimate.partsItems || [],
      fees: persistedEstimate.fees || [],
      optionalLabor: persistedEstimate.optionalLabor || [],
      optionalParts: persistedEstimate.optionalParts || [],
    } : estimate;
    const approvedAdditionalTotal = sumAmounts(additionalApprovals.filter(item => item.status === 'approved'));
    const renderChangeRequest = (item) => {
      const isApproved = item.status === 'approved';
      const isDeclined = item.status === 'declined';
      const isPending = item.status === 'pending';
      return (
        <View key={item.id} style={[styles.crCard, isApproved && styles.crCardApproved, isDeclined && styles.crCardDeclined]}>
          <View style={styles.crHeader}>
            <Text style={styles.crTitle}>Additional Work Required</Text>
            <Text style={[styles.crAmount, isApproved && styles.crAmountApproved, isDeclined && styles.crAmountDeclined]}>
              {formatCurrency(item.amount)}
            </Text>
          </View>
          <View style={styles.crFieldGroup}>
            <Text style={styles.crFieldLabel}>Work or part needed</Text>
            <Text style={styles.crSubtitle} numberOfLines={1}>{item.title}</Text>
          </View>
          {item.description ? (
            <View style={styles.crFieldGroup}>
              <Text style={styles.crFieldLabel}>Why is it required?</Text>
              <Text style={styles.crDesc}>{item.description}</Text>
            </View>
          ) : null}
          {item.evidence ? (
            <View style={styles.crFieldGroup}>
              <Text style={styles.crFieldLabel}>Evidence</Text>
              <View style={styles.crEvidenceRow}>
                <Ionicons name="camera-outline" size={13} color="#5E646D" />
                <Text style={styles.crEvidenceText}>{item.evidence}</Text>
              </View>
            </View>
          ) : null}
          <View style={[styles.crStatusRow, isApproved && styles.crStatusApproved, isDeclined && styles.crStatusDeclined, isPending && styles.crStatusPending]}>
            <Ionicons
              name={isApproved ? 'checkmark-circle' : isDeclined ? 'close-circle' : 'time-outline'}
              size={14}
              color={isApproved ? '#16A34A' : isDeclined ? '#DC2626' : '#5E646D'}
            />
            <Text style={[styles.crStatusText, isApproved && styles.crStatusTextApproved, isDeclined && styles.crStatusTextDeclined]}>
              {isApproved ? 'Approved by customer' : isDeclined ? 'Declined by customer' : 'Waiting for customer...'}
            </Text>
          </View>
        </View>
      );
    };
    const pendingAdditionalTotal = sumAmounts(additionalApprovals.filter(item => item.status === 'pending'));
    const saveAdditionalApprovals = (nextItems) => {
      setAdditionalApprovals(nextItems);
      onWorkflowChange?.({ stage: 'working', additionalApprovals: nextItems, estimateItems, estimateRemovedItems, workPhotos, workSummary, workCustomerNote });
    };
    const openRequiredChangeRequest = () => {
      pulseTabChange();
      setChangeRequestName('');
      setChangeRequestReason('');
      setChangeRequestAmount('');
      setChangeRequestPhoto(null);
      setChangeRequestType('labor');
      setChangeRequestQty('1');
      setChangeRequestOpen(true);
    };
    const changeRequestParsedAmount = Number.parseFloat(String(changeRequestAmount || '').replace(',', '.'));
    const canSubmitChangeRequest = changeRequestName.trim()
      && changeRequestReason.trim()
      && Number.isFinite(changeRequestParsedAmount)
      && changeRequestParsedAmount > 0
      && !!changeRequestPhoto?.id;
    const submitRequiredChangeRequest = () => {
      if (!canSubmitChangeRequest) return;
      pulseTabChange();
      const nextItem = {
        id: `required-change-${Date.now()}`,
        kind: 'required',
        status: 'pending',
        title: changeRequestName.trim(),
        description: changeRequestReason.trim(),
        evidencePhotoId: changeRequestPhoto?.id,
        amount: Math.round(changeRequestParsedAmount * 100) / 100,
        type: changeRequestType,
        ...(changeRequestType === 'part' ? { qty: Math.min(99, Math.max(1, parseInt(changeRequestQty, 10) || 1)) } : {}),
      };
      const previousApprovals = additionalApprovals;
      saveAdditionalApprovals([...additionalApprovals, nextItem]);
      fetchJson(`${API_URL}/orders/${job.id}/change-request`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', changeRequest: nextItem }),
      }).catch((e) => {
        // The customer never received it, so it must not look sent.
        saveAdditionalApprovals(previousApprovals);
        Alert.alert('Extra work not sent', [400, 403, 409].includes(e?.status) ? e.message : 'Check your connection and send it again.');
      });
      setChangeRequestOpen(false);
    };
    const updateAdditionalApproval = (id, status) => {
      pulseTabChange();
      saveAdditionalApprovals(additionalApprovals.map(item => item.id === id ? { ...item, status } : item));
    };
    const updateWorkCustomerNote = (value) => {
      setWorkCustomerNote(value);
      onWorkflowChange?.({ stage: 'working', workCustomerNote: value, workSummary, workPhotos, additionalApprovals });
    };
    const openCompleteReview = () => {
      pulseTabChange();
      setWorkOpen(false);
      setCompleteOpen(true);
      onWorkflowChange?.({ stage: 'complete_review', workPhotos, workSummary, workCustomerNote, additionalApprovals, estimateItems, estimateRemovedItems });
    };
    return (
      <View style={styles.requestDetailShell}>
        <View style={styles.requestDetailHeader}>
          <TouchableOpacity onPress={goBack} activeOpacity={0.8} style={styles.requestHeaderIconBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color="#001941" />
          </TouchableOpacity>
          <View style={styles.jobPopupHeaderTextWrap}>
            <Text style={styles.jobPopupHeaderTitle}>Job #{job.number}</Text>
            <Text style={styles.jobPopupAcceptedText}>
              {(() => {
                const approvedAt = job.estimateApprovedAt ?? workflow.estimateApprovedAt;
                return approvedAt && !isNaN(new Date(approvedAt).getTime())
                  ? 'Approved ' + new Date(approvedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + new Date(approvedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
                  : 'Estimate approved';
              })()}
            </Text>
          </View>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={[styles.requestHeaderIconBtn, styles.requestHeaderCloseBtn]} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color="#001941" />
          </TouchableOpacity>
        </View>

        <ScrollView style={[styles.container, styles.requestDetailScroll]} contentContainerStyle={styles.workContent} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
          <View style={styles.jobProgressCard}>
            <JobStepper steps={JOB_STEPS} currentIndex={workingIndex} />
          </View>

          <TouchableOpacity style={styles.approvedEstimateCard} activeOpacity={0.84} onPress={() => setEstimatePreviewOpen(true)}>
            <View style={styles.approvedEstimateLeft}>
              <View style={styles.approvedEstimateIconWrap}>
                <Ionicons name="checkmark-circle" size={20} color="#16A34A" />
              </View>
              <View>
                <Text style={styles.approvedEstimateTitle}>Estimate Approved</Text>
                <Text style={styles.approvedEstimateAmount}>{formatCurrency(originalTotal)}</Text>
              </View>
            </View>
            <View style={styles.approvedEstimateRight}>
              <View style={[styles.approvedEstimateBadge, !approveOptional && styles.approvedEstimateBadgePartial]}>
                <Text style={[styles.approvedEstimateBadgeText, !approveOptional && styles.approvedEstimateBadgeTextPartial]}>
                  {approveOptional ? 'Full Estimate' : 'Required Only'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#5E646D" />
            </View>
          </TouchableOpacity>

          {/* Extra work the customer approved is part of the job: right under the estimate. */}
          {additionalApprovals.some(item => item.status === 'approved') && (
            <View style={styles.approvedChangesWrap}>
              {additionalApprovals.filter(item => item.status === 'approved').map(renderChangeRequest)}
            </View>
          )}

          <View style={styles.additionalApprovalCard}>
            <Text style={styles.changeRequestsSectionTitle}>Required change requests</Text>
            <Text style={styles.additionalApprovalSubtitle}>Use this only if the approved repair cannot be completed without an extra required item. Non-urgent recommendations should be saved for a future service.</Text>
            <View style={styles.additionalActionRow}>
              <TouchableOpacity style={styles.additionalRequiredBtn} activeOpacity={0.86} onPress={openRequiredChangeRequest}>
                <Ionicons name="alert-circle-outline" size={17} color="#FFFFFF" />
                <Text style={styles.additionalRequiredText}>Request required change</Text>
              </TouchableOpacity>
            </View>
            {additionalApprovals.length === 0 && (
              <View style={styles.additionalEmptyBox}>
                <Ionicons name="document-text-outline" size={20} color="#5E646D" />
                <Text style={styles.additionalEmptyText}>No additional approvals yet.</Text>
              </View>
            )}
            {/* Waiting for the customer, or declined; approved ones are up with the estimate. */}
            {additionalApprovals.filter(item => item.status !== 'approved').map(renderChangeRequest)}
          </View>

          <View style={styles.repairProgressCard}>
            <View style={styles.repairProgressHeader}>
              <View>
                <Text style={styles.repairProgressTitle}>Repair in Progress</Text>
                <Text style={styles.repairProgressMeta}>Timer</Text>
                <Text style={styles.repairTimer}>{formatWorkTimer(workTimer)}</Text>
              </View>
              <View style={styles.repairLivePill}>
                <View style={styles.repairLiveDot} />
                <Text style={styles.repairLiveText}>In progress</Text>
              </View>
            </View>
          </View>

          <View style={styles.workContactCard}>
            <View style={styles.customerPopupAvatar}>
              <Text style={styles.customerPopupInitials}>{job.customer?.initials || 'CU'}</Text>
            </View>
            <View style={styles.workContactInfo}>
              <Text style={styles.workContactName} numberOfLines={1}>{job.customer?.name || 'Customer'}</Text>
              {!!job.customer?.phoneVerified && <Text style={styles.workContactMeta}>Verified phone</Text>}
            </View>
            <View style={styles.workContactActions}>
              <TouchableOpacity style={styles.workContactBtn} activeOpacity={0.84} onPress={() => phone && Linking.openURL(`tel:${phone}`)}>
                <Ionicons name="call-outline" size={18} color="#001941" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.workContactBtn} activeOpacity={0.84} onPress={() => phone && Linking.openURL(`sms:${phone}`)}>
                <Ionicons name="chatbubble-outline" size={18} color="#001941" />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.repairNoteCard}>
            <Text style={styles.repairFieldLabel}>Customer Note (Optional)</Text>
            <TextInput
              style={styles.repairCustomerNoteInput}
              value={workCustomerNote}
              onChangeText={updateWorkCustomerNote}
              multiline
              placeholder="Add a short note for the customer"
              placeholderTextColor="#5E646D"
            />
          </View>

          <TouchableOpacity style={styles.completeWorkBtn} activeOpacity={0.86} onPress={openCompleteReview}>
            <Ionicons name="checkmark-done-outline" size={18} color="#FFFFFF" />
            <Text style={styles.completeWorkText}>Complete Work</Text>
          </TouchableOpacity>

        </ScrollView>

        <Modal visible={estimatePreviewOpen} transparent animationType="fade" onRequestClose={() => setEstimatePreviewOpen(false)}>
          <CustomerEstimatePreview
            job={job}
            estimate={approveOptional ? previewEstimate : { ...previewEstimate, optionalLabor: [], optionalParts: [], optionalSubtotal: 0, optionalTax: 0, totalIfApproved: previewEstimate.total }}
            onClose={() => setEstimatePreviewOpen(false)}
          />
        </Modal>

        <Modal visible={changeRequestOpen} transparent animationType="fade" onRequestClose={() => setChangeRequestOpen(false)}>
          <KeyboardAvoidingView style={styles.checklistKeyboardAvoider} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.changeRequestOverlay}>
              <TouchableOpacity style={styles.navChoiceBackdrop} activeOpacity={1} onPress={() => setChangeRequestOpen(false)} />
              <View style={styles.changeRequestCard}>
                <View style={styles.navChoiceHeader}>
                  <View style={styles.changeRequestHeaderText}>
                    <Text style={styles.navChoiceTitle}>Required Change Request</Text>
                    <Text style={styles.changeRequestSubtitle}>Only use this if the approved repair cannot be completed without it.</Text>
                  </View>
                  <TouchableOpacity style={styles.noteCloseBtn} activeOpacity={0.8} onPress={() => setChangeRequestOpen(false)}>
                    <Ionicons name="close" size={20} color="#001941" />
                  </TouchableOpacity>
                </View>

                {/* Labor or a part: one line each (work and a part together are two requests). */}
                <View style={localStyles.typeRow}>
                  {[['labor', 'Labor'], ['part', 'Part']].map(([value, label]) => (
                    <TouchableOpacity
                      key={value}
                      style={[localStyles.typeBtn, changeRequestType === value && localStyles.typeBtnOn]}
                      onPress={() => setChangeRequestType(value)}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityState={{ selected: changeRequestType === value }}
                    >
                      <Text style={[localStyles.typeText, changeRequestType === value && localStyles.typeTextOn]}>{label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.changeRequestLabel}>{changeRequestType === 'part' ? 'Part needed' : 'Work needed'}</Text>
                <TextInput
                  style={styles.changeRequestInput}
                  value={changeRequestName}
                  onChangeText={setChangeRequestName}
                  placeholder={changeRequestType === 'part' ? 'Example: Battery terminal' : 'Example: Battery cable replacement'}
                  placeholderTextColor="#5E646D"
                />

                <Text style={styles.changeRequestLabel}>Why is it required?</Text>
                <TextInput
                  style={styles.changeRequestTextArea}
                  value={changeRequestReason}
                  onChangeText={setChangeRequestReason}
                  multiline
                  placeholder="Explain why the approved repair cannot be completed without this change."
                  placeholderTextColor="#5E646D"
                />

                {changeRequestType === 'part' && (
                  <>
                    <Text style={styles.changeRequestLabel}>Quantity</Text>
                    <TextInput
                      style={styles.changeRequestInput}
                      value={changeRequestQty}
                      onChangeText={(value) => setChangeRequestQty(value.replace(/[^0-9]/g, '').slice(0, 2))}
                      placeholder="1"
                      placeholderTextColor="#5E646D"
                      keyboardType="number-pad"
                    />
                  </>
                )}

                <Text style={styles.changeRequestLabel}>{changeRequestType === 'part' ? 'Price (all of them)' : 'Price'}</Text>
                <TextInput
                  style={styles.changeRequestInput}
                  value={changeRequestAmount}
                  onChangeText={setChangeRequestAmount}
                  placeholder="64.00"
                  placeholderTextColor="#5E646D"
                  keyboardType="decimal-pad"
                />

                <Text style={styles.changeRequestLabel}>Evidence</Text>
                {/* A real photo (camera), saved on the server; the customer sees it with the request. */}
                <TouchableOpacity style={styles.changeRequestEvidenceBox} activeOpacity={0.84} onPress={takeEvidencePhoto} disabled={!!changeRequestPhoto?.saving}>
                  {changeRequestPhoto?.uri
                    ? <Image source={{ uri: changeRequestPhoto.uri }} style={localStyles.evidenceThumb} />
                    : <Ionicons name="camera-outline" size={20} color="#0053AD" />}
                  <View style={styles.changeRequestEvidenceTextWrap}>
                    <Text style={styles.changeRequestEvidenceTitle}>
                      {changeRequestPhoto?.saving ? 'Saving photo…' : changeRequestPhoto?.id ? 'Photo attached' : changeRequestPhoto?.failed ? 'Photo not saved' : 'Add required photo'}
                    </Text>
                    <Text style={styles.changeRequestEvidenceHint}>
                      {changeRequestPhoto?.id || changeRequestPhoto?.failed ? 'Tap to take it again.' : "Show the customer why it's needed."}
                    </Text>
                  </View>
                  {changeRequestPhoto?.saving && <ActivityIndicator size="small" color="#0053AD" />}
                </TouchableOpacity>

                <TouchableOpacity style={[styles.startInspectionBtn, !canSubmitChangeRequest && styles.startInspectionBtnDisabled]} activeOpacity={canSubmitChangeRequest ? 0.86 : 1} disabled={!canSubmitChangeRequest} onPress={submitRequiredChangeRequest}>
                  <Text style={[styles.startInspectionText, !canSubmitChangeRequest && styles.startInspectionTextDisabled]}>Send to Customer</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </View>
    );
  }

  if (completeOpen) {
    const completeIndex = Math.max(0, JOB_STEPS.findIndex(step => step.key === 'completed'));
    const estimate = getDemoEstimate(diagnosisAnswers, batteryVoltage, estimateItems, estimateRemovedItems, job, { includeServiceCallFee: true });
    const pendingRequiredChanges = additionalApprovals.filter(item => item.status === 'pending');
    // A photo still uploading wouldn't be in the report yet.
    const photosSaving = workPhotos.some(photo => photo.saving);
    const photoTileSize = photoGridWidth ? { width: Math.floor((photoGridWidth - 24) / 4) } : null;
    const canSubmitCompletion = pendingRequiredChanges.length === 0 && !photosSaving;
    const {
      invoiceEstimate, invoiceNumber, paymentMethod, invoiceTax, invoiceSubtotal, finalTotal, approvedRequiredChanges, approveOptional: invoiceApproveOptional,
    } = getInvoiceData(job, workflow, additionalApprovals, estimate);

    const submitCompletion = async () => {
      if (!canSubmitCompletion) return;
      pulseTabChange();
      const startedAt = job?.startedAt ? new Date(job.startedAt) : null;
      const durationMins = startedAt ? Math.round((Date.now() - startedAt.getTime()) / 60000) : null;
      const workDuration = durationMins
        ? (durationMins < 60 ? `${durationMins} min` : `${Math.floor(durationMins / 60)}h ${durationMins % 60}m`)
        : null;
      onWorkflowChange?.({
        stage: 'completed',
        workPhotos,
        workSummary,
        workCustomerNote,
        additionalApprovals,
        completedAt: 'Completed just now',
        invoiceNumber,
        workDuration,
        warranty: await loadWarrantyPolicy(),
      });
      onBack?.();
    };

    return (
      <View style={styles.requestDetailShell}>
        <View style={styles.requestDetailHeader}>
          <TouchableOpacity onPress={goBack} activeOpacity={0.8} style={styles.requestHeaderIconBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color="#001941" />
          </TouchableOpacity>
          <View style={styles.jobPopupHeaderTextWrap}>
            <Text style={styles.jobPopupHeaderTitle}>Job #{job.number}</Text>
            <Text style={styles.jobPopupAcceptedText}>Final review</Text>
          </View>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={[styles.requestHeaderIconBtn, styles.requestHeaderCloseBtn]} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color="#001941" />
          </TouchableOpacity>
        </View>

        <ScrollView style={[styles.container, styles.requestDetailScroll]} contentContainerStyle={styles.finContent} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
          <View style={styles.jobProgressCard}>
            <JobStepper steps={JOB_STEPS} currentIndex={completeIndex} />
          </View>

          {/* What the customer reads in their order: the summary and a note. */}
          <View style={styles.finCard}>
            <Text style={styles.finLabel}>Work summary</Text>
            <TextInput
              style={styles.finInput}
              value={workSummary}
              onChangeText={updateWorkSummary}
              multiline
              placeholder="What did you do? The customer sees this in their order."
              placeholderTextColor="#5E646D"
            />
            <Text style={[styles.finLabel, styles.finLabelGap]}>Note for the customer</Text>
            <TextInput
              style={styles.finInput}
              value={workCustomerNote}
              onChangeText={(value) => {
                setWorkCustomerNote(value);
                onWorkflowChange?.({ stage: 'complete_review', workCustomerNote: value, workSummary, workPhotos, additionalApprovals });
              }}
              multiline
              placeholder="Optional: advice, next service, thanks"
              placeholderTextColor="#5E646D"
            />
          </View>

          <View style={styles.finCard}>
            <Text style={styles.finLabel}>Photos of the work</Text>
            <View style={styles.finPhotoGrid} onLayout={(event) => setPhotoGridWidth(event.nativeEvent.layout.width)}>
              {workPhotos.map(photo => (
                <View key={photo.key} style={[styles.finPhotoTile, photoTileSize]}>
                  <Image source={{ uri: photo.uri }} style={styles.finPhotoImage} />
                  {(photo.saving || photo.failed) && (
                    <View style={[styles.finPhotoBadge, photo.failed && styles.finPhotoBadgeFailed]}>
                      <Text style={styles.finPhotoBadgeText}>{photo.failed ? 'Not saved' : 'Saving…'}</Text>
                    </View>
                  )}
                  {!photo.saving && (
                    <TouchableOpacity style={styles.finPhotoRemove} onPress={() => removeWorkPhoto(photo)} hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }} accessibilityRole="button" accessibilityLabel="Remove photo">
                      <Ionicons name="close" size={14} color="#FFFFFF" />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
              {/* Up to 6 work photos per order (backend MAX_WORK_PHOTOS). */}
              {workPhotos.length < 6 && (
                <TouchableOpacity style={[styles.finPhotoTile, photoTileSize, styles.finPhotoAdd]} activeOpacity={0.84} onPress={addWorkPhoto} accessibilityRole="button" accessibilityLabel="Add photo">
                  <Ionicons name="camera-outline" size={20} color="#5E646D" />
                  <Text style={styles.finPhotoAddText}>Add</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* The invoice the customer gets — tap to review it line by line. */}
          <TouchableOpacity style={[styles.finCard, styles.finInvoiceRow]} activeOpacity={0.84} onPress={() => setCompleteInvoicePreviewOpen(true)} accessibilityRole="button" accessibilityLabel={`Review invoice, ${formatCurrency(finalTotal)}`}>
            <View style={styles.finInvoiceIcon}>
              <Ionicons name="document-text-outline" size={20} color="#001941" />
            </View>
            <View style={styles.finInvoiceInfo}>
              <Text style={styles.finInvoiceTitle}>Invoice · {invoiceNumber}</Text>
              <Text style={styles.finInvoiceAmount}>{formatCurrency(finalTotal)}</Text>
            </View>
            <Text style={styles.finInvoiceReview}>Review</Text>
            <Ionicons name="chevron-forward" size={16} color="#5E646D" />
          </TouchableOpacity>

          {pendingRequiredChanges.length > 0 && (
            <View style={styles.completeBlockedCard}>
              <Ionicons name="alert-circle-outline" size={18} color="#0053AD" />
              <Text style={styles.completeBlockedText}>Waiting for the customer to answer extra work. You can complete the job after that.</Text>
            </View>
          )}

          <TouchableOpacity style={[styles.finSubmitBtn, !canSubmitCompletion && styles.startInspectionBtnDisabled]} activeOpacity={canSubmitCompletion ? 0.86 : 1} disabled={!canSubmitCompletion} onPress={submitCompletion}>
            <Text style={[styles.finSubmitText, !canSubmitCompletion && styles.startInspectionTextDisabled]}>
              {photosSaving ? 'Saving photos…' : `Complete & Collect Payment · ${formatCurrency(finalTotal)}`}
            </Text>
          </TouchableOpacity>
        </ScrollView>

        {/* Full invoice preview — exactly what the customer will see, read-only */}
        <InvoicePreviewModal
          visible={completeInvoicePreviewOpen}
          onClose={() => setCompleteInvoicePreviewOpen(false)}
          job={job}
          vin={vin}
          invoiceEstimate={invoiceEstimate}
          invoiceNumber={invoiceNumber}
          invoiceSubtotal={invoiceSubtotal}
          invoiceTax={invoiceTax}
          finalTotal={finalTotal}
          paymentMethod={paymentMethod}
          approvedRequiredChanges={approvedRequiredChanges}
          approveOptional={invoiceApproveOptional}
        />
      </View>
    );
  }

  if (diagnosisOpen) {
    const workingIndex = Math.max(0, JOB_STEPS.findIndex(step => step.key === 'inspection'));
    const diagnosisSchema = getDiagnosisSchema(job);
    const recommendedServices = getRecommendedServicesFromDiagnosis(diagnosisAnswers, batteryVoltage, job);
    // Every check answered before the estimate; the reading (volts, PSI, gallons) is optional.
    const diagnosisLeft = diagnosisSchema.checks.filter(check => !diagnosisAnswers[check.key]).length;
    const canContinueEstimate = diagnosisLeft === 0;
    const setDiagnosisAnswer = (key, value) => {
      pulseTabChange();
      const nextAnswers = { ...diagnosisAnswers, [key]: value };
      setDiagnosisAnswers(nextAnswers);
      onWorkflowChange?.({ stage: 'diagnosis', diagnosisAnswers: nextAnswers });
    };
    const updateBatteryVoltage = (value) => {
      setBatteryVoltage(value);
      onWorkflowChange?.({ stage: 'diagnosis', batteryVoltage: value });
    };
    const updateDiagnosisNotes = (value) => {
      setDiagnosisNotes(value);
      onWorkflowChange?.({ stage: 'diagnosis', diagnosisNotes: value });
    };
    return (
      <View style={styles.requestDetailShell}>
        <View style={styles.requestDetailHeader}>
          <TouchableOpacity onPress={goBack} activeOpacity={0.8} style={styles.requestHeaderIconBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color="#001941" />
          </TouchableOpacity>
          {/* On site: the arrival time, as on the Arrived screen. */}
          <View style={styles.jobPopupHeaderTextWrap}>
            <Text style={styles.jobPopupHeaderTitle}>Job #{job.number}</Text>
            {arrivedAtLabel ? (
              <View style={styles.jobPopupArrivedRow}>
                <Text style={styles.jobPopupArrivedTextLarge}>{arrivedAtLabel}</Text>
              </View>
            ) : (
              <Text style={styles.jobPopupAcceptedText}>{acceptedLabel}</Text>
            )}
          </View>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={[styles.requestHeaderIconBtn, styles.requestHeaderCloseBtn]} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color="#001941" />
          </TouchableOpacity>
        </View>

        {/* The screen above the keyboard (iOS; Android resizes the window itself). */}
        <KeyboardAvoidingView style={styles.keyboardFill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={diagnosisScrollRef} style={[styles.container, styles.requestDetailScroll]} contentContainerStyle={[styles.diagnosisContent, styles.diagnosisContentPanel]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
          <View style={styles.jobProgressCard}>
            <JobStepper steps={JOB_STEPS} currentIndex={workingIndex} />
          </View>

          <View style={styles.diagnosisHeader}>
            <Text style={styles.arrivedChecklistTitle}>Diagnosis</Text>
            <Text style={styles.arrivedChecklistSubtitle}>Run basic tests and record your findings.</Text>
          </View>

          {renderCustomerReported()}

          <View style={styles.diagnosisCard}>
            <Text style={styles.diagnosisGroupTitle}>{diagnosisSchema.title}</Text>

            {!!diagnosisSchema.metric && (
              // The reading: its name on the left, the field on the right.
              <View style={styles.diagnosisMetricRow}>
                <View style={styles.diagnosisMetricLeft}>
                  <Ionicons name={diagnosisSchema.metric.icon || 'speedometer-outline'} size={16} color="#0053AD" />
                  <Text style={styles.diagnosisItemTitle}>{diagnosisSchema.metric.label}</Text>
                  <Text style={styles.diagnosisMetricOptional}>optional</Text>
                </View>
                <View style={styles.diagnosisVoltageInputWrap}>
                  <TextInput
                    style={styles.diagnosisVoltageInput}
                    value={batteryVoltage}
                    onChangeText={updateBatteryVoltage}
                    placeholder="0.0"
                    placeholderTextColor="#A0A6AE"
                    keyboardType={diagnosisSchema.metric.keyboardType || 'default'}
                  />
                  {!!diagnosisSchema.metric.unit && <Text style={styles.diagnosisVoltageUnit}>{diagnosisSchema.metric.unit}</Text>}
                </View>
              </View>
            )}

            {diagnosisSchema.checks.map((check) => (
              <View key={check.key} style={styles.diagnosisBlock}>
                <View style={styles.diagnosisMetricLeft}>
                  <Ionicons name={check.icon || 'checkmark-circle-outline'} size={16} color={check.color || '#0053AD'} />
                  <Text style={styles.diagnosisItemTitle}>{check.label}</Text>
                </View>
                <View style={styles.diagnosisOptionRow}>
                  {check.options.map(option => (
                    <DiagnosisOption
                      key={option.value}
                      label={option.label}
                      selected={diagnosisAnswers[check.key] === option.value}
                      onPress={() => setDiagnosisAnswer(check.key, option.value)}
                    />
                  ))}
                </View>
              </View>
            ))}
          </View>

          <View style={styles.diagnosisNotesBlock} onLayout={(event) => { diagnosisNotesYRef.current = event.nativeEvent.layout.y; }}>
            <Text style={styles.diagnosisNotesLabel}>Technician Notes (optional)</Text>
            <TextInput
              // Typing: the notes go to the top of what's left above the keyboard,
              // with room to grow underneath.
              onFocus={() => setTimeout(() => diagnosisScrollRef.current?.scrollTo({ y: Math.max(0, diagnosisNotesYRef.current - 12), animated: true }), 300)}
              style={styles.diagnosisNotesInput}
              value={diagnosisNotes}
              onChangeText={updateDiagnosisNotes}
              placeholder="Add diagnosis notes"
              placeholderTextColor="#5E646D"
              multiline
              maxLength={500}
              textAlignVertical="top"
            />
            {/* Orange for the last 50 characters. */}
            <Text style={[styles.diagnosisNotesCount, diagnosisNotes.length > 450 && styles.diagnosisNotesCountNear]}>{diagnosisNotes.length}/500</Text>
          </View>

          <View style={styles.recommendedBlock}>
            <Text style={styles.recommendedTitle}>Recommended Services</Text>
            <Text style={styles.recommendedSubtitle}>Based on your findings</Text>
            {recommendedServices.map(service => (
              <RecommendedService key={service} label={service} />
            ))}
          </View>
        </ScrollView>
        </KeyboardAvoidingView>

        {/* Pinned at the bottom, as Continue to Diagnosis on the Arrived screen; hidden while typing. */}
        {!keyboardShown && <View style={[styles.routeBottomPanel, styles.arrivedBottomPanel]}>
          {!canContinueEstimate && (
            <View style={styles.arrivedPanelHintRow}>
              <Ionicons name="information-circle-outline" size={16} color="#5E646D" />
              <Text style={styles.arrivedPanelHintText}>Answer all checks to continue ({diagnosisLeft} left).</Text>
            </View>
          )}
          <TouchableOpacity style={[styles.arrivedRouteBtn, !canContinueEstimate && styles.startInspectionBtnDisabled]} activeOpacity={canContinueEstimate ? 0.86 : 1} disabled={!canContinueEstimate} onPress={() => { setDiagnosisOpen(false); setEstimateOpen(true); onWorkflowChange?.({ stage: 'estimate' }); }}>
            <Text style={[styles.startInspectionText, !canContinueEstimate && styles.startInspectionTextDisabled]}>Continue to Estimate</Text>
          </TouchableOpacity>
        </View>}
      </View>
    );
  }

  if (arrivedOpen) {
    const arrivedIndex = Math.max(0, JOB_STEPS.findIndex(step => step.key === 'arrived'));
    const serviceFlow = getServiceFlowSchema(job);
    const checklistItems = [
      { key: 'photos', title: 'Vehicle Photos', subtitle: 'Add clear photos of the vehicle', icon: 'camera-outline' },
      { key: 'notes', title: 'Arrival Notes', optional: true, subtitle: 'Add notes from arrival', icon: 'clipboard-outline' },
    ];
    const requiredPhotoItems = serviceFlow.requiredPhotos || getServiceFlowSchema({ service: { serviceType: 'mobile_mechanic' } }).requiredPhotos;
    const activeChecklistMeta = checklistItems.find(item => item.key === activeChecklistItem);
    const photosReady = requiredPhotoItems.every(item => !!requiredPhotos[item.key]?.saved);
    // Every required photo saved on the server (also after a restart).
    const canContinueDiagnosis = arrivedChecklist.photos || photosReady;
    const savedPhotoCount = requiredPhotoItems.filter(item => !!requiredPhotos[item.key]?.saved).length;
    // Each row's state: a tag (Required / Done / Optional) and a line after it.
    // Photos count as done from what the server saved, not from the Save button.
    const checklistStatus = (item) => {
      if (item.key === 'photos') {
        if (photosReady || arrivedChecklist.photos) {
          return { tag: 'Done', tone: 'done', text: photosReady ? `${savedPhotoCount} photo${savedPhotoCount === 1 ? '' : 's'} saved` : 'Photos saved' };
        }
        return { tag: 'Required', tone: 'required', text: savedPhotoCount ? `${savedPhotoCount} of ${requiredPhotoItems.length} saved` : 'No photos added' };
      }
      const note = arrivedChecklistData[item.key];
      return { tag: 'Optional', tone: 'optional', text: note && note !== 'No arrival notes added' ? note : 'Add observations' };
    };
    // A photo just taken is a local file; one restored from the server is a path.
    const photoSource = (uri) => (/^\//.test(uri)
      ? { uri: `${SERVER_URL}${uri}`, headers: photoToken ? { Authorization: `Bearer ${photoToken}` } : undefined }
      : { uri });
    const canSaveChecklistItem = activeChecklistItem === 'photos' ? photosReady : true;
    const openChecklistItem = (key) => {
      pulseTabChange();
      setActiveChecklistItem(key);
      setChecklistDraft(arrivedChecklistData[key] || '');
    };
    // Notes count as saved once the server has them: until then the window stays
    // open with the text, so a failed save is just Save again.
    const saveChecklistItem = async () => {
      if (!activeChecklistItem || !canSaveChecklistItem || notesSaving) return;
      const item = activeChecklistItem;
      const draft = checklistDraft.trim();
      if (item === 'notes') {
        setNotesSaving(true);
        try {
          await fetchJson(`${API_URL}/orders/${job.id}/arrival-notes`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ notes: draft }),
          });
        } catch (error) {
          Alert.alert('Notes not saved', 'Check your connection and try again.');
          return;
        } finally {
          setNotesSaving(false);
        }
      }
      pulseTabChange();
      const nextValue = item === 'photos' ? 'Required photos completed' : draft || 'No arrival notes added';
      const nextData = { ...arrivedChecklistData, [item]: nextValue };
      const nextChecklist = { ...arrivedChecklist, [item]: true };
      setArrivedChecklistData(nextData);
      setArrivedChecklist(nextChecklist);
      onWorkflowChange?.({ stage: 'arrived', arrivedChecklistData: nextData, arrivedChecklist: nextChecklist });
      setActiveChecklistItem(null);
      setChecklistDraft('');
    };
    const takeRequiredPhoto = async (key) => {
      try {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Camera access needed', 'Enable camera access in your device settings to add required photos.');
          return;
        }
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
        const asset = result.assets?.[0];
        if (result.canceled || !asset?.uri) return;
        pulseTabChange();
        // Shrunk like the customer's photos (~100–200 KB), then saved on the
        // server right away; the step counts it once it's saved.
        const side = (asset.width || 0) >= (asset.height || 0) ? { width: 1200 } : { height: 1200 };
        const small = await ImageManipulator.manipulateAsync(asset.uri, [{ resize: side }], {
          compress: 0.6, format: ImageManipulator.SaveFormat.JPEG, base64: true,
        });
        setRequiredPhotos(current => ({ ...current, [key]: { uri: small.uri, saving: true } }));
        try {
          await fetchJson(`${API_URL}/orders/${job.id}/arrival-photos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slot: key, image: small.base64 }),
          });
          setRequiredPhotos(current => ({ ...current, [key]: { uri: small.uri, saved: true } }));
        } catch (uploadError) {
          setRequiredPhotos(current => ({ ...current, [key]: { uri: small.uri, failed: true } }));
          Alert.alert('Photo not saved', 'Check your connection and take it again.');
        }
      } catch (error) {
        console.log('Camera error:', error.message);
      }
    };
    return (
      <View style={styles.requestDetailShell}>
        <View style={styles.requestDetailHeader}>
          <TouchableOpacity onPress={goBack} activeOpacity={0.8} style={styles.requestHeaderIconBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color="#001941" />
          </TouchableOpacity>
          {/* On site, the arrival time is what matters (green, with a pin); not when it was accepted. */}
          <View style={styles.jobPopupHeaderTextWrap}>
            <Text style={styles.jobPopupHeaderTitle}>Job #{job.number}</Text>
            {arrivedAtLabel ? (
              <View style={styles.jobPopupArrivedRow}>
                <Text style={styles.jobPopupArrivedTextLarge}>{arrivedAtLabel}</Text>
              </View>
            ) : (
              <Text style={styles.jobPopupAcceptedText}>{acceptedLabel}</Text>
            )}
          </View>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={[styles.requestHeaderIconBtn, styles.requestHeaderCloseBtn]} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color="#001941" />
          </TouchableOpacity>
        </View>

        <ScrollView style={[styles.container, styles.requestDetailScroll]} contentContainerStyle={[styles.arrivedContent, styles.arrivedContentPanel]} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
          {/* The steps on top, as on the job's other screens. */}
          <View style={styles.jobProgressCard}>
            <JobStepper steps={JOB_STEPS} currentIndex={arrivedIndex} />
          </View>

          <Text style={styles.arrivedPageTitle}>Arrival Inspection</Text>
          <Text style={styles.arrivedPageSubtitle}>Document vehicle condition before starting diagnosis.</Text>

          <View style={styles.arrivedChecklistCard}>
            <View style={styles.arrivedChecklistBox}>
              {checklistItems.map((item, index) => {
                const status = checklistStatus(item);
                return (
              <TouchableOpacity key={item.key} style={[styles.arrivedNextRow, index > 0 && styles.arrivedNextRowBorder]} activeOpacity={0.84} onPress={() => openChecklistItem(item.key)}>
                <Ionicons name={item.icon} size={26} color="#0053AD" style={styles.arrivedNextIcon} />
                <View style={styles.arrivedNextInfo}>
                  <Text style={styles.arrivedNextTitle}>{item.title}</Text>
                  <Text style={styles.arrivedNextSubtitle} numberOfLines={1}>
                    <Text style={status.tone === 'required' ? styles.arrivedNextTagRequired : status.tone === 'done' ? styles.arrivedNextTagDone : null}>{status.tag}</Text>
                    {' · '}{status.text}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#5E646D" />
              </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {renderCustomerReported()}

          {/* Who and what, in one row: the customer and vehicle were on the steps before. */}
          <View style={styles.arrivedContactRow}>
            <View style={styles.arrivedContactAvatar}>
              <Text style={styles.customerPopupInitials}>{job.customer?.initials || 'CU'}</Text>
            </View>
            <View style={styles.arrivedContactInfo}>
              <Text style={styles.arrivedContactName} numberOfLines={1}>{job.customer?.name || 'Customer'}</Text>
              <Text style={styles.routeCustomerVehicle} numberOfLines={1}>{vehicleDisplayParts.main || 'Vehicle'}</Text>
              {!!vehicleLookFor && <Text style={styles.routeCustomerVehicle} numberOfLines={1}>{vehicleLookFor}</Text>}
            </View>
            <TouchableOpacity style={styles.customerPopupActionBtn} activeOpacity={0.82} onPress={() => contactCustomer('tel')} accessibilityLabel="Call the customer">
              <Ionicons name="call-outline" size={22} color="#0053AD" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.customerPopupActionBtn} activeOpacity={0.82} onPress={() => contactCustomer('sms')} accessibilityLabel="Text the customer">
              <Ionicons name="chatbox-outline" size={22} color="#0053AD" />
            </TouchableOpacity>
          </View>

        </ScrollView>

        <View style={[styles.routeBottomPanel, styles.arrivedBottomPanel]}>
          {!canContinueDiagnosis && (
            <View style={styles.arrivedPanelHintRow}>
              <Ionicons name="information-circle-outline" size={16} color="#5E646D" />
              <Text style={styles.arrivedPanelHintText}>Add required vehicle photos to continue.</Text>
            </View>
          )}
          <TouchableOpacity style={[styles.arrivedRouteBtn, !canContinueDiagnosis && styles.startInspectionBtnDisabled]} activeOpacity={canContinueDiagnosis ? 0.86 : 1} disabled={!canContinueDiagnosis} onPress={() => { setArrivedOpen(false); setDiagnosisOpen(true); onWorkflowChange?.({ stage: 'diagnosis' }); }}>
            <Text style={[styles.startInspectionText, !canContinueDiagnosis && styles.startInspectionTextDisabled]}>Continue to Diagnosis</Text>
          </TouchableOpacity>
        </View>

        <Modal visible={!!activeChecklistItem} transparent animationType="fade" onRequestClose={() => setActiveChecklistItem(null)}>
          <KeyboardAvoidingView
            style={styles.checklistKeyboardAvoider}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
          >
            <View style={styles.checklistModalOverlay}>
              <TouchableOpacity style={styles.noteModalBackdrop} activeOpacity={1} onPress={() => setActiveChecklistItem(null)} />
              <View style={styles.checklistModalCard}>
                <View style={styles.noteModalHeader}>
                  <Text style={styles.noteModalTitle}>{activeChecklistMeta?.title || 'Checklist'}</Text>
                  <TouchableOpacity style={styles.noteCloseBtn} activeOpacity={0.8} onPress={() => setActiveChecklistItem(null)}>
                    <Ionicons name="close" size={20} color="#001941" />
                  </TouchableOpacity>
                </View>
                <Text style={styles.checklistModalSubtitle}>{activeChecklistMeta?.subtitle}</Text>
                {activeChecklistItem === 'photos' ? (
                  <View style={styles.requiredPhotosList}>
                    {requiredPhotoItems.map(item => {
                      const photo = requiredPhotos[item.key];
                      const checked = !!photo?.saved;
                      return (
                        <View key={item.key} style={styles.requiredPhotoRow}>
                          <View style={styles.requiredPhotoInfo}>
                            <View style={[styles.requiredPhotoCheck, checked && styles.requiredPhotoCheckDone]}>
                              {checked ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}
                            </View>
                            <View style={styles.requiredPhotoTextWrap}>
                              <Text style={styles.requiredPhotoLabel}>{item.label}</Text>
                              {!!item.hint && <Text style={styles.requiredPhotoHint}>{item.hint}</Text>}
                              {checked && <Text style={styles.requiredPhotoStateDone}>Photo saved</Text>}
                              {photo?.saving && <Text style={styles.requiredPhotoHint}>Saving…</Text>}
                              {photo?.failed && <Text style={styles.requiredPhotoStateFailed}>Not saved — take it again</Text>}
                            </View>
                          </View>
                          <View style={styles.requiredPhotoActions}>
                            {!!photo?.uri && (
                              <TouchableOpacity activeOpacity={0.85} onPress={() => takeRequiredPhoto(item.key)} accessibilityRole="imagebutton" accessibilityLabel={`Retake ${item.label}`}>
                                <Image source={photoSource(photo.uri)} style={styles.requiredPhotoThumb} />
                              </TouchableOpacity>
                            )}
                            <TouchableOpacity style={[styles.addPhotoIconBtn, checked && styles.addPhotoBtnDone]} activeOpacity={0.84} onPress={() => takeRequiredPhoto(item.key)}>
                              <Ionicons name="camera-outline" size={16} color={checked ? '#16A34A' : '#0053AD'} />
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <TextInput
                    style={styles.checklistTextInput}
                    value={checklistDraft}
                    onChangeText={setChecklistDraft}
                    placeholder="Add optional arrival notes"
                    placeholderTextColor="#5E646D"
                    multiline
                    textAlignVertical="top"
                  />
                )}
                <TouchableOpacity style={[styles.checklistSaveBtn, (!canSaveChecklistItem || notesSaving) && styles.startInspectionBtnDisabled]} activeOpacity={canSaveChecklistItem && !notesSaving ? 0.86 : 1} disabled={!canSaveChecklistItem || notesSaving} onPress={saveChecklistItem}>
                  <Text style={[styles.checklistSaveText, (!canSaveChecklistItem || notesSaving) && styles.startInspectionTextDisabled]}>{notesSaving ? 'Saving…' : 'Save'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </View>
    );
  }

  if (routeOpen) {
    return (
      <View style={styles.requestDetailShell}>
        <View style={styles.requestDetailHeader}>
          <TouchableOpacity onPress={goBack} activeOpacity={0.8} style={styles.requestHeaderIconBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color="#001941" />
          </TouchableOpacity>
          <View style={styles.jobPopupHeaderTextWrap}>
            <Text style={styles.jobPopupHeaderTitle}>Job #{job.number}</Text>
            <Text style={styles.jobPopupAcceptedText}>{acceptedLabel}</Text>
          </View>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={[styles.requestHeaderIconBtn, styles.requestHeaderCloseBtn]} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color="#001941" />
          </TouchableOpacity>
        </View>

        <ScrollView style={[styles.container, styles.requestDetailScroll]} contentContainerStyle={styles.jobRouteContent} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
          <View style={styles.jobRouteMap}>
            {/* The same map as before setting off (components/JobRouteMap). */}
            {jobMapRegion ? (
              <JobRouteMap providerCoord={providerMapCoord} providerHeading={myCoord?.heading ?? null} customerCoord={customerMapCoord} />
            ) : (
              <View style={[styles.mapView, styles.mapPlaceholder]}>
                <Ionicons name="map-outline" size={32} color="#C4C9D1" />
                <Text style={styles.mapPlaceholderText}>Map unavailable</Text>
              </View>
            )}
            <View style={styles.mapBubble}><Text style={styles.mapBubbleTime}>{liveEta || job.eta || '—'}</Text><Text style={styles.mapBubbleText}>to customer</Text></View>
          </View>

          <View style={styles.jobCustomerCard}>
            <View style={styles.customerPopupAvatar}>
              <Text style={styles.customerPopupInitials}>{job.customer?.initials || 'CU'}</Text>
            </View>
            <View style={styles.customerPopupInfo}>
              <View style={styles.customerNameRatingRow}>
                <Text style={styles.customerPopupName} numberOfLines={1}>{job.customer?.name || 'Customer'}</Text>
              </View>
              {/* What to look for on arrival: the vehicle, its color and plate. */}
              <Text style={styles.routeCustomerVehicle} numberOfLines={1}>{vehicleDisplayParts.main || 'Vehicle'}</Text>
              {!!vehicleLookFor && <Text style={styles.routeCustomerVehicle} numberOfLines={1}>{vehicleLookFor}</Text>}
            </View>
            <View style={styles.customerPopupActions}>
              <TouchableOpacity style={styles.customerPopupActionBtn} activeOpacity={0.82} onPress={() => phone && Linking.openURL(`tel:${phone}`)}>
                <Ionicons name="call-outline" size={22} color="#0053AD" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.customerPopupActionBtn} activeOpacity={0.82} onPress={() => phone && Linking.openURL(`sms:${phone}`)}>
                <Ionicons name="chatbox-outline" size={22} color="#0053AD" />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.routeAddressCard}>
            <View style={styles.routeAddressIcon}>
              <Ionicons name="location-outline" size={22} color="#0053AD" />
            </View>
            <View style={styles.routeAddressInfo}>
              <Text style={styles.routeAddressLabel}>Customer Location</Text>
              <Text style={styles.routeAddressText} numberOfLines={2}>{address}</Text>
            </View>
            <View style={styles.routeNavigateBox}>
              <TouchableOpacity style={styles.navigateBtn} activeOpacity={0.84} onPress={() => setNavigationChoiceOpen(true)}>
                <Text style={styles.navigateBtnText}>Navigate</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>

        <View style={styles.routeBottomPanel}>
          <TouchableOpacity style={styles.arrivedRouteBtn} activeOpacity={0.86} onPress={markArrived}>
            <Text style={styles.arrivedRouteText}>{reachedRank >= jobStatusRank('arrived') ? 'Continue' : 'Arrived'}</Text>
          </TouchableOpacity>
        </View>

        <Modal visible={navigationChoiceOpen} transparent animationType="fade" onRequestClose={() => setNavigationChoiceOpen(false)}>
          <View style={styles.navChoiceOverlay}>
            <TouchableOpacity style={styles.navChoiceBackdrop} activeOpacity={1} onPress={() => setNavigationChoiceOpen(false)} />
            <View style={styles.navChoiceCard}>
              <View style={styles.navChoiceHeader}>
                <Text style={styles.navChoiceTitle}>Choose navigation</Text>
                <TouchableOpacity style={styles.noteCloseBtn} activeOpacity={0.8} onPress={() => setNavigationChoiceOpen(false)}>
                  <Ionicons name="close" size={20} color="#001941" />
                </TouchableOpacity>
              </View>
              {[
                { id: 'google', label: 'Google Maps', icon: 'map-outline' },
                { id: 'apple', label: 'Apple Maps', icon: 'navigate-outline' },
                { id: 'waze', label: 'Waze', icon: 'navigate-circle-outline' },
              ].map(option => (
                <TouchableOpacity key={option.id} style={styles.navChoiceRow} activeOpacity={0.84} onPress={() => openNavigationApp(option.id)}>
                  <Ionicons name={option.icon} size={20} color="#0053AD" />
                  <Text style={styles.navChoiceText}>{option.label}</Text>
                  <Ionicons name="chevron-forward" size={18} color="#5E646D" />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  const cancelJob = () => {
    Alert.alert(
      'Cancel this job?',
      "The customer is told right away and has to request help again. You won't be paid for it, and cancelling often lowers how many requests you get.",
      [
        { text: 'Keep Job', style: 'cancel' },
        { text: 'Cancel Order', style: 'destructive', onPress: () => onCancel?.(job) },
      ]
    );
  };
  const {
    invoiceEstimate: completedInvoiceEstimate, invoiceNumber: completedInvoiceNumber,
    invoiceTax: completedInvoiceTax, invoiceSubtotal: completedInvoiceSubtotal, finalTotal: completedFinalTotal,
    approvedRequiredChanges: completedApprovedRequiredChanges, approveOptional: completedApproveOptional,
  } = getInvoiceData(job, workflow, additionalApprovals);

  // A cancelled job (the service call fee charged) opens the same Order Details,
  // with who ended it in place of "Completed" and no warranty: no work was done.
  const isClosedJob = job.status === 'cancelled';
  if (isCompleted || isClosedJob) {
    const startedDate = job.startedAt && !isNaN(new Date(job.startedAt).getTime()) ? new Date(job.startedAt) : null;
    const completedDate = job.completedAt && job.completedAt !== 'Completed just now' && !isNaN(new Date(job.completedAt).getTime())
      ? new Date(job.completedAt) : null;
    const timeLabel = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const dateLabel = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const warranty = isClosedJob ? null : job.orderContext?.serviceDetails?.warranty;
    const closedDate = isClosedJob && job.cancelledAt && !isNaN(new Date(job.cancelledAt).getTime()) ? new Date(job.cancelledAt) : null;

    return (
      <View style={styles.detailScreen}>
        {/* Nav bar */}
        <View style={styles.detailNavBar}>
          <TouchableOpacity style={styles.detailBackBtn} onPress={onBack} activeOpacity={0.8}>
            <Ionicons name="chevron-back" size={22} color="#001941" />
          </TouchableOpacity>
          {/* The order's number under the title. */}
          <View style={styles.detailNavCenter}>
            <Text style={styles.detailNavTitle}>Order Details</Text>
            {!!job.number && <Text style={styles.detailNavSub}>#{job.number}</Text>}
          </View>
          <TouchableOpacity style={styles.detailBackBtn} onPress={() => setJobActionsOpen(true)}>
            <Ionicons name="ellipsis-horizontal" size={20} color="#001941" />
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.detailContent} refreshControl={refreshControl}>

          {/* The job and Completed beside it, then when and its number (as the customer's order). */}
          <Text style={[styles.detailTitle, styles.detailTitleAlone]} numberOfLines={2}>{job.service?.issueName || job.service?.type || 'Service'}</Text>
          <View style={styles.detailStatusRow}>
            {isClosedJob ? (
              <View style={[styles.detailStatusPill, styles.closedStatusPill]}>
                <Ionicons name="lock-closed" size={13} color="#5E646D" />
                <Text style={[styles.detailStatusPillText, styles.closedStatusPillText]}>{closedJobLabel(job)}</Text>
              </View>
            ) : (
              <View style={styles.detailStatusPill}>
                <Ionicons name="checkmark-circle" size={14} color="#16A34A" />
                <Text style={styles.detailStatusPillText}>Completed</Text>
              </View>
            )}
            {!!(closedDate || completedDate) && <Text style={styles.detailStatusDate}>{dateLabel(closedDate || completedDate)}</Text>}
          </View>

          {/* Customer card */}
          <View style={styles.detailProviderCard}>
            <View style={styles.detailProviderMain}>
              <View style={styles.detailProviderLogo}>
                <Text style={styles.detailProviderInitials}>{job.customer?.initials || 'CU'}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.detailProviderName} numberOfLines={1}>{job.customer?.name || 'Customer'}</Text>
                {/* Only what's true: a confirmed phone, and whether they came back to you
                    (this job counts among the completed ones, so "returning" is more than one). */}
                {(() => {
                  const jobsWithYou = Number(customerStats?.completedJobs) || 0;
                  const returning = jobsWithYou > 1;
                  if (!job.customer?.phoneVerified && !returning) return null;
                  return (
                    <View style={styles.detailProviderBadgeRow}>
                      {returning && (
                        <View style={styles.detailProviderReturningPill}>
                          <Ionicons name="repeat" size={12} color="#16A34A" />
                          <Text style={styles.detailProviderReturningText}>Returning · {jobsWithYou} jobs with you</Text>
                        </View>
                      )}
                      {!!job.customer?.phoneVerified && (
                        // As in Customer Profile (View Profile).
                        <View style={[styles.cpVerifiedPill, styles.cpVerifiedOnCard]}>
                          <Ionicons name="shield-checkmark-outline" size={12} color="#008DDC" />
                          <Text style={[styles.cpVerifiedText, styles.cpVerifiedTextOnCard]}>Verified</Text>
                        </View>
                      )}
                    </View>
                  );
                })()}
              </View>
              <View style={styles.detailProviderActions}>
                <TouchableOpacity style={styles.detailProviderBtn} onPress={openCustomerProfile}>
                  <View style={styles.detailProviderBtnIcon}><Ionicons name="person-outline" size={17} color="#5E646D" /></View>
                  <Text style={styles.detailProviderBtnText}>View Profile</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* Vehicle + Location grid */}
          <View style={styles.detailGrid}>
            <View style={styles.detailGridCard}>
              <View style={styles.detailGridHeader}>
                <Ionicons name="car-outline" size={15} color="#5E646D" />
                <Text style={styles.detailGridTitle}>Vehicle</Text>
              </View>
              <Text style={styles.detailGridMain}>{vehicleDisplayParts.main}{!!vehicleDisplayParts.suffix && <Text style={styles.serviceTypeSuffix}>{vehicleDisplayParts.suffix}</Text>}</Text>
              {/* The mileage when it was given (nothing otherwise), and the VIN if known. */}
              {Number(job.vehicle?.mileage) > 0 && <Text style={styles.detailGridSub}>{`${Number(job.vehicle.mileage).toLocaleString()} mi`}</Text>}
              {hasVin && (
                <View style={styles.detailVinPill}>
                  <Text style={styles.detailVinPillText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>VIN {vin}</Text>
                </View>
              )}
            </View>
            <View style={styles.detailGridCard}>
              <View style={styles.detailGridHeader}>
                <Ionicons name="location-outline" size={15} color="#5E646D" />
                <Text style={styles.detailGridTitle}>Service Location</Text>
              </View>
              {/* The street, then the city (as on the customer's order). */}
              {(() => {
                const parts = String(address || '').split(',').map(part => part.trim()).filter(Boolean);
                return (
                  <>
                    <Text style={styles.detailGridMain} numberOfLines={2}>{parts[0] || address}</Text>
                    {parts.length > 1 && <Text style={styles.detailGridSub} numberOfLines={2}>{parts.slice(1).join(', ')}</Text>}
                  </>
                );
              })()}
            </View>
          </View>

          {/* Service details link row */}
          <TouchableOpacity style={styles.detailServiceLink} onPress={() => setCompletedServiceDetailsOpen(true)} activeOpacity={0.7}>
            <Ionicons name="construct-outline" size={17} color="#5E646D" />
            <Text style={styles.detailServiceLinkText}>Service Details</Text>
            <Ionicons name="chevron-forward" size={17} color="#5E646D" style={{ marginLeft: 'auto' }} />
          </TouchableOpacity>

          {/* Warranty */}
          {(() => {
            if (!warranty || (!warranty.days && !warranty.miles)) return null;
            const daysLabel = warranty.days === 365 ? '1 Year' : `${warranty.days} Days`;
            const milesLabel = `${(warranty.miles || 0).toLocaleString()} Miles`;
            return (
              // Information, not a button: there's no "What's Covered" page to open.
              <View style={styles.detailWarrantyCard}>
                <Ionicons name="shield-checkmark-outline" size={22} color="#16A34A" />
                <Text style={styles.detailWarrantyLabel}>Warranty</Text>
                <View style={styles.detailWarrantyRange}>
                  <Text style={styles.detailWarrantyDays}>{daysLabel}</Text>
                  <Text style={styles.detailWarrantyOr}>or</Text>
                  <Text style={styles.detailWarrantyMiles}>{milesLabel}</Text>
                </View>
              </View>
            );
          })()}

          {/* Payment Summary: the same lines as the customer's (utils/invoiceData, so
              they add up to the total), then what the platform keeps and what the
              provider earned, and whether it has been paid out. */}
          {(() => {
            const invoice = invoiceFromOrder(job);
            const badge = paymentBadge(job);
            const itemsOf = (title) => invoice?.sections.find(section => section.title === title)?.items || [];
            const sum = (items) => (items.length ? Math.round(items.reduce((acc, item) => acc + Number(item.amount || 0), 0) * 100) / 100 : null);
            const added = itemsOf('Additional Work');
            const fees = itemsOf('Fees');
            const rows = [
              ['Labor', sum([...itemsOf('Labor'), ...itemsOf('Recommended Labor'), ...added.filter(item => item.type !== 'part')])],
              ['Parts', sum([...itemsOf('Parts & Materials'), ...itemsOf('Recommended Parts'), ...added.filter(item => item.type === 'part')])],
              ...fees.map(fee => [String(fee.label || 'Fee').replace(/\s*\(included\)$/i, ''), fee.included ? 'Included' : Number(fee.amount) || 0]),
              ['Tax', invoice?.subtotal ? invoice.tax : null],
            ].filter(([label, value]) => (isClosedJob ? value != null && !(label === 'Tax' && !value) : value != null || label === 'Labor'));
            const total = Number(invoice?.total ?? completedFinalTotal) || 0;
            const counted = rows.reduce((acc, [, value]) => acc + (typeof value === 'number' ? value : 0), 0);
            const difference = Math.round((total - counted) * 100) / 100;
            if (Math.abs(difference) >= 0.01) rows.splice(rows.length - 1, 0, [invoice?.minimumCharge ? 'Minimum charge' : 'Other', difference]);
            const earnings = getProviderEarnings(job, workflow, job.additionalApprovals, null, provider?.commissionRate);
            const payout = job.payment?.payoutStatus === 'transferred'
              ? { text: 'Paid out', color: '#16A34A', icon: 'checkmark-circle' }
              : job.payment?.payoutStatus === 'failed'
                ? { text: 'Payout failed', color: '#DC2626', icon: 'alert-circle' }
                : { text: 'Payout pending', color: '#5E646D', icon: 'time-outline' };
            const unpaid = badge.tone === 'unpaid';
            return (
              <View style={styles.detailBreakdownCard}>
                <View style={styles.detailBreakdownHead}>
                  <Text style={styles.detailBreakdownTitle}>Payment Summary</Text>
                  <TouchableOpacity style={styles.detailInvoiceLink} onPress={() => setCompletedInvoicePreviewOpen(true)} activeOpacity={0.7} accessibilityRole="button">
                    <Text style={styles.detailInvoiceLinkText}>View invoice</Text>
                    <Ionicons name="chevron-forward" size={13} color="#0053AD" />
                  </TouchableOpacity>
                </View>
                {rows.map(([label, value]) => (
                  <View key={label} style={styles.detailBreakdownRow}>
                    <Text style={styles.detailBreakdownLabel}>{label}</Text>
                    <Text style={styles.detailBreakdownValue}>{typeof value === 'string' ? value : value != null ? formatCurrency(value) : '—'}</Text>
                  </View>
                ))}
                <View style={styles.detailBreakdownDivider} />
                <View style={styles.detailBreakdownRow}>
                  <Text style={styles.detailBreakdownTotal}>{badge.totalLabel}</Text>
                  <Text style={[styles.detailBreakdownTotalValue, unpaid && { color: '#DC2626' }]}>{formatCurrency(total)}</Text>
                </View>
                {/* The customer's card is theirs to see (their Order Details); here only a declined charge. */}
                {unpaid && <Text style={styles.detailPaidWith}>The customer's card was declined</Text>}

                {/* What the provider gets. */}
                <View style={styles.detailEarnBox}>
                  <View style={styles.detailBreakdownRow}>
                    <Text style={styles.detailBreakdownLabel}>Platform fee ({Math.round((earnings.commissionRate || 0) * 100)}%{earnings.partsTotal > 0 ? ', not on parts' : ''})</Text>
                    <Text style={styles.detailBreakdownValue}>−{formatCurrency(earnings.commission)}</Text>
                  </View>
                  <View style={[styles.detailBreakdownRow, { marginBottom: 0 }]}>
                    <Text style={styles.detailEarnLabel}>You earned</Text>
                    <Text style={styles.detailEarnValue}>{formatCurrency(earnings.netEarnings)}</Text>
                  </View>
                  {!unpaid && (
                    <View style={styles.detailPayoutRow}>
                      <Ionicons name={payout.icon} size={14} color={payout.color} />
                      <Text style={[styles.detailPayoutText, { color: payout.color }]}>{payout.text}</Text>
                    </View>
                  )}
                </View>
              </View>
            );
          })()}

        </ScrollView>

        {/* Service detail overlay */}
        <Modal visible={completedServiceDetailsOpen} animationType="slide" onRequestClose={() => setCompletedServiceDetailsOpen(false)}>
          <View style={styles.detailScreen}>
            <View style={styles.detailNavBar}>
              <TouchableOpacity style={styles.detailBackBtn} onPress={() => setCompletedServiceDetailsOpen(false)} activeOpacity={0.8}>
                <Ionicons name="chevron-back" size={22} color="#001941" />
              </TouchableOpacity>
              <Text style={styles.detailNavTitle}>Service Details</Text>
              <View style={{ width: 40 }} />
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sdContent}>
              {/* The job step by step, as the customer sees it (components/ServiceTimeline). */}
              <ServiceTimeline job={job} />
            </ScrollView>
          </View>
        </Modal>

        {/* The invoice as the customer sees it: the document, with Download PDF
            (components/InvoiceModal, the same as the customer app's). */}
        <InvoiceModal visible={completedInvoicePreviewOpen} order={job} onClose={() => setCompletedInvoicePreviewOpen(false)} />

        {/* Customer Profile overlay */}
        <Modal visible={customerProfileOpen} transparent animationType="none" onRequestClose={() => closeCustomerProfile()} onShow={() => {
          Animated.timing(cpPanX, { toValue: 0, duration: 260, useNativeDriver: true }).start();
        }}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <PanGestureHandler
              onGestureEvent={onCpGestureEvent}
              onHandlerStateChange={onCpHandlerStateChange}
              activeOffsetX={[-100000, 12]}
              failOffsetY={[-14, 14]}
            >
              <Animated.View style={[styles.detailScreen, { transform: [{ translateX: cpPanX }] }]}>
                <View style={styles.detailNavBar}>
                  <TouchableOpacity style={styles.detailBackBtn} onPress={() => closeCustomerProfile()} activeOpacity={0.8}>
                    <Ionicons name="chevron-back" size={22} color="#001941" />
                  </TouchableOpacity>
                  <Text style={styles.detailNavTitle}>Customer Profile</Text>
                  <View style={{ width: 40 }} />
                </View>

                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.cpContent}>
              <View style={styles.cpAvatarWrap}>
                <Text style={styles.cpAvatarText}>{job.customer?.initials || 'CU'}</Text>
              </View>
              <Text style={styles.cpName}>{job.customer?.name || 'Customer'}</Text>

              <View style={styles.cpBadgeRow}>
                {!!job.customer?.phoneVerified && (
                  <View style={styles.cpVerifiedPill}>
                    <Ionicons name="shield-checkmark-outline" size={13} color="#008DDC" />
                    <Text style={styles.cpVerifiedText}>Verified</Text>
                  </View>
                )}
                {!!customerStats?.returning && (
                  <View style={styles.cpReturningPill}>
                    <Ionicons name="bag-outline" size={13} color="#16A34A" />
                    <Text style={styles.cpReturningText}>Returning</Text>
                  </View>
                )}
              </View>
              <Text style={styles.cpJobsCount}>
                {customerStatsLoading ? 'Loading…' : `${customerStats?.completedJobs ?? 0} completed jobs with you`}
              </Text>

              <View style={styles.cpStatsCard}>
                <View style={styles.cpStatItem}>
                  <Text style={styles.cpStatLabel}>Customer since</Text>
                  <Text style={styles.cpStatValue}>{customerStats?.memberSince ? new Date(customerStats.memberSince).getFullYear() : '—'}</Text>
                </View>
                <View style={styles.cpStatDivider} />
                <View style={styles.cpStatItem}>
                  <Text style={styles.cpStatLabel}>Completed jobs</Text>
                  <Text style={styles.cpStatValue}>{customerStatsLoading ? '—' : customerStats?.completedJobs ?? '—'}</Text>
                </View>
                <View style={styles.cpStatDivider} />
                <View style={styles.cpStatItem}>
                  <Text style={styles.cpStatLabel}>Canceled</Text>
                  <Text style={styles.cpStatValue}>{customerStatsLoading ? '—' : customerStats?.canceledJobs ?? '—'}</Text>
                </View>
                <View style={styles.cpStatDivider} />
                <View style={styles.cpStatItem}>
                  <Text style={styles.cpStatLabel}>Rating</Text>
                  <Text style={styles.cpStatValue}>—</Text>
                </View>
              </View>

              <View style={styles.cpActionsRow}>
                <TouchableOpacity style={styles.cpActionBtn} activeOpacity={0.84} onPress={() => phone && Linking.openURL(`tel:${phone}`)}>
                  <Ionicons name="call-outline" size={18} color="#16A34A" />
                  <Text style={styles.cpActionText}>Call</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.cpActionBtn} activeOpacity={0.84} onPress={() => phone && Linking.openURL(`sms:${phone}`)}>
                  <Ionicons name="chatbubble-ellipses-outline" size={18} color="#008DDC" />
                  <Text style={styles.cpActionText}>Message</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.cpListCard}>
                <View style={styles.cpListRow}>
                  <Ionicons name="clipboard-outline" size={18} color="#5E646D" />
                  <Text style={styles.cpListLabel}>Previous jobs</Text>
                  <Text style={styles.cpListValue}>{customerStatsLoading ? '—' : customerStats?.completedJobs ?? '—'}</Text>
                  <Ionicons name="chevron-forward" size={16} color="#C4C9D1" />
                </View>
                <View style={[styles.cpListRow, styles.cpListRowBorder]}>
                  <Ionicons name="car-outline" size={18} color="#5E646D" />
                  <Text style={styles.cpListLabel}>Vehicles</Text>
                  <Text style={styles.cpListValue}>—</Text>
                  <Ionicons name="chevron-forward" size={16} color="#C4C9D1" />
                </View>
                <View style={[styles.cpListRow, styles.cpListRowBorder]}>
                  <Ionicons name="star-outline" size={18} color="#5E646D" />
                  <Text style={styles.cpListLabel}>Reviews</Text>
                  <Text style={styles.cpListValue}>—</Text>
                  <Ionicons name="chevron-forward" size={16} color="#C4C9D1" />
                </View>
                <View style={[styles.cpListRow, styles.cpListRowBorder]}>
                  <Ionicons name="document-text-outline" size={18} color="#5E646D" />
                  <Text style={styles.cpListLabel}>Notes</Text>
                  <Text style={styles.cpListValue}>—</Text>
                  <Ionicons name="chevron-forward" size={16} color="#C4C9D1" />
                </View>
              </View>

              <Text style={styles.cpFooterNote}>Customer details are visible only{`\n`}for your completed jobs.</Text>
                </ScrollView>
              </Animated.View>
            </PanGestureHandler>
          </GestureHandlerRootView>
        </Modal>

        {/* Job actions — compact dropdown anchored under the ... button */}
        <Modal visible={jobActionsOpen} transparent animationType="fade" onRequestClose={() => setJobActionsOpen(false)}>
          <TouchableOpacity style={styles.jaBackdropFill} activeOpacity={1} onPress={() => setJobActionsOpen(false)}>
            <View style={styles.jaMenu}>
              {/* The invoice as a PDF (save, mail, print), as the customer's Download Invoice. */}
              <TouchableOpacity style={styles.jaMenuRow} activeOpacity={0.7} onPress={() => { setJobActionsOpen(false); shareInvoicePdf(job); }}>
                <Ionicons name="download-outline" size={17} color="#0053AD" />
                <Text style={styles.jaMenuRowText}>Download invoice (PDF)</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>
      </View>
    );
  }

  return (
    <View style={styles.requestDetailShell}>
      <View style={styles.requestDetailHeader}>
        <TouchableOpacity onPress={goBack} activeOpacity={0.8} style={styles.requestHeaderIconBtn} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color="#001941" />
        </TouchableOpacity>
        <View style={styles.jobPopupHeaderTextWrap}>
          <Text style={styles.jobPopupHeaderTitle}>Job #{job.number}</Text>
          <Text style={styles.jobPopupAcceptedText}>{acceptedLabel}</Text>
        </View>
        <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={[styles.requestHeaderIconBtn, styles.requestHeaderCloseBtn]} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={24} color="#001941" />
        </TouchableOpacity>
      </View>

      <ScrollView style={[styles.container, styles.requestDetailScroll]} contentContainerStyle={styles.jobPopupContent} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
        <View style={styles.jobCustomerCard}>
          <View style={styles.customerPopupAvatar}>
            <Text style={styles.customerPopupInitials}>{job.customer?.initials || 'CU'}</Text>
          </View>
          <View style={styles.customerPopupInfo}>
            <View style={styles.customerNameRatingRow}>
              <Text style={styles.customerPopupName} numberOfLines={1}>{job.customer?.name || 'Customer'}</Text>
            </View>
            {/* Only what's true: a confirmed phone. */}
            {!!job.customer?.phoneVerified && (
              <View style={styles.customerTrustedLine}>
                <Ionicons name="shield-checkmark-outline" size={13} color="#0053AD" />
                <Text style={styles.customerTrustedText}>Verified phone</Text>
              </View>
            )}
          </View>
          <View style={styles.customerPopupActions}>
            <TouchableOpacity style={styles.customerPopupActionBtn} activeOpacity={0.82} onPress={() => phone && Linking.openURL(`tel:${phone}`)}>
              <Ionicons name="call-outline" size={22} color="#0053AD" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.customerPopupActionBtn} activeOpacity={0.82} onPress={() => phone && Linking.openURL(`sms:${phone}`)}>
              <Ionicons name="chatbox-outline" size={22} color="#0053AD" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.vehicleInfoCard}>
          <View style={styles.requestVehicleIcon}>
            <ProblemIcon order={job} fallback={job.service?.icon || job.icon || 'car-outline'} size={22} color="#0053AD" />
          </View>
          <View style={styles.serviceInfo}>
            <Text style={styles.serviceType} numberOfLines={2}>{vehicleDisplayParts.main}{!!vehicleDisplayParts.suffix && <Text style={styles.serviceTypeSuffix}>{vehicleDisplayParts.suffix}</Text>}</Text>
            {hasVin && (
              <View style={[styles.trustedLine, styles.vehicleTrustedLine]}>
                <Ionicons name="barcode-outline" size={13} color="#0053AD" />
                <Text style={styles.verifiedTrusted} numberOfLines={1}>VIN {vin}</Text>
              </View>
            )}
          </View>
          <View style={styles.vehicleMetaBox}>
            <View style={styles.requestSpecRow}>
              <Text style={styles.requestSpecLabel}>Service Type</Text>
              <Text style={styles.requestSpecValue} numberOfLines={1}>{serviceMeta.title}</Text>
            </View>
          </View>
        </View>

        {/* Where the customer is, and the drive (a finished job has its own screen).
            Moves and zooms like the customer's map (components/JobRouteMap). */}
          <View style={styles.mapPreview}>
            {jobMapRegion ? (
              <JobRouteMap providerCoord={providerMapCoord} providerHeading={myCoord?.heading ?? null} customerCoord={customerMapCoord} />
            ) : (
              <View style={[styles.mapView, styles.mapPlaceholder]}>
                <Ionicons name="map-outline" size={32} color="#C4C9D1" />
                <Text style={styles.mapPlaceholderText}>Map unavailable</Text>
              </View>
            )}
            <View style={styles.mapBubble}><Text style={styles.mapBubbleTime}>{liveEta || job.eta || '—'}</Text><Text style={styles.mapBubbleText}>{reachedRank >= jobStatusRank('en_route') ? 'on route' : 'away'}</Text></View>
          </View>

        <View style={styles.jobProgressCard}>
          <JobStepper steps={JOB_STEPS} currentIndex={currentStepIndex} />
        </View>

        <View style={styles.requestBriefCard}>
          <Text style={styles.jobDetailHeading}>Job Details</Text>

          {/* The customer's note and photos, folded to one line; tap to read and see them. */}
          <View style={styles.noteBlock}>
            <TouchableOpacity
              style={styles.noteBlockHeader}
              onPress={() => setNoteOpen(value => !value)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ expanded: noteOpen }}
            >
              <View style={[styles.requestInfoIcon, { backgroundColor: '#008DDC' + '18' }]}>
                <Ionicons name="chatbox-outline" size={16} color="#008DDC" />
              </View>
              <View style={styles.noteFoldText}>
                <Text style={styles.jobDetailTitle}>Customer Note & Photos</Text>
                {!noteOpen && (
                  <Text style={styles.noteFoldPreview} numberOfLines={1}>
                    {[customerNote || 'No note', notePhotoCount ? `${notePhotoCount} photo${notePhotoCount > 1 ? 's' : ''}` : 'no photos'].join(' · ')}
                  </Text>
                )}
              </View>
              <Ionicons name={noteOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#5E646D" />
            </TouchableOpacity>
            {noteOpen && (
              <Text style={[styles.noteBlockText, !customerNote && styles.noteBlockEmpty]}>{customerNote || 'No additional info'}</Text>
            )}
            {/* Mounted while folded too, so the count is known. */}
            <View style={!noteOpen && styles.foldHidden}>
              <OrderPhotos orderId={job.id} bare onCount={setNotePhotoCount} />
            </View>
          </View>

          {intakeRows.length > 0 && (
            <>
              <View style={styles.jobDetailSectionRow}>
                <View style={[styles.requestInfoIcon, { backgroundColor: '#0053AD' + '18' }]}>
                  <Ionicons name="clipboard-outline" size={16} color="#0053AD" />
                </View>
                <Text style={styles.jobDetailSectionLabel} numberOfLines={1}>Customer Diagnostic</Text>
              </View>
              <View style={styles.diagnosticIndent}>
                {intakeRows.map(row => (
                  <View key={row.key} style={styles.diagnosticRow}>
                    <View style={styles.diagnosticDot} />
                    <Text style={styles.diagnosticLabel} numberOfLines={2}>{row.label}</Text>
                    <Text style={styles.diagnosticValue} numberOfLines={2}>{row.value}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {locationDetailRows.map(row => (
            <RequestInfoRow key={row.key} icon={row.icon} color={row.color} label={row.label} value={row.value} labelStyle={styles.jobDetailTitle} valueStyle={[styles.jobDetailRowValue, row.key === 'earnings' && styles.jobDetailEarnings]} singleLine valueLines={row.key === 'pickup' || row.key === 'dropoff' ? 2 : undefined} />
          ))}
        </View>

        {!isCompleted && (
          <TouchableOpacity style={styles.onTheWayBtn} activeOpacity={0.86} onPress={() => { setRouteOpen(true); onWorkflowChange?.({ stage: 'route' }); }}>
            <Text style={styles.onTheWayText}>{reachedRank >= jobStatusRank('en_route') ? 'Continue route' : 'On the way'}</Text>
            <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        )}

        {!isCompleted && (
          <TouchableOpacity style={styles.cancelJobBtn} activeOpacity={0.86} onPress={cancelJob}>
            <Text style={styles.cancelJobBtnText}>Cancel Order</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

    </View>
  );
}

function DiagnosisOption({ label, selected, onPress }) {
  return (
    <TouchableOpacity style={[styles.diagnosisOption, selected && styles.diagnosisOptionSelected]} activeOpacity={0.84} onPress={onPress}>
      <View style={[styles.diagnosisRadio, selected && styles.diagnosisRadioSelected]}>
        {selected && <Ionicons name="checkmark" size={10} color="#FFFFFF" />}
      </View>
      <Text style={[styles.diagnosisOptionText, selected && styles.diagnosisOptionTextSelected]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

// A line of the list (not a toggle): what the answers point to.
function RecommendedService({ label }) {
  return (
    <View style={styles.recommendedRow}>
      <View style={styles.recommendedLeft}>
        <View style={styles.recommendedDot} />
        <Text style={styles.recommendedRowText}>{label}</Text>
      </View>
    </View>
  );
}

// A line of the Required Service card: the name with "Labor · 0.5 hr" / "Part" under it, the price, and ✕ when
// it can be removed. note: a grey line under it ("Includes $49.00 service call").
function EstimateItemRow({ label, sub, note, amount, priceWarning, first, onRemove }) {
  return (
    <View style={[styles.reqRow, !first && styles.reqRowBorder]}>
      <View style={styles.reqRowInfo}>
        <Text style={styles.reqRowTitle} numberOfLines={2}>{label}</Text>
        {!!sub && <Text style={styles.reqRowSub}>{sub}</Text>}
        {!!note && <Text style={styles.reqRowNote}>{note}</Text>}
      </View>
      {!!priceWarning && <Ionicons name="alert-circle-outline" size={14} color="#0053AD" />}
      <Text style={styles.reqRowAmount}>{formatCurrency(amount)}</Text>
      {!!onRemove && (
        <TouchableOpacity style={styles.estimateRemoveBtn} activeOpacity={0.84} onPress={onRemove} hitSlop={6}>
          <Ionicons name="close" size={14} color="#0053AD" />
        </TouchableOpacity>
      )}
    </View>
  );
}

// value: text in place of the amount ("Included"); muted: greyed out, not part of the sum.
function SummaryLine({ label, amount, value, strong, muted }) {
  return (
    <View style={styles.sumLine}>
      <Text style={[styles.sumLineLabel, strong && styles.sumLineStrong]}>{label}</Text>
      <Text style={[styles.sumLineAmount, strong && styles.sumLineStrong, muted && styles.sumLineMuted]}>{value ?? formatCurrency(amount)}</Text>
    </View>
  );
}

// locked: the price the customer already accepted (can't be changed or removed).
function EstimateLine({ label, hours, amount, strong, total, mutedLabel, onRemove, priceWarning, locked }) {
  return (
    <View style={styles.estimateLine}>
      {locked && <Ionicons name="lock-closed" size={12} color="#5E646D" />}
      <Text style={[styles.estimateLineLabel, strong && styles.estimateLineStrong, mutedLabel && styles.estimateLineMuted]} numberOfLines={1}>{label}</Text>
      {!!priceWarning && <Ionicons name="alert-circle-outline" size={14} color="#0053AD" />}
      {!!hours && <Text style={styles.estimateLineHours}>{hours}</Text>}
      <Text style={[styles.estimateLineAmount, strong && styles.estimateLineStrong, total && styles.estimateTotalAmount]} numberOfLines={1}>{formatCurrency(amount)}</Text>
      {!!onRemove && (
        <TouchableOpacity style={styles.estimateRemoveBtn} activeOpacity={0.84} onPress={onRemove}>
          <Ionicons name="close" size={14} color="#0053AD" />
        </TouchableOpacity>
      )}
    </View>
  );
}

function CustomerEstimatePreview({ job, estimate, onClose }) {
  const serviceMeta = getServiceMeta(job);
  const vehicleParts = getVehicleDisplayParts(job);
  const optionalAvailable = estimate.optionalSubtotal > 0;

  return (
    <View style={styles.customerEstimateOverlay}>
      <TouchableOpacity style={styles.navChoiceBackdrop} activeOpacity={1} onPress={onClose} />
      <View style={styles.customerEstimateCard}>
        <View style={styles.customerEstimateHeader}>
          <TouchableOpacity style={styles.noteCloseBtn} activeOpacity={0.8} onPress={onClose}>
            <Ionicons name="chevron-back" size={22} color="#001941" />
          </TouchableOpacity>
          <View style={styles.customerEstimateTitleWrap}>
            <Text style={styles.customerEstimateTitle}>Estimate</Text>
            <Text style={styles.customerEstimateSubtitle}>Job #{job.number}</Text>
          </View>
          <TouchableOpacity style={styles.noteCloseBtn} activeOpacity={0.8} onPress={onClose}>
            <Ionicons name="close" size={20} color="#001941" />
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.customerEstimateScroll} contentContainerStyle={styles.customerEstimateContent} showsVerticalScrollIndicator={false}>
          <View style={styles.customerEstimateHero}>
            <View style={styles.customerEstimateServiceIcon}>
              <ProblemIcon order={job} fallback={serviceMeta.icon} size={24} color="#0053AD" />
            </View>
            <View style={styles.customerEstimateHeroInfo}>
              <Text style={styles.customerEstimateService} numberOfLines={1}>{serviceMeta.title}</Text>
              <Text style={styles.customerEstimateVehicle} numberOfLines={2}>{vehicleParts.main}{!!vehicleParts.suffix && <Text style={styles.serviceTypeSuffix}>{vehicleParts.suffix}</Text>}</Text>
              <Text style={styles.customerEstimateLocation} numberOfLines={1}>{job.pickup?.address || 'Service location'}</Text>
            </View>
          </View>

          <View style={styles.customerEstimateNotice}>
            <Ionicons name="shield-checkmark-outline" size={16} color="#16A34A" />
            <Text style={styles.customerEstimateNoticeText}>Required work is needed to complete this service. Recommended repairs are optional and need separate approval.</Text>
          </View>

          <CustomerPreviewSection title="Required Labor">
            {estimate.labor.map((item, index) => <CustomerPreviewLine key={`required-labor-${item.id}-${index}`} {...item} />)}
          </CustomerPreviewSection>

          <CustomerPreviewSection title="Required Parts">
            {estimate.parts.map((item, index) => <CustomerPreviewLine key={`required-part-${item.id}-${index}`} {...item} />)}
          </CustomerPreviewSection>

          <CustomerPreviewSection title="Fees">
            {estimate.fees.map((item, index) => <CustomerPreviewLine key={`fee-${item.label}-${index}`} {...item} />)}
          </CustomerPreviewSection>

          {optionalAvailable && (
            <>
              {estimate.optionalLabor.length > 0 && (
                <CustomerPreviewSection title="Recommended Labor" optional>
                  {estimate.optionalLabor.map((item, index) => <CustomerPreviewLine key={`optional-labor-${item.id}-${index}`} {...item} />)}
                </CustomerPreviewSection>
              )}
              {estimate.optionalParts.length > 0 && (
                <CustomerPreviewSection title="Recommended Parts" optional>
                  {estimate.optionalParts.map((item, index) => <CustomerPreviewLine key={`optional-part-${item.id}-${index}`} {...item} />)}
                </CustomerPreviewSection>
              )}
            </>
          )}

          <View style={styles.customerEstimateTotals}>
            <CustomerPreviewLine label="Required subtotal" amount={estimate.subtotal} strong />
            <CustomerPreviewLine label="Tax" amount={estimate.tax} />
            <CustomerPreviewLine label="Required total" amount={estimate.total} total />
            {optionalAvailable && (
              <>
                <View style={styles.customerEstimateDivider} />
                <CustomerPreviewLine label="Optional repairs" amount={estimate.optionalSubtotal} strong />
                <CustomerPreviewLine label="Optional tax" amount={estimate.optionalTax} />
                <CustomerPreviewLine label="Total with recommended repairs" amount={estimate.totalIfApproved} total />
              </>
            )}
          </View>

          <View style={styles.customerPreviewOnlyNote}>
            <Ionicons name="eye-outline" size={15} color="#5E646D" />
            <Text style={styles.customerPreviewOnlyText}>Preview only. Customer approval happens in the PITWELL app.</Text>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

function CustomerPreviewSection({ title, optional, children }) {
  return (
    <View style={[styles.customerPreviewSection, optional && styles.customerPreviewSectionOptional]}>
      <View style={styles.customerPreviewSectionHeader}>
        <Text style={styles.customerPreviewSectionTitle}>{title}</Text>
        {optional && <Text style={styles.customerPreviewOptionalPill}>Optional</Text>}
      </View>
      {children}
    </View>
  );
}

function CustomerPreviewLine({ label, hours, amount, strong, total }) {
  return (
    <View style={styles.customerPreviewLine}>
      <View style={styles.customerPreviewLineInfo}>
        <Text style={[styles.customerPreviewLineLabel, strong && styles.customerPreviewLineStrong]} numberOfLines={1}>{label}</Text>
        {!!hours && <Text style={styles.customerPreviewLineMeta}>{hours}</Text>}
      </View>
      <Text style={[styles.customerPreviewLineAmount, strong && styles.customerPreviewLineStrong, total && styles.customerPreviewTotalAmount]}>{formatCurrency(amount)}</Text>
    </View>
  );
}


function formatPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  const d = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (d.length !== 10) return raw || '';
  return `+1 (${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

// The invoice, laid out exactly like the customer's estimate (CustomerEstimatePreview):
// the service, a status notice, From / To, the line sections, the totals, then
// payment and warranty at the bottom.
function InvoicePreviewModal({ visible, onClose, job, vin, invoiceEstimate, invoiceNumber, invoiceSubtotal, invoiceTax, finalTotal, paymentMethod, approvedRequiredChanges, approveOptional }) {
  const { provider } = useProvider();
  const serviceMeta = getServiceMeta(job);
  const vehicleParts = getVehicleDisplayParts(job);
  const hasVin = hasKnownVin(job);
  // A completed job shows the warranty it was completed with; before that, the
  // provider's current one (Services → Warranty). No line when there's none.
  const sentDetails = job.orderContext?.serviceDetails;
  const [currentWarranty, setCurrentWarranty] = useState(null);
  useEffect(() => {
    if (visible && !sentDetails) loadWarrantyPolicy().then(setCurrentWarranty);
  }, [visible, sentDetails]);
  const warrantyText = warrantyLine(sentDetails ? sentDetails.warranty : currentWarranty);
  const completedDate = job.completedAt && !isNaN(new Date(job.completedAt).getTime())
    ? new Date(job.completedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : null;
  // The order's real payment state: charged only after Complete & Collect.
  const paymentStatus = job.payment?.status;
  const notice = paymentStatus === 'paid'
    ? { icon: 'checkmark-circle', color: '#16A34A', style: null, text: `Paid${completedDate ? ` · ${completedDate}` : ''}` }
    : paymentStatus === 'payment_failed'
      ? { icon: 'alert-circle', color: '#DC2626', style: styles.invoiceNoticeFailed, text: 'Payment failed. The customer has been asked to pay the balance in the app.' }
      : { icon: 'time-outline', color: '#5E646D', style: styles.invoiceNoticePending, text: 'Not charged yet. The card is charged when you complete the job.' };
  const sections = [
    { title: 'Labor', items: invoiceEstimate.labor || [] },
    { title: 'Parts & Materials', items: invoiceEstimate.parts || [] },
    { title: 'Fees', items: invoiceEstimate.fees || [] },
    { title: 'Recommended Labor', items: approveOptional ? (invoiceEstimate.optionalLabor || []) : [] },
    { title: 'Recommended Parts', items: approveOptional ? (invoiceEstimate.optionalParts || []) : [] },
    { title: 'Additional Work', items: (approvedRequiredChanges || []).map(item => ({ ...item, label: item.label || item.title || item.name })) },
  ].filter(section => section.items.length > 0);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.customerEstimateOverlay}>
        <TouchableOpacity style={styles.navChoiceBackdrop} activeOpacity={1} onPress={onClose} />
        <View style={styles.customerEstimateCard}>
          <View style={styles.customerEstimateHeader}>
            <TouchableOpacity style={styles.noteCloseBtn} activeOpacity={0.8} onPress={onClose}>
              <Ionicons name="chevron-back" size={22} color="#001941" />
            </TouchableOpacity>
            <View style={styles.customerEstimateTitleWrap}>
              <Text style={styles.customerEstimateTitle}>Invoice</Text>
              <Text style={styles.customerEstimateSubtitle}>{invoiceNumber}{completedDate ? ` · ${completedDate}` : ''}</Text>
            </View>
            <TouchableOpacity style={styles.noteCloseBtn} activeOpacity={0.8} onPress={onClose}>
              <Ionicons name="close" size={20} color="#001941" />
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.customerEstimateScroll} contentContainerStyle={styles.customerEstimateContent} showsVerticalScrollIndicator={false}>
            <View style={styles.customerEstimateHero}>
              <View style={styles.customerEstimateServiceIcon}>
                <ProblemIcon order={job} fallback={serviceMeta.icon} size={24} color="#0053AD" />
              </View>
              <View style={styles.customerEstimateHeroInfo}>
                <Text style={styles.customerEstimateService} numberOfLines={1}>{serviceMeta.title}</Text>
                <Text style={styles.customerEstimateVehicle} numberOfLines={2}>{vehicleParts.main}{!!vehicleParts.suffix && <Text style={styles.serviceTypeSuffix}>{vehicleParts.suffix}</Text>}</Text>
                {hasVin && <Text style={styles.customerEstimateLocation} numberOfLines={1}>VIN {vin}</Text>}
                <Text style={styles.customerEstimateLocation} numberOfLines={1}>{job.pickup?.address || 'Service location'}</Text>
              </View>
            </View>

            <View style={[styles.customerEstimateNotice, notice.style]}>
              <Ionicons name={notice.icon} size={16} color={notice.color} />
              <Text style={styles.customerEstimateNoticeText}>{notice.text}</Text>
            </View>

            <CustomerPreviewSection title="From / To">
              <InvoicePartyLine label="From" name={provider?.company || 'Provider'} sub={formatPhone(provider?.phone)} />
              <InvoicePartyLine label="To" name={job.customer?.name || 'Customer'} sub={formatPhone(job.customer?.phone)} />
            </CustomerPreviewSection>

            {sections.map(section => (
              <CustomerPreviewSection key={section.title} title={section.title}>
                {section.items.map((item, index) => <CustomerPreviewLine key={`${section.title}-${item.id || item.label}-${index}`} {...item} />)}
              </CustomerPreviewSection>
            ))}

            <View style={styles.customerEstimateTotals}>
              <CustomerPreviewLine label="Subtotal" amount={invoiceSubtotal} strong />
              <CustomerPreviewLine label={`Tax (${taxRateLabel(estimateTaxRate(invoiceEstimate))})`} amount={invoiceTax} />
              {/* The job cost less than the service call fee: the fee is the minimum (backend orderMoney.normalizeEstimate). */}
              {invoiceEstimate?.minimumApplied && <CustomerPreviewLine label="Minimum charge (service call fee)" amount={invoiceEstimate.minimumCharge} />}
              <CustomerPreviewLine label="Total" amount={finalTotal} total />
            </View>

            <View style={styles.customerPreviewOnlyNote}>
              <Ionicons name="card-outline" size={15} color="#5E646D" />
              <Text style={styles.customerPreviewOnlyText}>Payment method: {paymentMethod}</Text>
            </View>
            {!!warrantyText && (
              <View style={[styles.customerPreviewOnlyNote, styles.invoiceNoteGap]}>
                <Ionicons name="shield-checkmark-outline" size={15} color="#16A34A" />
                <Text style={styles.customerPreviewOnlyText}>{warrantyText}</Text>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// A From / To row in the estimate's line style: the role, then the name and contact.
function InvoicePartyLine({ label, name, sub }) {
  return (
    <View style={styles.customerPreviewLine}>
      <View style={styles.customerPreviewLineInfo}>
        <Text style={styles.customerPreviewLineMeta}>{label}</Text>
        <Text style={styles.customerPreviewLineLabel} numberOfLines={1}>{name}</Text>
      </View>
      {!!sub && <Text style={styles.invoicePartyContact} numberOfLines={1}>{sub}</Text>}
    </View>
  );
}

export default JobPopupScreen;

// The Labor / Part switch of an extra-work request.
const localStyles = StyleSheet.create({
  typeRow: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 12, backgroundColor: '#E9EDF2', marginBottom: 12 },
  typeBtn: { flex: 1, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  typeBtnOn: { backgroundColor: '#FFFFFF', shadowColor: '#001941', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  typeText: { color: '#5E646D', fontSize: 14, fontWeight: '700' },
  typeTextOn: { color: '#0053AD' },
  evidenceThumb: { width: 44, height: 44, borderRadius: 8, backgroundColor: '#E9EDF2' },
});
