import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Dimensions, Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import AppIcon from '../components/AppIcon';
import NavAppLogo from '../components/NavAppLogo';
import { NAVIGATION_APPS, getNavigationApp, setNavigationApp } from '../utils/navigationApp';

// What the phone allows PITWELL, read again when the provider comes back from
// the phone's settings: 'on', 'off' or null (not known yet).
async function readPermissions() {
  const [push, place] = await Promise.all([
    Notifications.getPermissionsAsync().catch(() => null),
    Location.getForegroundPermissionsAsync().catch(() => null),
  ]);
  const state = (p) => (!p ? null : p.granted || p.status === 'granted' ? 'on' : 'off');
  return { notifications: state(push), location: state(place) };
}

const openPhoneSettings = () => Linking.openSettings().catch(() => {});

export default function AppSettingsScreen({ visible, onClose }) {
  // Only what works: the phone's own permissions (notifications and sound,
  // location) and the navigation app, kept on this phone.
  const [perms, setPerms] = useState({ notifications: null, location: null });
  const [navApp, setNavApp] = useState('ask');
  useEffect(() => {
    if (!visible) return undefined;
    let live = true;
    const refresh = () => readPermissions().then(p => { if (live) setPerms(p); });
    refresh();
    getNavigationApp().then(id => { if (live) setNavApp(id); });
    const sub = AppState.addEventListener('change', (next) => { if (next === 'active') refresh(); });
    return () => { live = false; sub.remove(); };
  }, [visible]);
  const chooseNavApp = (id) => {
    setNavApp(id);
    setNavigationApp(id).catch(() => {});
  };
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

  return (
    <Modal visible={modalVisible} animationType="none" transparent onRequestClose={onClose}>
      <Animated.View style={[styles.container, { transform: [{ translateX: slideAnim }] }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.7}>
            <AppIcon name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>App settings</Text>
          <View style={styles.headerRight} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

          <Text style={styles.sectionLabel}>Notifications</Text>
          <View style={styles.card}>
            <StatusRow label="Notifications" state={perms.notifications} onText="On" offText="Off" onPress={openPhoneSettings} />
          </View>
          <Text style={styles.hint}>
            {perms.notifications === 'off'
              ? 'New requests come as notifications. Turn them on in your phone\'s settings so you don\'t miss any.'
              : 'New requests come as notifications. Sound and vibration are set in your phone\'s settings.'}
          </Text>

          <Text style={styles.sectionLabel}>Location</Text>
          <View style={styles.card}>
            <StatusRow label="Location" state={perms.location} onText="Allowed" offText="Off" onPress={openPhoneSettings} />
          </View>
          <Text style={styles.hint}>
            {perms.location === 'off'
              ? 'Without location, routes to customers and live tracking for them don\'t work. Allow it in your phone\'s settings.'
              : 'Used for routes to customers and to show them you\'re on the way.'}
          </Text>

          <Text style={styles.sectionLabel}>Navigation</Text>
          <View style={styles.card}>
            {[{ id: 'ask', label: 'Ask every time' }, ...NAVIGATION_APPS].map((app, index) => (
              <TouchableOpacity
                key={app.id}
                style={[styles.row, index > 0 && styles.rowBorder]}
                activeOpacity={0.84}
                onPress={() => chooseNavApp(app.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: navApp === app.id }}
              >
                <View style={styles.navLabelRow}>
                  <NavAppLogo id={app.id} />
                  <Text style={styles.rowLabel}>{app.label}</Text>
                </View>
                {navApp === app.id && <AppIcon name="checkmark" size={20} color="#0053AD" />}
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.hint}>Navigate on a job opens this app for directions.</Text>

        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

// A permission the phone decides: its state on the right, tapping opens the
// phone's settings for PITWELL.
function StatusRow({ label, state, onText, offText, onPress }) {
  const off = state === 'off';
  return (
    <TouchableOpacity style={styles.row} activeOpacity={0.84} onPress={onPress} accessibilityRole="button" accessibilityHint="Opens your phone's settings">
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.selectRight}>
        {!!state && <Text style={[styles.selectValue, off ? styles.valueOff : styles.valueOn]}>{off ? offText : onText}</Text>}
        <AppIcon name="chevron-forward" size={16} color="#C8CDD4" />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  navLabelRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  container: { flex: 1, backgroundColor: '#F5F6F8' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 72, paddingBottom: 14 },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#001941', fontSize: 17, fontWeight: '700' },
  headerRight: { width: 36 },
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  sectionLabel: { color: '#5E646D', fontSize: 11, fontWeight: '700', marginBottom: 8, marginTop: 18, marginLeft: 2 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#ECEEF0', paddingHorizontal: 14, overflow: 'hidden' },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  rowLabel: { color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '700' },
  hint: { color: '#5E646D', fontSize: 12, lineHeight: 16, fontWeight: '500', marginTop: 8, paddingHorizontal: 2 },
  valueOn: { color: '#16A34A', fontWeight: '600' },
  valueOff: { color: '#D97706', fontWeight: '600' },
  selectRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  selectValue: { color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '700' },
});
