import { Credit, CurrencyMode, Installment, Sale } from '../types';

export function formatMoney(val: number | undefined | null): string {
  const num = Number(val) || 0;
  return '$' + num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatBs(usdVal: number | undefined | null, rate: number): string {
  const bs = (Number(usdVal) || 0) * (Number(rate) > 0 ? Number(rate) : 50);
  return 'Bs. ' + bs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatBsDirect(bsVal: number | undefined | null): string {
  return 'Bs. ' + (Number(bsVal) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatCurrencyValue(
  usdVal: number,
  currency: CurrencyMode,
  rate: number,
): string {
  return currency === 'VES' ? formatBs(usdVal, rate) : formatMoney(usdVal);
}

export function round2(val: number): number {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

export function formatNowDateTime(): string {
  const now = new Date();
  return (
    now.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
    ' ' +
    now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );
}

export function formatShortDate(): string {
  return new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function createId(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && crypto.getRandomValues
    ? Array.from(crypto.getRandomValues(new Uint8Array(4)))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

/**
 * Normalizes phone numbers for WhatsApp `wa.me` links.
 * Converts local Venezuelan formats (e.g. 0414-1234567 -> 584141234567).
 */
export function normalizeWhatsAppPhone(raw: string): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('04')) {
    return '58' + digits.slice(1);
  }
  if (digits.length === 10 && digits.startsWith('4')) {
    return '58' + digits;
  }
  if (digits.length === 11 && digits.startsWith('02')) {
    return '58' + digits.slice(1);
  }
  return digits;
}

export function buildWhatsAppUrl(phone: string, message: string): string | null {
  const normalized = normalizeWhatsAppPhone(phone);
  if (!normalized || normalized.length < 10) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function buildInstallmentSchedule(
  financedBalance: number,
  count: number,
  freqDays: number,
): Installment[] {
  const schedule: Installment[] = [];
  if (financedBalance <= 0.009 || count <= 0) return schedule;
  const baseVal = Math.floor((financedBalance / count) * 100) / 100;
  let assigned = 0;
  const today = new Date();
  for (let i = 1; i <= count; i++) {
    const due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + freqDays * i);
    const iso = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
    const amt = i === count ? round2(financedBalance - assigned) : baseVal;
    assigned = round2(assigned + amt);
    schedule.push({ number: i, dueDate: iso, amount: amt, paidAmount: 0, paid: false });
  }
  return schedule;
}

export function parseIsoDateLocal(isoStr: string): Date | null {
  if (!isoStr) return null;
  const parts = isoStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export type InstallmentStatus = 'paid' | 'overdue' | 'due_soon' | 'ok';

export function getInstallmentAlertStatus(inst: Installment | undefined): InstallmentStatus {
  if (!inst) return 'ok';
  const remaining = (Number(inst.amount) || 0) - (Number(inst.paidAmount) || 0);
  if (inst.paid || remaining <= 0.01) return 'paid';
  const due = parseIsoDateLocal(inst.dueDate);
  if (!due) return 'ok';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((due.getTime() - today.getTime()) / 86400000);
  if (diffDays < 0) return 'overdue';
  if (diffDays <= 3) return 'due_soon';
  return 'ok';
}

export function evaluateCreditAlerts(credits: Credit[]) {
  let overdueCount = 0;
  let overdueAmount = 0;
  let dueSoonCount = 0;
  let dueSoonAmount = 0;
  let alertCreditsCount = 0;

  for (const c of credits) {
    if (c.status !== 'active' || (Number(c.balance) || 0) <= 0.01) continue;
    let hasAlert = false;
    for (const inst of c.schedule || []) {
      const st = getInstallmentAlertStatus(inst);
      const rem = Math.max(0, (Number(inst.amount) || 0) - (Number(inst.paidAmount) || 0));
      if (st === 'overdue') {
        overdueCount++;
        overdueAmount += rem;
        hasAlert = true;
      } else if (st === 'due_soon') {
        dueSoonCount++;
        dueSoonAmount += rem;
        hasAlert = true;
      }
    }
    if (hasAlert) alertCreditsCount++;
  }

  return {
    overdueCount,
    overdueAmount: round2(overdueAmount),
    dueSoonCount,
    dueSoonAmount: round2(dueSoonAmount),
    alertCreditsCount,
    totalAlerts: overdueCount + dueSoonCount,
  };
}

/**
 * Computes invoiced profit AND proportionally collected (realized) profit.
 */
export function getSaleProfit(sale: Sale | undefined): {
  revenue: number;
  cost: number;
  profit: number;
  realizedProfit: number;
  margin: number;
} {
  if (!sale || sale.voided || sale.saleMode === 'abono' || !Array.isArray(sale.items)) {
    return { revenue: 0, cost: 0, profit: 0, realizedProfit: 0, margin: 0 };
  }
  const cost = sale.items.reduce(
    (acc, item) => acc + (Number(item.cost) || 0) * (Number(item.qty) || 1),
    0,
  );
  const revenue = Number(sale.total) || 0;
  const profit = round2(revenue - cost);
  const paidRatio = revenue > 0 ? Math.min(1, Math.max(0, (Number(sale.amountPaidNow ?? revenue) || 0) / revenue)) : 0;
  const realizedProfit = round2(profit * paidRatio);
  const margin = revenue > 0 ? (profit / revenue) * 100 : 0;
  return { revenue: round2(revenue), cost: round2(cost), profit, realizedProfit, margin };
}
