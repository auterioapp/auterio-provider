import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Platform,
  ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authorizedFetch } from '../apiClient';
import { API_URL } from '../constants';
import { useProvider } from '../ProviderContext';
import { savePricing, DEFAULT_PRICING } from '../utils/pricingStore';
import { deviceTimeZone } from '../utils/timeZone';

// ── Services data (labels must match ServicesScreen exactly) ──────────────────

import { VEHICLE_CLASSES, ALL_VEHICLE_CLASS_IDS } from '../utils/vehicleClasses';
import AddressAutocomplete from '../components/AddressAutocomplete';
import RadiusSlider from '../components/RadiusSlider';

const MOBILE_SERVICES = [
  { id: 'towing',      title: 'Towing',           icon: 'car-outline' },
  { id: 'jump_start',  title: 'Jump Start',       icon: 'battery-charging-outline' },
  { id: 'flat_tire',   title: 'Flat Tire Change', icon: 'disc-outline' },
  { id: 'lockout',     title: 'Lockout Service',  icon: 'lock-closed-outline' },
  { id: 'fuel',        title: 'Fuel Delivery',    icon: 'flame-outline' },
  { id: 'trailer_repair', title: 'Trailer Repair', icon: 'cube-outline' },
  { id: 'reefer',      title: 'Reefer Service',   icon: 'snow-outline' },
];

const SHOP_CATEGORIES = [
  { id: 'oil',              label: 'Oil & Fluids',          icon: 'water-outline' },
  { id: 'brakes',           label: 'Brakes',                icon: 'radio-button-on-outline' },
  { id: 'tires',            label: 'Tires',                 icon: 'disc-outline' },
  { id: 'engine',           label: 'Engine',                icon: 'construct-outline' },
  { id: 'electrical',       label: 'Electrical',            icon: 'flash-outline' },
  { id: 'ac',               label: 'AC & Heating',          icon: 'thermometer-outline' },
  { id: 'suspension',       label: 'Suspension & Steering', icon: 'git-branch-outline' },
  { id: 'exhaust',          label: 'Exhaust',               icon: 'cloud-outline' },
  { id: 'diagnostics_shop', label: 'Diagnostics',           icon: 'speedometer-outline' },
];

// ── Working hours — all days off by default ───────────────────────────────────

const WIZARD_DAYS = [
  { id: 'mon', label: 'Monday',    enabled: false, startH: 8, startM: 0, startP: 'AM', endH: 6, endM: 0, endP: 'PM' },
  { id: 'tue', label: 'Tuesday',   enabled: false, startH: 8, startM: 0, startP: 'AM', endH: 6, endM: 0, endP: 'PM' },
  { id: 'wed', label: 'Wednesday', enabled: false, startH: 8, startM: 0, startP: 'AM', endH: 6, endM: 0, endP: 'PM' },
  { id: 'thu', label: 'Thursday',  enabled: false, startH: 8, startM: 0, startP: 'AM', endH: 6, endM: 0, endP: 'PM' },
  { id: 'fri', label: 'Friday',    enabled: false, startH: 8, startM: 0, startP: 'AM', endH: 6, endM: 0, endP: 'PM' },
  { id: 'sat', label: 'Saturday',  enabled: false, startH: 9, startM: 0, startP: 'AM', endH: 3, endM: 0, endP: 'PM' },
  { id: 'sun', label: 'Sunday',    enabled: false, startH: 9, startM: 0, startP: 'AM', endH: 3, endM: 0, endP: 'PM' },
];

function uiTimeToApi(h, m, p) {
  let hh = h % 12;
  if (p === 'PM') hh += 12;
  return `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function fmtTime(h, m, p) {
  return `${h}:${String(m).padStart(2, '0')} ${p}`;
}

// ── Step 1: Business Type ─────────────────────────────────────────────────────

function Step1_BusinessType({ value, onChange }) {
  const options = [
    { id: 'mobile', icon: 'car-outline',            title: 'Mobile', desc: 'You travel to the customer' },
    { id: 'shop',   icon: 'business-outline',        title: 'Shop',   desc: 'Customer comes to you' },
    { id: 'both',   icon: 'swap-horizontal-outline', title: 'Both',   desc: 'Mobile and shop' },
  ];
  return (
    <View style={s.stepContent}>
      <Text style={s.stepTitle}>How do you operate?</Text>
      <Text style={s.stepDesc}>
        This determines what services you can offer and how customers find you.
      </Text>
      <View style={s.typeOptions}>
        {options.map(opt => {
          const sel = value === opt.id;
          return (
            <TouchableOpacity
              key={opt.id}
              style={[s.typeCard, sel && s.typeCardSel]}
              activeOpacity={0.8}
              onPress={() => onChange(opt.id)}
            >
              <View style={[s.typeIconWrap, sel && s.typeIconWrapSel]}>
                <Ionicons name={opt.icon} size={26} color={sel ? '#0053AD' : '#5E646D'} />
              </View>
              <Text style={[s.typeTitle, sel && s.typeTitleSel]}>{opt.title}</Text>
              <Text style={s.typeCardDesc}>{opt.desc}</Text>
              {sel && (
                <View style={s.typeCheck}>
                  <Ionicons name="checkmark-circle" size={18} color="#0053AD" />
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

// ── Step 2: Services ──────────────────────────────────────────────────────────

function ServiceToggleRow({ id, icon, label, on, onPress }) {
  return (
    <TouchableOpacity
      key={id}
      style={[s.svcRow, on && s.svcRowOn]}
      activeOpacity={0.8}
      onPress={onPress}
    >
      <View style={[s.svcIcon, on && s.svcIconOn]}>
        <Ionicons name={icon} size={20} color={on ? '#0053AD' : '#5E646D'} />
      </View>
      <Text style={[s.svcTitle, on && s.svcTitleOn]}>{label}</Text>
      <View style={[s.checkbox, on && s.checkboxOn]}>
        {on && <Ionicons name="checkmark" size={13} color="#fff" />}
      </View>
    </TouchableOpacity>
  );
}

function Step2_Services({ providerType, mobileEnabled, shopEnabled, onMobileToggle, onShopToggle, vehicleClasses, onVehicleToggle }) {
  const showMobile = providerType === 'mobile' || providerType === 'both';
  const showShop   = providerType === 'shop'   || providerType === 'both';
  return (
    <View style={s.stepContent}>
      <Text style={s.stepTitle}>What services do you offer?</Text>
      <Text style={s.stepDesc}>Select at least one to continue.</Text>

      <Text style={s.sectionLabel}>Vehicles you service</Text>
      {VEHICLE_CLASSES.map(item => (
        <ServiceToggleRow key={item.id} id={item.id} icon={item.icon} label={item.title} on={vehicleClasses.has(item.id)} onPress={() => onVehicleToggle(item.id)} />
      ))}

      {showMobile && (
        <>
          <Text style={[s.sectionLabel, { marginTop: 20 }]}>Roadside & Mobile</Text>
          {MOBILE_SERVICES.map(svc => (
            <ServiceToggleRow key={svc.id} id={svc.id} icon={svc.icon} label={svc.title} on={mobileEnabled.has(svc.id)} onPress={() => onMobileToggle(svc.id)} />
          ))}
          <Text style={[s.sectionLabel, { marginTop: 20 }]}>Repair Categories</Text>
          <Text style={s.stepDesc}>Same categories as a shop offers — pick what you can actually do on-site.</Text>
          {SHOP_CATEGORIES.map(cat => (
            <ServiceToggleRow key={cat.id} id={cat.id} icon={cat.icon} label={cat.label} on={mobileEnabled.has(cat.id)} onPress={() => onMobileToggle(cat.id)} />
          ))}
        </>
      )}

      {showShop && (
        <>
          {providerType === 'both' && (
            <Text style={[s.sectionLabel, { marginTop: 20 }]}>Shop Categories</Text>
          )}
          {SHOP_CATEGORIES.map(cat => (
            <ServiceToggleRow key={cat.id} id={cat.id} icon={cat.icon} label={cat.label} on={shopEnabled.has(cat.id)} onPress={() => onShopToggle(cat.id)} />
          ))}
        </>
      )}
    </View>
  );
}

// ── Step 3: Working Hours ─────────────────────────────────────────────────────

function Step3_Hours({ days, onToggle }) {
  return (
    <View style={s.stepContent}>
      <Text style={s.stepTitle}>When are you available?</Text>
      <Text style={s.stepDesc}>Enable at least one day. You can adjust exact times later in your profile.</Text>
      {days.map((day, i) => (
        <View key={day.id} style={s.dayRow}>
          <Switch
            value={day.enabled}
            onValueChange={() => onToggle(i)}
            trackColor={{ false: '#E5E7EB', true: '#0053AD' }}
            thumbColor="#fff"
          />
          <View style={s.dayInfo}>
            <Text style={[s.dayLabel, !day.enabled && s.dayLabelOff]}>{day.label}</Text>
            {day.enabled && (
              <Text style={s.dayTime}>
                {fmtTime(day.startH, day.startM, day.startP)} – {fmtTime(day.endH, day.endM, day.endP)}
              </Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

// ── Step 4: Service Zone ──────────────────────────────────────────────────────

function Step4_Zone({ providerType, radius, onRadiusChange, address, onAddressChange, onAddressPick, onAddressFocus }) {
  const showRadius  = providerType === 'mobile' || providerType === 'both';
  const showAddress = providerType === 'shop'   || providerType === 'both';
  return (
    <View style={s.stepContent}>
      <Text style={s.stepTitle}>Where do you serve?</Text>
      <Text style={s.stepDesc}>
        {showRadius && showAddress
          ? 'Set your travel radius and enter your shop address.'
          : showRadius
          ? 'Set the radius you are willing to travel to customers.'
          : 'Enter your shop address so customers can find you.'}
      </Text>

      {showRadius && (
        <View style={s.zoneCard}>
          <View style={s.radiusHead}>
            <Text style={[s.zoneCardLabel, s.radiusLabel]}>Service radius</Text>
            <Text style={s.radiusValue}>{radius} mi</Text>
          </View>
          <RadiusSlider value={radius} onChange={onRadiusChange} min={5} max={100} />
          <Text style={s.radiusHint}>Orders beyond this radius won't be shown to you</Text>
        </View>
      )}

      {showAddress && (
        <View style={[s.zoneCard, showRadius && { marginTop: 14 }]}>
          <Text style={s.zoneCardLabel}>
            Shop address (required)
          </Text>
          {/* Suggestions while typing; a pick brings the exact spot too. */}
          <AddressAutocomplete
            value={address}
            onChangeText={onAddressChange}
            onPick={onAddressPick}
            onFocus={onAddressFocus}
            onSuggestions={onAddressFocus}
            placeholder="123 Main St, City, State"
          />
        </View>
      )}
    </View>
  );
}

// ── Wizard ────────────────────────────────────────────────────────────────────

function ReviewRow({ icon, title, value, onEdit }) {
  return (
    <View style={s.reviewRow}>
      <View style={s.reviewIcon}><Ionicons name={icon} size={19} color="#0053AD" /></View>
      <View style={s.reviewInfo}>
        <Text style={s.reviewTitle}>{title}</Text>
        <Text style={s.reviewValue}>{value}</Text>
      </View>
      <TouchableOpacity onPress={onEdit} style={s.reviewEdit}><Text style={s.reviewEditText}>Edit</Text></TouchableOpacity>
    </View>
  );
}

function Step5_Review({ providerType, services, vehicles, days, radius, address, onEdit }) {
  const typeLabel = providerType === 'mobile' ? 'Mobile Provider' : providerType === 'shop' ? 'Shop / Service Center' : 'Mobile + Shop';
  const activeDays = days.filter(day => day.enabled).map(day => day.label.slice(0, 3)).join(', ');
  const area = providerType === 'mobile' ? `${radius} mile service radius` : providerType === 'shop' ? address : `${radius} mile radius · ${address || 'No shop address'}`;
  return (
    <View style={s.stepContent}>
      <Text style={s.stepTitle}>Review your profile</Text>
      <Text style={s.stepDesc}>Confirm these details before submitting your provider profile for review.</Text>
      <View style={s.reviewCard}>
        <ReviewRow icon="business-outline" title="Business type" value={typeLabel} onEdit={() => onEdit(1)} />
        <ReviewRow icon="car-sport-outline" title="Vehicles" value={vehicles.join(', ')} onEdit={() => onEdit(2)} />
        <ReviewRow icon="construct-outline" title="Services" value={services.join(', ')} onEdit={() => onEdit(2)} />
        <ReviewRow icon="time-outline" title="Availability" value={activeDays} onEdit={() => onEdit(3)} />
        <ReviewRow icon="location-outline" title="Service area" value={area} onEdit={() => onEdit(4)} />
      </View>
      <View style={s.reviewNotice}>
        <Ionicons name="shield-checkmark-outline" size={18} color="#008DDC" />
        <Text style={s.reviewNoticeText}>You can update these details later from your profile.</Text>
      </View>
    </View>
  );
}

const TOTAL_STEPS = 5;

export default function ProviderSetupScreen({ onComplete, onSkip }) {
  const { provider } = useProvider();
  const [step, setStep]                   = useState(1);
  const [saving, setSaving]               = useState(false);

  const [providerType, setProviderType]   = useState('mobile');
  const [mobileEnabled, setMobileEnabled] = useState(new Set());
  const [shopEnabled, setShopEnabled]     = useState(new Set());
  const [vehicleClasses, setVehicleClasses] = useState(new Set(['light']));
  const [days, setDays]                   = useState(WIZARD_DAYS.map(d => ({ ...d })));
  const [radius, setRadius]               = useState(18);
  const [address, setAddress]             = useState('');
  // The picked suggestion's coordinates ({ lat, lng }), cleared when the text is edited.
  const [addressSpot, setAddressSpot]     = useState(null);
  // While the keyboard is up the Continue bar steps aside (it would cover the
  // address suggestions); the field and its list are scrolled into view.
  const [keyboardOpen, setKeyboardOpen]   = useState(false);
  const scrollRef = useRef(null);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const scrollToEnd = () => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 250);

  const toggleDay = (i) =>
    setDays(prev => prev.map((d, idx) => idx === i ? { ...d, enabled: !d.enabled } : d));

  const toggleMobile = (id) =>
    setMobileEnabled(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const toggleVehicle = (id) =>
    setVehicleClasses(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const toggleShop = (id) =>
    setShopEnabled(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const canProceed = () => {
    if (step === 1) return true;
    if (step === 2) return (mobileEnabled.size + shopEnabled.size) > 0 && vehicleClasses.size > 0;
    if (step === 3) return days.some(d => d.enabled);
    // A shop (alone or with mobile work) needs its address: customers book visits there,
    // and the server won't take the profile for review without it.
    if (step === 4) return providerType === 'mobile' || address.trim().length > 0;
    if (step === 5) return true;
    return false;
  };

  const buildServices = () => {
    const isMobile = providerType === 'mobile' || providerType === 'both';
    const isShop   = providerType === 'shop'   || providerType === 'both';
    const mobile     = isMobile ? MOBILE_SERVICES.filter(sv => mobileEnabled.has(sv.id)).map(sv => sv.title) : [];
    const mobileCats = isMobile ? SHOP_CATEGORIES.filter(c => mobileEnabled.has(c.id)).map(c => `${c.label} (Mobile)`) : [];
    const shop        = isShop   ? SHOP_CATEGORIES.filter(c  => shopEnabled.has(c.id)).map(c => c.label)      : [];
    return [...mobile, ...mobileCats, ...shop];
  };

  const buildSchedule = () => {
    const apiDays = {};
    days.forEach(day => {
      apiDays[day.id] = {
        enabled: day.enabled,
        open:  uiTimeToApi(day.startH, day.startM, day.startP),
        close: uiTimeToApi(day.endH,   day.endM,   day.endP),
      };
    });
    return { days: apiDays };
  };

  const handleNext = async () => {
    if (saving) return;
    setSaving(true);
    try {
      if (step === 1) {
        await savePricing({ ...DEFAULT_PRICING, providerType });
        const res = await authorizedFetch(`${API_URL}/profiles/${provider.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: providerType }),
        });
        if (!res.ok) throw new Error('Could not save business type');
        setStep(2);

      } else if (step === 2) {
        const res = await authorizedFetch(`${API_URL}/profiles/${provider.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ services: buildServices(), vehicleClasses: ALL_VEHICLE_CLASS_IDS.filter(id => vehicleClasses.has(id)) }),
        });
        if (!res.ok) throw new Error('Could not save services');
        setStep(3);

      } else if (step === 3) {
        const res = await authorizedFetch(`${API_URL}/schedules/${provider.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...buildSchedule(), timezone: deviceTimeZone() }),
        });
        if (!res.ok) throw new Error('Could not save schedule');
        setStep(4);

      } else if (step === 4) {
        await AsyncStorage.setItem('@service_radius', String(radius));
        {
          const res = await authorizedFetch(`${API_URL}/profiles/${provider.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              serviceRadius: radius,
              ...(address.trim() ? { address: address.trim() } : {}),
              // A picked suggestion's spot; without one the server looks the address up.
              ...(address.trim() && addressSpot ? { location: addressSpot } : {}),
            }),
          });
          if (!res.ok) throw new Error('Could not save service area');
        }
        setStep(5);
      } else if (step === 5) {
        await onComplete();
      }
    } catch (e) {
      Alert.alert('Error', e.message || 'Could not save. Check your connection.');
    } finally {
      setSaving(false);
    }
  };

  const totalSelected = mobileEnabled.size + shopEnabled.size;
  const enabledDays   = days.filter(d => d.enabled).length;

  return (
    <View style={s.container}>
      {/* Header */}
      <View style={s.header}>
        <View style={s.headerSide}>
          {step > 1 && (
            <TouchableOpacity style={s.backBtn} onPress={() => setStep(p => p - 1)} disabled={saving}>
              <Ionicons name="arrow-back" size={22} color="#001941" />
            </TouchableOpacity>
          )}
        </View>

        <View style={s.headerCenter}>
          <Text style={s.headerStepText}>Step {step + 2} of 7</Text>
          <View style={s.dots}>
            {Array.from({ length: TOTAL_STEPS }, (_, i) => (
              <View key={i} style={[s.dot, i + 1 === step && s.dotActive, i + 1 < step && s.dotDone]} />
            ))}
          </View>
        </View>

        <View style={s.headerSide}>
          {step === 1 && onSkip && (
            <TouchableOpacity onPress={onSkip}>
              <Text style={s.skipText}>Skip</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Content */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={s.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {step === 1 && <Step1_BusinessType value={providerType} onChange={setProviderType} />}
          {step === 2 && (
            <Step2_Services
              providerType={providerType}
              mobileEnabled={mobileEnabled}
              shopEnabled={shopEnabled}
              onMobileToggle={toggleMobile}
              onShopToggle={toggleShop}
              vehicleClasses={vehicleClasses}
              onVehicleToggle={toggleVehicle}
            />
          )}
          {step === 3 && <Step3_Hours days={days} onToggle={toggleDay} />}
          {step === 4 && (
            <Step4_Zone
              providerType={providerType}
              radius={radius}
              onRadiusChange={setRadius}
              address={address}
              onAddressChange={(text) => { setAddress(text); setAddressSpot(null); }}
              onAddressPick={(place) => setAddressSpot({ lat: place.latitude, lng: place.longitude })}
              onAddressFocus={scrollToEnd}
            />
          )}
          {step === 5 && (
            <Step5_Review
              providerType={providerType}
              services={buildServices()}
              vehicles={VEHICLE_CLASSES.filter(item => vehicleClasses.has(item.id)).map(item => item.title)}
              days={days}
              radius={radius}
              address={address}
              onEdit={setStep}
            />
          )}
        </ScrollView>

        {/* Footer (out of the way while typing) */}
        {!keyboardOpen && (
        <View style={s.footer}>
          {step === 2 && (
            <Text style={s.hint}>
              {vehicleClasses.size === 0
                ? 'Select at least one type of vehicle'
                : totalSelected === 0
                ? 'Select at least one service'
                : `${totalSelected} service${totalSelected !== 1 ? 's' : ''} selected`}
            </Text>
          )}
          {step === 3 && (
            <Text style={s.hint}>
              {enabledDays === 0
                ? 'Enable at least one day'
                : `${enabledDays} day${enabledDays !== 1 ? 's' : ''} selected`}
            </Text>
          )}

          <TouchableOpacity
            style={[s.nextBtn, (!canProceed() || saving) && s.nextBtnOff]}
            onPress={handleNext}
            disabled={!canProceed() || saving}
            activeOpacity={0.88}
          >
            {saving
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text style={s.nextBtnText}>{step === TOTAL_STEPS ? 'Submit for Review' : 'Continue'}</Text>}
          </TouchableOpacity>
        </View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },

  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 80, paddingBottom: 16,
    borderBottomWidth: 1, borderBottomColor: '#F3F4F6',
  },
  headerSide: { width: 44 },
  headerCenter: { flex: 1, alignItems: 'center' },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerStepText: { fontSize: 12, fontWeight: '600', color: '#5E646D', marginBottom: 6 },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#E5E7EB' },
  dotActive: { width: 24, backgroundColor: '#0053AD' },
  dotDone: { backgroundColor: '#0053AD', opacity: 0.35 },
  skipText: { color: '#9CA3AF', fontSize: 13, fontWeight: '600' },

  scroll: { padding: 24, paddingBottom: 32 },

  stepContent: {},
  stepTitle: { fontSize: 24, fontWeight: '800', color: '#111827', marginBottom: 8 },
  stepDesc: { fontSize: 14, color: '#5E646D', lineHeight: 20, marginBottom: 24 },
  sectionLabel: {
    fontSize: 12, fontWeight: '700', color: '#374151',
    textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10,
  },

  // Business type
  typeOptions: { flexDirection: 'row', gap: 10 },
  typeCard: {
    flex: 1, backgroundColor: '#F9FAFB', borderRadius: 14,
    padding: 14, alignItems: 'center', gap: 8,
    borderWidth: 2, borderColor: 'transparent',
  },
  typeCardSel: { backgroundColor: 'rgba(0,83,173,0.05)', borderColor: '#0053AD' },
  typeIconWrap: {
    width: 52, height: 52, borderRadius: 14,
    backgroundColor: '#F3F4F6', alignItems: 'center', justifyContent: 'center',
  },
  typeIconWrapSel: { backgroundColor: 'rgba(0,83,173,0.12)' },
  typeTitle: { fontSize: 14, fontWeight: '700', color: '#374151' },
  typeTitleSel: { color: '#0053AD' },
  typeCardDesc: { fontSize: 11, color: '#9CA3AF', textAlign: 'center', lineHeight: 14 },
  typeCheck: { position: 'absolute', top: 8, right: 8 },

  // Services
  svcRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#F9FAFB', borderRadius: 12,
    padding: 14, marginBottom: 8,
    borderWidth: 1.5, borderColor: 'transparent',
  },
  svcRowOn: { backgroundColor: 'rgba(0,83,173,0.04)', borderColor: 'rgba(0,83,173,0.3)' },
  svcIcon: {
    width: 38, height: 38, borderRadius: 10,
    backgroundColor: '#EBEBEB', alignItems: 'center', justifyContent: 'center',
  },
  svcIconOn: { backgroundColor: 'rgba(0,83,173,0.12)' },
  svcTitle: { flex: 1, fontSize: 14, fontWeight: '600', color: '#5E646D' },
  svcTitleOn: { color: '#111827' },
  checkbox: {
    width: 22, height: 22, borderRadius: 6,
    borderWidth: 2, borderColor: '#D1D5DB',
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: '#0053AD', borderColor: '#0053AD' },

  // Working hours
  dayRow: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: '#F3F4F6',
  },
  dayInfo: { flex: 1 },
  dayLabel: { fontSize: 15, fontWeight: '600', color: '#111827' },
  dayLabelOff: { color: '#9CA3AF' },
  dayTime: { fontSize: 12, color: '#0053AD', marginTop: 2 },

  // Zone
  zoneCard: {
    backgroundColor: '#F9FAFB', borderRadius: 14,
    padding: 16, borderWidth: 1, borderColor: '#E5E7EB',
  },
  zoneCardLabel: { fontSize: 13, fontWeight: '600', color: '#374151', marginBottom: 14 },
  radiusRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 24, marginBottom: 10,
  },
  radiusBtn: {
    width: 44, height: 44, borderRadius: 12, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: '#E5E7EB',
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 }, elevation: 2,
  },
  radiusHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  radiusLabel: { marginBottom: 0 },
  radiusValue: { fontSize: 24, fontWeight: '800', color: '#0053AD' },
  radiusHint: { fontSize: 12, color: '#9CA3AF', textAlign: 'center' },
  addressInput: {
    backgroundColor: '#fff', borderRadius: 10, padding: 14,
    fontSize: 14, color: '#111827', borderWidth: 1.5, borderColor: '#E5E7EB',
  },

  reviewCard: { backgroundColor: '#F9FAFB', borderRadius: 16, borderWidth: 1, borderColor: '#E5E7EB', overflow: 'hidden' },
  reviewRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: '#ECEEF0' },
  reviewIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: 'rgba(0,83,173,0.1)', alignItems: 'center', justifyContent: 'center' },
  reviewInfo: { flex: 1 },
  reviewTitle: { color: '#5E646D', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', marginBottom: 3 },
  reviewValue: { color: '#001941', fontSize: 13, lineHeight: 18, fontWeight: '600' },
  reviewEdit: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: '#FFF3E8' },
  reviewEditText: { color: '#0053AD', fontSize: 12, fontWeight: '800' },
  reviewNotice: { flexDirection: 'row', gap: 9, backgroundColor: '#EFF6FF', borderRadius: 12, padding: 13, marginTop: 16 },
  reviewNoticeText: { flex: 1, color: '#008DDC', fontSize: 12, lineHeight: 17, fontWeight: '600' },

  // Footer
  footer: {
    padding: 20, paddingBottom: 32, backgroundColor: '#fff',
    borderTopWidth: 1, borderTopColor: '#F3F4F6', gap: 10,
  },
  hint: { fontSize: 13, color: '#9CA3AF', textAlign: 'center', fontWeight: '500' },
  nextBtn: { backgroundColor: '#0053AD', borderRadius: 14, paddingVertical: 17, alignItems: 'center' },
  nextBtnOff: { backgroundColor: '#D1D5DB' },
  nextBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
