import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Platform } from 'react-native';

// The navigation app the provider drives with (App settings → Navigation):
// 'ask' (choose each time, the default) or one app, kept on this phone.
const KEY = 'pitwell.navigationApp';

// Apple Maps only on an iPhone.
export const NAVIGATION_APPS = [
  { id: 'google', label: 'Google Maps', icon: 'map-outline' },
  ...(Platform.OS === 'ios' ? [{ id: 'apple', label: 'Apple Maps', icon: 'navigate-outline' }] : []),
  { id: 'waze', label: 'Waze', icon: 'navigate-circle-outline' },
];

const known = (id) => NAVIGATION_APPS.some(app => app.id === id);

export async function getNavigationApp() {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    return known(saved) ? saved : 'ask';
  } catch {
    return 'ask';
  }
}

export async function setNavigationApp(id) {
  await AsyncStorage.setItem(KEY, known(id) ? id : 'ask');
}

// Directions to the address in that app, or its web page when the app isn't there.
export async function openDirections(address, app) {
  const destination = encodeURIComponent(address || '');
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
  const target = urls[app] || urls.google;
  const canOpenApp = await Linking.canOpenURL(target.app).catch(() => false);
  return Linking.openURL(canOpenApp ? target.app : target.web);
}
