import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Dimensions, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AppIcon from '../components/AppIcon';
import { authorizedFetch } from '../apiClient';
import { loadPricing } from '../utils/pricingStore';
import { API_URL } from '../constants';
import { useProvider } from '../ProviderContext';
import { VEHICLE_CLASSES, ALL_VEHICLE_CLASS_IDS } from '../utils/vehicleClasses';
import { WARRANTY_OPTIONS, COVERAGE_OPTIONS, MAX_TERMS, cleanWarranty, optionIdOf, loadWarrantyPolicy, cacheWarranty, saveWarrantyPolicy } from '../utils/warranty';

// ── Roadside assistance — doesn't fit into a repair category ─────────────────

const MOBILE_SERVICES = [
  { id: 'towing',      title: 'Towing',            subtitle: 'Vehicle towing and transport',                 icon: 'car-outline' },
  { id: 'jump_start',  title: 'Jump Start',        subtitle: 'Dead battery boost on the spot',               icon: 'battery-charging-outline' },
  { id: 'flat_tire',   title: 'Flat Tire Change',  subtitle: 'Spare on, or a plug or patch on the spot',     icon: 'disc-outline' },
  { id: 'lockout',     title: 'Lockout Service',   subtitle: 'Vehicle lockout and key assistance',           icon: 'lock-closed-outline' },
  { id: 'fuel',        title: 'Fuel Delivery',     subtitle: 'Fuel delivery to your location',               icon: 'flame-outline' },
  { id: 'trailer_repair', title: 'Trailer Repair', subtitle: 'Lights, doors, landing gear, suspension',      icon: 'cube-outline' },
  { id: 'reefer',      title: 'Reefer Service',    subtitle: 'Trailer refrigeration units',                  icon: 'snow-outline' },
];

// ── Shop services by category ────────────────────────────────────────────────

const SHOP_CATEGORIES = [
  {
    id: 'oil',
    label: 'Oil & Fluids',
    icon: 'water-outline',
    services: [
      { id: 'oil_change',      title: 'Oil Change',           subtitle: 'Conventional, synthetic or blend' },
      { id: 'trans_fluid',     title: 'Transmission Fluid',   subtitle: 'Flush and replacement' },
      { id: 'coolant_flush',   title: 'Coolant Flush',        subtitle: 'Radiator flush and refill' },
      { id: 'brake_fluid',     title: 'Brake Fluid',          subtitle: 'Fluid exchange and top-off' },
    ],
  },
  {
    id: 'brakes',
    label: 'Brakes',
    icon: 'radio-button-on-outline',
    services: [
      { id: 'brake_pads',      title: 'Brake Pads',           subtitle: 'Front, rear or full replacement' },
      { id: 'brake_rotors',    title: 'Brake Rotors',         subtitle: 'Resurfacing or replacement' },
      { id: 'brake_inspection',title: 'Brake Inspection',     subtitle: 'Full brake system check' },
      { id: 'brake_calipers',  title: 'Brake Calipers',       subtitle: 'Caliper replacement or rebuild' },
    ],
  },
  {
    id: 'tires',
    label: 'Tires',
    icon: 'disc-outline',
    services: [
      { id: 'tire_rotation',   title: 'Tire Rotation',        subtitle: 'Front-to-rear rotation' },
      { id: 'tire_replacement',title: 'Tire Replacement',     subtitle: 'Single or full set' },
      { id: 'wheel_alignment', title: 'Wheel Alignment',      subtitle: '2-wheel or 4-wheel alignment' },
      { id: 'wheel_balance',   title: 'Wheel Balancing',      subtitle: 'Balance and weights' },
    ],
  },
  {
    id: 'engine',
    label: 'Engine',
    icon: 'construct-outline',
    services: [
      { id: 'tune_up',         title: 'Tune-Up',              subtitle: 'Plugs, filters and inspection' },
      { id: 'spark_plugs',     title: 'Spark Plugs',          subtitle: 'Replacement for all cylinders' },
      { id: 'timing_belt',     title: 'Timing Belt/Chain',    subtitle: 'Belt or chain replacement' },
      { id: 'air_filter',      title: 'Air Filter',           subtitle: 'Engine and cabin filters' },
    ],
  },
  {
    id: 'electrical',
    label: 'Electrical',
    icon: 'flash-outline',
    services: [
      { id: 'battery_shop',    title: 'Battery Replacement',  subtitle: 'Test, replace and recycle' },
      { id: 'alternator',      title: 'Alternator',           subtitle: 'Replacement and testing' },
      { id: 'starter',         title: 'Starter',              subtitle: 'Starter motor replacement' },
      { id: 'electrical_diag', title: 'Electrical Diagnosis', subtitle: 'Wiring, fuses and sensors' },
    ],
  },
  {
    id: 'ac',
    label: 'AC & Heating',
    icon: 'thermometer-outline',
    services: [
      { id: 'ac_recharge',     title: 'AC Recharge',          subtitle: 'Refrigerant recharge' },
      { id: 'ac_repair',       title: 'AC Repair',            subtitle: 'Compressor, condenser, evaporator' },
      { id: 'heater_repair',   title: 'Heater Repair',        subtitle: 'Heater core and blower motor' },
    ],
  },
  {
    id: 'suspension',
    label: 'Suspension & Steering',
    icon: 'git-branch-outline',
    services: [
      { id: 'shocks_struts',   title: 'Shocks & Struts',      subtitle: 'Replacement and inspection' },
      { id: 'wheel_bearing',   title: 'Wheel Bearing',        subtitle: 'Hub and bearing replacement' },
      { id: 'tie_rod',         title: 'Tie Rods',             subtitle: 'Inner and outer tie rod ends' },
      { id: 'power_steering',  title: 'Power Steering',       subtitle: 'Fluid, pump and rack' },
      { id: 'air_suspension',  title: 'Air Suspension',       subtitle: 'Air spring / bag replacement and diagnostics' },
    ],
  },
  {
    id: 'exhaust',
    label: 'Exhaust',
    icon: 'cloud-outline',
    services: [
      { id: 'muffler',         title: 'Muffler',              subtitle: 'Repair or replacement' },
      { id: 'catalytic',       title: 'Catalytic Converter',  subtitle: 'Replacement and testing' },
      { id: 'exhaust_pipe',    title: 'Exhaust Pipe',         subtitle: 'Pipe repair and welding' },
    ],
  },
  {
    id: 'diagnostics_shop',
    label: 'Diagnostics',
    icon: 'speedometer-outline',
    services: [
      { id: 'check_engine',    title: 'Check Engine Light',   subtitle: 'OBD scan and diagnosis' },
      { id: 'full_inspection', title: 'Full Inspection',      subtitle: 'Multi-point vehicle inspection' },
      { id: 'pre_purchase',    title: 'Pre-Purchase Inspection', subtitle: 'Buying a used car?' },
    ],
  },
];

function getAllShopServiceIds() {
  return SHOP_CATEGORIES.flatMap(c => c.services.map(s => s.id));
}

function getAllShopServiceTitles(enabledIds) {
  return SHOP_CATEGORIES.flatMap(c => c.services.filter(s => enabledIds.has(s.id)).map(s => s.title));
}

export default function ServicesScreen({ visible, onClose, isDemoAccount }) {
  const { provider } = useProvider();
  const [modalVisible, setModalVisible] = useState(visible);
  const slideAnim = useRef(new Animated.Value(Dimensions.get('window').width)).current;

  useEffect(() => {
    if (visible) {
      setModalVisible(true);
      Animated.timing(slideAnim, { toValue: 0, duration: 280, useNativeDriver: true }).start();
    } else {
      Animated.timing(slideAnim, { toValue: Dimensions.get('window').width, duration: 250, useNativeDriver: true }).start(() => {
        setModalVisible(false);
      });
    }
  }, [visible]);

  const [providerType, setProviderType] = useState('mobile');
  const [mobileEnabled, setMobileEnabled] = useState(new Set());
  const [mobileCatEnabled, setMobileCatEnabled] = useState(new Set());
  const [shopEnabled, setShopEnabled] = useState(new Set());
  // Vehicles worked on; none saved on the server means every class.
  const [vehicleClasses, setVehicleClasses] = useState(new Set(ALL_VEHICLE_CLASS_IDS));
  const [warrantyId, setWarrantyId] = useState('none');
  const [customDays, setCustomDays] = useState('');
  const [customMiles, setCustomMiles] = useState('');
  const [coverage, setCoverage] = useState('parts_labor');
  const [terms, setTerms] = useState('');
  const [expandedMobileCats, setExpandedMobileCats] = useState(new Set());
  const [expandedShopCats, setExpandedShopCats] = useState(new Set());

  useEffect(() => {
    if (!visible) return;

    Promise.all([
      loadPricing(),
      isDemoAccount ? Promise.resolve(null) : authorizedFetch(`${API_URL}/profiles/${provider.id}`).then(r => r.ok ? r.json() : null).catch(() => null),
    ]).then(([pricing, data]) => {
      // The server's business type first: the phone's copy can be out of date, and
      // saving with the wrong one would drop the shop (or mobile) services.
      const type = data?.type || pricing.providerType || 'mobile';
      setProviderType(type);

      // No response (offline/demo) — keep whatever's already on screen rather
      // than blanking every toggle out while we wait or after a failed fetch.
      if (!data) return;
      // The warranty on the server wins; one kept only on this phone (before it was
      // saved on the profile) goes up once.
      if (data.warranty) {
        showWarranty(cleanWarranty(data.warranty));
        cacheWarranty(cleanWarranty(data.warranty));
      } else {
        loadWarrantyPolicy().then(local => { if (local && !isDemoAccount) saveWarrantyPolicy(provider.id, local).catch(() => {}); });
      }
      const savedClasses = (data.vehicleClasses || []).filter(id => ALL_VEHICLE_CLASS_IDS.includes(id));
      setVehicleClasses(new Set(savedClasses.length ? savedClasses : ALL_VEHICLE_CLASS_IDS));
      const saved = new Set(data.services || []);

      // Saved by title ('Towing'), by category ('Brakes', 'Brakes (Mobile)'), or as
      // an older code (the demo provider's 'towing', 'brake_pads'; a code counts as
      // its service, or its category on-site and in the shop, as on the server,
      // services/serviceMatch.js).
      const newMobileIds = new Set(
        MOBILE_SERVICES.filter(s => saved.has(s.title) || saved.has(s.id)).map(s => s.id)
      );
      // Mobile and shop can each enable the same repair category independently —
      // "Brakes (Mobile)" and "Brakes" are saved as distinct tags so a provider who
      // only does brake work in-shop doesn't get matched for on-site brake requests.
      const newMobileCatIds = new Set();
      const newShopIds = new Set();
      SHOP_CATEGORIES.forEach(cat => {
        const coded = cat.services.some(s => saved.has(s.id));
        if (saved.has(`${cat.label} (Mobile)`) || coded) cat.services.forEach(s => newMobileCatIds.add(s.id));
        if (saved.has(cat.label) || coded) cat.services.forEach(s => newShopIds.add(s.id));
      });

      setMobileEnabled(newMobileIds);
      setMobileCatEnabled(newMobileCatIds);
      setShopEnabled(newShopIds);
      // Nothing is saved just by opening the screen: only a change the provider
      // makes goes to the server (opening it once wiped services it didn't recognise).
    });

    loadWarrantyPolicy().then(showWarranty);
  }, [visible]);

  const pushToApi = (mobileIds, mobileCatIds, shopIds, type = providerType) => {
    if (isDemoAccount) return;
    const isMobile = type === 'mobile' || type === 'both';
    const isShop = type === 'shop' || type === 'both';
    const mobileTitles = isMobile
      ? MOBILE_SERVICES.filter(s => mobileIds.has(s.id)).map(s => s.title)
      : [];
    const mobileCategoryLabels = isMobile
      ? SHOP_CATEGORIES.filter(cat => cat.services.some(s => mobileCatIds.has(s.id))).map(cat => `${cat.label} (Mobile)`)
      : [];
    const shopCategoryLabels = isShop
      ? SHOP_CATEGORIES.filter(cat => cat.services.some(s => shopIds.has(s.id))).map(cat => cat.label)
      : [];
    const all = [...mobileTitles, ...mobileCategoryLabels, ...shopCategoryLabels];
    authorizedFetch(`${API_URL}/profiles/${provider.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ services: all }),
    })
      .then(res => { if (!res.ok) throw new Error(`Request failed: ${res.status}`); })
      // Customers find providers by these services, so a failed save must be visible.
      .catch(() => Alert.alert('Services not saved', 'Your changes are on this phone only. Check your connection and change a service again to retry.'));
  };

  // At least one class stays on: with none, no request would reach the provider.
  const toggleVehicleClass = (id) => {
    if (vehicleClasses.has(id) && vehicleClasses.size === 1) {
      Alert.alert('Keep at least one', 'Pick at least one type of vehicle you work on.');
      return;
    }
    const next = new Set(vehicleClasses);
    next.has(id) ? next.delete(id) : next.add(id);
    setVehicleClasses(next);
    if (isDemoAccount) return;
    authorizedFetch(`${API_URL}/profiles/${provider.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vehicleClasses: ALL_VEHICLE_CLASS_IDS.filter(item => next.has(item)) }),
    })
      .then(res => { if (!res.ok) throw new Error(`Request failed: ${res.status}`); })
      .catch(() => Alert.alert('Not saved', 'Your change is on this phone only. Check your connection and try again.'));
  };

  const toggleMobile = (id) => {
    setMobileEnabled(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      pushToApi(next, mobileCatEnabled, shopEnabled);
      return next;
    });
  };

  const toggleShop = (id) => {
    setShopEnabled(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      pushToApi(mobileEnabled, mobileCatEnabled, next);
      return next;
    });
  };

  const toggleMobileCatService = (id) => {
    setMobileCatEnabled(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      pushToApi(mobileEnabled, next, shopEnabled);
      return next;
    });
  };

  const toggleCategory = (catId) => {
    setExpandedShopCats(prev => {
      const next = new Set(prev);
      next.has(catId) ? next.delete(catId) : next.add(catId);
      return next;
    });
  };

  const toggleMobileCategory = (catId) => {
    setExpandedMobileCats(prev => {
      const next = new Set(prev);
      next.has(catId) ? next.delete(catId) : next.add(catId);
      return next;
    });
  };

  const toggleAllInCategory = (cat) => {
    const ids = cat.services.map(s => s.id);
    const allOn = ids.every(id => shopEnabled.has(id));
    setShopEnabled(prev => {
      const next = new Set(prev);
      ids.forEach(id => allOn ? next.delete(id) : next.add(id));
      pushToApi(mobileEnabled, mobileCatEnabled, next);
      return next;
    });
  };

  const toggleAllInMobileCategory = (cat) => {
    const ids = cat.services.map(s => s.id);
    const allOn = ids.every(id => mobileCatEnabled.has(id));
    setMobileCatEnabled(prev => {
      const next = new Set(prev);
      ids.forEach(id => allOn ? next.delete(id) : next.add(id));
      pushToApi(mobileEnabled, next, shopEnabled);
      return next;
    });
  };

  const showWarranty = (w) => {
    setWarrantyId(optionIdOf(w));
    if (optionIdOf(w) === 'custom') { setCustomDays(w.days ? String(w.days) : ''); setCustomMiles(w.miles ? String(w.miles) : ''); }
    setCoverage(w?.coverage || 'parts_labor');
    setTerms(w?.terms || '');
  };

  // Saved on the profile at once: customers and the invoice read it from there.
  const saveWarranty = (next = {}) => {
    const id = next.id ?? warrantyId;
    const preset = WARRANTY_OPTIONS.find(o => o.id === id);
    const policy = id === 'none' ? null : {
      days: id === 'custom' ? (next.days ?? customDays) : preset.days,
      miles: id === 'custom' ? (next.miles ?? customMiles) : preset.miles,
      coverage: next.coverage ?? coverage,
      terms: next.terms ?? terms,
    };
    if (isDemoAccount) { cacheWarranty(cleanWarranty(policy)); return; }
    saveWarrantyPolicy(provider.id, policy)
      .catch(() => Alert.alert('Warranty not saved', 'Check your connection and change it again to retry.'));
  };

  const selectWarranty = (opt) => {
    setWarrantyId(opt.id);
    saveWarranty({ id: opt.id });
  };

  const selectCoverage = (id) => {
    setCoverage(id);
    saveWarranty({ coverage: id });
  };

  const showMobile = providerType === 'mobile' || providerType === 'both';
  const showShop = providerType === 'shop' || providerType === 'both';

  return (
    <Modal visible={modalVisible} animationType="none" transparent onRequestClose={onClose}>
      <Animated.View style={[styles.slideContainer, { transform: [{ translateX: slideAnim }] }]}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.7}>
            <AppIcon name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Services</Text>
          <View style={{ width: 36 }} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

          {/* ── Vehicles ── */}
          <Text style={[styles.sectionLabel, { marginTop: 0 }]}>Vehicles you service</Text>
          <Text style={styles.pageNote}>You only get requests for these vehicles.</Text>
          <View style={styles.card}>
            {VEHICLE_CLASSES.map((item, index) => (
              <View key={item.id} style={[styles.row, index > 0 && styles.rowBorder]}>
                <View style={styles.iconBox}>
                  <AppIcon name={item.icon} size={22} color="#001941" />
                </View>
                <View style={styles.info}>
                  <Text style={styles.svcTitle}>{item.title}</Text>
                  <Text style={styles.svcSub}>{item.subtitle}</Text>
                </View>
                <Switch
                  value={vehicleClasses.has(item.id)}
                  onValueChange={() => toggleVehicleClass(item.id)}
                  trackColor={{ false: '#E6E8EB', true: '#16A34A' }}
                  thumbColor="#FFFFFF"
                  style={styles.switch}
                />
              </View>
            ))}
          </View>

          {/* ── Mobile Mechanic ── */}
          {showMobile && (
            <>
              <Text style={styles.sectionLabel}>{showShop ? 'Roadside & Mobile Service' : 'Services'}</Text>
              <Text style={styles.pageNote}>Turn on only what you can actually do — this is how new requests get matched to you.</Text>
              <View style={styles.card}>
                {MOBILE_SERVICES.map((svc, index) => (
                  <View key={svc.id} style={[styles.row, index > 0 && styles.rowBorder]}>
                    <View style={styles.iconBox}>
                      <AppIcon name={svc.icon} size={22} color="#001941" />
                    </View>
                    <View style={styles.info}>
                      <Text style={styles.svcTitle}>{svc.title}</Text>
                      <Text style={styles.svcSub}>{svc.subtitle}</Text>
                    </View>
                    <Switch
                      value={mobileEnabled.has(svc.id)}
                      onValueChange={() => toggleMobile(svc.id)}
                      trackColor={{ false: '#E6E8EB', true: '#16A34A' }}
                      thumbColor="#FFFFFF"
                      style={styles.switch}
                    />
                  </View>
                ))}
              </View>
              <CategoryList
                enabledIds={mobileCatEnabled}
                expandedIds={expandedMobileCats}
                onToggleExpand={toggleMobileCategory}
                onToggleService={toggleMobileCatService}
                onToggleAll={toggleAllInMobileCategory}
              />
            </>
          )}

          {/* ── Shop Services ── */}
          {showShop && (
            <>
              {showMobile && <Text style={styles.sectionLabel}>Shop Services</Text>}
              <Text style={styles.pageNote}>Turn on only what you're equipped for — mismatches mean jobs you'll have to decline.</Text>
              <CategoryList
                enabledIds={shopEnabled}
                expandedIds={expandedShopCats}
                onToggleExpand={toggleCategory}
                onToggleService={toggleShop}
                onToggleAll={toggleAllInCategory}
              />
            </>
          )}

          {/* ── Warranty ── */}
          <Text style={styles.sectionLabel}>Warranty Policy</Text>
          <Text style={styles.pageNote}>A clear warranty builds trust and can help you win more jobs.</Text>
          <View style={styles.card}>
            {WARRANTY_OPTIONS.map((opt, index) => {
              const selected = warrantyId === opt.id;
              return (
                <View key={opt.id}>
                  <TouchableOpacity
                    style={[styles.row, index > 0 && styles.rowBorder]}
                    activeOpacity={0.84}
                    onPress={() => selectWarranty(opt)}
                  >
                    <AppIcon
                      name={opt.id === 'none' ? 'shield-outline' : opt.id === 'custom' ? 'create-outline' : 'shield-checkmark-outline'}
                      size={20}
                      color={selected ? '#16A34A' : '#5E646D'}
                    />
                    <Text style={[styles.warrantyLabel, selected && styles.warrantyLabelSelected]}>{opt.label}</Text>
                    {selected && <AppIcon name="checkmark-circle" size={18} color="#16A34A" style={{ marginLeft: 'auto' }} />}
                  </TouchableOpacity>
                  {opt.id === 'custom' && selected && (
                    <View style={styles.customWarrantyRow}>
                      <View style={styles.customWarrantyField}>
                        <Text style={styles.customWarrantyLabel}>Days</Text>
                        <TextInput
                          style={styles.customWarrantyInput}
                          value={customDays}
                          onChangeText={setCustomDays}
                          onEndEditing={() => saveWarranty()}
                          keyboardType="number-pad"
                          placeholder="e.g. 60"
                          placeholderTextColor="#9CA3AF"
                        />
                      </View>
                      <View style={styles.customWarrantyField}>
                        <Text style={styles.customWarrantyLabel}>Miles</Text>
                        <TextInput
                          style={styles.customWarrantyInput}
                          value={customMiles}
                          onChangeText={setCustomMiles}
                          onEndEditing={() => saveWarranty()}
                          keyboardType="number-pad"
                          placeholder="e.g. 2000"
                          placeholderTextColor="#9CA3AF"
                        />
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </View>

          {warrantyId !== 'none' && (
            <>
              <Text style={styles.sectionLabel}>What's covered</Text>
              <View style={styles.card}>
                {COVERAGE_OPTIONS.map((opt, index) => {
                  const selected = coverage === opt.id;
                  return (
                    <TouchableOpacity key={opt.id} style={[styles.row, index > 0 && styles.rowBorder]} activeOpacity={0.84} onPress={() => selectCoverage(opt.id)} accessibilityRole="radio" accessibilityState={{ selected }}>
                      <Text style={[styles.warrantyLabel, styles.coverageLabel, selected && styles.warrantyLabelSelected]}>{opt.label}</Text>
                      {selected && <AppIcon name="checkmark-circle" size={18} color="#16A34A" style={{ marginLeft: 'auto' }} />}
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.sectionLabel}>Terms (optional)</Text>
              <View style={[styles.card, styles.termsCard]}>
                <TextInput
                  style={styles.termsInput}
                  value={terms}
                  onChangeText={setTerms}
                  onEndEditing={() => saveWarranty()}
                  multiline
                  maxLength={MAX_TERMS}
                  placeholder="e.g. Excludes damage from accidents or misuse"
                  placeholderTextColor="#9CA3AF"
                />
                <Text style={styles.termsCount}>{terms.length}/{MAX_TERMS}</Text>
              </View>
            </>
          )}

        </ScrollView>

      </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );
}

// Shared by the Mobile and Shop sections — same repair categories, independent
// selection per mode (a provider may only do brake work in-shop, not on-site).
function CategoryList({ enabledIds, expandedIds, onToggleExpand, onToggleService, onToggleAll }) {
  return (
    <>
      {SHOP_CATEGORIES.map(cat => {
        const expanded = expandedIds.has(cat.id);
        const enabledCount = cat.services.filter(s => enabledIds.has(s.id)).length;
        const allOn = enabledCount === cat.services.length;
        return (
          <View key={cat.id} style={styles.catCard}>
            <TouchableOpacity
              style={styles.catHeader}
              onPress={() => onToggleExpand(cat.id)}
              activeOpacity={0.84}
            >
              <View style={styles.catIconBox}>
                <AppIcon name={cat.icon} size={18} color="#001941" />
              </View>
              <Text style={styles.catLabel}>{cat.label}</Text>
              {enabledCount > 0 && (
                <View style={styles.catBadge}>
                  <Text style={styles.catBadgeText}>{enabledCount}</Text>
                </View>
              )}
              <TouchableOpacity onPress={() => onToggleAll(cat)} style={styles.catToggleBtn} activeOpacity={0.7}>
                <Text style={[styles.catToggleText, allOn && styles.catToggleTextOn]}>
                  {allOn ? 'Deselect all' : 'Select all'}
                </Text>
              </TouchableOpacity>
              <AppIcon
                name={expanded ? 'chevron-up' : 'chevron-down'}
                size={16}
                color="#9CA3AF"
                style={{ marginLeft: 4 }}
              />
            </TouchableOpacity>

            {expanded && cat.services.map(svc => (
              <View key={svc.id} style={[styles.shopRow, styles.rowBorder]}>
                <View style={styles.info}>
                  <Text style={styles.svcTitle}>{svc.title}</Text>
                  <Text style={styles.svcSub}>{svc.subtitle}</Text>
                </View>
                <Switch
                  value={enabledIds.has(svc.id)}
                  onValueChange={() => onToggleService(svc.id)}
                  trackColor={{ false: '#E6E8EB', true: '#16A34A' }}
                  thumbColor="#FFFFFF"
                  style={styles.switch}
                />
              </View>
            ))}
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  slideContainer: { flex: 1, backgroundColor: '#F5F6F8' },
  container: { flex: 1, backgroundColor: '#F5F6F8' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 72, paddingBottom: 14 },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#001941', fontSize: 17, fontWeight: '700' },
  pageNote: { color: '#5E646D', fontSize: 13, lineHeight: 20, marginBottom: 12 },
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  sectionLabel: { color: '#001941', fontSize: 13, fontWeight: '700', marginBottom: 4, marginTop: 20 },

  card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#ECEEF0', paddingHorizontal: 14, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, gap: 12 },
  shopRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14, gap: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  iconBox: { width: 44, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: '#E5E7EB', backgroundColor: '#FAFAFA', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  info: { flex: 1 },
  svcTitle: { color: '#001941', fontSize: 14, fontWeight: '700', marginBottom: 2 },
  svcSub: { color: '#5E646D', fontSize: 12, lineHeight: 16 },
  switch: { transform: [{ scaleX: 0.85 }, { scaleY: 0.85 }] },

  catCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#ECEEF0', marginBottom: 8, overflow: 'hidden' },
  catHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13, gap: 10 },
  catIconBox: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#F2F5F9', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  catLabel: { flex: 1, color: '#001941', fontSize: 14, fontWeight: '700' },
  catBadge: { backgroundColor: '#16A34A', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  catBadgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  catToggleBtn: { paddingHorizontal: 6 },
  catToggleText: { color: '#9CA3AF', fontSize: 12 },
  catToggleTextOn: { color: '#0053AD' },

  warrantyLabel: { color: '#5E646D', fontSize: 14, fontWeight: '500', flex: 1, marginLeft: 10 },
  warrantyLabelSelected: { color: '#001941', fontWeight: '700' },
  coverageLabel: { marginLeft: 0 },
  termsCard: { paddingVertical: 10 },
  termsInput: { minHeight: 64, fontSize: 14, lineHeight: 20, color: '#001941', textAlignVertical: 'top', padding: 0 },
  termsCount: { alignSelf: 'flex-end', color: '#8A9099', fontSize: 11, marginTop: 4 },

  customWarrantyRow: { flexDirection: 'row', gap: 12, paddingBottom: 14, paddingTop: 2 },
  customWarrantyField: { flex: 1 },
  customWarrantyLabel: { color: '#5E646D', fontSize: 11, fontWeight: '600', marginBottom: 4 },
  customWarrantyInput: { backgroundColor: '#F5F6F8', borderRadius: 10, borderWidth: 1, borderColor: '#ECEEF0', paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: '#001941' },

});
