import { Alert, Linking } from 'react-native';

// TODO: publish the Terms of Service and the Privacy Policy (App Store and Google
// Play also require the privacy policy link), then set EXPO_PUBLIC_TERMS_URL and
// EXPO_PUBLIC_PRIVACY_URL in .env and in the EAS build environment. Until then
// every link to them says the document is coming. Also set TERMS_VERSION on the
// server (Railway), and change it with each new version: sign-up records which
// version the provider agreed to (backend services/consent.js).
export const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL || null;
export const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL || null;

const DOCUMENTS = {
  terms: { title: 'Terms of Service', url: TERMS_URL },
  privacy: { title: 'Privacy Policy', url: PRIVACY_URL },
};

// Opens the published document in the browser.
export function openLegal(kind) {
  const { title, url } = DOCUMENTS[kind];
  if (!url) {
    Alert.alert(title, `Our ${title} will be published here soon.`);
    return;
  }
  Linking.openURL(url).catch(() => Alert.alert(title, 'We couldn\'t open the page. Please try again.'));
}
