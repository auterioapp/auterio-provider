import * as Location from 'expo-location';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchJson } from './jobApiClient';
import { API_URL } from './constants';

// On the way, the provider's position goes to the customer even with the app in
// the background (navigating in Google Maps or Waze): a location task, with the
// blue bar on iPhone and a "Sharing your location" notification on Android.
// It starts at "On the way" and stops at "Arrived", a cancel, or leaving the job.
//
// Needs a build of the app (not Expo Go) with expo-task-manager and the
// background location settings in app.config.js. Without them, available()
// is false and the job screen keeps sharing while it's open (as before).

const TASK = 'pitwell-en-route-location';
const ORDER_KEY = 'enRouteOrderId';
const SEND_EVERY_MS = 5000;

let TaskManager = null;
try {
  TaskManager = require('expo-task-manager');
} catch {
  TaskManager = null;
}

let lastSent = 0;

// The task runs outside any screen: it reads the order from storage and sends
// the newest position (at most every 5 seconds).
if (TaskManager?.defineTask) {
  TaskManager.defineTask(TASK, async ({ data, error }) => {
    if (error) { console.log('Background location error:', error.message); return; }
    const position = data?.locations?.[data.locations.length - 1];
    const now = Date.now();
    if (!position || now - lastSent < SEND_EVERY_MS) return;
    const orderId = await AsyncStorage.getItem(ORDER_KEY).catch(() => null);
    if (!orderId) return;
    lastSent = now;
    const { latitude, longitude, heading } = position.coords;
    try {
      await fetchJson(`${API_URL}/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'en_route',
          providerLocation: { latitude, longitude, ...(Number.isFinite(heading) && heading >= 0 ? { heading } : {}) },
        }),
      });
    } catch (sendError) {
      console.log('Background location send error:', sendError.message);
    }
  });
}

// Can this build share the position in the background? (Not in Expo Go.)
export function backgroundSharingAvailable() {
  return !!TaskManager?.defineTask && Constants.appOwnership !== 'expo';
}

// Starts sharing for this order; false when the build can't or the provider
// didn't allow "Always" (the job screen then shares while it's open).
export async function startEnRouteSharing(orderId) {
  if (!backgroundSharingAvailable() || !orderId) return false;
  try {
    const foreground = await Location.requestForegroundPermissionsAsync();
    if (foreground.status !== 'granted') return false;
    const background = await Location.requestBackgroundPermissionsAsync();
    if (background.status !== 'granted') return false;
    await AsyncStorage.setItem(ORDER_KEY, String(orderId));
    if (await Location.hasStartedLocationUpdatesAsync(TASK)) return true;
    await Location.startLocationUpdatesAsync(TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: SEND_EVERY_MS,
      distanceInterval: 20,
      activityType: Location.ActivityType.AutomotiveNavigation,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Sharing your location',
        notificationBody: 'The customer sees you on the way. Stops when you arrive.',
        notificationColor: '#0053AD',
      },
    });
    return true;
  } catch (error) {
    console.log('Start background location error:', error.message);
    return false;
  }
}

// Stops sharing (arrived, cancelled, the job closed).
export async function stopEnRouteSharing() {
  await AsyncStorage.removeItem(ORDER_KEY).catch(() => {});
  if (!backgroundSharingAvailable()) return;
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
  } catch (error) {
    console.log('Stop background location error:', error.message);
  }
}
