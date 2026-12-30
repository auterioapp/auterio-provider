import AsyncStorage from '@react-native-async-storage/async-storage';
import { authorizedFetch } from '../apiClient';
import { API_URL } from '../constants';

// The provider's warranty (decisions 2026-12-29). Their usual terms live on their
// profile on the server (backend services/warranty.js: { days, miles, coverage,
// terms }); this phone keeps a copy in '@warranty_policy' for Final review. At
// completion the provider may change it for that one job.

export const WARRANTY_KEY = '@warranty_policy';
export const MAX_TERMS = 300;

export const WARRANTY_OPTIONS = [
  { id: 'none',   label: 'No warranty',           days: null, miles: null },
  { id: '30d',    label: '30 days / 1,000 miles', days: 30,   miles: 1000 },
  { id: '90d',    label: '90 days / 4,000 miles', days: 90,   miles: 4000 },
  { id: '1y',     label: '1 year / 12,000 miles', days: 365,  miles: 12000 },
  { id: 'custom', label: 'Custom',                days: null, miles: null },
];

export const COVERAGE_OPTIONS = [
  { id: 'parts_labor', label: 'Parts and labor' },
  { id: 'parts',       label: 'Parts only' },
  { id: 'labor',       label: 'Labor only' },
];
const COVERAGE_TEXT = { parts_labor: 'parts and labor', parts: 'parts only', labor: 'labor only' };

const wholeOrNull = (value) => {
  const n = parseInt(String(value ?? '').replace(/[,\s]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// { days, miles, coverage, terms } or null for none; reads the older { id, days, miles }.
export function cleanWarranty(raw) {
  if (!raw || typeof raw !== 'object' || raw.id === 'none') return null;
  const days = wholeOrNull(raw.days);
  const miles = wholeOrNull(raw.miles);
  if (!days && !miles) return null;
  const coverage = COVERAGE_TEXT[raw.coverage] ? raw.coverage : 'parts_labor';
  const terms = typeof raw.terms === 'string' ? raw.terms.trim().slice(0, MAX_TERMS) : '';
  return { days, miles, coverage, terms: terms || null };
}

// Which preset these terms are, or 'custom'.
export function optionIdOf(warranty) {
  if (!warranty) return 'none';
  const preset = WARRANTY_OPTIONS.find(o => o.days && o.days === warranty.days && o.miles === warranty.miles);
  return preset ? preset.id : 'custom';
}

// "90 days / 4,000 miles", "1 year", "2,000 miles".
export function warrantyTerm(warranty) {
  if (!warranty) return 'No warranty';
  return [
    warranty.days ? (warranty.days === 365 ? '1 year' : `${warranty.days} ${warranty.days === 1 ? 'day' : 'days'}`) : null,
    warranty.miles ? `${Number(warranty.miles).toLocaleString('en-US')} miles` : null,
  ].filter(Boolean).join(' / ');
}

export const coverageText = (warranty) => COVERAGE_TEXT[warranty?.coverage] || COVERAGE_TEXT.parts_labor;

// "90-day / 4,000-mile warranty on parts and labor", or null without a warranty.
export function warrantyLine(warranty) {
  if (!warranty || (!warranty.days && !warranty.miles)) return null;
  const parts = [
    warranty.days ? (warranty.days === 365 ? '1-year' : `${warranty.days}-day`) : null,
    warranty.miles ? `${Number(warranty.miles).toLocaleString('en-US')}-mile` : null,
  ].filter(Boolean);
  return `${parts.join(' / ')} warranty on ${coverageText(warranty)}`;
}

// The copy on this phone (null = none or never chosen).
export async function loadWarrantyPolicy() {
  try {
    return cleanWarranty(JSON.parse(await AsyncStorage.getItem(WARRANTY_KEY) || 'null'));
  } catch {
    return null;
  }
}

export const cacheWarranty = (warranty) =>
  AsyncStorage.setItem(WARRANTY_KEY, JSON.stringify(warranty || { id: 'none' })).catch(() => {});

// Saves the usual terms on the profile (PUT /profiles/:id { warranty }) and here.
export async function saveWarrantyPolicy(providerId, warranty) {
  const clean = cleanWarranty(warranty);
  await cacheWarranty(clean);
  const res = await authorizedFetch(`${API_URL}/profiles/${providerId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ warranty: clean }),
  });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return clean;
}
