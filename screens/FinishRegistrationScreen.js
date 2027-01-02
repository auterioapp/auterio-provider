import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '../components/AppIcon';
import { MainButton } from '../components/account/AccountPage';

// "Finish registration": what a new provider still has to do before review, in
// any order. Each item opens the profile screen it belongs to (ProfileScreen
// owns them); done items are ticked from the server's data. Submit sends the
// profile for review, and the server checks everything again.
//
// items: [{ id, title, subtitle, icon, done, optional, onPress }]
const BLUE = '#0053AD';
const GREEN = '#16A34A';

// The wrench is drawn smaller inside its square than the other icons: shown a bit larger so the list looks even.
const ICON_SIZE = { 'profile-services': 32 };

// children: the steps' own screens (modals), rendered inside this window so they open over it.
export default function FinishRegistrationScreen({ visible, onClose, items = [], onSubmit, submitting, status, children }) {
  const [modalVisible, setModalVisible] = useState(visible);
  const slideAnim = useRef(new Animated.Value(Dimensions.get('window').width)).current;
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (visible) {
      setModalVisible(true);
      Animated.timing(slideAnim, { toValue: 0, duration: 280, useNativeDriver: true }).start();
    } else {
      Animated.timing(slideAnim, { toValue: Dimensions.get('window').width, duration: 250, useNativeDriver: true }).start(() => setModalVisible(false));
    }
  }, [visible]);

  const required = items.filter(i => !i.optional);
  const done = required.filter(i => i.done).length;
  const ready = required.length > 0 && done === required.length;
  const rejected = status === 'rejected';

  return (
    <Modal visible={modalVisible} animationType="none" transparent onRequestClose={onClose}>
      <Animated.View style={[styles.slide, { transform: [{ translateX: slideAnim }] }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Back">
            <AppIcon name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Finish registration</Text>
          <View style={{ width: 36 }} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={styles.lead}>
            {rejected
              ? 'Fix what we asked for, then send your profile again.'
              : 'Complete these steps in any order. Everything is saved as you go. Then send your profile for review: once it’s approved, you can go online and take orders.'}
          </Text>

          <View style={styles.progressHead}>
            <Text style={styles.progressText}>{done} of {required.length} done</Text>
            {ready && <Text style={styles.progressReady}>Ready to send</Text>}
          </View>
          <View style={styles.progressBg} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: required.length, now: done }}>
            <View style={[styles.progressFill, { width: `${required.length ? (done / required.length) * 100 : 0}%` }]} />
          </View>

          <View style={styles.list}>
            {items.map((item, i) => (
              <TouchableOpacity
                key={item.id}
                style={[styles.row, i > 0 && styles.rowBorder]}
                activeOpacity={0.84}
                onPress={item.onPress}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}${item.done ? ', done' : item.optional ? ', optional' : ', to do'}`}
              >
                <View style={styles.rowIcon}>
                  <AppIcon name={item.icon} size={ICON_SIZE[item.icon] || 28} strokeWidth={1.9} color="#001941" />
                </View>
                <View style={styles.rowInfo}>
                  <View style={styles.rowTitleLine}>
                    <Text style={styles.rowTitle}>{item.title}</Text>
                    {item.optional && <Text style={styles.optional}>Optional</Text>}
                  </View>
                  <Text style={styles.rowSub} numberOfLines={2}>{item.subtitle}</Text>
                </View>
                {item.done
                  ? <AppIcon name="checkmark-circle" size={22} color={GREEN} />
                  : <AppIcon name="chevron-forward" size={18} color="#8A94A3" />}
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.note}>
            <Text style={styles.noteText}>We check your documents and details before you get requests. You’ll get a notification when you’re approved.</Text>
          </View>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          {!ready && <Text style={styles.hint}>{required.length - done} {required.length - done === 1 ? 'step' : 'steps'} left before you can send it</Text>}
          <MainButton label={rejected ? 'Send again' : 'Submit for review'} onPress={onSubmit} disabled={!ready} busy={submitting} />
        </View>
      </Animated.View>
      {children}
    </Modal>
  );
}

const styles = StyleSheet.create({
  slide: { flex: 1, backgroundColor: '#FFFFFF' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 72, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: '#F0F1F3' },
  closeBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#001941' },

  content: { padding: 20, paddingBottom: 32 },
  lead: { fontSize: 14, lineHeight: 20, color: '#5E646D', marginBottom: 18 },

  progressHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  progressText: { fontSize: 13, fontWeight: '700', color: '#001941' },
  progressReady: { fontSize: 13, fontWeight: '700', color: GREEN },
  progressBg: { height: 6, borderRadius: 3, backgroundColor: '#EEF1F5', overflow: 'hidden', marginBottom: 18 },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: BLUE },

  list: { borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 16, backgroundColor: '#FFFFFF' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  rowIcon: { width: 36, alignItems: 'center', justifyContent: 'center' },
  rowInfo: { flex: 1, minWidth: 0 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: '#001941' },
  optional: { fontSize: 11, fontWeight: '700', color: '#5E646D', backgroundColor: '#F3F4F6', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  rowSub: { fontSize: 13, lineHeight: 18, color: '#5E646D', marginTop: 2 },

  note: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: 16, padding: 14, borderRadius: 14, backgroundColor: '#F2F7FD' },
  noteText: { flex: 1, fontSize: 13, lineHeight: 19, color: '#1E3A5F' },

  footer: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#F0F1F3', backgroundColor: '#FFFFFF' },
  hint: { textAlign: 'center', fontSize: 13, color: '#5E646D', marginBottom: 10 },
});
