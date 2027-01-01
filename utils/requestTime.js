// Time on a new request, the same on Home and in Requests.
//
// An open request is shown to providers for SEARCH_WINDOW_MS from the start of
// the search (or the customer's retry), then the server takes it down (backend
// jobs/orderTimeoutJob.js NO_PROVIDERS_AFTER_MS).
export const SEARCH_WINDOW_MS = 10 * 60_000;
const SOON_MS = 2 * 60_000;

// A booking (an appointment waiting for the provider's answer) rather than a request for now.
export const isBooking = (order) => order?.status === 'scheduled_pending' || order?.status === 'scheduled' || !!order?.isScheduledRequest || !!order?.scheduledAt;

// When the search for this request started.
export function searchStartedAt(order) {
  return [order?.tracking?.searchStartedAt, order?.payment?.authorizedAt, order?.createdAt]
    .map(value => (value ? new Date(value).getTime() : NaN))
    .find(Number.isFinite);
}

// "Just now" for the first minute, then "7 min left"; the last two minutes in orange (soon).
export function searchTimeLeft(order, now = Date.now()) {
  const started = searchStartedAt(order);
  if (!Number.isFinite(started)) return { text: '', soon: false };
  const elapsed = now - started;
  if (elapsed < 60_000) return { text: 'Just now', soon: false };
  const left = SEARCH_WINDOW_MS - elapsed;
  if (left <= 60_000) return { text: '<1 min left', soon: true };
  return { text: `${Math.ceil(left / 60_000)} min left`, soon: left <= SOON_MS };
}

// A booking: when it is ("Today, 3:00 PM", "Tomorrow, 10:00 AM", "Dec 9, 11:30 AM").
export function bookingTimeLabel(order) {
  if (!order?.scheduledAt) return order?.scheduledSlotLabel || '';
  const at = new Date(order.scheduledAt);
  if (Number.isNaN(at.getTime())) return order.scheduledSlotLabel || '';
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  if (at.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (at.toDateString() === tomorrow.toDateString()) return `Tomorrow, ${time}`;
  return `${at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}

// Requests for now, the one with the least time left first; bookings, the soonest first.
export function splitRequests(requests = []) {
  const now = requests.filter(order => !isBooking(order))
    .sort((a, b) => (searchStartedAt(a) || 0) - (searchStartedAt(b) || 0));
  const bookings = requests.filter(isBooking)
    .sort((a, b) => new Date(a.scheduledAt || 0) - new Date(b.scheduledAt || 0));
  return { now, bookings };
}

// When a job finished, short: "2:30 PM" today, else the date, "Dec 31" (and
// the year only when it isn't this year's).
export function shortWhen(value) {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return '';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (at >= today) return at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const sameYear = at.getFullYear() === today.getFullYear();
  return at.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}
