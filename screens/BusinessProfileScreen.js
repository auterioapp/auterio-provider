import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Image, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '../components/AppIcon';
import { MainButton } from '../components/account/AccountPage';

// How the provider serves customers (backend profile "type": mobile / shop / both).
// Icons drawn for this screen by the bottom-menu rules (1.9 line, round corners,
// one or two inner strokes): service-van, repair-garage; Mobile & Shop shows both.
const TYPES = [
  { key: 'mobile', icons: ['service-van'], title: 'Mobile Service', sub: 'Travel to your customers' },
  { key: 'shop', icons: ['repair-garage'], title: 'Repair Shop', sub: 'Serve customers at your shop' },
  { key: 'both', icons: ['service-van', 'repair-garage'], title: 'Mobile & Shop', sub: 'Offer both service options' },
  // Towing only (backend type 'tow', 2027-01-02): the tow truck drawing from Services.
  { key: 'tow', image: require('../assets/icons/services/towing.png'), title: 'Towing', sub: 'Tow vehicles for your customers' },
];
const BLUE = '#0053AD';

// confirm: during Finish registration the current choice can be confirmed as it is.
export default function BusinessProfileScreen({ visible, providerType, onClose, onSave, confirm }) {
  const [type, setType] = useState(providerType || 'mobile');
  const [saving, setSaving] = useState(false);
  const [modalVisible, setModalVisible] = useState(visible);
  const slideAnim = useRef(new Animated.Value(Dimensions.get('window').width)).current;
  const insets = useSafeAreaInsets();
  const saved = providerType || 'mobile';

  useEffect(() => {
    if (visible) {
      setType(providerType || 'mobile');
    }
  }, [visible, providerType]);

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

  // Picking a card only selects it; Save changes sends it (the parent closes
  // this screen when the save works and shows an alert when it doesn't).
  const save = async () => {
    if ((type === saved && !confirm) || saving) return;
    setSaving(true);
    await onSave({ type });
    setSaving(false);
  };

  return (
    <Modal visible={modalVisible} animationType="none" transparent onRequestClose={onClose}>
      <Animated.View style={[styles.slideContainer, { transform: [{ translateX: slideAnim }] }]}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
            <AppIcon name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Service style</Text>
          <View style={{ width: 36 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.lead}>Choose how you serve your customers.</Text>
          <View style={styles.typeList} accessibilityRole="radiogroup">
            {TYPES.map((t) => {
              const selected = type === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  style={[styles.typeCard, selected && styles.typeCardOn]}
                  activeOpacity={0.84}
                  onPress={() => !saving && setType(t.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <View style={styles.typeIcon}>
                    {t.image
                      ? <Image source={t.image} style={styles.typeImage} resizeMode="contain" />
                      : t.icons.map(name => <AppIcon key={name} name={name} size={name === 'service-van' ? 32 : 28} color="#001941" />)}
                  </View>
                  <View style={styles.typeInfo}>
                    <Text style={styles.typeTitle}>{t.title}</Text>
                    <Text style={styles.typeSub}>{t.sub}</Text>
                  </View>
                  <View style={[styles.typeRadio, selected && styles.typeRadioOn]}>
                    {selected && <View style={styles.typeRadioFill} />}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <MainButton label={confirm && type === saved ? 'Confirm' : 'Save changes'} onPress={save} disabled={type === saved && !confirm} busy={saving} />
        </View>
      </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  slideContainer: { flex: 1, backgroundColor: '#fff' },
  container: { flex: 1, backgroundColor: '#fff' },

  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 72, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: '#F0F1F3' },
  closeBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#001941' },

  content: { padding: 20, paddingBottom: 32 },
  lead: { fontSize: 14, lineHeight: 20, color: '#5E646D', marginBottom: 16 },

  typeList: { gap: 12 },
  typeCard: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF' },
  typeCardOn: { borderColor: BLUE, backgroundColor: '#F2F7FD' },
  typeIcon: { width: 66, height: 44, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  typeImage: { width: 46, height: 32, tintColor: '#001941' },
  typeInfo: { flex: 1 },
  typeTitle: { color: '#001941', fontSize: 15, fontWeight: '700', marginBottom: 2 },
  typeSub: { color: '#5E646D', fontSize: 13, lineHeight: 18 },
  typeRadio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#D1D5DB', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  typeRadioOn: { borderColor: BLUE },
  typeRadioFill: { width: 10, height: 10, borderRadius: 5, backgroundColor: BLUE },

  footer: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#F0F1F3', backgroundColor: '#FFFFFF' },
});
