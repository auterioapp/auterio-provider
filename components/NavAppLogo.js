import { Image, StyleSheet, View } from 'react-native';
import AppIcon from './AppIcon';

// A navigation app's own icon (assets/navigation, from the user) at the size of an
// app icon, rounded like one. "Ask every time" has none: a quiet tile instead.
const LOGOS = {
  google: require('../assets/navigation/google-maps.png'),
  apple: require('../assets/navigation/apple-maps.png'),
  waze: require('../assets/navigation/waze.png'),
};

export default function NavAppLogo({ id, size = 28 }) {
  const frame = { width: size, height: size, borderRadius: Math.round(size * 0.24) };
  const logo = LOGOS[id];
  if (logo) return <Image source={logo} style={[styles.logo, frame]} accessibilityIgnoresInvertColors />;
  return (
    <View style={[styles.tile, frame]}>
      <AppIcon name="apps-outline" size={Math.round(size * 0.6)} color="#5E646D" />
    </View>
  );
}

const styles = StyleSheet.create({
  logo: { borderWidth: StyleSheet.hairlineWidth, borderColor: '#E1E4E8', overflow: 'hidden' },
  tile: { backgroundColor: '#F2F5F9', alignItems: 'center', justifyContent: 'center' },
});
