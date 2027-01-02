import { Ionicons } from '@expo/vector-icons';
import UiIcon, { hasUiIcon } from './UiIcon';

// Ionicons name → its PITWELL icon (assets/icons/README.md, sets B1–B5). The
// screens keep naming icons as before; what has a PITWELL drawing is drawn with
// it, the rest (e.g. the service-type icons) stays Ionicons until it gets one.
// A PITWELL name ("business-type") can be used directly too.
const PITWELL = {
  'navigate-outline': 'mobile-service',
  'business-outline': 'shop-service',
  'storefront-outline': 'shop-front',
  'briefcase-outline': 'jobs',
  'person-outline': 'customer',
  'car-outline': 'vehicle',
  'calendar-outline': 'schedule',
  'time-outline': 'eta',
  'location-outline': 'location',
  'radio-outline': 'online',
  'cloud-offline-outline': 'offline',
  'swap-horizontal-outline': 'swap',
  'mail-open-outline': 'no-requests',
  'rocket-outline': 'getting-started',
  'wallet-outline': 'wallet',
  'cash-outline': 'cash',
  'card-outline': 'card',
  'receipt-outline': 'receipt',
  'ticket-outline': 'avg-ticket',
  'trending-up-outline': 'trend-up',
  'trending-down-outline': 'trend-down',
  'construct-outline': 'services',
  'pricetag-outline': 'pricing',
  'chatbubble-outline': 'reviews',
  star: 'rating-star',
  'headset-outline': 'support',
  'settings-outline': 'settings',
  'document-text-outline': 'document',
  'notifications-outline': 'notifications',
  'log-out-outline': 'log-out',
  'shield-checkmark': 'verified',
  'shield-checkmark-outline': 'verified',
  'shield-outline': 'not-verified',
  'lock-closed': 'locked',
  'lock-closed-outline': 'locked',
  'checkmark-circle': 'done',
  'checkmark-circle-outline': 'done-outline',
  'checkmark-done': 'all-done',
  'ellipse-outline': 'step-empty',
  'close-circle': 'declined',
  'close-circle-outline': 'declined',
  'alert-circle-outline': 'alert',
  'information-circle-outline': 'info',
  'filter-outline': 'filter',
  'search-outline': 'search',
  refresh: 'refresh',
  'refresh-outline': 'refresh',
  close: 'close',
  'chevron-forward': 'chevron-right',
};

// Icon colors by role, the same on every screen:
// primary — menu items, stat tiles, cards; secondary — small icons beside text;
// chevron — "open" arrows; muted — big empty-state icons; status colors only for
// statuses; star — the rating star; shop — shop visits (as in the customer app).
export const ICON = {
  primary: '#0053AD',
  secondary: '#5E646D',
  chevron: '#C8CDD4',
  muted: '#C8CDD4',
  header: '#001941',
  success: '#16A34A',
  warning: '#D97706',
  danger: '#DC2626',
  star: '#F5B301',
  shop: '#008DDC',
};

export const pitwellIconFor = (name) => (hasUiIcon(name) ? name : PITWELL[name] || null);

// Drop-in for <Ionicons name size color style />.
export default function AppIcon({ name, size = 20, color, style, strokeWidth }) {
  const own = pitwellIconFor(name);
  if (own) return <UiIcon name={own} size={size} color={color} style={style} strokeWidth={strokeWidth} />;
  return <Ionicons name={name} size={size} color={color} style={style} />;
}
