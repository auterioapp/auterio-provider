import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AppIcon, { ICON } from './AppIcon';

// The Online / Offline pill (Home and Profile): green when online, the whole
// pill switches it; Locked with a padlock when going online isn't possible yet
// (onPress then says why or goes where it can be fixed).
export default function OnlinePill({ online, locked, onPress, accessibilityLabel }) {
  const on = online && !locked;
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled: locked }}
      accessibilityLabel={accessibilityLabel || (locked ? 'Locked' : online ? 'Online, receiving requests' : 'Offline')}
      onPress={onPress}
    >
      <View style={[styles.onlinePill, on && styles.onlinePillActive, locked && styles.onlinePillLocked]}>
        {locked && <AppIcon name="lock-closed" size={12} color={ICON.secondary} />}
        <Text style={[styles.onlineText, on && styles.onlineTextActive]}>{locked ? 'Locked' : online ? 'Online' : 'Offline'}</Text>
        <OnlineToggle on={on} disabled={locked} />
      </View>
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
      <Animated.View style={[styles.toggleThumb, { transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, 10] }) }] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  onlinePill: { height: 30, borderRadius: 15, backgroundColor: '#F2F5F9', borderWidth: 1, borderColor: '#E1E6ED', flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 10, paddingRight: 4 },
  onlinePillActive: { backgroundColor: '#E9F8EF', borderColor: '#B8E6C8' },
  onlinePillLocked: { backgroundColor: '#F9FAFB', borderColor: '#E5E7EB' },
  onlineText: { color: '#5E646D', fontSize: 12, fontWeight: '700' },
  onlineTextActive: { color: '#15803D' },
  toggleTrack: { width: 30, height: 20, borderRadius: 10, backgroundColor: '#C9D0D9', justifyContent: 'center', paddingHorizontal: 3 },
  toggleTrackOn: { backgroundColor: '#16A34A' },
  toggleTrackOff: { opacity: 0.5 },
  toggleThumb: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
});
