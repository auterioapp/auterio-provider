import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// A temporary page for what isn't ready yet (Support, Performance, the Privacy
// Policy and the Terms of Service): its name and that it's on its way, instead of
// a tap that does nothing or an old website.
const PAGES = {
  support: { title: 'Support', icon: 'headset-outline', text: "We're setting up PITWELL support. You'll be able to reach us right from here soon." },
  performance: { title: 'Performance', icon: 'trending-up-outline', text: "Your acceptance rate, on-time arrivals and ratings over time will be here soon." },
  privacy: { title: 'Privacy Policy', icon: 'lock-closed-outline', text: "We're finishing PITWELL's Privacy Policy. It will be here soon." },
  terms: { title: 'Terms of Service', icon: 'document-text-outline', text: "We're finishing PITWELL's Terms of Service. They will be here soon." },
};

export default function ComingSoonScreen({ page, onClose }) {
  const insets = useSafeAreaInsets();
  const info = PAGES[page];
  return (
    <Modal visible={!!info} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.7} accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{info?.title}</Text>
          <View style={styles.backBtn} />
        </View>
        <View style={styles.body}>
          <View style={styles.icon}>
            <Ionicons name={info?.icon || 'time-outline'} size={30} color="#0053AD" />
          </View>
          <Text style={styles.title}>Coming soon</Text>
          <Text style={styles.text}>{info?.text}</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FBFCFE' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10 },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#001941', fontSize: 17, fontWeight: '800' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 36, paddingBottom: 80 },
  icon: { width: 64, height: 64, borderRadius: 18, backgroundColor: '#EAF2FC', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  title: { color: '#001941', fontSize: 20, fontWeight: '800', marginBottom: 8 },
  text: { color: '#5E646D', fontSize: 15, lineHeight: 22, textAlign: 'center' },
});
