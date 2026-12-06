import { useEffect, useRef, useState } from 'react';
import { fetchJson } from '../jobApiClient';
import { API_URL } from '../constants';
import { roadMilesBetween } from './serviceUtils';

// The real drive to the customer from the server (GET /orders/:id/route: road
// miles and minutes with traffic, Google Routes; the estimate when it can't say):
//   { miles, minutes, from: 'live' | 'address', source: 'route' | 'estimate' } or null.
// Asked when the screen opens and again while driving, once the provider has
// moved half a mile and a few minutes have passed: few paid requests per job.
const MOVE_MILES = 0.5;
const MIN_GAP_MS = 2.5 * 60_000;
const REFRESH_MS = 3 * 60_000;

export default function useDriveRoute(orderId, providerCoord, { enabled = true } = {}) {
  const [route, setRoute] = useState(null);
  const last = useRef({ at: 0, coord: null, busy: false });

  const load = async (coord) => {
    if (!orderId || last.current.busy) return;
    last.current.busy = true;
    try {
      const next = await fetchJson(`${API_URL}/orders/${orderId}/route`);
      if (next && Number.isFinite(Number(next.miles))) setRoute(next);
      last.current.at = Date.now();
      last.current.coord = coord || null;
    } catch {
      // Keeps the last answer; the screens fall back to the estimate.
    } finally {
      last.current.busy = false;
    }
  };

  // On open, and every few minutes while the screen is up.
  useEffect(() => {
    if (!enabled || !orderId) return undefined;
    load(providerCoord);
    const timer = setInterval(() => load(providerCoord), REFRESH_MS);
    return () => clearInterval(timer);
  }, [enabled, orderId]);

  // Moved enough since the last answer: ask again (not more often than MIN_GAP_MS).
  useEffect(() => {
    if (!enabled || !orderId || !providerCoord) return;
    const { at, coord } = last.current;
    const moved = coord ? roadMilesBetween(coord, providerCoord) / 1.25 : Infinity;
    if (moved >= MOVE_MILES && Date.now() - at >= MIN_GAP_MS) load(providerCoord);
  }, [enabled, orderId, providerCoord?.latitude, providerCoord?.longitude]);

  return route;
}
