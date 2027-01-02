import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Linking, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { authorizedFetch, fetchJson } from '../apiClient';
import Constants from 'expo-constants';
// PITWELL icons where drawn, Ionicons otherwise (components/AppIcon).
import AppIcon, { ICON } from '../components/AppIcon';
import useScrollToTop from '../hooks/useScrollToTop';
import ReviewsScreen from './ReviewsScreen';
import ServicesScreen from './ServicesScreen';
import OnlinePill from '../components/OnlinePill';
import ComingSoonScreen from './ComingSoonScreen';
import ServiceRadiusScreen from './ServiceRadiusScreen';
import DocumentsScreen from './DocumentsScreen';
import { cacheWarranty, cleanWarranty } from '../utils/warranty';
import AppSettingsScreen from './AppSettingsScreen';
import HelpSupportScreen from './HelpSupportScreen';
import VerifiedBadge from '../components/VerifiedBadge';
import PricingScreen from './PricingScreen';
import WorkingHoursScreen, { getHoursSummary } from './WorkingHoursScreen';
import BusinessProfileScreen from './BusinessProfileScreen';
import AccountInfoScreen from './AccountInfoScreen';
import { openLegal } from '../legal';
import ProviderLogo from '../components/ProviderLogo';
import PayoutsScreen from './PayoutsScreen';
import FinishRegistrationScreen from './FinishRegistrationScreen';
import { tourRef } from '../components/ProviderTour';
import { API_URL } from '../constants';
import { useProvider } from '../ProviderContext';
import { loadPricing, savePricing } from '../utils/pricingStore';

export default function ProfileScreen({ online, setOnline, refreshControl, scrollSignal, documentsSignal, reviewsSignal, finishSignal, payoutsSignal, payoutsEnabled = true, onReplayTour, onLogout, verificationStatus, setVerificationStatus, onProfileComplete, onRegistration, onPayoutsClosed }) {
  const { provider, updateProvider } = useProvider();
  const scrollRef = useScrollToTop(scrollSignal);
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [comingSoon, setComingSoon] = useState(null);
  const [radiusOpen, setRadiusOpen] = useState(false);
  const [trustOpen, setTrustOpen] = useState(false);
  // Documents and what the review says (backend GET /profiles/:id/documents).
  const [docInfo, setDocInfo] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [hoursOpen, setHoursOpen] = useState(false);
  const [hoursSummary, setHoursSummary] = useState(null);
  const [businessOpen, setBusinessOpen] = useState(false);
  const [payoutsOpen, setPayoutsOpen] = useState(false);
  const [accountInfoOpen, setAccountInfoOpen] = useState(false);
  // "Finish registration" (FinishRegistrationScreen): opened here, from the Home banner and from a blocked action.
  const [finishOpen, setFinishOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [businessName, setBusinessName] = useState('');
  const [savedRadius, setSavedRadius] = useState(18);

  const [profileData, setProfileData] = useState(null);
  const [scheduleData, setScheduleData] = useState(null);
  const [providerType, setProviderType] = useState('mobile');
  // Rating and acceptance (all time, as on Performance) under the
  // business name (backend GET /profiles/:id/performance).
  const [performance, setPerformance] = useState(null);
  const [isDemoAccount, setIsDemoAccount] = useState(provider.id === 'provider-demo-001');
  const [loading, setLoading] = useState(true);
  const [networkError, setNetworkError] = useState(false);

  const loadProfileData = useCallback(async () => {
    setLoading(true);
    try {
      const [pricing, radius, storedUser] = await Promise.all([
        loadPricing(),
        AsyncStorage.getItem('@service_radius'),
        AsyncStorage.getItem('providerUser'),
      ]);
      const user = storedUser ? JSON.parse(storedUser) : null;
      const isDemo = (user?.email || '').toLowerCase() === 'auterioapp@gmail.com';
      setIsDemoAccount(isDemo);

      let profileRes = null;
      let scheduleRes = null;
      if (!isDemo) {
        let docsRes, perfRes;
        [profileRes, scheduleRes, docsRes, perfRes] = await Promise.all([
          authorizedFetch(`${API_URL}/profiles/${provider.id}`).then(r => r.ok ? r.json() : null).catch(() => null),
          authorizedFetch(`${API_URL}/schedules/${provider.id}`).then(r => r.ok ? r.json() : null).catch(() => null),
          fetchJson(`${API_URL}/profiles/${provider.id}/documents`).catch(() => null),
          authorizedFetch(`${API_URL}/profiles/${provider.id}/performance`).then(r => r.ok ? r.json() : null).catch(() => null),
        ]);
        if (docsRes) setDocInfo(docsRes);
        if (perfRes) setPerformance(perfRes);
        setNetworkError(!profileRes && !scheduleRes);
      }
      if (profileRes) {
        // Final review reads the usual warranty from this phone (utils/warranty).
        if (profileRes.warranty) cacheWarranty(cleanWarranty(profileRes.warranty));
        setProfileData(profileRes);
        const serverBusinessName = (profileRes.businessName || profileRes.name || '').trim();
        if (serverBusinessName) {
          setBusinessName(serverBusinessName);
          updateProvider({ company: serverBusinessName, initials: serverBusinessName.slice(0, 2).toUpperCase() });
          savePricing({ ...pricing, businessName: serverBusinessName });
        }
        if (profileRes.contactName) updateProvider({ name: profileRes.contactName });
        if (profileRes.verificationStatus) {
          setVerificationStatus?.(profileRes.verificationStatus);
          AsyncStorage.setItem('@provider_verification_status', profileRes.verificationStatus);
        }
        // Server is the source of truth for business type — local cache drifts after logout/login.
        if (profileRes.type && profileRes.type !== pricing?.providerType) {
          savePricing({ ...pricing, providerType: profileRes.type });
        }
      }
      if (scheduleRes) {
        setScheduleData(scheduleRes);
        const apiDays = scheduleRes.days || {};
        const enabledDays = Object.keys(apiDays).filter(k => apiDays[k]?.enabled);
        if (scheduleRes.mobileAlways && (profileRes?.type || 'mobile') === 'mobile') setHoursSummary('Open 24/7');
        else if (enabledDays.length) setHoursSummary(`${enabledDays.length} day${enabledDays.length !== 1 ? 's' : ''} active`);
      }
      setProviderType(profileRes?.type || pricing?.providerType || 'mobile');
      if (!profileRes?.businessName && !profileRes?.name && pricing?.businessName) setBusinessName(pricing.businessName);
      if (isDemo) setVerificationStatus?.('verified');
      // The radius requests are matched by is the server's; the phone's copy is a fallback.
      if (Number(profileRes?.serviceRadius) > 0) setSavedRadius(Number(profileRes.serviceRadius));
      else if (radius) setSavedRadius(parseInt(radius, 10));
    } catch {}
    setLoading(false);
  }, [provider.id, updateProvider]);

  useEffect(() => {
    loadProfileData();
  }, [loadProfileData]);

  const servicesCount = profileData?.services?.length || 0;
  // The vehicles they work on are picked in Services too (none until then).
  // With Towing, the tow truck is picked there too (backend registrationSteps).
  const hasVehicles = (profileData?.vehicleClasses?.length || 0) > 0
    && (!(profileData?.services || []).includes('Towing') || (profileData?.towing?.trucks?.length || 0) > 0);
  const hasServices = isDemoAccount || servicesCount > 0;
  const hasHours = isDemoAccount || (scheduleData?.days && Object.values(scheduleData.days).some(day => day?.enabled));
  const needsAddress = !isDemoAccount && (providerType === 'shop' || providerType === 'both');
  const hasAddress = !needsAddress || !!profileData?.address;
  const hasBusinessIdentity = isDemoAccount || !!(profileData?.businessName || profileData?.name) && !!profileData?.contactName;
  const profileComplete = isDemoAccount || (hasBusinessIdentity && hasServices && hasHours && hasAddress);
  const canGoOnline = profileComplete && (isDemoAccount || verificationStatus === 'verified');

  useEffect(() => {
    onProfileComplete?.(profileComplete);
  }, [profileComplete]);

  // A document notification (push or the bell) opens Documents.
  useEffect(() => { if (documentsSignal) setTrustOpen(true); }, [documentsSignal]);
  // A review notification opens Reviews straight away (App.js openReviews).
  useEffect(() => { if (reviewsSignal) setReviewsOpen(true); }, [reviewsSignal]);
  useEffect(() => { if (finishSignal) setFinishOpen(true); }, [finishSignal]);
  useEffect(() => { if (payoutsSignal) setPayoutsOpen(true); }, [payoutsSignal]);

  // A review decision (push) or a return to the app: the Documents row and the
  // verification card show the new status without reopening Profile.
  useEffect(() => {
    if (isDemoAccount) return undefined;
    const pushSub = Notifications.addNotificationReceivedListener(n => {
      const type = n?.request?.content?.data?.type;
      if (type === 'document_update' || type === 'verification_update') loadProfileData();
    });
    const appSub = AppState.addEventListener('change', state => { if (state === 'active') loadProfileData(); });
    return () => { pushSub.remove(); appSub.remove(); };
  }, [isDemoAccount, loadProfileData]);

  // What's left of the registration (FinishRegistrationScreen). Service style and
  // Service area have defaults (mobile, 18 mi), so they count once the provider
  // confirmed them (profile.setupChecked, backend routes/profiles.js).
  const checked = profileData?.setupChecked || [];
  const typeLabel = TYPE_LABEL[providerType] || 'Mobile Service';
  // A shop with a tow truck (Services → Towing) sets a radius too.
  const hasTowing = (profileData?.services || []).includes('Towing');
  const radiusShown = providerType !== 'shop' || hasTowing;
  const docsSent = !!docInfo?.summary?.submitted;
  const registrationItems = [
    { id: 'style', title: 'Service style', icon: 'profile-business', done: checked.includes('style'),
      subtitle: checked.includes('style') ? typeLabel : 'Mobile, shop, or both', onPress: () => setBusinessOpen(true) },
    { id: 'services', title: 'Services & vehicles', icon: 'profile-services', done: servicesCount > 0 && hasVehicles,
      subtitle: servicesCount > 0 && hasVehicles ? `${servicesCount} ${servicesCount === 1 ? 'service' : 'services'}` : 'What you do and on which vehicles', onPress: () => setServicesOpen(true) },
    { id: 'hours', title: 'Working hours', icon: 'profile-hours', done: !!hasHours,
      subtitle: hasHours ? (hoursSummary || 'Set') : 'The days and hours you take jobs', onPress: () => setHoursOpen(true) },
    { id: 'area', title: 'Service area', icon: 'profile-location', done: checked.includes('area') && hasAddress,
      subtitle: checked.includes('area') && hasAddress ? (!radiusShown ? profileData?.address : `${savedRadius} mi${profileData?.address ? ' · ' + profileData.address : ''}`) : needsAddress ? 'Your shop address and how far you travel' : 'How far you travel to customers', onPress: () => setRadiusOpen(true) },
    { id: 'documents', title: 'Documents', icon: 'document', done: docsSent,
      subtitle: docsSent ? 'Sent for checking' : docInfo?.summary?.missing?.length ? `Upload ${docInfo.summary.missing.length} required ${docInfo.summary.missing.length === 1 ? 'document' : 'documents'}` : 'Business registration, ID, insurance', onPress: () => setTrustOpen(true) },
    { id: 'warranty', title: 'Warranty', icon: 'shield-checkmark-outline', optional: true, done: !!profileData?.warranty,
      subtitle: profileData?.warranty ? 'Set in Services' : 'What you cover and for how long (in Services)', onPress: () => setServicesOpen(true) },
  ].filter(item => !(item.id === 'warranty' && providerType === 'tow')); // no warranty on a tow
  // A required Finish registration step not done yet (the Profile menu marks it too).
  const regTodo = (id) => needsRegistration && !registrationItems.find(i => i.id === id)?.done;
  const needsRegistration = !isDemoAccount && !!profileData && (verificationStatus === 'unverified' || verificationStatus === 'rejected');
  const regRequired = registrationItems.filter(i => !i.optional);
  const regDone = regRequired.filter(i => i.done).length;
  useEffect(() => {
    // Home shows it until the profile is sent; a rejected one has its own status there.
    onRegistration?.(needsRegistration && verificationStatus === 'unverified' ? { done: regDone, total: regRequired.length } : null);
  }, [needsRegistration, verificationStatus, regDone, regRequired.length]);

  // Submit for review: the server checks everything again (routes/profiles.js).
  const submitForReview = async () => {
    setSubmitting(true);
    try {
      const data = await fetchJson(`${API_URL}/profiles/${provider.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verificationStatus: 'pending_review', setupCompleted: true, profileCompletion: 100 }),
      });
      if (data?.verificationStatus) {
        setVerificationStatus?.(data.verificationStatus);
        AsyncStorage.setItem('@provider_verification_status', data.verificationStatus);
      }
      await AsyncStorage.setItem('@setup_completed_v1', 'true');
      setFinishOpen(false);
      loadProfileData();
    } catch (error) {
      Alert.alert('Not sent', error?.message || 'Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };
  const markChecked = (key) => {
    if (isDemoAccount || checked.includes(key)) return Promise.resolve();
    return authorizedFetch(`${API_URL}/profiles/${provider.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ setupChecked: [key] }),
    }).catch(() => {});
  };

  const handleSetOnline = (val) => {
    if (val && (!profileComplete || needsRegistration)) {
      Alert.alert('Finish your registration', 'Complete your profile and send it for review. Once it’s approved, you can go online.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Continue', onPress: () => setFinishOpen(true) },
      ]);
      return;
    }
    if (val && !isDemoAccount && verificationStatus === 'verified' && !payoutsEnabled) {
      Alert.alert('Set up payouts', 'Add your bank account to get paid, then you can go online.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Set up', onPress: () => setPayoutsOpen(true) },
      ]);
      return;
    }
    if (val && !canGoOnline) {
      Alert.alert(
        'Account not verified',
        verificationStatus === 'pending_review'
          ? 'Your account is under review. You can go online once it\'s approved.'
          : verificationStatus === 'suspended'
          ? 'Your account is paused. New requests don\'t reach you until it\'s active again.'
          : verificationStatus === 'rejected'
          ? 'Your verification was not approved. Fix what we asked for and send it again.'
          : 'Finish your registration and send it for review first.',
        [{ text: 'OK' }]
      );
      return;
    }
    setOnline(val);
  };

  // The Documents row: what needs doing first.
  const docRows = docInfo?.summary?.rows || [];
  const docMissing = docInfo?.summary?.missing?.length || 0;
  const docBad = docRows.find(r => r.required && (r.status === 'rejected' || r.status === 'expired'));
  const docSoon = docRows.find(r => r.expiringSoon && r.status === 'approved');
  const docRow = isDemoAccount ? { subtitle: 'All approved', value: 'Verified', tone: 'ok' }
    : !docInfo ? { subtitle: 'Business registration, ID, insurance', value: null, tone: 'none' }
    : docBad ? { subtitle: `${docBad.label}: ${docBad.status === 'expired' ? 'expired' : 'upload again'}`, value: 'Action', tone: 'bad' }
    : docMissing ? { subtitle: `Upload ${docMissing} required ${docMissing === 1 ? 'document' : 'documents'}`, value: null, tone: 'todo' }
    : docInfo.summary.pending?.length ? { subtitle: 'We are checking your documents', value: 'In review', tone: 'wait' }
    // Insurance ending within 30 days: the days left, and what to do.
    : docSoon ? { subtitle: 'Insurance ends soon: upload the new policy', value: `${docSoon.daysLeft} ${docSoon.daysLeft === 1 ? 'day' : 'days'} left`, tone: 'wait' }
    : { subtitle: 'All approved', value: 'Approved', tone: 'ok' };
  // One card under the profile for what the review says.
  const v = docInfo?.verification || {};
  const changedFields = (v.changesInReview || []).filter(f => !f.startsWith('document:'));
  const FIELD_NAMES = { businessName: 'business name', businessKind: 'business structure', address: 'address' };
  const reviewCard = isDemoAccount ? null
    : verificationStatus === 'suspended'
      ? { tone: 'red', icon: 'pause-circle-outline', title: 'Account paused',
          text: v.suspendReason === 'insurance_expired'
            ? 'Your insurance ended. Finish your active jobs and upload the new policy: requests come back once we approve it.'
            : `${v.suspendNote ? v.suspendNote.replace(/[.!?]?$/, '. ') : ''}Finish your active jobs; new requests don’t reach you for now.`,
          action: v.suspendReason === 'insurance_expired' ? { label: 'Upload insurance', onPress: () => setTrustOpen(true) } : null }
    : verificationStatus === 'rejected'
      ? { tone: 'red', icon: 'alert-circle-outline', title: 'Verification not approved',
          text: v.rejectReason || profileData?.rejectReason || 'Check your profile and documents.',
          action: { label: 'Fix and send again', onPress: () => setFinishOpen(true) } }
    : verificationStatus === 'pending_review'
      ? { tone: 'blue', icon: 'time-outline', title: 'On review',
          text: 'We’re checking your profile and documents. You’ll get a notification when you’re approved, then you can go online.', action: null }
    : verificationStatus === 'verified' && !payoutsEnabled
      ? { tone: 'blue', icon: 'card-outline', title: 'You’re approved',
          text: 'One last step: add your bank account to get paid. Then go online and take your first order.',
          action: { label: 'Set up payouts', onPress: () => setPayoutsOpen(true) } }
    : verificationStatus === 'verified' && changedFields.length
      ? { tone: 'blue', icon: 'time-outline', title: 'Changes in review',
          text: `We’re checking your new ${changedFields.map(f => FIELD_NAMES[f] || f).join(' and ')}. Customers already see it, and you keep getting requests.`, action: null }
    : null;

  // Four groups by what they're for. Your Business: what customers see and book
  // by, in sign-up order (type, services, where, when, prices). Verification &
  // Payouts: what Pitwell needs before the provider works and gets paid, with
  // their statuses together so what's blocking shows at a glance.
  const menuSections = [
    {
      title: 'Your business',
      items: [
        {
          id: 'business',
          title: 'Service style',
          // Until it's confirmed in Finish registration: a default, not their choice.
          subtitle: regTodo('style') ? 'Choose how you work' : typeLabel,
          icon: 'profile-business',
          iconBg: '#F0F4FF',
          iconColor: ICON.primary,
          required: regTodo('style'),
        },
        {
          id: 'services',
          title: 'Services',
          subtitle: hasServices ? 'Manage your services' : 'Add the services you offer',
          icon: 'profile-services',
          iconBg: hasServices ? '#EFF6FF' : '#FFF7ED',
          iconColor: hasServices ? ICON.primary : ICON.warning,
          value: hasServices ? String(isDemoAccount ? 6 : servicesCount) : null,
          valueSub: hasServices ? 'Active' : null,
          required: !hasServices,
        },
        {
          id: 'radius',
          title: 'Location',
          // The address once it's set (a mobile provider's too), else what to do.
          subtitle: profileData?.address
            || (providerType === 'shop' || providerType === 'both' ? 'Shop address not set' : 'Set your address and service area'),
          icon: 'profile-location',
          iconBg: '#ECFDF5',
          iconColor: ICON.primary,
          value: !radiusShown || regTodo('area') ? null : `${savedRadius} mi`,
          valueColor: '#16A34A',
          required: needsRegistration ? regTodo('area') : needsAddress && !hasAddress,
        },
        {
          id: 'hours',
          title: 'Working hours',
          subtitle: hoursSummary || 'Set your working schedule',
          icon: 'profile-hours',
          iconBg: hasHours ? '#FFF3E8' : '#FFF7ED',
          iconColor: ICON.primary,
          required: !hasHours,
        },
        {
          id: 'pricing',
          title: 'Pricing',
          subtitle: 'Set your rates and service fees',
          icon: 'profile-pricing',
          iconBg: '#FFF7ED',
          iconColor: ICON.primary,
        },
      ],
    },
    {
      title: 'Verification & Payouts',
      items: [
        {
          id: 'trust',
          title: 'Documents',
          subtitle: docRow.subtitle,
          icon: 'profile-documents',
          iconBg: docRow.tone === 'ok' ? '#ECFDF5' : docRow.tone === 'bad' ? '#FEF2F2' : '#FFF7ED',
          iconColor: ICON.primary,
          value: docRow.value,
          valueColor: docRow.tone === 'ok' ? '#16A34A' : docRow.tone === 'bad' ? '#DC2626' : '#D97706',
          required: docRow.tone === 'todo',
        },
        {
          id: 'payouts',
          title: 'Payout & Banking',
          subtitle: 'Manage your bank account and withdrawals',
          icon: 'profile-payout',
          iconBg: '#ECFDF5',
          iconColor: ICON.primary,
        },
      ],
    },
    {
      title: 'App & Help',
      items: [
        {
          id: 'settings',
          title: 'App settings',
          subtitle: 'Notifications, location and navigation',
          icon: 'profile-settings',
          iconBg: '#F5F6F7',
          iconColor: ICON.primary,
        },
        {
          id: 'support',
          title: 'Help & Support',
          subtitle: 'Call us and common questions',
          icon: 'profile-support',
          iconBg: '#F5F6F7',
          iconColor: ICON.primary,
        },
        {
          id: 'privacy',
          title: 'Privacy policy',
          subtitle: 'How we handle your data',
          icon: 'profile-privacy',
          iconBg: '#F5F6F7',
          iconColor: ICON.primary,
        },
        {
          id: 'terms',
          title: 'Terms of service',
          subtitle: 'Rules and conditions of use',
          icon: 'profile-terms',
          iconBg: '#F5F6F7',
          iconColor: ICON.primary,
        },
      ],
    },
  ];


  // The screens of the registration steps. While Finish registration is open they're
  // rendered inside it, so on iOS they slide in over it (a window can't show over
  // another one opened from the same screen); otherwise here, for the Profile menu.
  const stepScreens = (
    <>
        <BusinessProfileScreen
          visible={businessOpen}
          providerType={providerType}
          confirm={!checked.includes('style') && !isDemoAccount}
          onClose={() => setBusinessOpen(false)}
          onSave={async ({ type }) => {
            if (!isDemoAccount) {
              try {
                const res = await authorizedFetch(`${API_URL}/profiles/${provider.id}`, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  // Towing only: its one service is Towing, so older services don't linger on the profile.
                  body: JSON.stringify({ type, setupChecked: ['style'], ...(type === 'tow' ? { services: ['Towing'] } : {}) }),
                });
                if (!res.ok) throw new Error('Server error');
              } catch {
                Alert.alert('Error', 'Could not save your service style. Check your connection.');
                return;
              }
            }
            const current = await loadPricing();
            await savePricing({ ...current, providerType: type });
            setProviderType(type);
            setBusinessOpen(false);
            loadProfileData();
          }}
        />
        <ServicesScreen visible={servicesOpen} onClose={() => { setServicesOpen(false); loadProfileData(); }} isDemoAccount={isDemoAccount} />
        <DocumentsScreen visible={trustOpen} onClose={() => { setTrustOpen(false); loadProfileData(); }} providerId={provider.id} isDemo={isDemoAccount} />
        <WorkingHoursScreen
          visible={hoursOpen}
          providerType={providerType}
          onClose={() => { setHoursOpen(false); loadProfileData(); }}
          onSave={(days, options) => setHoursSummary(getHoursSummary(days, options))}
        />
        <ServiceRadiusScreen
          visible={radiusOpen}
          onClose={() => { setRadiusOpen(false); loadProfileData(); }}
          onSave={r => { setSavedRadius(r); markChecked('area').then(loadProfileData); }}
          isDemoAccount={isDemoAccount}
          providerType={providerType}
          hasTowing={hasTowing}
        />
    </>
  );

  return (
    <View style={styles.container}>
      <ScrollView
        ref={scrollRef}
        style={styles.flex1}
        contentContainerStyle={styles.profileContent}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
      >
        <View style={styles.profileHeader}>
          <Text style={styles.profileTitle}>Profile</Text>
        </View>

        {networkError && (
          <TouchableOpacity style={styles.networkErrorBanner} activeOpacity={0.8} onPress={loadProfileData}>
            <AppIcon name="cloud-offline-outline" size={15} color="#B45309" />
            <Text style={styles.networkErrorText}>Could not connect to server. Tap to retry.</Text>
          </TouchableOpacity>
        )}

        {/* The whole card opens the account details, not only the chevron. */}
        <TouchableOpacity style={styles.profileHeroCard} activeOpacity={0.84} onPress={() => setAccountInfoOpen(true)} accessibilityRole="button" accessibilityLabel="Account details">
          {/* The logo, or the business initials without one. */}
          <ProviderLogo
            logoUrl={profileData?.logoUrl}
            style={styles.profileAvatar}
            fallback={(
              <Text style={styles.profileAvatarText}>
                {businessName ? businessName.trim().slice(0, 2).toUpperCase() : provider.initials}
              </Text>
            )}
          />
          <View style={styles.profileHeroInfo}>
            {loading && !businessName
              ? <View style={styles.skeletonName} />
              : (
                // Verified: the verified mark right by the name, as customers see it.
                // Otherwise what the review says, as a pill.
                <View style={styles.profileNameRow}>
                  <Text style={styles.profileName} numberOfLines={1}>{businessName || provider.company}</Text>
                {verificationStatus === 'verified' ? <VerifiedBadge size={18} /> : (
                <View style={[
                  styles.verifBadge,
                  verificationStatus === 'verified' && styles.verifBadgeVerified,
                  verificationStatus === 'pending_review' && styles.verifBadgePending,
                  (verificationStatus === 'rejected' || verificationStatus === 'suspended') && styles.verifBadgeBad,
                ]}>
                  <AppIcon
                    name={verificationStatus === 'pending_review' ? 'time-outline' : verificationStatus === 'suspended' ? 'pause-circle-outline' : verificationStatus === 'rejected' ? 'alert-circle-outline' : 'shield-outline'}
                    size={11}
                    color={verificationStatus === 'verified' ? '#16A34A' : verificationStatus === 'pending_review' ? '#D97706' : (verificationStatus === 'rejected' || verificationStatus === 'suspended') ? '#DC2626' : ICON.secondary}
                  />
                  <Text style={[
                    styles.verifBadgeText,
                    verificationStatus === 'verified' && styles.verifBadgeTextVerified,
                    verificationStatus === 'pending_review' && styles.verifBadgeTextPending,
                    (verificationStatus === 'rejected' || verificationStatus === 'suspended') && styles.verifBadgeTextBad,
                  ]}>
                    {verificationStatus === 'pending_review' ? 'Under review' : verificationStatus === 'suspended' ? 'Paused' : verificationStatus === 'rejected' ? 'Not approved' : 'Unverified'}
                  </Text>
                </View>
                )}
                </View>
              )
            }
            {loading && !businessName
              ? <View style={styles.skeletonSub} />
              : !!performance && (
                // Just the figures: Performance (in Account info) explains them.
                <View style={styles.profileStats}>
                  {performance.allTime?.rating?.average != null ? (
                    <>
                      <AppIcon name="star" size={12} color="#F5A524" />
                      <Text style={styles.profileStatStrong}>{performance.allTime.rating.average.toFixed(1)}</Text>
                      <Text style={styles.profileSub}>({performance.allTime.rating.count})</Text>
                    </>
                  ) : <Text style={styles.profileSub}>No ratings yet</Text>}
                  {performance.allTime?.acceptance?.rate != null && (
                    <>
                      <Text style={styles.profileSub}>·</Text>
                      <Text style={styles.profileStatStrong}>{performance.allTime.acceptance.rate}%</Text>
                      <Text style={styles.profileSub}>acceptance</Text>
                    </>
                  )}
                </View>
              )
            }
            {isDemoAccount && (
              <View style={styles.profileRatingRow}>
                <AppIcon name="star" size={13} color="#F5B301" />
                <Text style={styles.profileRatingText}>{provider.rating} rating</Text>
                <View style={styles.profileDot} />
                <Text style={styles.profileRatingText}>128 reviews</Text>
              </View>
            )}
            {!isDemoAccount && profileData?.reviews > 0 && (
              <View style={styles.profileRatingRow}>
                <AppIcon name="star" size={13} color="#F5B301" />
                <Text style={styles.profileRatingText}>{profileData.rating?.toFixed(1)} rating</Text>
                <View style={styles.profileDot} />
                <Text style={styles.profileRatingText}>{profileData.reviews} {profileData.reviews === 1 ? 'review' : 'reviews'}</Text>
              </View>
            )}
          </View>
          <View style={styles.heroEditBtn}>
            <AppIcon name="chevron-forward" size={17} color="#8A94A3" />
          </View>
        </TouchableOpacity>

        {/* What the review says: paused, not approved, documents to upload, changes being checked. */}
        {!!reviewCard && (
          <View style={[styles.reviewCard, styles[`reviewCard_${reviewCard.tone}`]]}>
            <View style={styles.reviewCardHead}>
              <AppIcon name={reviewCard.icon} size={20} color={{ red: '#DC2626', amber: '#D97706', blue: '#0053AD' }[reviewCard.tone]} />
              <Text style={styles.reviewCardTitle}>{reviewCard.title}</Text>
            </View>
            <Text style={styles.reviewCardText}>{reviewCard.text}</Text>
            {!!reviewCard.action && (
              <TouchableOpacity style={styles.reviewCardBtn} activeOpacity={0.85} onPress={reviewCard.action.onPress}>
                <Text style={styles.reviewCardBtnText}>{reviewCard.action.label}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Completion banner */}
        {needsRegistration && verificationStatus !== 'rejected' && (
          <TouchableOpacity ref={tourRef('finish-card')} style={styles.completionCard} activeOpacity={0.86} onPress={() => setFinishOpen(true)} accessibilityRole="button" accessibilityLabel={`Finish registration, ${regDone} of ${regRequired.length} done`}>
            <View style={styles.completionHeader}>
              <AppIcon name="rocket-outline" size={20} color="#D97706" />
              <Text style={styles.completionTitle}>Finish registration</Text>
              <Text style={styles.completionCount}>{regDone}/{regRequired.length}</Text>
            </View>
            <Text style={styles.completionSub}>
              {regDone === regRequired.length ? 'All set: send your profile for review.' : 'A few steps, then we review your profile and you can take orders.'}
            </Text>
            <View style={styles.progressBarBg}>
              <View style={[styles.progressBarFill, { width: `${(regDone / regRequired.length) * 100}%` }]} />
            </View>
            <View style={styles.reviewCardBtn}>
              <Text style={styles.reviewCardBtnText}>{regDone === regRequired.length ? 'Review & submit' : 'Continue'}</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* The app tour again (components/ProviderTour), under Finish registration. */}
        {!isDemoAccount && !!onReplayTour && (
          <TouchableOpacity style={styles.tourRow} activeOpacity={0.84} onPress={onReplayTour} accessibilityRole="button">
            <AppIcon name="information-circle-outline" size={20} color="#0053AD" />
            <View style={{ flex: 1 }}>
              <Text style={styles.tourRowTitle}>Replay the tour</Text>
              <Text style={styles.tourRowSub}>A 1-minute look at how Pitwell works</Text>
            </View>
            <AppIcon name="chevron-forward" size={16} color="#C8CDD4" />
          </TouchableOpacity>
        )}

        {/* Availability toggle */}
        <View style={[styles.profileStatusCard, !canGoOnline && styles.profileStatusCardDisabled]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileStatusTitle}>Availability</Text>
            <Text style={styles.profileStatusMeta}>
              {!profileComplete
                ? 'Complete your profile to go online'
                : !canGoOnline
                ? (verificationStatus === 'pending_review' ? 'Waiting on account review' : verificationStatus === 'suspended' ? 'Account paused' : verificationStatus === 'rejected' ? 'Not approved yet' : 'Verify your account to go online')
                : online ? 'You are visible for new requests' : 'You are not receiving requests'}
            </Text>
          </View>
          {/* The same pill as on Home (components/OnlinePill). */}
          <OnlinePill online={online} locked={!canGoOnline} onPress={() => handleSetOnline(!online)} />
        </View>

        {menuSections.map(section => (
          <View key={section.title} style={styles.menuSection}>
            <Text style={styles.menuSectionTitle}>{section.title}</Text>
            <View style={styles.menuList}>
              {section.items.map((item, idx) => (
                <View key={item.id}>
                  <MenuItem
                    // Until Submit for review, the required steps are done in Finish registration only (2027-01-02).
                    item={needsRegistration && (REGISTRATION_MENU.includes(item.id) || AFTER_SUBMIT_MENU.includes(item.id))
                      ? { ...item, locked: true, required: false, value: null, valueSub: null,
                          subtitle: REGISTRATION_MENU.includes(item.id) ? 'Set up in Finish registration' : 'Available after you send your profile for review' }
                      : item}
                    onPress={
                      item.id === 'reviews'     ? () => setReviewsOpen(true) :
                      item.id === 'services'    ? () => setServicesOpen(true) :
                      item.id === 'radius'      ? () => setRadiusOpen(true) :
                      item.id === 'trust'       ? () => setTrustOpen(true) :
                      item.id === 'hours'       ? () => setHoursOpen(true) :
                      item.id === 'business'    ? () => setBusinessOpen(true) :
                      item.id === 'payouts'     ? () => setPayoutsOpen(true) :
                      item.id === 'settings'    ? () => setSettingsOpen(true) :
                      item.id === 'pricing'     ? () => setPricingOpen(true) :
                      // The published documents, as in the customer app (legal.js).
                      item.id === 'privacy'     ? () => openLegal('privacy') :
                      item.id === 'terms'       ? () => openLegal('terms') :
                      // Not ready yet: a temporary page (screens/ComingSoonScreen).
                      item.id === 'support'     ? () => setHelpOpen(true) :
                      undefined
                    }
                  />
                  {idx < section.items.length - 1 && <View style={styles.menuSep} />}
                </View>
              ))}
            </View>
          </View>
        ))}

        {/* Sign out */}
        <TouchableOpacity
          style={styles.logoutCard}
          activeOpacity={0.84}
          onPress={() => {
            Alert.alert('Sign out', 'Are you sure you want to sign out?', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out', style: 'destructive', onPress: () => onLogout?.() },
            ]);
          }}
        >
          <AppIcon name="profile-sign-out" size={24} color="#0053AD" />
          <Text style={styles.logoutText}>Sign out</Text>
        </TouchableOpacity>

        {/* Version */}
        <Text style={styles.versionText}>PITWELL Provider v{Constants.expoConfig?.version || '1.0.0'}</Text>


      </ScrollView>

      <ComingSoonScreen page={comingSoon} onClose={() => setComingSoon(null)} />
      <AccountInfoScreen
        visible={accountInfoOpen}
        onClose={() => setAccountInfoOpen(false)}
        isDemoAccount={isDemoAccount}
        onLogout={onLogout}
        onLogoChange={(logoUrl) => setProfileData(prev => (prev ? { ...prev, logoUrl } : prev))}
        onProfileChange={(patch) => {
          if (patch.businessName !== undefined) setBusinessName(patch.businessName);
          setProfileData(prev => (prev ? { ...prev, ...patch } : prev));
        }}
      />
      <ReviewsScreen visible={reviewsOpen} onClose={() => setReviewsOpen(false)} isDemo={isDemoAccount} />
      <FinishRegistrationScreen
        visible={finishOpen}
        onClose={() => setFinishOpen(false)}
        items={registrationItems}
        onSubmit={submitForReview}
        submitting={submitting}
        status={verificationStatus}
      >
        {finishOpen ? stepScreens : null}
      </FinishRegistrationScreen>
      {finishOpen ? null : stepScreens}
      {/* Closing Payouts re-reads the profile (after Stripe the card and Online unlock). */}
      <PayoutsScreen visible={payoutsOpen} onClose={() => { setPayoutsOpen(false); onPayoutsClosed?.(); }} isDemo={isDemoAccount} />
      <PricingScreen visible={pricingOpen} onClose={() => setPricingOpen(false)} isDemoAccount={isDemoAccount} />
      <HelpSupportScreen visible={helpOpen} onClose={() => setHelpOpen(false)} shortId={isDemoAccount ? null : profileData?.shortId} />
      <AppSettingsScreen
        visible={settingsOpen}
        onClose={() => { setSettingsOpen(false); loadProfileData(); }}
      />
    </View>
  );
}

// The Profile menu items that are Finish registration steps.
const REGISTRATION_MENU = ['business', 'services', 'radius', 'hours', 'trust'];
// Service style names (backend type; 'tow' = towing only, 2027-01-02).
const TYPE_LABEL = { mobile: 'Mobile Service', shop: 'Repair Shop', both: 'Mobile & Shop', tow: 'Towing' };
// Locked too until Submit for review, though not a registration step.
const AFTER_SUBMIT_MENU = ['pricing', 'payouts'];

function MenuItem({ item, onPress }) {
  return (
    <TouchableOpacity
      style={[styles.menuItem, item.required && styles.menuItemRequired, item.locked && styles.menuItemLocked]}
      activeOpacity={0.84}
      disabled={!!item.locked}
      accessibilityState={{ disabled: !!item.locked }}
      onPress={onPress || (() => Alert.alert(item.title, 'This feature is coming soon.'))}
    >
      {/* No background, in the bottom menu's style and ink; orange only for a
          required step that isn't done. */}
      <View style={styles.menuIcon}>
        <AppIcon name={item.icon} size={28} color={item.required ? '#D97706' : '#001941'} />
      </View>
      <View style={styles.menuInfo}>
        <View style={styles.menuTitleRow}>
          <Text style={styles.menuTitle}>{item.title}</Text>
          {item.required && (
            <View style={styles.requiredBadge}>
              <Text style={styles.requiredBadgeText}>Required</Text>
            </View>
          )}
        </View>
        <Text style={styles.menuSubtitle}>{item.subtitle}</Text>
      </View>
      {item.value ? (
        <View style={styles.menuRight}>
          <View style={styles.menuValueRow}>
            <Text style={[styles.menuValue, item.valueColor && { color: item.valueColor }]}>{item.value}</Text>
            {item.valueStar && <AppIcon name="star" size={12} color="#F5B301" style={{ marginLeft: 3, marginTop: 1 }} />}
          </View>
          {item.valueSub && <Text style={styles.menuValueSub}>{item.valueSub}</Text>}
        </View>
      ) : null}
      <AppIcon name="chevron-forward" size={17} color={item.required ? '#D97706' : '#8A94A3'} style={{ marginLeft: 6 }} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  flex1: { flex: 1 },
  profileContent: { paddingHorizontal: 15, paddingTop: 18, paddingBottom: 112, backgroundColor: '#FFFFFF' },
  profileHeader: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  profileTitle: { color: '#001941', fontSize: 27, lineHeight: 32, fontWeight: '700' },
  profileHeroCard: { borderRadius: 8, borderWidth: 1, borderColor: '#ECEEF0', backgroundColor: '#F2F5F9', flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 10 },
  profileAvatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#001941', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  profileAvatarText: { color: '#FFFFFF', fontSize: 18, lineHeight: 22, fontWeight: '900' },
  profileHeroInfo: { flex: 1, minWidth: 0 },
  heroEditBtn: { alignItems: 'center', justifyContent: 'center', flexShrink: 0, paddingHorizontal: 4 },
  profileName: { color: '#001941', fontSize: 18, lineHeight: 23, fontWeight: '700', flexShrink: 1 },
  profileSub: { color: '#5E646D', fontSize: 12, lineHeight: 16, fontWeight: '600' },
  profileStats: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3, alignSelf: 'flex-start' },
  profileStatStrong: { color: '#001941', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  networkErrorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFFBEB', borderRadius: 10, borderWidth: 1, borderColor: '#FDE68A',
    paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10,
  },
  networkErrorText: { color: '#B45309', fontSize: 12, fontWeight: '600', flex: 1 },
  skeletonName: { height: 18, width: 140, borderRadius: 6, backgroundColor: '#E4E6EA', marginBottom: 6 },
  skeletonSub: { height: 12, width: 100, borderRadius: 4, backgroundColor: '#ECEEF0' },
  profileRatingRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 7 },
  profileNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  verifBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20, backgroundColor: '#F2F5F9', borderWidth: 1, borderColor: '#E5E7EB' },
  verifBadgeVerified: { backgroundColor: 'rgba(22,163,74,0.08)', borderColor: 'rgba(22,163,74,0.2)' },
  verifBadgePending: { backgroundColor: 'rgba(217,119,6,0.08)', borderColor: 'rgba(217,119,6,0.2)' },
  verifBadgeText: { fontSize: 11, fontWeight: '700', color: '#9CA3AF' },
  verifBadgeTextVerified: { color: '#16A34A' },
  verifBadgeTextPending: { color: '#D97706' },
  verifBadgeBad: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  verifBadgeTextBad: { color: '#DC2626' },
  reviewCard: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 10 },
  reviewCard_red: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  reviewCard_amber: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  reviewCard_blue: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
  reviewCardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  reviewCardTitle: { color: '#001941', fontSize: 15, fontWeight: '700', flex: 1 },
  reviewCardText: { color: '#3B4350', fontSize: 13.5, lineHeight: 19 },
  reviewCardBtn: { alignSelf: 'flex-start', marginTop: 10, height: 38, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#0053AD', justifyContent: 'center' },
  reviewCardBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  profileRatingText: { color: '#5E646D', fontSize: 11, lineHeight: 14, fontWeight: '600' },
  profileDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#C8CDD4' },

  tourRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', paddingVertical: 12, paddingHorizontal: 14, marginBottom: 10 },
  tourRowTitle: { fontSize: 15, fontWeight: '700', color: '#001941' },
  tourRowSub: { fontSize: 13, color: '#5E646D', marginTop: 1 },
  completionCard: { backgroundColor: '#FFFBEB', borderRadius: 12, borderWidth: 1, borderColor: '#FDE68A', padding: 14, marginBottom: 10 },
  completionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  completionTitle: { color: '#92400E', fontSize: 14, fontWeight: '700', flex: 1 },
  completionCount: { color: '#D97706', fontSize: 13, fontWeight: '700' },
  completionSub: { color: '#78350F', fontSize: 12, marginBottom: 10 },
  progressBarBg: { height: 4, backgroundColor: '#FDE68A', borderRadius: 2, marginBottom: 12 },
  progressBarFill: { height: 4, backgroundColor: '#D97706', borderRadius: 2 },
  completionStep: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#FDE68A' },
  completionStepText: { color: '#92400E', fontSize: 13, fontWeight: '500', flex: 1 },
  completionStepDone: { color: '#16A34A', textDecorationLine: 'line-through' },

  profileStatusCard: { minHeight: 70, borderRadius: 8, borderWidth: 1, borderColor: '#ECEEF0', backgroundColor: '#F2F5F9', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: 12, marginBottom: 10 },
  profileStatusCardDisabled: { opacity: 0.7 },
  profileStatusTitle: { color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '700' },
  profileStatusMeta: { color: '#5E646D', fontSize: 11, lineHeight: 15, fontWeight: '600', marginTop: 2 },
  profileStatusToggle: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  profileStatusText: { color: '#5E646D', fontSize: 13, lineHeight: 16, fontWeight: '700' },
  profileStatusTextOnline: { color: '#128A3A' },
  profileOnlineSwitch: { transform: [{ scaleX: 0.72 }, { scaleY: 0.72 }], marginLeft: -3 },

  menuSection: { marginBottom: 6, marginTop: 18 },
  menuSectionTitle: { color: '#5E646D', fontSize: 11, fontWeight: '700', marginBottom: 8, marginLeft: 2 },
  menuList: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#ECEEF0', overflow: 'hidden' },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, gap: 10 },
  menuItemRequired: { backgroundColor: '#FFFBEB' },
  menuItemLocked: { opacity: 0.45 },
  menuSep: { height: 1, backgroundColor: '#F0F1F3', marginLeft: 62 },
  menuIcon: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  menuInfo: { flex: 1, minWidth: 0 },
  menuTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  menuTitle: { color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '700' },
  menuSubtitle: { color: '#5E646D', fontSize: 12, lineHeight: 16, fontWeight: '500', marginTop: 2 },
  menuRight: { alignItems: 'flex-end', flexShrink: 0 },
  menuValueRow: { flexDirection: 'row', alignItems: 'center' },
  menuValue: { color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '700' },
  menuValueSub: { color: '#5E646D', fontSize: 11, lineHeight: 14, fontWeight: '500', marginTop: 1 },
  requiredBadge: { backgroundColor: '#FEF3C7', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  requiredBadgeText: { color: '#D97706', fontSize: 10, fontWeight: '700' },
  versionText: { color: '#C4C9D4', fontSize: 12, fontWeight: '500', textAlign: 'center', marginTop: 16, marginBottom: 4 },
  logoutCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#ECEEF0', paddingVertical: 16, marginTop: 20 },
  logoutText: { color: '#0053AD', fontSize: 15, fontWeight: '700' },
});
