import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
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
        <OnlineToggle on={on} disabled={locked} onChange={onPress} />
      </View>
    </TouchableOpacity>
  );
}

// The pill's switch: the system one, as on the working days (WorkingHoursScreen),
// a little smaller to fit the pill. Locked: it lets the touch through to the
// pill, which says why.
function OnlineToggle({ on, disabled, onChange }) {
  return (
    <View style={[styles.toggle, disabled && styles.toggleOff]} pointerEvents={disabled ? 'none' : 'auto'}>
      <Switch
        value={on}
        onValueChange={() => onChange && onChange()}
        trackColor={{ false: '#E6E8EB', true: '#16A34A' }}
        thumbColor="#FFFFFF"
        ios_backgroundColor="#E6E8EB"
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  onlinePill: { height: 30, borderRadius: 15, backgroundColor: '#F2F5F9', borderWidth: 1, borderColor: '#E1E6ED', flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 10, paddingRight: 4 },
  onlinePillActive: { backgroundColor: '#E9F8EF', borderColor: '#B8E6C8' },
  onlinePillLocked: { backgroundColor: '#F9FAFB', borderColor: '#E5E7EB' },
  onlineText: { color: '#5E646D', fontSize: 12, fontWeight: '700' },
  onlineTextActive: { color: '#15803D' },
  // 80% of the system switch; the margins take back the room scaling leaves.
  toggle: { transform: [{ scale: 0.8 }], marginVertical: -3, marginHorizontal: -5 },
  toggleOff: { opacity: 0.5 },
});
