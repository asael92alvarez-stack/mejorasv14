export type Category =
  | 'Moda Femenina'
  | 'Niña'
  | 'Niño'
  | 'Bebé / Infantil'
  | 'Accesorios';

export const CATEGORIES: Category[] = [
  'Moda Femenina',
  'Niña',
  'Niño',
  'Bebé / Infantil',
  'Accesorios',
];

export const SIZE_OPTIONS = [
  { group: 'Letras (Dama)', sizes: ['XS', 'S', 'M', 'L', 'XL'] },
  { group: 'Pantalones', sizes: ['3', '5', '7', '9', '11', '13'] },
  { group: 'Ropa de Niña (Años)', sizes: ['2y', '3y', '4y', '5y', '6y', '7y', '8y'] },
  { group: 'Infantil / Bebé', sizes: ['0-12m', '2', '4', '6', '8', '10', '12'] },
  { group: 'General', sizes: ['Única'] },
];

export const ALL_SIZES = SIZE_OPTIONS.flatMap((g) => g.sizes);

export const PAYMENT_METHODS = [
  'Efectivo ($)',
  'Pago Móvil',
  'Punto de Venta / Tarjeta',
  'Transferencia',
  'Zelle / Divisas',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type SaleMode = 'cash' | 'credit' | 'abono';
export type CurrencyMode = 'USD' | 'VES';
export type DiscountType = 'amount' | 'percent';
export type RateSource = 'bcv' | 'manual';
export type TabId =
  | 'dashboard'
  | 'pos'
  | 'credits'
  | 'customers'
  | 'inventory'
  | 'audit'
  | 'sales'
  | 'security';

export interface Product {
  id: string;
  sku: string;
  category: Category;
  name: string;
  size: string;
  color: string;
  cost: number;
  price: number;
  stock: number;
  minStock: number;
  updatedAt: number;
}

export interface CartItem {
  productId: string;
  sku: string;
  name: string;
  category: Category;
  size: string;
  color: string;
  cost: number;
  price: number;
  qty: number;
}

export interface Sale {
  id: string;
  receiptNumber: string;
  date: string;
  createdAt: number;
  customerName: string;
  customerId: string;
  customerPhone: string;
  paymentMethod: string;
  saleMode: SaleMode;
  currency: CurrencyMode;
  rateAtSale: number;
  amountPaidNow: number;
  amountPaidBs: number;
  pendingBalance: number;
  items: CartItem[];
  subtotal: number;
  discount: number;
  total: number;
  creditId?: string;
  voided?: boolean;
  voidedAt?: string;
  voidReason?: string;
  updatedAt: number;
}

export interface Installment {
  number: number;
  dueDate: string; // YYYY-MM-DD
  amount: number;
  paidAmount: number;
  paid: boolean;
}

export interface CreditPayment {
  id: string;
  date: string;
  amount: number;
  amountBs: number;
  rateAtPayment: number;
  currency: CurrencyMode;
  method: string;
  note: string;
}

export interface Credit {
  id: string;
  saleId: string;
  receiptNumber: string;
  customerName: string;
  customerId: string;
  customerPhone: string;
  date: string;
  items: CartItem[];
  totalAmount: number;
  initialPaid: number;
  amountPaid: number;
  balance: number;
  installmentsCount: number;
  frequencyDays: number;
  status: 'active' | 'paid' | 'voided';
  schedule: Installment[];
  payments: CreditPayment[];
  updatedAt: number;
}

export interface AuditAdjustment {
  productId?: string;
  sku: string;
  name: string;
  systemStock: number;
  physicalStock: number;
  diff: number;
  impact: number;
}

export interface AuditRecord {
  id: string;
  code: string;
  date: string;
  note: string;
  responsible?: string;
  adjustments: AuditAdjustment[];
  netUnits: number;
  netMoney: number;
  updatedAt: number;
}

export interface OperatorUser {
  id: string;
  username: string;
  name: string;
  passwordHash: string;
  passwordSalt: string;
  isAdmin: boolean;
  needsPinChange?: boolean;
  createdAt: string;
  updatedAt: number;
}

export type LogModule =
  | 'Seguridad'
  | 'POS'
  | 'Créditos'
  | 'Inventario'
  | 'Auditoría'
  | 'Sistema';

export interface ActivityLog {
  id: string;
  timestamp: number;
  date: string;
  username: string;
  userName: string;
  module: LogModule;
  action: string;
  detail: string;
}

export interface Counters {
  saleSeq: number;
  abonoSeq: number;
  auditSeq: number;
  productSeq: number;
}

export interface SyncConfig {
  sheetsUrl: string;
  sheetsToken: string;
  sheetsAutoSync: boolean;
  lastSheetsSyncAt?: string;
  supabaseAutoSync?: boolean;
  lastSupabaseSyncAt?: string;
}

export interface StoreState {
  app: 'ORINOCO_ACCESORIOS';
  version: number;
  exportedAt?: string;
  updatedAt: number;
  updatedBy: string;
  exchangeRate: number;
  autoBcvRate: boolean;
  rateSource: RateSource;
  bcvLastDate: string;
  counters: Counters;
  products: Product[];
  sales: Sale[];
  credits: Credit[];
  audits: AuditRecord[];
  users: OperatorUser[];
  activityLogs: ActivityLog[];
}

export interface CustomerSummary {
  key: string;
  name: string;
  id: string;
  phone: string;
  totalPurchased: number;
  totalPaid: number;
  salesCount: number;
  pendingBalance: number;
  activeCreditsCount: number;
  lastActivityDate: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  type: 'success' | 'warning' | 'error';
}
