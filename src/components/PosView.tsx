import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronUp,
  FileCheck2,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_SIZES,
  CartItem,
  CATEGORIES,
  CurrencyMode,
  CustomerSummary,
  DiscountType,
  PAYMENT_METHODS,
  Product,
  SaleMode,
} from '../types';
import {
  buildInstallmentSchedule,
  formatBs,
  formatMoney,
  round2,
} from '../utils/format';

export interface CheckoutPayload {
  customerName: string;
  customerId: string;
  customerPhone: string;
  paymentMethod: string;
  saleMode: Exclude<SaleMode, 'abono'>;
  currency: CurrencyMode;
  discount: number; // Always USD
  subtotal: number; // Always USD
  total: number; // Always USD
  initialPaidUsd: number;
  financedBalanceUsd: number;
  installmentsCount: number;
  frequencyDays: number;
}

interface PosViewProps {
  products: Product[];
  customers: CustomerSummary[];
  cart: CartItem[];
  exchangeRate: number;
  initialSaleMode?: Exclude<SaleMode, 'abono'>;
  prefilledCustomer?: { name: string; id: string; phone: string } | null;
  onClearPrefilledCustomer: () => void;
  onAddToCart: (product: Product) => void;
  onUpdateCartQty: (productId: string, delta: number) => void;
  onClearCart: () => void;
  onCheckout: (payload: CheckoutPayload) => boolean;
}

export const PosView: React.FC<PosViewProps> = ({
  products,
  customers,
  cart,
  exchangeRate,
  initialSaleMode = 'cash',
  prefilledCustomer,
  onClearPrefilledCustomer,
  onAddToCart,
  onUpdateCartQty,
  onClearCart,
  onCheckout,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  const [customerName, setCustomerName] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedHistoryHint, setSelectedHistoryHint] = useState<string>('');

  const [saleMode, setSaleMode] = useState<Exclude<SaleMode, 'abono'>>(initialSaleMode);
  const [currency, setCurrency] = useState<CurrencyMode>('USD');
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [discountType, setDiscountType] = useState<DiscountType>('amount');
  const [discountInput, setDiscountInput] = useState('0');

  const [initialPctPreset, setInitialPctPreset] = useState(50);
  const [customInitialOverride, setCustomInitialOverride] = useState(false);
  const [initialAmountInput, setInitialAmountInput] = useState('0');
  const [installmentsCount, setInstallmentsCount] = useState(3);
  const [frequencyDays, setFrequencyDays] = useState(15);

  useEffect(() => {
    setSaleMode(initialSaleMode);
  }, [initialSaleMode]);

  useEffect(() => {
    if (prefilledCustomer) {
      setCustomerName(prefilledCustomer.name);
      setCustomerId(prefilledCustomer.id);
      setCustomerPhone(prefilledCustomer.phone);
      const found = customers.find(
        (c) =>
          c.name.toLowerCase() === prefilledCustomer.name.toLowerCase() ||
          (prefilledCustomer.id && c.id === prefilledCustomer.id),
      );
      if (found) {
        setSelectedHistoryHint(
          `${found.salesCount} compra(s) · Total ${formatMoney(found.totalPurchased)} · Saldo ${formatMoney(found.pendingBalance)}`,
        );
      }
      setMobileCartOpen(true);
      onClearPrefilledCustomer();
    }
  }, [prefilledCustomer, customers, onClearPrefilledCustomer]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q);
      const matchCat = !categoryFilter || p.category === categoryFilter;
      const matchSize = !sizeFilter || p.size === sizeFilter;
      return matchQ && matchCat && matchSize;
    });
  }, [products, search, categoryFilter, sizeFilter]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) map.set(item.productId, item.qty);
    return map;
  }, [cart]);

  const totalItems = useMemo(() => cart.reduce((acc, i) => acc + i.qty, 0), [cart]);

  const totals = useMemo(() => {
    const subtotal = round2(cart.reduce((acc, i) => acc + i.price * i.qty, 0));
    const cost = round2(cart.reduce((acc, i) => acc + i.cost * i.qty, 0));
    const rawDisc = Math.max(0, parseFloat(discountInput) || 0);
    const discInUsd =
      discountType === 'percent'
        ? Math.min(subtotal, subtotal * (rawDisc / 100))
        : currency === 'VES'
          ? Math.min(subtotal, rawDisc / exchangeRate)
          : Math.min(subtotal, rawDisc);
    const discount = round2(discInUsd);
    const total = round2(Math.max(0, subtotal - discount));
    const profit = round2(total - cost);
    const margin = total > 0 ? (profit / total) * 100 : 0;
    return { subtotal, cost, discount, total, profit, margin };
  }, [cart, discountInput, discountType, currency, exchangeRate]);

  // Keep suggested initial payment synchronized when not manually overridden
  useEffect(() => {
    if (saleMode !== 'credit' || customInitialOverride) return;
    const initUsd = round2((totals.total * initialPctPreset) / 100);
    setInitialAmountInput(
      currency === 'VES' ? round2(initUsd * exchangeRate).toFixed(2) : initUsd.toFixed(2),
    );
  }, [saleMode, totals.total, initialPctPreset, customInitialOverride, currency, exchangeRate]);

  const creditPlan = useMemo(() => {
    if (saleMode !== 'credit') {
      return {
        initialPaidUsd: totals.total,
        financedBalanceUsd: 0,
        schedule: [],
      };
    }
    const rawInit = Math.max(0, parseFloat(initialAmountInput) || 0);
    const initUsd =
      currency === 'VES'
        ? Math.min(totals.total, round2(rawInit / exchangeRate))
        : Math.min(totals.total, round2(rawInit));
    const financed = round2(Math.max(0, totals.total - initUsd));
    const schedule = buildInstallmentSchedule(financed, installmentsCount, frequencyDays);
    return { initialPaidUsd: initUsd, financedBalanceUsd: financed, schedule };
  }, [saleMode, totals.total, initialAmountInput, currency, exchangeRate, installmentsCount, frequencyDays]);

  const suggestions = useMemo(() => {
    const q = (customerName || customerId).trim().toLowerCase();
    if (!q) return [];
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q),
      )
      .slice(0, 5);
  }, [customerName, customerId, customers]);

  const handleCurrencyChange = (next: CurrencyMode) => {
    if (next === currency) return;
    // Convert current inputs seamlessly so values stay equivalent
    if (discountType === 'amount') {
      const currDisc = parseFloat(discountInput) || 0;
      const converted = next === 'VES' ? currDisc * exchangeRate : currDisc / exchangeRate;
      setDiscountInput(converted > 0 ? round2(converted).toFixed(2) : '0');
    }
    if (customInitialOverride) {
      const currInit = parseFloat(initialAmountInput) || 0;
      const converted = next === 'VES' ? currInit * exchangeRate : currInit / exchangeRate;
      setInitialAmountInput(round2(converted).toFixed(2));
    }
    setCurrency(next);
  };

  const handleSelectCustomer = (c: CustomerSummary) => {
    setCustomerName(c.name);
    setCustomerId(c.id);
    setCustomerPhone(c.phone);
    setShowSuggestions(false);
    setSelectedHistoryHint(
      `${c.salesCount} compra(s) · Total ${formatMoney(c.totalPurchased)} · Saldo ${formatMoney(c.pendingBalance)}`,
    );
  };

  const handleCheckoutSubmit = () => {
    const ok = onCheckout({
      customerName: customerName.trim() || 'Cliente General',
      customerId: customerId.trim(),
      customerPhone: customerPhone.trim(),
      paymentMethod,
      saleMode,
      currency,
      discount: totals.discount,
      subtotal: totals.subtotal,
      total: totals.total,
      initialPaidUsd: creditPlan.initialPaidUsd,
      financedBalanceUsd: creditPlan.financedBalanceUsd,
      installmentsCount,
      frequencyDays,
    });
    if (ok) {
      setCustomerName('');
      setCustomerId('');
      setCustomerPhone('');
      setSelectedHistoryHint('');
      setDiscountInput('0');
      setCustomInitialOverride(false);
      setSaleMode('cash');
      setMobileCartOpen(false);
    }
  };

  const cartPanel = (
    <div className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] flex flex-col overflow-hidden h-full">
      <div className="px-4 py-3.5 border-b border-orinoco-line flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-4 h-4 text-orinoco" />
          <h3 className="text-sm font-bold text-ink">
            Bolsa de compra ({totalItems})
          </h3>
        </div>
        <div className="flex items-center gap-1">
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setCustomInitialOverride(false);
                onClearCart();
              }}
              className="min-h-[36px] px-2.5 text-xs font-medium text-ink-muted hover:text-rose-700 dark:hover:text-rose-400 rounded-lg"
            >
              Vaciar
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileCartOpen(false)}
            aria-label="Cerrar bolsa"
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:text-ink"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="overflow-y-auto flex-1 p-4 space-y-4">
        {/* Datos clienta */}
        <div className="space-y-2 relative">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold text-ink-secondary">Datos de la clienta</span>
            {saleMode === 'credit' && (
              <span className="text-[11px] font-medium text-orinoco">Requerido para crédito</span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={customerName}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
              onChange={(e) => {
                setCustomerName(e.target.value);
                setSelectedHistoryHint('');
                setShowSuggestions(true);
              }}
              placeholder="Nombre completo"
              className="min-h-[42px] px-3 py-2 rounded-xl border border-orinoco-line text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
            />
            <input
              type="text"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              placeholder="Cédula / RIF"
              className="min-h-[42px] px-3 py-2 rounded-xl border border-orinoco-line text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
            />
          </div>
          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-[72px] z-20 bg-surface border border-orinoco-line rounded-xl shadow-lg divide-y divide-orinoco-line/60 max-h-44 overflow-y-auto">
              {suggestions.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelectCustomer(c);
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-surface-muted flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink truncate">{c.name}</p>
                    <p className="text-ink-muted truncate">
                      {c.id || 'Sin cédula'} · {c.phone || 'Sin teléfono'}
                    </p>
                  </div>
                  <span
                    className={`font-mono tabular-nums font-medium shrink-0 ${
                      c.pendingBalance > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {c.pendingBalance > 0 ? `Debe ${formatMoney(c.pendingBalance)}` : 'Al día'}
                  </span>
                </button>
              ))}
            </div>
          )}
          <input
            type="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="Teléfono / WhatsApp (Ej. 04141234567)"
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-orinoco-line text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
          />
          {selectedHistoryHint && (
            <p className="text-xs text-ink-secondary bg-surface-muted px-3 py-2 rounded-xl">
              Historial: {selectedHistoryHint}
            </p>
          )}
        </div>

        {/* Artículos en bolsa */}
        <div className="border-t border-orinoco-line pt-3">
          {cart.length === 0 ? (
            <p className="text-xs text-ink-muted text-center py-6">
              Selecciona prendas del catálogo para armar la venta.
            </p>
          ) : (
            <div className="divide-y divide-orinoco-line/60">
              {cart.map((item) => (
                <div key={item.productId} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate">{item.name}</p>
                    <p className="text-xs text-ink-muted tabular-nums">
                      {item.size} · {item.color} ·{' '}
                      {currency === 'VES'
                        ? formatBs(item.price, exchangeRate)
                        : formatMoney(item.price)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomInitialOverride(false);
                        onUpdateCartQty(item.productId, -1);
                      }}
                      aria-label="Restar unidad"
                      className="w-8 h-8 rounded-lg bg-surface-muted hover:bg-orinoco-line flex items-center justify-center text-ink"
                    >
                      {item.qty === 1 ? <Trash2 className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" /> : <Minus className="w-3.5 h-3.5" />}
                    </button>
                    <span className="font-mono tabular-nums text-sm font-semibold w-6 text-center">
                      {item.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomInitialOverride(false);
                        onUpdateCartQty(item.productId, 1);
                      }}
                      aria-label="Sumar unidad"
                      className="w-8 h-8 rounded-lg bg-surface-muted hover:bg-orinoco-line flex items-center justify-center text-ink"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Modalidad y moneda */}
        <div className="grid grid-cols-2 gap-2.5 border-t border-orinoco-line pt-3">
          <div>
            <span className="block text-xs font-medium text-ink-muted mb-1">Modalidad</span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-surface-muted rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setSaleMode('cash');
                  setCustomInitialOverride(false);
                }}
                className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                  saleMode === 'cash' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary'
                }`}
              >
                Contado
              </button>
              <button
                type="button"
                onClick={() => {
                  setSaleMode('credit');
                  setCustomInitialOverride(false);
                }}
                className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                  saleMode === 'credit' ? 'bg-surface text-orinoco shadow-xs' : 'text-ink-secondary'
                }`}
              >
                Crédito
              </button>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-ink-muted mb-1">Moneda de ingreso</span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-surface-muted rounded-xl">
              <button
                type="button"
                onClick={() => handleCurrencyChange('USD')}
                className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                  currency === 'USD' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary'
                }`}
              >
                USD $
              </button>
              <button
                type="button"
                onClick={() => handleCurrencyChange('VES')}
                className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                  currency === 'VES' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary'
                }`}
              >
                Bs.
              </button>
            </div>
          </div>
        </div>

        {/* Configuración de crédito */}
        {saleMode === 'credit' && (
          <div className="bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                Inicial hoy ({currency === 'VES' ? 'Bs.' : '$'})
              </span>
              <div className="flex gap-1">
                {[40, 50, 60].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      setInitialPctPreset(pct);
                      setCustomInitialOverride(false);
                    }}
                    className={`px-2 py-1 text-xs font-semibold rounded-lg transition-colors ${
                      !customInitialOverride && initialPctPreset === pct
                        ? 'bg-orinoco text-white'
                        : 'bg-surface border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            <input
              type="number"
              min="0"
              step="0.01"
              value={initialAmountInput}
              onChange={(e) => {
                setCustomInitialOverride(true);
                setInitialAmountInput(e.target.value);
              }}
              className="w-full min-h-[42px] px-3 py-2 bg-surface border border-amber-200 dark:border-amber-800/60 rounded-xl font-mono tabular-nums text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-orinoco"
            />

            <div className="grid grid-cols-2 gap-2">
              <select
                value={installmentsCount}
                onChange={(e) => setInstallmentsCount(Number(e.target.value))}
                className="min-h-[40px] px-2.5 bg-surface border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs font-medium text-ink"
              >
                <option value={2}>2 cuotas</option>
                <option value={3}>3 cuotas</option>
                <option value={4}>4 cuotas</option>
                <option value={6}>6 cuotas</option>
              </select>
              <select
                value={frequencyDays}
                onChange={(e) => setFrequencyDays(Number(e.target.value))}
                className="min-h-[40px] px-2.5 bg-surface border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs font-medium text-ink"
              >
                <option value={15}>Quincenal (15d)</option>
                <option value={7}>Semanal (7d)</option>
                <option value={30}>Mensual (30d)</option>
              </select>
            </div>

            <div className="text-xs space-y-1 pt-2 border-t border-amber-200 dark:border-amber-800/60/80">
              <div className="flex justify-between">
                <span className="text-amber-900 dark:text-amber-200/80">Saldo a financiar:</span>
                <span className="font-mono tabular-nums font-semibold text-ink">
                  {formatMoney(creditPlan.financedBalanceUsd)} · {formatBs(creditPlan.financedBalanceUsd, exchangeRate)}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-orinoco">
                <span>{installmentsCount} cuotas de:</span>
                <span className="font-mono tabular-nums">
                  {creditPlan.schedule.length > 0
                    ? `${formatMoney(creditPlan.schedule[0].amount)} (${formatBs(creditPlan.schedule[0].amount, exchangeRate)})`
                    : '$0.00'}
                </span>
              </div>
              {creditPlan.schedule.length > 0 && (
                <p className="text-[11px] text-amber-900 dark:text-amber-200/75 font-mono">
                  Fechas: {creditPlan.schedule.map((s) => s.dueDate).join(' · ')}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Método de pago y descuento */}
        <div className="grid grid-cols-12 gap-2">
          <div className="col-span-6">
            <label className="block text-xs font-medium text-ink-muted mb-1">Método de pago</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full min-h-[42px] px-2.5 bg-surface border border-orinoco-line rounded-xl text-xs font-medium text-ink"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-3">
            <label className="block text-xs font-medium text-ink-muted mb-1">Descuento</label>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as DiscountType)}
              className="w-full min-h-[42px] px-2 bg-surface border border-orinoco-line rounded-xl text-xs font-medium text-ink"
            >
              <option value="amount">{currency === 'VES' ? 'Bs.' : '$'}</option>
              <option value="percent">%</option>
            </select>
          </div>
          <div className="col-span-3">
            <label className="block text-xs font-medium text-ink-muted mb-1">Valor</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              className="w-full min-h-[42px] px-2.5 bg-surface border border-orinoco-line rounded-xl font-mono tabular-nums text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-orinoco"
            />
          </div>
        </div>

        {/* Resumen de totales */}
        <div className="border-t border-orinoco-line pt-3 space-y-1.5 text-xs">
          <div className="flex justify-between text-ink-secondary">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums">{formatMoney(totals.subtotal)}</span>
          </div>
          {totals.discount > 0 && (
            <div className="flex justify-between text-orinoco">
              <span>Descuento</span>
              <span className="font-mono tabular-nums">-{formatMoney(totals.discount)}</span>
            </div>
          )}
          <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
            <span>Utilidad estimada</span>
            <span className="font-mono tabular-nums">
              {formatMoney(totals.profit)} ({totals.margin.toFixed(1)}%)
            </span>
          </div>
          <div className="flex justify-between items-baseline text-sm font-bold text-ink pt-2 border-t border-orinoco-line/70">
            <span>Total compra</span>
            <div className="text-right">
              <span className="font-mono tabular-nums">{formatMoney(totals.total)}</span>
              <span className="block font-mono tabular-nums text-xs font-normal text-ink-secondary">
                {formatBs(totals.total, exchangeRate)}
              </span>
            </div>
          </div>
          {saleMode === 'credit' && (
            <div className="flex justify-between items-baseline text-sm font-bold text-orinoco pt-2 border-t border-dashed border-orinoco-line">
              <span>A cobrar hoy</span>
              <div className="text-right">
                <span className="font-mono tabular-nums">{formatMoney(creditPlan.initialPaidUsd)}</span>
                <span className="block font-mono tabular-nums text-xs font-normal text-ink-secondary">
                  {formatBs(creditPlan.initialPaidUsd, exchangeRate)}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="p-4 border-t border-orinoco-line bg-surface shrink-0 pb-safe">
        <button
          type="button"
          onClick={handleCheckoutSubmit}
          disabled={cart.length === 0}
          className="w-full min-h-[48px] px-4 py-3 bg-orinoco hover:bg-orinoco-hover disabled:bg-orinoco-line disabled:text-ink-muted text-white font-semibold rounded-xl flex items-center justify-center gap-2 text-sm transition-colors"
        >
          <FileCheck2 className="w-4 h-4" />
          {saleMode === 'credit' ? 'Crear crédito y recibo PDF' : 'Finalizar venta y recibo PDF'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[26px] sm:text-3xl font-semibold tracking-tight text-ink">Punto de venta</h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            Toca una prenda para agregarla. Cobro convertido automáticamente a tasa Bs. {exchangeRate.toFixed(2)}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="lg:hidden min-h-[44px] px-3.5 rounded-xl bg-surface border border-orinoco-line text-ink text-xs font-semibold flex items-center gap-2 shrink-0"
        >
          <ShoppingBag className="w-4 h-4 text-orinoco" />
          <span className="font-mono tabular-nums">{totalItems}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Catálogo */}
        <div className="lg:col-span-7 space-y-3.5">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar prenda, color o SKU..."
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 bg-surface border border-orinoco-line rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
              />
            </div>
            <select
              value={sizeFilter}
              onChange={(e) => setSizeFilter(e.target.value)}
              className="w-28 min-h-[44px] px-3 bg-surface border border-orinoco-line rounded-xl text-xs font-medium text-ink"
            >
              <option value="">Tallas</option>
              {ALL_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* Filtros de línea */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {['', ...CATEGORIES].map((cat) => {
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat || 'all'}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-orinoco text-white'
                      : 'bg-surface border border-orinoco-line text-ink-secondary hover:text-ink'
                  }`}
                >
                  {cat || 'Todas'}
                </button>
              );
            })}
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-10 text-center text-sm text-ink-muted">
              No hay prendas disponibles con ese filtro.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-3 pb-20 lg:pb-0">
              {filteredProducts.map((p) => {
                const out = p.stock <= 0;
                const qty = cartQtyMap.get(p.id) || 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={out}
                    onClick={() => {
                      setCustomInitialOverride(false);
                      onAddToCart(p);
                    }}
                    className={`text-left bg-surface rounded-2xl p-3.5 border transition-colors flex flex-col justify-between gap-2.5 min-h-[124px] ${
                      out
                        ? 'opacity-50 border-orinoco-line cursor-not-allowed'
                        : qty > 0
                          ? 'border-orinoco ring-1 ring-orinoco/30'
                          : 'border-orinoco-line hover:border-orinoco/50'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[11px] font-medium text-ink-muted">
                          {p.sku}
                        </span>
                        {qty > 0 && (
                          <span className="font-mono tabular-nums text-[11px] font-bold text-orinoco">
                            ×{qty}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-ink mt-1 leading-snug line-clamp-2">
                        {p.name}
                      </p>
                      <p className="text-xs text-ink-muted mt-0.5 truncate">
                        Talla {p.size} · {p.color}
                      </p>
                    </div>
                    <div className="flex items-end justify-between pt-2 border-t border-orinoco-line/60">
                      <div>
                        <p className="font-mono tabular-nums text-sm font-semibold text-ink leading-none">
                          {formatMoney(p.price)}
                        </p>
                        <p className="font-mono tabular-nums text-[11px] text-ink-muted mt-0.5">
                          {formatBs(p.price, exchangeRate)}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-medium tabular-nums ${
                          out
                            ? 'text-rose-700 dark:text-rose-400'
                            : p.stock <= p.minStock
                              ? 'text-amber-800 dark:text-amber-300'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {out ? 'Agotado' : `${p.stock} disp.`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Panel lateral desktop */}
        <div className="hidden lg:block lg:col-span-5 sticky top-20 max-h-[calc(100vh-6.5rem)]">
          {cartPanel}
        </div>
      </div>

      {/* Barra flotante móvil */}
      {totalItems > 0 && !mobileCartOpen && (
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="lg:hidden fixed left-3.5 right-3.5 bottom-[calc(env(safe-area-inset-bottom,0px)+4.85rem)] z-30 bg-orinoco text-white rounded-2xl shadow-lg px-4 py-3 flex items-center justify-between"
        >
          <div className="flex items-center gap-3">
            <span className="w-7 h-7 rounded-lg bg-orinoco-sun text-ink font-mono font-bold text-xs flex items-center justify-center tabular-nums">
              {totalItems}
            </span>
            <div className="text-left">
              <p className="text-[11px] text-pink-100 leading-none">Ver bolsa</p>
              <p className="font-mono tabular-nums text-sm font-semibold leading-tight mt-0.5">
                {formatMoney(totals.total)} · {formatBs(totals.total, exchangeRate)}
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold flex items-center gap-1">
            Cobrar
            <ChevronUp className="w-4 h-4" />
          </span>
        </button>
      )}

      {/* Bottom sheet móvil */}
      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-[#0d0a10]/55 backdrop-blur-xs flex items-end justify-center">
          <div className="sheet-enter w-full max-h-[92vh] h-[90vh] rounded-t-3xl overflow-hidden">
            {cartPanel}
          </div>
        </div>
      )}
    </div>
  );
};
