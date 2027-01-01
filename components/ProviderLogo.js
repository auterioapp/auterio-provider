import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { API_URL } from '../constants';

// The server's logoUrl ("/api/profiles/<id>/logo?v=…", services/providerLogo.js) → a full address.
export const logoUri = (logoUrl) => (logoUrl ? API_URL.replace(/\/api\/?$/, '') + logoUrl : null);

// The provider's logo in a round frame (style gives its size and background);
// without one, or if it can't load, the fallback (initials, a camera) instead.
export default function ProviderLogo({ logoUrl, style, fallback }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logoUrl]);
  const uri = !failed && logoUri(logoUrl);
  return (
    <View style={[style, styles.clip]}>
      {uri ? <Image source={{ uri }} style={styles.fill} resizeMode="cover" onError={() => setFailed(true)} accessibilityIgnoresInvertColors /> : fallback}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  fill: { ...StyleSheet.absoluteFill },
});
