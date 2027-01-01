import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AppIcon from '../components/AppIcon';
import { PROVIDER_FAQ, SUPPORT_EMAIL, SUPPORT_PHONE, supportPhoneText } from '../support';

const EASE_MS = 220;

// Profile → Help & Support: how to reach PITWELL (a call, and email once there's
// a mailbox; support.js), the Provider ID to give them, and short answers to
// what providers ask most. Typography as on Profile and App settings.
export default function HelpSupportScreen({ visible, onClose, shortId }) {
  const [modalVisible, setModalVisible] = useState(visible);
  const [open, setOpen] = useState(null);
  const slideAnim = useRef(new Animated.Value(Dimensions.get('window').width)).current;

  useEffect(() => {
    if (visible) {
      setModalVisible(true);
      Animated.timing(slideAnim, { toValue: 0, duration: 280, useNativeDriver: true }).start();
    } else {
      Animated.timing(slideAnim, { toValue: Dimensions.get('window').width, duration: 250, useNativeDriver: true }).start(() => {
        setModalVisible(false);
        setOpen(null);
      });
    }
  }, [visible]);

  const call = () => Linking.openURL(`tel:${SUPPORT_PHONE}`).catch(() => {});
  const email = () => SUPPORT_EMAIL && Linking.openURL(`mailto:${SUPPORT_EMAIL}${shortId ? `?subject=${encodeURIComponent(`Provider ${shortId}`)}` : ''}`).catch(() => {});

  return (
    <Modal visible={modalVisible} animationType="none" transparent onRequestClose={onClose}>
      <Animated.View style={[styles.container, { transform: [{ translateX: slideAnim }] }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.7} accessibilityLabel="Back">
            <AppIcon name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Help & Support</Text>
          <View style={styles.headerRight} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionLabel}>Contact us</Text>
          <View style={styles.card}>
            <TouchableOpacity style={styles.row} activeOpacity={0.84} onPress={call} accessibilityRole="button">
              <AppIcon name="call-outline" size={22} color="#0053AD" />
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>Call support</Text>
                {/* The number on one line, never split. */}
                <Text style={styles.rowSub} numberOfLines={1}>{supportPhoneText()}</Text>
              </View>
              <AppIcon name="chevron-forward" size={16} color="#C8CDD4" />
            </TouchableOpacity>
            {!!SUPPORT_EMAIL && (
              <TouchableOpacity style={[styles.row, styles.rowBorder]} activeOpacity={0.84} onPress={email} accessibilityRole="button">
                <AppIcon name="mail-outline" size={22} color="#0053AD" />
                <View style={styles.rowText}>
                  <Text style={styles.rowLabel}>Email us</Text>
                  <Text style={styles.rowSub} numberOfLines={1}>{SUPPORT_EMAIL}</Text>
                </View>
                <AppIcon name="chevron-forward" size={16} color="#C8CDD4" />
              </TouchableOpacity>
            )}
          </View>
          {!!shortId && (
            <Text style={styles.hint}>Your Provider ID is <Text style={styles.hintStrong}>{shortId}</Text>. Have it ready when you contact us.</Text>
          )}

          <Text style={styles.sectionLabel}>Common questions</Text>
          <View style={styles.card}>
            {PROVIDER_FAQ.map((item, index) => {
              const isOpen = open === index;
              return (
                <View key={item.q} style={index > 0 && styles.rowBorder}>
                  <TouchableOpacity
                    style={styles.qRow}
                    activeOpacity={0.84}
                    onPress={() => setOpen(isOpen ? null : index)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isOpen }}
                  >
                    <Text style={styles.question}>{item.q}</Text>
                    <AppIcon name={isOpen ? 'chevron-up' : 'chevron-down'} size={16} color="#8A94A3" />
                  </TouchableOpacity>
                  {isOpen && <Text style={styles.answer}>{item.a}</Text>}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F6F8' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 72, paddingBottom: 14 },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#001941', fontSize: 17, fontWeight: '700' },
  headerRight: { width: 36 },
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  sectionLabel: { color: '#5E646D', fontSize: 11, fontWeight: '700', marginBottom: 8, marginTop: 18, marginLeft: 2 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#ECEEF0', paddingHorizontal: 14, overflow: 'hidden' },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  rowText: { flex: 1, minWidth: 0 },
  rowLabel: { color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '700' },
  rowSub: { color: '#5E646D', fontSize: 12, lineHeight: 16, fontWeight: '500', marginTop: 2 },
  hint: { color: '#5E646D', fontSize: 12, lineHeight: 16, fontWeight: '500', marginTop: 8, paddingHorizontal: 2 },
  hintStrong: { color: '#001941', fontWeight: '700' },
  qRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  question: { flex: 1, color: '#001941', fontSize: 14, lineHeight: 18, fontWeight: '700' },
  answer: { color: '#5E646D', fontSize: 13, lineHeight: 19, fontWeight: '500', paddingBottom: 14, paddingRight: 26 },
});
