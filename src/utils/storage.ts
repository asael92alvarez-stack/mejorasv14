import {
  ActivityLog,
  AuditRecord,
  Counters,
  Credit,
  OperatorUser,
  Product,
  Sale,
  StoreState,
  SyncConfig,
} from '../types';
import { generateSalt, hashSecret } from './crypto';
import { createId, formatNowDateTime } from './format';

export const STORAGE_KEY = 'orinoco_accesorios_pos_unified_v1';
export const LEGACY_STORAGE_KEY = 'orinoco_accesorios_pos_clean_v2';
export const SYNC_CONFIG_KEY = 'orinoco_accesorios_sync_cfg_v1';
export const DEFAULT_RATE = 50.0;

export const CLIENT_INSTANCE_ID = createId('web');

export function createEmptyState(): StoreState {
  return {
    app: 'ORINOCO_ACCESORIOS',
    version: 4,
    updatedAt: Date.now(),
    updatedBy: CLIENT_INSTANCE_ID,
    exchangeRate: DEFAULT_RATE,
    autoBcvRate: true,
    rateSource: 'bcv',
    bcvLastDate: '',
    counters: {
      saleSeq: 1001,
      abonoSeq: 1,
      auditSeq: 101,
      productSeq: 101,
    },
    products: [],
    sales: [],
    credits: [],
    audits: [],
    users: [],
    activityLogs: [],
  };
}

export function computeSafeCounters(
  products: Product[],
  sales: Sale[],
  audits: AuditRecord[],
  existing?: Partial<Counters>,
): Counters {
  let maxSale = Math.max(1000, Number(existing?.saleSeq) - 1 || 1000);
  for (const s of sales) {
    if (s.saleMode === 'abono') continue;
    const match = /^OA-(\d+)$/.exec(s.receiptNumber || '');
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxSale) maxSale = n;
    }
  }

  let maxAudit = Math.max(100, Number(existing?.auditSeq) - 1 || 100);
  for (const a of audits) {
    const match = /^AUD-(\d+)$/.exec(a.code || '');
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxAudit) maxAudit = n;
    }
  }

  let maxProd = Math.max(100, Number(existing?.productSeq) - 1 || 100);
  for (const p of products) {
    const match = /^OA-(\d+)$/.exec(p.sku || '');
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxProd) maxProd = n;
    }
  }

  return {
    saleSeq: Math.max(existing?.saleSeq || 1001, maxSale + 1),
    abonoSeq: Math.max(existing?.abonoSeq || 1, 1),
    auditSeq: Math.max(existing?.auditSeq || 101, maxAudit + 1),
    productSeq: Math.max(existing?.productSeq || 101, maxProd + 1),
  };
}

interface RawLegacyUser {
  id?: string;
  username?: string;
  name?: string;
  password?: string;
  passwordHash?: string;
  passwordSalt?: string;
  isAdmin?: boolean;
  needsPinChange?: boolean;
  createdAt?: string;
  updatedAt?: number;
}

export async function migrateUsers(rawUsers: unknown): Promise<{
  users: OperatorUser[];
  migratedPlaintext: boolean;
}> {
  if (!Array.isArray(rawUsers)) return { users: [], migratedPlaintext: false };
  const result: OperatorUser[] = [];
  let migratedPlaintext = false;

  for (const entry of rawUsers as RawLegacyUser[]) {
    if (!entry || !entry.username) continue;
    const username = String(entry.username).trim().toLowerCase();
    const isAdmin = Boolean(entry.isAdmin) || username === 'admin';

    if (entry.passwordHash && entry.passwordSalt) {
      result.push({
        id: entry.id || createId('usr'),
        username,
        name: String(entry.name || username),
        passwordHash: String(entry.passwordHash),
        passwordSalt: String(entry.passwordSalt),
        isAdmin,
        needsPinChange: Boolean(entry.needsPinChange),
        createdAt: entry.createdAt || formatNowDateTime(),
        updatedAt: Number(entry.updatedAt) || Date.now(),
      });
    } else if (typeof entry.password === 'string' && entry.password.length > 0) {
      migratedPlaintext = true;
      const salt = generateSalt();
      const hash = await hashSecret(entry.password, salt);
      result.push({
        id: entry.id || createId('usr'),
        username,
        name: String(entry.name || username),
        passwordHash: hash,
        passwordSalt: salt,
        isAdmin,
        needsPinChange: true,
        createdAt: entry.createdAt || formatNowDateTime(),
        updatedAt: Number(entry.updatedAt) || Date.now(),
      });
    }
  }

  return { users: result, migratedPlaintext };
}

function normalizeSale(raw: Partial<Sale>, fallbackRate: number): Sale {
  const rate = Number(raw.rateAtSale) > 0 ? Number(raw.rateAtSale) : fallbackRate;
  const paidNow = Number(raw.amountPaidNow ?? raw.total) || 0;
  return {
    id: raw.id || createId('sale'),
    receiptNumber: String(raw.receiptNumber || 'OA-0000'),
    date: String(raw.date || formatNowDateTime()),
    createdAt: Number(raw.createdAt) || Number(raw.updatedAt) || Date.now(),
    customerName: String(raw.customerName || 'Cliente General'),
    customerId: String(raw.customerId || ''),
    customerPhone: String(raw.customerPhone || ''),
    paymentMethod: String(raw.paymentMethod || 'Efectivo ($)'),
    saleMode: raw.saleMode === 'credit' || raw.saleMode === 'abono' ? raw.saleMode : 'cash',
    currency: raw.currency === 'VES' ? 'VES' : 'USD',
    rateAtSale: rate,
    amountPaidNow: paidNow,
    amountPaidBs: Number(raw.amountPaidBs) > 0 ? Number(raw.amountPaidBs) : Number((paidNow * rate).toFixed(2)),
    pendingBalance: Number(raw.pendingBalance) || 0,
    items: Array.isArray(raw.items) ? raw.items : [],
    subtotal: Number(raw.subtotal ?? raw.total) || 0,
    discount: Number(raw.discount) || 0,
    total: Number(raw.total) || 0,
    creditId: raw.creditId,
    voided: Boolean(raw.voided),
    voidedAt: raw.voidedAt,
    voidReason: raw.voidReason,
    updatedAt: Number(raw.updatedAt) || Date.now(),
  };
}

function normalizeCredit(raw: Partial<Credit>, fallbackRate: number): Credit {
  const payments = Array.isArray(raw.payments)
    ? raw.payments.map((p) => {
        const rate = Number((p as { rateAtPayment?: number }).rateAtPayment) > 0
          ? Number((p as { rateAtPayment?: number }).rateAtPayment)
          : fallbackRate;
        const amt = Number(p.amount) || 0;
        return {
          id: p.id || createId('pay'),
          date: String(p.date || formatNowDateTime()),
          amount: amt,
          amountBs: Number((p as { amountBs?: number }).amountBs) || Number((amt * rate).toFixed(2)),
          rateAtPayment: rate,
          currency: (p as { currency?: string }).currency === 'VES' ? 'VES' as const : 'USD' as const,
          method: String(p.method || 'Efectivo ($)'),
          note: String(p.note || ''),
        };
      })
    : [];

  return {
    id: raw.id || createId('cred'),
    saleId: String(raw.saleId || ''),
    receiptNumber: String(raw.receiptNumber || 'OA-0000'),
    customerName: String(raw.customerName || ''),
    customerId: String(raw.customerId || ''),
    customerPhone: String(raw.customerPhone || ''),
    date: String(raw.date || ''),
    items: Array.isArray(raw.items) ? raw.items : [],
    totalAmount: Number(raw.totalAmount) || 0,
    initialPaid: Number(raw.initialPaid) || 0,
    amountPaid: Number(raw.amountPaid) || 0,
    balance: Number(raw.balance) || 0,
    installmentsCount: Number(raw.installmentsCount) || 1,
    frequencyDays: Number(raw.frequencyDays) || 15,
    status: raw.status === 'paid' || raw.status === 'voided' ? raw.status : 'active',
    schedule: Array.isArray(raw.schedule) ? raw.schedule : [],
    payments,
    updatedAt: Number(raw.updatedAt) || Date.now(),
  };
}

export async function parseAndValidateStorePayload(raw: unknown): Promise<{
  state: StoreState | null;
  migratedPlaintext: boolean;
  error?: string;
}> {
  if (!raw || typeof raw !== 'object') {
    return { state: null, migratedPlaintext: false, error: 'El archivo no contiene un objeto JSON válido.' };
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.products) && !Array.isArray(obj.sales) && !Array.isArray(obj.credits)) {
    return {
      state: null,
      migratedPlaintext: false,
      error: 'El archivo JSON no coincide con el formato de Orinoco Accesorios.',
    };
  }

  const exchangeRate = Number(obj.exchangeRate) > 0 ? Number(Number(obj.exchangeRate).toFixed(2)) : DEFAULT_RATE;
  const products = (Array.isArray(obj.products) ? obj.products : []) as Product[];
  const sales = (Array.isArray(obj.sales) ? obj.sales : []).map((s) =>
    normalizeSale(s as Partial<Sale>, exchangeRate),
  );
  const credits = (Array.isArray(obj.credits) ? obj.credits : []).map((c) =>
    normalizeCredit(c as Partial<Credit>, exchangeRate),
  );
  const audits = (Array.isArray(obj.audits) ? obj.audits : []) as AuditRecord[];
  const activityLogs = (Array.isArray(obj.activityLogs) ? obj.activityLogs : []) as ActivityLog[];
  const { users, migratedPlaintext } = await migrateUsers(obj.users);
  const counters = computeSafeCounters(
    products,
    sales,
    audits,
    obj.counters as Partial<Counters> | undefined,
  );

  return {
    state: {
      app: 'ORINOCO_ACCESORIOS',
      version: 4,
      updatedAt: Number(obj.updatedAt) || Date.now(),
      updatedBy: String(obj.updatedBy || CLIENT_INSTANCE_ID),
      exchangeRate,
      autoBcvRate: typeof obj.autoBcvRate === 'boolean' ? obj.autoBcvRate : true,
      rateSource: obj.rateSource === 'manual' ? 'manual' : 'bcv',
      bcvLastDate: typeof obj.bcvLastDate === 'string' ? obj.bcvLastDate : '',
      counters,
      products,
      sales,
      credits,
      audits,
      users,
      activityLogs: activityLogs.slice(0, 2000),
    },
    migratedPlaintext,
  };
}

export async function loadInitialState(): Promise<{
  state: StoreState;
  migratedLegacy: boolean;
  migratedPlaintext: boolean;
}> {
  try {
    const unified = localStorage.getItem(STORAGE_KEY);
    if (unified) {
      const parsed = JSON.parse(unified);
      const res = await parseAndValidateStorePayload(parsed);
      if (res.state) {
        return { state: res.state, migratedLegacy: false, migratedPlaintext: res.migratedPlaintext };
      }
    }

    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy);
      const res = await parseAndValidateStorePayload(parsed);
      if (res.state) {
        saveStateToStorage(res.state);
        return { state: res.state, migratedLegacy: true, migratedPlaintext: res.migratedPlaintext };
      }
    }
  } catch {
    // Fallback to clean empty state
  }
  return { state: createEmptyState(), migratedLegacy: false, migratedPlaintext: false };
}

export function saveStateToStorage(state: StoreState): boolean {
  try {
    const payload: StoreState = {
      ...state,
      exportedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadSyncConfig(): SyncConfig {
  const defaults: SyncConfig = {
    sheetsUrl: '',
    sheetsToken: '',
    sheetsAutoSync: false,
    supabaseAutoSync: true,
  };
  try {
    const raw = localStorage.getItem(SYNC_CONFIG_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SyncConfig>;
    return {
      sheetsUrl: String(parsed.sheetsUrl || ''),
      sheetsToken: String(parsed.sheetsToken || ''),
      sheetsAutoSync: Boolean(parsed.sheetsAutoSync),
      lastSheetsSyncAt: parsed.lastSheetsSyncAt,
      supabaseAutoSync: typeof parsed.supabaseAutoSync === 'boolean' ? parsed.supabaseAutoSync : true,
      lastSupabaseSyncAt: parsed.lastSupabaseSyncAt,
    };
  } catch {
    return defaults;
  }
}

export function saveSyncConfig(cfg: SyncConfig): void {
  try {
    localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

function mergeById<T extends { id: string; updatedAt?: number }>(local: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of local) {
    if (item?.id) map.set(item.id, item);
  }
  for (const item of incoming) {
    if (!item?.id) continue;
    const prev = map.get(item.id);
    if (!prev || (Number(item.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

function mergeLogs(local: ActivityLog[], incoming: ActivityLog[]): ActivityLog[] {
  const map = new Map<string, ActivityLog>();
  for (const l of [...local, ...incoming]) {
    if (l?.id && !map.has(l.id)) map.set(l.id, l);
  }
  return Array.from(map.values())
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 2000);
}

export function mergeStoreStates(local: StoreState, incoming: StoreState): StoreState {
  const products = mergeById(local.products, incoming.products).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
  );
  const sales = mergeById(local.sales, incoming.sales).sort(
    (a, b) => (b.createdAt || b.updatedAt || 0) - (a.createdAt || a.updatedAt || 0),
  );
  const credits = mergeById(local.credits, incoming.credits).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
  );
  const audits = mergeById(local.audits, incoming.audits).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
  );
  const users = mergeById(local.users, incoming.users);
  const activityLogs = mergeLogs(local.activityLogs, incoming.activityLogs);
  const useIncomingRate = (incoming.updatedAt || 0) >= (local.updatedAt || 0);

  return {
    app: 'ORINOCO_ACCESORIOS',
    version: 4,
    updatedAt: Date.now(),
    updatedBy: CLIENT_INSTANCE_ID,
    exchangeRate: useIncomingRate ? incoming.exchangeRate : local.exchangeRate,
    autoBcvRate: useIncomingRate ? incoming.autoBcvRate : local.autoBcvRate,
    rateSource: useIncomingRate ? incoming.rateSource : local.rateSource,
    bcvLastDate: useIncomingRate ? incoming.bcvLastDate : local.bcvLastDate,
    counters: computeSafeCounters(products, sales, audits, {
      saleSeq: Math.max(local.counters.saleSeq, incoming.counters.saleSeq),
      abonoSeq: Math.max(local.counters.abonoSeq, incoming.counters.abonoSeq),
      auditSeq: Math.max(local.counters.auditSeq, incoming.counters.auditSeq),
      productSeq: Math.max(local.counters.productSeq, incoming.counters.productSeq),
    }),
    products,
    sales,
    credits,
    audits,
    users,
    activityLogs,
  };
}

export function isValidAppsScriptUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return (
      u.protocol === 'https:' &&
      (u.hostname === 'script.google.com' || u.hostname === 'script.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

export const APPS_SCRIPT_TEMPLATE = `const SHEET_NAME = 'DB_ORINOCO';
const SECRET_PIN = ''; // Opcional: coloca el mismo PIN del panel

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange('A1:B1').setValues([['updatedAt', 'payload']]);
  }
  return sh;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    if (SECRET_PIN && body.token !== SECRET_PIN) {
      return jsonOut({ ok: false, error: 'PIN inválido' });
    }
    const sh = getSheet();
    if (body.action === 'pull') {
      const payload = sh.getRange('B2').getValue();
      return jsonOut({ ok: true, data: payload ? JSON.parse(payload) : null });
    }
    const now = new Date().toISOString();
    sh.getRange('A2:B2').setValues([[now, JSON.stringify(body.data)]]);
    return jsonOut({ ok: true, updatedAt: now });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}`;
