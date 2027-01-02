import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, Keyboard, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MapView, { Marker } from 'react-native-maps';
import { MAP_PROVIDER } from '../components/mapProvider';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authorizedFetch } from '../apiClient';
import { API_URL } from '../constants';
import { useProvider } from '../ProviderContext';
import AddressAutocomplete from '../components/AddressAutocomplete';
import RadiusSlider from '../components/RadiusSlider';
import AppIcon, { ICON } from '../components/AppIcon';

const MIN = 5;
const MAX = 100;
const DEFAULT_RADIUS = 18;
const STORAGE_KEY = '@service_radius';
// Chicago, where PITWELL starts: the map's last resort.
const FALLBACK_CENTER = { latitude: 41.8781, longitude: -87.6298 };
const milesToMeters = (miles) => miles * 1609.34;
const METERS_PER_DEGREE_LAT = 111320;
// The map's view for a center and radius: the whole circle with some room around it.
const regionFor = (center, radius, showRadius) => {
  const delta = showRadius ? Math.min((radius * 3.2) / 69, 12) : 0.03;
  return { latitude: center.latitude, longitude: center.longitude, latitudeDelta: delta, longitudeDelta: delta };
};

// Profile → Location: the address requests are measured from (the shop, or a
// mobile provider's base) and, for mobile work, the radius. Both are saved on the
// server (profiles PUT: address, location, serviceRadius), which is what decides
// who gets a request (services/geo.js). The map shows that same area.
// hasTowing: a shop with a tow truck sets a radius too (tow calls come from around it).
export default function ServiceRadiusScreen({ visible, onClose, onSave, isDemoAccount, providerType = 'mobile', hasTowing = false }) {
  const { provider } = useProvider();
  const insets = useSafeAreaInsets();
  const showRadius = providerType !== 'shop' || hasTowing;
  // Mobile and Towing start from a base; a shop (or both) needs its address.
  const onTheRoad = providerType === 'mobile' || providerType === 'tow';
  const [radius, setRadius] = useState(DEFAULT_RADIUS);
  const [address, setAddress] = useState('');
  const [spot, setSpot] = useState(null); // { latitude, longitude } of the saved / picked address
  const [here, setHere] = useState(null); // the phone's position, until there's an address
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [modalVisible, setModalVisible] = useState(visible);
  const slideAnim = useRef(new Animated.Value(Dimensions.get('window').width)).current;
  const scrollRef = useRef(null);
  const mapRef = useRef(null);
  const [mapHeight, setMapHeight] = useState(0);
  const radiusRef = useRef(DEFAULT_RADIUS); // what the circle is drawn for (exact while dragging)
  const dragging = useRef(false);
  const frame = useRef(null);
  const centerRef = useRef(FALLBACK_CENTER);
  // Meters per screen point on the map as it stands (from its real region).
  const metersPerPoint = useRef(0);
  const circle = useRef(new Animated.Value(0)).current; // the circle's radius, in points

  useEffect(() => {
    if (visible) {
      setModalVisible(true);
      Animated.timing(slideAnim, { toValue: 0, duration: 280, useNativeDriver: true }).start();
    } else {
      Animated.timing(slideAnim, { toValue: Dimensions.get('window').width, duration: 250, useNativeDriver: true }).start(() => setModalVisible(false));
    }
  }, [visible]);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // What the server has: address, its spot and the radius.
  useEffect(() => {
    if (!visible) return;
    setError('');
    (async () => {
      const local = Number.parseInt(await AsyncStorage.getItem(STORAGE_KEY), 10);
      let profile = null;
      if (!isDemoAccount) {
        profile = await authorizedFetch(`${API_URL}/profiles/${provider.id}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
      }
      const r = Number(profile?.serviceRadius) || local || DEFAULT_RADIUS;
      setRadius(Math.max(MIN, Math.min(MAX, r)));
      setAddress(profile?.address || '');
      const lat = profile?.location?.lat;
      const lng = profile?.location?.lng;
      setSpot(Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : null);
    })();
    // The phone's position, for the map while there's no address.
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        setHere({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      } catch {}
    })();
  }, [visible]);

  // "Use my current location": the phone's position and the street there
  // (server GET /geocode/reverse), into the address field; Save keeps both.
  const useCurrentLocation = async () => {
    if (locating) return;
    setLocating(true);
    setError('');
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError('Allow location access in Settings to use your current location.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const point = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      const res = await authorizedFetch(`${API_URL}/geocode/reverse?lat=${point.latitude}&lng=${point.longitude}`);
      const found = res.ok ? (await res.json())?.address : null;
      if (!found) {
        setError("Couldn't find the address here. Type it instead.");
        return;
      }
      setAddress(found);
      setSpot(point);
      setHere(point);
    } catch {
      setError("Couldn't get your location. Try again or type the address.");
    } finally {
      setLocating(false);
    }
  };

  const center = spot || here || FALLBACK_CENTER;

  // The circle is drawn over the map, centred on the spot, and sized from the
  // map's scale at this very moment (onRegionChange fires through every frame
  // of the map's own zoom): the map zooms with the slider and the circle stays
  // true to the miles all the way, never ahead of the map.
  centerRef.current = center;
  if (!dragging.current) radiusRef.current = radius;
  const pointsFor = (miles, mpp) => (mpp > 0 ? milesToMeters(miles) / mpp : 0);
  const onMapMoved = (region) => {
    if (!mapHeight || !region?.latitudeDelta) return;
    metersPerPoint.current = (region.latitudeDelta * METERS_PER_DEGREE_LAT) / mapHeight;
    circle.setValue(pointsFor(radiusRef.current, metersPerPoint.current));
  };

  // While dragging, the map follows the finger itself (not the whole miles):
  // once per screen frame, straight to the exact radius, with no easing of its
  // own to lag behind.
  const onSlide = (miles) => {
    dragging.current = true;
    radiusRef.current = miles;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      mapRef.current?.animateToRegion(regionFor(centerRef.current, radiusRef.current, true), 1);
    });
  };
  const onRelease = (miles) => {
    dragging.current = false;
    radiusRef.current = miles;
    mapRef.current?.animateToRegion(regionFor(centerRef.current, miles, true), 150);
  };
  useEffect(() => () => frame.current && cancelAnimationFrame(frame.current), []);

  // Otherwise (the saved radius loads, a new address): the map eases there.
  useEffect(() => {
    if (!mapHeight || dragging.current) return;
    mapRef.current?.animateToRegion(regionFor(center, radius, showRadius), 250);
  }, [center.latitude, center.longitude, radius, showRadius, mapHeight]);

  // Until the map reports its scale (first layout): the scale the region asks for.
  useEffect(() => {
    if (!mapHeight || metersPerPoint.current) return;
    metersPerPoint.current = (regionFor(center, radius, true).latitudeDelta * METERS_PER_DEGREE_LAT) / mapHeight;
    circle.setValue(pointsFor(radius, metersPerPoint.current));
  }, [mapHeight]);

  const handleSave = async () => {
    const addr = address.trim();
    if (!addr && !onTheRoad) { setError('Add your shop address.'); return; }
    setSaving(true);
    setError('');
    try {
      if (!isDemoAccount) {
        const res = await authorizedFetch(`${API_URL}/profiles/${provider.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(showRadius ? { serviceRadius: radius } : {}),
            ...(addr ? { address: addr } : {}),
            // A picked suggestion's spot; otherwise the server looks the address up.
            ...(addr && spot ? { location: { lat: spot.latitude, lng: spot.longitude } } : {}),
          }),
        });
        if (!res.ok) throw new Error('save');
      }
      await AsyncStorage.setItem(STORAGE_KEY, String(radius));
      onSave?.(radius);
      onClose();
    } catch {
      setError("Couldn't save. Check your connection and try again.");
    }
    setSaving(false);
  };

  return (
    <Modal visible={modalVisible} animationType="none" transparent onRequestClose={onClose}>
      <Animated.View style={[styles.container, { transform: [{ translateX: slideAnim }] }]}>
        <View style={[styles.header, { paddingTop: Math.max(insets.top, 44) + 8 }]}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.7} accessibilityLabel="Back">
            <AppIcon name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Location</Text>
          <View style={styles.headerRight} />
        </View>

        <ScrollView ref={scrollRef} style={styles.top} contentContainerStyle={styles.topContent} keyboardShouldPersistTaps="handled" scrollEnabled={keyboardOpen}>
          <Text style={styles.subtitle}>
            {showRadius ? 'Where you start from and how far you travel. Requests come from this area.' : 'Where customers bring their vehicles.'}
          </Text>
          <Text style={styles.label}>{onTheRoad ? 'Base address' : 'Shop address'}</Text>
          <AddressAutocomplete
            value={address}
            onChangeText={(text) => { setAddress(text); setSpot(null); }}
            onPick={(place) => setSpot({ latitude: place.latitude, longitude: place.longitude })}
            onFocus={() => setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: true }), 250)}
            placeholder="123 Main St, City, State"
          />
          <TouchableOpacity style={styles.locateBtn} onPress={useCurrentLocation} disabled={locating} activeOpacity={0.7} accessibilityRole="button">
            {locating ? <ActivityIndicator size="small" color={ICON.primary} /> : <AppIcon name="locate" size={18} color={ICON.primary} />}
            <Text style={styles.locateText}>{locating ? 'Finding your location…' : 'Use my current location'}</Text>
          </TouchableOpacity>
        </ScrollView>

        {!keyboardOpen && (
          <View style={styles.mapContainer} onLayout={(e) => setMapHeight(e.nativeEvent.layout.height)}>
            {!center ? (
              <View style={styles.mapLoading}><ActivityIndicator size="large" color={ICON.primary} /></View>
            ) : (
              <MapView
                ref={mapRef}
                provider={MAP_PROVIDER}
                style={styles.map}
                initialRegion={regionFor(center, radius, showRadius)}
                onRegionChange={onMapMoved}
                onRegionChangeComplete={onMapMoved}
                // A preview: fixed, so the circle drawn over it stays on the spot.
                scrollEnabled={false}
                zoomEnabled={false}
                pitchEnabled={false}
                rotateEnabled={false}
              >
                {(spot || here) && (
                  <Marker coordinate={center} anchor={{ x: 0.5, y: 1 }}>
                    <AppIcon name="location" size={34} color={ICON.primary} />
                  </Marker>
                )}
              </MapView>
            )}
            {showRadius && !!center && (
              <View style={styles.circleLayer} pointerEvents="none">
                <Animated.View style={[styles.circle, { width: Animated.multiply(circle, 2), height: Animated.multiply(circle, 2), borderRadius: circle }]} />
              </View>
            )}
          </View>
        )}

        {/* Under the map: the radius and the circle move together as you drag. */}
        {showRadius && !keyboardOpen && (
          <View style={styles.sliderBar}>
            <View style={styles.sliderTop}>
              <Text style={styles.sliderLabel}>Service radius</Text>
              <Text style={styles.sliderValue}>{radius} mi</Text>
            </View>
            <RadiusSlider value={radius} onChange={setRadius} onSlide={onSlide} onRelease={onRelease} min={MIN} max={MAX} />
          </View>
        )}

        {!keyboardOpen && (
          <View style={[styles.footer, !showRadius && styles.footerLine, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
            {!!error && <Text style={styles.error}>{error}</Text>}
            <TouchableOpacity style={[styles.saveBtn, saving && styles.saveBtnBusy]} activeOpacity={0.88} onPress={handleSave} disabled={saving}>
              {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveBtnText}>Save</Text>}
            </TouchableOpacity>
          </View>
        )}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F2F5F9' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 10 },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#001941', fontSize: 17, fontWeight: '700' },
  headerRight: { width: 36 },
  top: { flexGrow: 0 },
  topContent: { paddingHorizontal: 16, paddingBottom: 12 },
  subtitle: { color: '#5E646D', fontSize: 14, lineHeight: 20, marginBottom: 14 },
  label: { color: '#001941', fontSize: 13, fontWeight: '700', marginBottom: 6 },
  locateBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingVertical: 10 },
  locateText: { color: '#0053AD', fontSize: 14, fontWeight: '600' },
  sliderBar: { backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4, borderTopWidth: 1, borderTopColor: '#ECEEF0' },
  sliderTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sliderLabel: { color: '#001941', fontSize: 15, fontWeight: '700' },
  sliderValue: { color: ICON.primary, fontSize: 20, fontWeight: '800' },
  mapContainer: { flex: 1, overflow: 'hidden' },
  map: { flex: 1 },
  circleLayer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  circle: { backgroundColor: 'rgba(0,83,173,0.12)', borderWidth: 1.5, borderColor: ICON.primary },
  mapLoading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EDF2' },
  footer: { backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingTop: 14, gap: 12 },
  footerLine: { borderTopWidth: 1, borderTopColor: '#ECEEF0' },
  error: { color: '#DC2626', fontSize: 13 },
  saveBtn: { height: 54, borderRadius: 14, backgroundColor: ICON.primary, alignItems: 'center', justifyContent: 'center' },
  saveBtnBusy: { opacity: 0.7 },
  saveBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
