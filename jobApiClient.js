import * as SecureStore from 'expo-secure-store';
import { refreshAccessToken, parseJsonSafe } from './apiClient';

let _authToken = null;
let _refreshToken = null;
let _onAuthFailure = null;

// Refresh tokens are one-time on the server, so this never keeps its own copy:
// apiClient's refresh (shared with the rest of the app) reads and saves them.
async function tryRefreshToken() {
  // apiClient may have refreshed already: then the saved access token is newer.
  const saved = await SecureStore.getItemAsync('providerToken');
  if (saved && saved !== _authToken) {
    _authToken = saved;
    return true;
  }
  try {
    _authToken = await refreshAccessToken();
    return true;
  } catch (error) {
    // Only a rejected refresh token signs the provider out; a network error doesn't.
    if ([400, 401, 403].includes(error?.status) || error?.message === 'No refresh token') _onAuthFailure?.();
    return false;
  }
}

function parseResponse(text, contentType, status) {
  if (!text) return null;
  if (!contentType.includes('application/json')) throw new Error(`Expected JSON, received ${contentType || 'unknown content type'}`);
  return JSON.parse(text);
}

async function fetchJson(url, options = {}) {
  const makeHeaders = () => ({
    ...(options.headers || {}),
    ...(_authToken && _authToken !== 'logged_in' ? { Authorization: `Bearer ${_authToken}` } : {}),
  });

  const response = await fetch(url, { ...options, headers: makeHeaders() });
  const text = await response.text();
  const contentType = response.headers.get('content-type') || '';

  // Auto-refresh on 401
  if (response.status === 401 && _refreshToken) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      const retry = await fetch(url, { ...options, headers: makeHeaders() });
      const retryText = await retry.text();
      const retryCT = retry.headers.get('content-type') || '';
      if (!retry.ok) {
        const payload = parseJsonSafe(retryText) || {};
        const e = new Error(payload.error || payload.message || `Request failed: ${retry.status}`);
        e.status = retry.status;
        throw e;
      }
      return parseResponse(retryText, retryCT, retry.status);
    }
    // The session couldn't be renewed: an error, so the screen says it wasn't
    // saved (it used to get null, as if it had been).
    const e = new Error('Your session has expired. Sign in again.');
    e.status = 401;
    throw e;
  }

  if (!response.ok) {
    let message = `Request failed: ${response.status}`;
    const payload = contentType.includes('application/json') ? parseJsonSafe(text) : null;
    if (payload) {
      message = payload.error || payload.message || message;
    } else if (text) {
      message = `${message} ${text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}`;
    }
    const e = new Error(message);
    e.status = response.status;
    throw e;
  }
  return parseResponse(text, contentType, response.status);
}

export function setAuthToken(token) {
  _authToken = token;
}

export function setRefreshToken(token) {
  _refreshToken = token;
}

export function setOnAuthFailure(fn) {
  _onAuthFailure = fn;
}

export { fetchJson };
