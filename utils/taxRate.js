import { API_URL } from '../constants';

// The sales tax rate new estimates are priced with, from the server
// (GET /api/pricing/tax, backend routes/orderMoney.js currentTaxRate). Only the
// estimate preview uses it: the server prices the estimate again and keeps the
// rate on it (estimate.taxRate), which everything after reads instead.
// 6.75% until the server answers, and for estimates from before it kept the rate.
const DEFAULT_TAX_RATE = 0.0675;
let current = DEFAULT_TAX_RATE;

export async function loadTaxRate() {
  try {
    const response = await fetch(`${API_URL}/pricing/tax`);
    const data = await response.json();
    if (response.ok && Number.isFinite(data?.taxRate)) current = data.taxRate;
  } catch {}
  return current;
}

export const getTaxRate = () => current;

// The rate an estimate was priced with.
export const estimateTaxRate = (estimate) => (Number.isFinite(estimate?.taxRate) ? estimate.taxRate : DEFAULT_TAX_RATE);

// "10.25%" from 0.1025.
export const taxRateLabel = (rate) => `${Number((rate * 100).toFixed(3))}%`;
