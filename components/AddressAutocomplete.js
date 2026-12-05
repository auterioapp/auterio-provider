import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { authorizedFetch } from '../apiClient';
import { API_URL } from '../constants';

const WAIT_MS = 300;

// A v4-style id for one typing session (Google bills a session, not each key).
const newSession = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = Math.floor(Math.random() * 16);
  return (c === 'x' ? r : (r % 4) + 8).toString(16);
});

// An address field with suggestions while typing (server: /geocode/autocomplete,
// Google Places, US only). Picking one fills the field with the full address and
// reports its coordinates: onPick({ address, latitude, longitude }). Typing by
// hand still works; then onChangeText alone is called (no coordinates).
// onFocus / onSuggestions: the screen scrolls the field and its list into view.
export default function AddressAutocomplete({ value, onChangeText, onPick, onFocus, onSuggestions, placeholder = 'Start typing an address', style }) {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState(false);
  // Suggestions only for what the person types, not for an address filled in
  // from the profile (that would list the same address right under it).
  const [typed, setTyped] = useState(false);
  const session = useRef(newSession());
  const latest = useRef(0);

  useEffect(() => {
    const text = String(value || '').trim();
    if (!typed || picked || text.length < 3) {
      setSuggestions([]);
      return undefined;
    }
    const request = ++latest.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const query = `q=${encodeURIComponent(text)}&session=${session.current}`;
        const res = await authorizedFetch(`${API_URL}/geocode/autocomplete?${query}`);
        const data = res.ok ? await res.json() : null;
        if (request === latest.current) {
          setSuggestions(data?.suggestions || []);
          if (data?.suggestions?.length) onSuggestions?.();
        }
      } catch {
        if (request === latest.current) setSuggestions([]);
      } finally {
        if (request === latest.current) setLoading(false);
      }
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, [value, picked, typed]);

  const change = (text) => {
    setTyped(true);
    setPicked(false);
    onChangeText(text);
  };

  const pick = async (item) => {
    Keyboard.dismiss();
    setSuggestions([]);
    setPicked(true);
    onChangeText(item.text.replace(/,\s*USA$/i, ''));
    try {
      const res = await authorizedFetch(`${API_URL}/geocode/place?id=${encodeURIComponent(item.id)}&session=${session.current}`);
      if (res.ok) {
        const place = await res.json();
        onChangeText(place.address);
        onPick?.(place);
      }
    } catch {
      // The text stays; the server finds the coordinates from it later.
    }
    session.current = newSession();
  };

  return (
    <View>
      <View style={[styles.field, style]}>
        <Ionicons name="location-outline" size={18} color="#5E646D" />
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={change}
          placeholder={placeholder}
          placeholderTextColor="#9CA3AF"
          autoCapitalize="words"
          autoCorrect={false}
          textContentType="fullStreetAddress"
          returnKeyType="done"
          onFocus={onFocus}
        />
        {loading && <ActivityIndicator size="small" color="#0053AD" />}
      </View>
      {suggestions.length > 0 && (
        <View style={styles.list}>
          {suggestions.map((item, index) => (
            <TouchableOpacity
              key={item.id}
              style={[styles.row, index > 0 && styles.rowBorder]}
              onPress={() => pick(item)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={item.text}
            >
              <Ionicons name="location" size={16} color="#0053AD" style={styles.rowIcon} />
              <View style={styles.rowText}>
                <Text style={styles.main} numberOfLines={1}>{item.main}</Text>
                {!!item.secondary && <Text style={styles.secondary} numberOfLines={1}>{item.secondary.replace(/,\s*USA$/i, '')}</Text>}
              </View>
            </TouchableOpacity>
          ))}
          <Text style={styles.attribution}>Powered by Google</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, borderColor: '#E1E4E8', borderRadius: 12, paddingHorizontal: 12, backgroundColor: '#FFFFFF' },
  input: { flex: 1, paddingVertical: 13, fontSize: 15, color: '#001941' },
  list: { marginTop: 6, borderWidth: 1, borderColor: '#E1E4E8', borderRadius: 12, backgroundColor: '#FFFFFF', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 11 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#F0F1F3' },
  rowIcon: { marginRight: 10 },
  rowText: { flex: 1 },
  main: { fontSize: 15, fontWeight: '600', color: '#001941' },
  secondary: { fontSize: 13, color: '#5E646D', marginTop: 1 },
  attribution: { fontSize: 11, color: '#9CA3AF', textAlign: 'right', paddingHorizontal: 12, paddingVertical: 6 },
});
