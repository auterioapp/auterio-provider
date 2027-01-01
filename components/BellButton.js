import { useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import AppIcon from './AppIcon';

const EASE = Easing.bezier(0.22, 1, 0.36, 1);

// The bell (Home): notifications with the unread count. Pressed, the button
// sinks and darkens; let go, it comes back and the bell swings once.
export default function BellButton({ unread = 0, onPress, style }) {
  const press = useRef(new Animated.Value(0)).current;
  const swing = useRef(new Animated.Value(0)).current;
  const nodes = useMemo(() => ({
    scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.88] }),
    shade: press,
    rotate: swing.interpolate({ inputRange: [-1, 1], outputRange: ['-16deg', '16deg'] }),
  }), [press, swing]);

  const pressIn = () => {
    Animated.timing(press, { toValue: 1, duration: 80, easing: EASE, useNativeDriver: true }).start();
  };
  const pressOut = () => {
    Animated.timing(press, { toValue: 0, duration: 220, easing: EASE, useNativeDriver: true }).start();
    swing.setValue(0);
    Animated.sequence([
      Animated.timing(swing, { toValue: 1, duration: 80, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(swing, { toValue: -0.7, duration: 110, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(swing, { toValue: 0.35, duration: 90, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(swing, { toValue: 0, duration: 90, easing: EASE, useNativeDriver: true }),
    ]).start();
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={pressIn}
      onPressOut={pressOut}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`Notifications${unread ? `, ${unread} unread` : ''}`}
    >
      <Animated.View style={[styles.btn, style, { transform: [{ scale: nodes.scale }] }]}>
        <Animated.View pointerEvents="none" style={[styles.shade, { opacity: nodes.shade }]} />
        <Animated.View style={{ transform: [{ translateY: -4 }, { rotate: nodes.rotate }, { translateY: 4 }] }}>
          <AppIcon name="notifications-outline" size={19} color="#001941" />
        </Animated.View>
        {!!unread && <View style={styles.badge}><Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text></View>}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#F5F6F7', borderWidth: 1, borderColor: '#E6E8EB', alignItems: 'center', justifyContent: 'center' },
  shade: { ...StyleSheet.absoluteFill, borderRadius: 16, backgroundColor: '#E3E8EF' },
  badge: { position: 'absolute', top: -5, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#EF4444', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
});
