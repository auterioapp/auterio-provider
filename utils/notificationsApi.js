import { fetchJson } from '../apiClient';
import { API_URL } from '../constants';

// The bell's feed on the server (backend routes/notifications.js).
export const loadNotifications = ({ before, limit = 30 } = {}) =>
  fetchJson(`${API_URL}/notifications?limit=${limit}${before ? `&before=${encodeURIComponent(before)}` : ''}`);

export const loadUnreadCount = () =>
  fetchJson(`${API_URL}/notifications/unread-count`).then(data => Number(data?.unread) || 0);

// ids: the ones opened; none: all of them. Answers the unread count left.
export const markNotificationsRead = (ids) =>
  fetchJson(`${API_URL}/notifications/read`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ids ? { ids } : {}),
  }).then(data => Number(data?.unread) || 0);

// What each kind looks like in the list.
const KINDS = {
  new_order: { icon: 'flash-outline', color: '#0053AD' },
  order_confirmed: { icon: 'checkmark-circle-outline', color: '#16A34A' },
  estimate_approved: { icon: 'checkmark-circle-outline', color: '#16A34A' },
  estimate_declined: { icon: 'close-circle-outline', color: '#DC2626' },
  change_request: { icon: 'construct-outline', color: '#008DDC' },
  order_cancelled: { icon: 'close-circle-outline', color: '#DC2626' },
  order_released: { icon: 'arrow-undo-outline', color: '#5E646D' },
  new_review: { icon: 'star', color: '#F5A524' },
  verification_update: { icon: 'shield-checkmark-outline', color: '#0053AD' },
  document_update: { icon: 'document-text-outline', color: '#D97706' },
};
export const kindOf = (notification) => KINDS[notification?.type] || { icon: 'notifications-outline', color: '#5E646D' };

// "Just now", "5 min ago", "3 h ago", then the time or the date.
export function timeAgo(date, now = Date.now()) {
  const at = new Date(date);
  const mins = Math.floor((now - at.getTime()) / 60000);
  if (!Number.isFinite(mins)) return '';
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 6 * 60) return `${Math.floor(mins / 60)} h ago`;
  return at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

// "Today", "Yesterday", or "Dec 3".
export function dayLabel(date, now = new Date()) {
  const at = new Date(date);
  if (at.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (at.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(at.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}
