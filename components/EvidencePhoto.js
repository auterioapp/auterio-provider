import { useEffect, useState } from 'react';
import { Image, Modal, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { API_URL } from '../constants';

// The photo taken to show why extra work was needed (an order photo of kind
// 'evidence'): a thumbnail, full screen on tap. As the customer app's
// components/EvidencePhoto; the image needs the auth header.
const SERVER_URL = API_URL.replace(/\/api\/?$/, '');

export default function EvidencePhoto({ orderId, photoId, size = 56 }) {
  const [token, setToken] = useState(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync('providerToken').then(value => { if (active) setToken(value); }).catch(() => {});
    return () => { active = false; };
  }, []);

  if (!orderId || !photoId || !token) return null;
  const source = { uri: `${SERVER_URL}/api/orders/${orderId}/photos/${photoId}`, headers: { Authorization: `Bearer ${token}` } };

  return (
    <>
      <TouchableOpacity onPress={() => setOpen(true)} activeOpacity={0.85} accessibilityRole="imagebutton" accessibilityLabel="Photo of why it was needed">
        <Image source={source} style={[styles.thumb, { width: size, height: size }]} />
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.viewer}>
          <Image source={source} style={styles.full} resizeMode="contain" />
          <TouchableOpacity style={styles.close} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  thumb: { borderRadius: 10, backgroundColor: '#F2F5F9' },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center' },
  full: { width: '100%', height: '80%' },
  close: { position: 'absolute', top: 56, right: 20, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
});
