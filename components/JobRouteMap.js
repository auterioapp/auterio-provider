import { useEffect, useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker } from 'react-native-maps';
import { MAP_PROVIDER } from './mapProvider';
import styles from '../appStyles';

// The map of a job: the provider (dark dot) and the customer (blue pin), as the
// customer's Live Tracking map works (auterio3 screens/TrackingScreen.js):
// - both in view, closer in as the provider gets near;
// - the provider can move and zoom it (one finger or two); then it stops
//   following, and 10 seconds after they let go it shows both again;
// - the button in the corner shows both at once.

const FOLLOW_AGAIN_MS = 10_000;
// Never closer than a few blocks, so the two points don't sit on each other.
const MIN_DELTA = 0.012;

// Both points in view, with room around them; just the customer before the
// provider's position is known.
function regionFor(providerCoord, customerCoord) {
  const points = [providerCoord, customerCoord].filter(Boolean);
  if (!points.length) return null;
  const lats = points.map(p => p.latitude);
  const lngs = points.map(p => p.longitude);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(MIN_DELTA, (maxLat - minLat) * 1.8),
    longitudeDelta: Math.max(MIN_DELTA, (maxLng - minLng) * 1.8),
  };
}

export default function JobRouteMap({ providerCoord, providerHeading = null, customerCoord }) {
  const mapRef = useRef(null);
  const movedByUserRef = useRef(false);
  const followAgainTimerRef = useRef(null);
  const latestRef = useRef({ providerCoord, customerCoord });
  latestRef.current = { providerCoord, customerCoord };

  const showBoth = (animated = true) => {
    const region = regionFor(latestRef.current.providerCoord, latestRef.current.customerCoord);
    if (region) mapRef.current?.animateToRegion?.(region, animated ? 700 : 0);
  };

  // A new position: both in view again, unless the provider is looking around.
  useEffect(() => {
    if (!movedByUserRef.current) showBoth();
  }, [providerCoord?.latitude, providerCoord?.longitude, customerCoord?.latitude, customerCoord?.longitude]);

  const followAgainLater = () => {
    clearTimeout(followAgainTimerRef.current);
    followAgainTimerRef.current = setTimeout(() => {
      movedByUserRef.current = false;
      showBoth();
    }, FOLLOW_AGAIN_MS);
  };
  const markMovedByUser = () => {
    movedByUserRef.current = true;
    followAgainLater();
  };
  const showBothNow = () => {
    clearTimeout(followAgainTimerRef.current);
    movedByUserRef.current = false;
    showBoth();
  };
  useEffect(() => () => clearTimeout(followAgainTimerRef.current), []);

  const initialRegion = regionFor(providerCoord, customerCoord);
  if (!initialRegion) return null;

  return (
    <View style={StyleSheet.absoluteFill}>
      <MapView
        ref={mapRef}
        provider={MAP_PROVIDER}
        style={styles.mapView}
        initialRegion={initialRegion}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        // Any touch (a drag, a pinch): the provider is looking around.
        onTouchStart={markMovedByUser}
        onPanDrag={markMovedByUser}
        // The 10 seconds count from when their move ends.
        onRegionChangeComplete={() => { if (movedByUserRef.current) followAgainLater(); }}
      >
        {providerCoord && (
          // The provider themself: a car in a dark circle with "You" under it, as the
          // customer sees them (a circle with an arrow where they're heading).
          <Marker coordinate={providerCoord} anchor={{ x: 0.5, y: YOU_ANCHOR_Y }} zIndex={2}>
            <View style={mapStyles.youWrap} accessibilityLabel="You">
              <View style={mapStyles.youRing}>
                {providerHeading != null && (
                  <View style={[StyleSheet.absoluteFill, mapStyles.youHeadingRing, { transform: [{ rotate: `${providerHeading}deg` }] }]}>
                    <View style={mapStyles.youHeadingArrow} />
                  </View>
                )}
                <View style={mapStyles.youCircle}>
                  <Ionicons name="car" size={17} color="#FFFFFF" />
                </View>
              </View>
              <View style={mapStyles.youLabel}>
                <Text style={mapStyles.youLabelText}>You</Text>
              </View>
            </View>
          </Marker>
        )}
        {customerCoord && (
          <Marker coordinate={customerCoord} anchor={{ x: 0.5, y: 1 }}>
            <View style={styles.mapEndMarker}>
              <Ionicons name="location" size={20} color="#FFFFFF" />
            </View>
          </Marker>
        )}
      </MapView>
      <TouchableOpacity
        style={mapStyles.showBothBtn}
        onPress={showBothNow}
        activeOpacity={0.84}
        accessibilityRole="button"
        accessibilityLabel="Show you and the customer"
      >
        <Ionicons name="navigate" size={17} color="#001941" />
      </TouchableOpacity>
    </View>
  );
}

// The marker is the ring (46) over the "You" label (2 + 18): its point is the ring's centre.
const YOU_RING = 46;
const YOU_ANCHOR_Y = (YOU_RING / 2) / (YOU_RING + 2 + 18);

const mapStyles = StyleSheet.create({
  youWrap: { alignItems: 'center' },
  youRing: { width: YOU_RING, height: YOU_RING, alignItems: 'center', justifyContent: 'center' },
  youHeadingRing: { alignItems: 'center' },
  youHeadingArrow: {
    width: 0, height: 0,
    borderLeftWidth: 6, borderRightWidth: 6, borderBottomWidth: 8,
    borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: '#001941',
  },
  youCircle: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: '#001941', borderWidth: 2, borderColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  youLabel: {
    marginTop: 2, height: 18, paddingHorizontal: 7, borderRadius: 9,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D5DAE1', justifyContent: 'center',
  },
  youLabelText: { color: '#001941', fontSize: 11, fontWeight: '800' },
  showBothBtn: {
    position: 'absolute', right: 10, bottom: 10,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 5,
  },
});
