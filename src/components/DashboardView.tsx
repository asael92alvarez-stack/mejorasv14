import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BellRing,
  ChevronRight,
  FileDown,
  Package,
  PackagePlus,
  Search,
  Shirt,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { CATEGORIES, Credit, Product, Sale, TabId } from '../types';
import {
  evaluateCreditAlerts,
  formatBs,
  formatMoney,
  getSaleProfit,
} from '../utils/format';
import { generateSalePDF } from '../utils/pdf';

interface DashboardViewProps {
  userName: string;
  products: Product[];
  sales: Sale[];
  credits: Credit[];
  exchangeRate: number;
  onNavigate: (tab: TabId, creditsFilter?: 'all' | 'alerts' | 'active' | 'paid') => void;
  onQuickAddProduct: () => void;
  onQuickNewCredit: () => void;
  onQuickRestock: (productId: string, amount: number) => void;
}

const SHORT_CATEGORY: Record<string, string> = {
  'Moda Femenina': 'Femenina',
  'Niña': 'Niña',
  'Niño': 'Niño',
  'Bebé / Infantil': 'Bebé',
  'Accesorios': 'Acces.',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  userName,
  products,
  sales,
  credits,
  exchangeRate,
  onNavigate,
  onQuickAddProduct,
  onQuickNewCredit,
  onQuickRestock,
}) => {
  const [recentQuery, setRecentQuery] = useState('');
  const [recentFilter, setRecentFilter] = useState<'all' | 'cash' | 'credit' | 'abono'>('all');

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return 'Buenos días';
    if (h < 19) return 'Buenas tardes';
    return 'Buenas noches';
  }, []);

  const activeSales = useMemo(() => sales.filter((s) => !s.voided), [sales]);
  const alerts = useMemo(() => evaluateCreditAlerts(credits), [credits]);

  const metrics = useMemo(() => {
    const cashCollected = activeSales.reduce(
      (acc, s) => acc + (Number(s.amountPaidNow) || 0),
      0,
    );
    const cashModeTotal = activeSales
      .filter((s) => s.saleMode === 'cash')
      .reduce((acc, s) => acc + (Number(s.amountPaidNow) || 0), 0);
    const abonoModeTotal = activeSales
      .filter((s) => s.saleMode === 'abono')
      .reduce((acc, s) => acc + (Number(s.amountPaidNow) || 0), 0);

    let invoicedRevenue = 0;
    let totalInvoicedProfit = 0;
    let totalRealizedProfit = 0;

    for (const s of activeSales) {
      if (s.saleMode === 'abono') continue;
      const p = getSaleProfit(s);
      invoicedRevenue += p.revenue;
      totalInvoicedProfit += p.profit;
      if (s.saleMode === 'cash') {
        totalRealizedProfit += p.profit;
      } else {
        const linkedCredit = credits.find((c) => c.saleId === s.id && c.status !== 'voided');
        const paidRatio =
          linkedCredit && linkedCredit.totalAmount > 0
            ? Math.min(1, linkedCredit.amountPaid / linkedCredit.totalAmount)
            : p.revenue > 0
              ? Math.min(1, (s.amountPaidNow || 0) / p.revenue)
              : 0;
        totalRealizedProfit += p.profit * paidRatio;
      }
    }

    const activeCredits = credits.filter(
      (c) => c.status === 'active' && (Number(c.balance) || 0) > 0.01,
    );
    const pendingCreditsSum = activeCredits.reduce(
      (acc, c) => acc + (Number(c.balance) || 0),
      0,
    );

    const totalUnits = products.reduce((acc, p) => acc + (Number(p.stock) || 0), 0);
    const invSaleVal = products.reduce(
      (acc, p) => acc + (Number(p.price) || 0) * (Number(p.stock) || 0),
      0,
    );
    const invCostVal = products.reduce(
      (acc, p) => acc + (Number(p.cost) || 0) * (Number(p.stock) || 0),
      0,
    );

    const marginPct = invoicedRevenue > 0 ? (totalInvoicedProfit / invoicedRevenue) * 100 : 0;
    const collectionPct =
      invoicedRevenue > 0 ? Math.min(100, Math.round((cashCollected / invoicedRevenue) * 100)) : 0;
    const invMarginPct = invSaleVal > 0 ? ((invSaleVal - invCostVal) / invSaleVal) * 100 : 0;

    return {
      cashCollected,
      cashModeTotal,
      abonoModeTotal,
      invoicedRevenue,
      totalInvoicedProfit,
      totalRealizedProfit,
      marginPct,
      collectionPct,
      activeCreditsCount: activeCredits.length,
      pendingCreditsSum,
      totalUnits,
      invSaleVal,
      invCostVal,
      invMarginPct,
      potentialProfit: invSaleVal - invCostVal,
    };
  }, [activeSales, credits, products]);

  const categoryChart = useMemo(() => {
    const rows = CATEGORIES.map((cat) => ({
      cat,
      short: SHORT_CATEGORY[cat] || cat,
      rev: 0,
      profit: 0,
    }));
    const indexMap = new Map(rows.map((r, i) => [r.cat, i]));

    for (const s of activeSales) {
      if (s.saleMode === 'abono') continue;
      const discountRatio = s.subtotal > 0 ? s.total / s.subtotal : 1;
      for (const item of s.items || []) {
        const idx = indexMap.get(item.category) ?? indexMap.get('Accesorios') ?? 0;
        const lineRev = (Number(item.price) || 0) * (Number(item.qty) || 1) * discountRatio;
        const lineCost = (Number(item.cost) || 0) * (Number(item.qty) || 1);
        rows[idx].rev += lineRev;
        rows[idx].profit += Math.max(0, lineRev - lineCost);
      }
    }
    const maxVal = Math.max(10, ...rows.map((r) => Math.max(r.rev, r.profit)));
    return { rows, maxVal };
  }, [activeSales]);

  const lowStockItems = useMemo(
    () =>
      products
        .filter((p) => (Number(p.stock) || 0) <= (Number(p.minStock) || 5))
        .sort((a, b) => a.stock - b.stock),
    [products],
  );

  const filteredRecentSales = useMemo(() => {
    const q = recentQuery.trim().toLowerCase();
    return sales
      .filter((s) => {
        if (recentFilter !== 'all' && s.saleMode !== recentFilter) return false;
        if (!q) return true;
        return (
          (s.customerName || '').toLowerCase().includes(q) ||
          (s.receiptNumber || '').toLowerCase().includes(q) ||
          (s.paymentMethod || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 7);
  }, [sales, recentQuery, recentFilter]);

  return (
    <div className="space-y-5 lg:space-y-6 bento-enter">
      {/* Saludo principal estilo V14 */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
        <div>
          <h1 className="font-editorial text-[30px] sm:text-[38px] font-semibold tracking-tight text-ink leading-[1.12]">
            {greeting},{' '}
            <span className="italic font-medium text-orinoco">{userName}</span>
          </h1>
          <p className="text-sm text-ink-secondary mt-1.5">
            Así marcha tu tienda hoy · tasa activa Bs. {exchangeRate.toFixed(2)} / $
          </p>
        </div>

        <button
          type="button"
          onClick={onQuickAddProduct}
          className="self-start sm:self-auto min-h-[42px] px-4 rounded-full bg-surface hover:bg-surface-muted border border-orinoco-line text-ink text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shadow-[0_1px_2px_rgba(24,19,26,0.03)]"
        >
          <PackagePlus className="w-4 h-4 text-orinoco" />
          Nueva prenda
        </button>
      </div>

      {/* Aviso compacto de cuotas vencidas / próximas */}
      {alerts.totalAlerts > 0 && (
        <button
          type="button"
          onClick={() => onNavigate('credits', 'alerts')}
          className="w-full text-left bg-amber-50 dark:bg-amber-950/35 hover:bg-amber-100/80 dark:hover:bg-amber-950/55 border border-amber-200 dark:border-amber-800/60 rounded-[20px] px-4 py-3.5 flex items-center justify-between gap-4 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-orinoco-sun text-[#18131a] flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink truncate">
                {alerts.overdueCount} cuota(s) vencida(s) · {alerts.dueSoonCount} por vencer
              </p>
              <p className="text-xs text-amber-900/85 dark:text-amber-200/90 font-mono tabular-nums mt-0.5">
                Vencido {formatMoney(alerts.overdueAmount)} · Próximo {formatMoney(alerts.dueSoonAmount)}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 dark:text-amber-200 shrink-0 whitespace-nowrap">
            Revisar
            <ChevronRight className="w-4 h-4" />
          </span>
        </button>
      )}

      {/* Bento Grid Principal — 3 columnas en escritorio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Columna izquierda: Caja Principal + Progreso de Cobro */}
        <div className="xl:col-span-4 flex flex-col gap-5">
          {/* Card Principal de Balance / Caja */}
          <section className="bento-card p-5 sm:p-6 flex flex-col justify-between flex-1">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-ink-secondary">Ingresos en caja</span>
                <span className="text-xs font-mono text-ink-muted tabular-nums">
                  USD · Bs.
                </span>
              </div>

              <div className="mt-2.5 flex items-baseline gap-2.5 flex-wrap">
                <p className="font-mono tabular-nums text-[32px] sm:text-[36px] font-bold tracking-tight text-ink leading-none">
                  {formatMoney(metrics.cashCollected)}
                </p>
                {metrics.marginPct > 0 && (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    +{metrics.marginPct.toFixed(0)}% margen
                  </span>
                )}
              </div>
              <p className="font-mono tabular-nums text-xs text-ink-muted mt-1.5">
                {formatBs(metrics.cashCollected, exchangeRate)} · {activeSales.length} operaciones
              </p>

              {/* Dos botones cápsula principales estilo video */}
              <div className="grid grid-cols-2 gap-2.5 mt-5">
                <button
                  type="button"
                  onClick={() => onNavigate('pos')}
                  className="min-h-[44px] px-4 rounded-full bg-orinoco hover:bg-orinoco-hover text-white text-xs sm:text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
                >
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                  Nueva venta
                </button>
                <button
                  type="button"
                  onClick={onQuickNewCredit}
                  className="min-h-[44px] px-4 rounded-full bg-surface-muted hover:bg-orinoco-soft text-ink text-xs sm:text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <ArrowDownLeft className="w-4 h-4 shrink-0 text-orinoco" />
                  Crédito
                </button>
              </div>
            </div>

            {/* Desglose compacto (estilo "Wallets" inferior del card izquierdo) */}
            <div className="mt-6 pt-4 border-t border-orinoco-line">
              <div className="flex items-center justify-between text-xs mb-3">
                <span className="font-semibold text-ink">Desglose</span>
                <span className="text-ink-muted">3 fuentes</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-surface-muted/70 px-3 py-2.5">
                  <p className="text-[11px] text-ink-muted">Contado</p>
                  <p className="font-mono tabular-nums text-xs font-bold text-ink mt-1 truncate">
                    {formatMoney(metrics.cashModeTotal)}
                  </p>
                </div>
                <div className="rounded-2xl bg-surface-muted/70 px-3 py-2.5">
                  <p className="text-[11px] text-ink-muted">Abonos</p>
                  <p className="font-mono tabular-nums text-xs font-bold text-ink mt-1 truncate">
                    {formatMoney(metrics.abonoModeTotal)}
                  </p>
                </div>
                <div className="rounded-2xl bg-surface-muted/70 px-3 py-2.5">
                  <p className="text-[11px] text-ink-muted">Stock</p>
                  <p className="font-mono tabular-nums text-xs font-bold text-ink mt-1 truncate">
                    {metrics.totalUnits} u.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Barra de progreso con patrón rayado (estilo "Monthly Spending Limit") */}
          <section className="bento-card p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-sm font-semibold text-ink">Efectividad de cobro</h2>
              <span className="font-mono tabular-nums text-xs font-semibold text-orinoco">
                {metrics.collectionPct}%
              </span>
            </div>
            <div className="w-full h-3.5 rounded-full progress-striped overflow-hidden p-[2px]">
              <div
                className="h-full rounded-full bg-orinoco transition-all duration-300"
                style={{ width: `${Math.max(metrics.cashCollected > 0 ? 4 : 0, metrics.collectionPct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs mt-2.5 font-mono tabular-nums">
              <span className="text-ink font-semibold">
                {formatMoney(metrics.cashCollected)}{' '}
                <span className="font-sans font-normal text-ink-muted">cobrado</span>
              </span>
              <span className="text-ink-muted">
                {formatMoney(metrics.invoicedRevenue)}
              </span>
            </div>
          </section>
        </div>

        {/* Columna central: Matriz 2×2 con tarjeta destacada en gradiente Orinoco */}
        <div className="xl:col-span-4 grid grid-cols-2 gap-4 sm:gap-5">
          {/* Card destacada gradiente (reemplaza el card naranja de V14 con paleta Orinoco) */}
          <div className="orinoco-hero-gradient rounded-[24px] p-5 text-white flex flex-col justify-between min-h-[168px] shadow-[0_12px_28px_-10px_rgba(217,56,140,0.45)]">
            {/* Círculos decorativos sutiles */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full bg-white/15"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-4 bottom-4 w-16 h-16 rounded-full bg-[#facc15]/20"
            />

            <div className="relative flex items-start justify-between gap-2">
              <span className="text-xs sm:text-[13px] font-medium text-white/90">
                Utilidad cobrada
              </span>
              <span className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4 text-[#facc15]" />
              </span>
            </div>

            <div className="relative mt-4">
              <p className="font-mono tabular-nums text-2xl sm:text-[26px] font-bold tracking-tight leading-none">
                {formatMoney(metrics.totalRealizedProfit)}
              </p>
              <p className="text-[11px] text-white/85 mt-2 tabular-nums">
                Facturada {formatMoney(metrics.totalInvoicedProfit)}
              </p>
            </div>
          </div>

          {/* Por cobrar */}
          <button
            type="button"
            onClick={() => onNavigate('credits', 'active')}
            className="text-left bento-card p-5 flex flex-col justify-between min-h-[168px] hover:border-orinoco/45 transition-colors group"
          >
            <div className="flex items-start justify-between gap-2 w-full">
              <span className="text-xs sm:text-[13px] font-medium text-ink-secondary">
                Por cobrar
              </span>
              <span className="w-8 h-8 rounded-full bg-surface-muted group-hover:bg-orinoco-soft text-orinoco flex items-center justify-center shrink-0 transition-colors">
                <Wallet className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-4">
              <p className="font-mono tabular-nums text-2xl sm:text-[26px] font-bold tracking-tight text-ink leading-none">
                {formatMoney(metrics.pendingCreditsSum)}
              </p>
              <p className="text-[11px] text-ink-muted mt-2 tabular-nums">
                {metrics.activeCreditsCount} cuenta(s) activa(s)
              </p>
            </div>
          </button>

          {/* Valor en stock */}
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="text-left bento-card p-5 flex flex-col justify-between min-h-[168px] hover:border-orinoco/45 transition-colors group"
          >
            <div className="flex items-start justify-between gap-2 w-full">
              <span className="text-xs sm:text-[13px] font-medium text-ink-secondary">
                Valor inventario
              </span>
              <span className="w-8 h-8 rounded-full bg-surface-muted group-hover:bg-orinoco-soft text-ink-secondary group-hover:text-orinoco flex items-center justify-center shrink-0 transition-colors">
                <Shirt className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-4">
              <p className="font-mono tabular-nums text-2xl sm:text-[26px] font-bold tracking-tight text-ink leading-none">
                {formatMoney(metrics.invSaleVal)}
              </p>
              <p className="text-[11px] text-ink-muted mt-2 tabular-nums">
                Costo {formatMoney(metrics.invCostVal)}
              </p>
            </div>
          </button>

          {/* Ganancia potencial */}
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="text-left bento-card p-5 flex flex-col justify-between min-h-[168px] hover:border-orinoco/45 transition-colors group"
          >
            <div className="flex items-start justify-between gap-2 w-full">
              <span className="text-xs sm:text-[13px] font-medium text-ink-secondary">
                Ganancia potencial
              </span>
              <span className="w-8 h-8 rounded-full bg-surface-muted group-hover:bg-orinoco-soft text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0 transition-colors">
                <Sparkles className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-4">
              <p className="font-mono tabular-nums text-2xl sm:text-[26px] font-bold tracking-tight text-ink leading-none">
                {formatMoney(metrics.potentialProfit)}
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium mt-2 tabular-nums">
                Margen est. {metrics.invMarginPct.toFixed(1)}%
              </p>
            </div>
          </button>
        </div>

        {/* Columna derecha: Gráfico de barras rayadas (estilo "Total Income — Profit & Loss") */}
        <section className="xl:col-span-4 bento-card p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink">Ventas por línea</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Ingresos facturados vs. utilidad estimada
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-medium text-ink-secondary shrink-0">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-orinoco" />
                  Utilidad
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#211b24] dark:bg-[#52455c]" />
                  Venta
                </span>
              </div>
            </div>
          </div>

          {/* Contenedor del gráfico */}
          <div className="mt-6 rounded-2xl bg-surface-muted/55 p-4 pt-6 flex-1 flex flex-col justify-end min-h-[210px]">
            <div className="relative h-40 flex items-end justify-between gap-2.5 sm:gap-3">
              {/* Líneas horizontales guía */}
              {[100, 66, 33, 0].map((pos) => (
                <div
                  key={pos}
                  aria-hidden="true"
                  className="absolute inset-x-0 border-b border-dashed border-orinoco-line"
                  style={{ bottom: `${pos}%` }}
                />
              ))}

              {categoryChart.rows.map((row) => {
                const revPct = Math.round((row.rev / categoryChart.maxVal) * 100);
                const profPct = Math.round((row.profit / categoryChart.maxVal) * 100);
                return (
                  <div
                    key={row.cat}
                    className="relative z-10 flex-1 h-full flex flex-col items-center justify-end group"
                    title={`${row.cat}: Venta ${formatMoney(row.rev)} · Utilidad ${formatMoney(row.profit)}`}
                  >
                    {/* Tooltip en hover */}
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 bg-[#18131a] dark:bg-[#f7f3f8] text-white dark:text-[#18131a] text-[10px] font-mono tabular-nums px-2 py-1 rounded-lg whitespace-nowrap shadow-md z-20">
                      {formatMoney(row.rev)}
                    </div>
                    <div className="w-full flex items-end justify-center gap-1 h-full">
                      <div
                        className="w-[42%] max-w-[18px] rounded-t-md bar-hatch-neutral transition-all duration-300"
                        style={{ height: `${row.rev > 0 ? Math.max(8, revPct) : 3}%` }}
                      />
                      <div
                        className="w-[42%] max-w-[18px] rounded-t-md bar-hatch-profit transition-all duration-300"
                        style={{ height: `${row.profit > 0 ? Math.max(6, profPct) : 2}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2.5 sm:gap-3 mt-2.5">
              {categoryChart.rows.map((row) => (
                <span
                  key={row.cat}
                  className="flex-1 text-center text-[11px] font-medium text-ink-muted truncate"
                >
                  {row.short}
                </span>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Fila inferior: Tabla Actividades Recientes + Alertas de Reposición */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Actividades Recientes estilo V14 */}
        <section className="xl:col-span-8 bento-card overflow-hidden flex flex-col">
          <div className="p-5 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink">Actividades recientes</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Últimas ventas, créditos y abonos registrados
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-none sm:w-48">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={recentQuery}
                  onChange={(e) => setRecentQuery(e.target.value)}
                  placeholder="Buscar recibo..."
                  className="w-full min-h-[36px] pl-8 pr-3 rounded-full border border-orinoco-line bg-surface-muted/50 text-xs focus:outline-none focus:ring-2 focus:ring-orinoco"
                />
              </div>

              <div className="flex items-center gap-0.5 p-1 bg-surface-muted rounded-full">
                {(
                  [
                    { id: 'all', label: 'Todo' },
                    { id: 'cash', label: 'Contado' },
                    { id: 'credit', label: 'Crédito' },
                    { id: 'abono', label: 'Abono' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRecentFilter(f.id)}
                    className={`min-h-[28px] px-2.5 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      recentFilter === f.id
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredRecentSales.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 px-6 text-center">
              <span className="w-12 h-12 rounded-full bg-surface-muted text-ink-muted flex items-center justify-center mb-3">
                <ShoppingBag className="w-5 h-5" />
              </span>
              <p className="text-sm font-medium text-ink-secondary">
                {sales.length === 0
                  ? 'Aún no hay ventas ni abonos registrados.'
                  : 'No hay movimientos que coincidan con tu búsqueda.'}
              </p>
              {sales.length === 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('pos')}
                  className="mt-3 min-h-[40px] px-4 rounded-full bg-orinoco text-white text-xs font-semibold hover:bg-orinoco-hover transition-colors"
                >
                  Abrir Punto de Venta
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-y border-orinoco-line bg-surface-muted/40 text-[11px] font-semibold text-ink-muted">
                    <th className="py-2.5 px-5 whitespace-nowrap">Recibo</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Cliente</th>
                    <th className="py-2.5 px-4 whitespace-nowrap text-right">Cobrado</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Estado</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Método</th>
                    <th className="py-2.5 px-5 whitespace-nowrap text-right">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orinoco-line/70 text-xs">
                  {filteredRecentSales.map((s) => {
                    const statusLabel = s.voided
                      ? 'Anulada'
                      : s.saleMode === 'credit'
                        ? s.pendingBalance > 0.01
                          ? 'Crédito'
                          : 'Saldado'
                        : s.saleMode === 'abono'
                          ? 'Abono'
                          : 'Cobrada';
                    const statusClass = s.voided
                      ? 'text-rose-700 dark:text-rose-400'
                      : s.saleMode === 'credit' && s.pendingBalance > 0.01
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400';

                    return (
                      <tr
                        key={s.id}
                        className="hover:bg-surface-muted/45 transition-colors"
                      >
                        <td className="py-3 px-5 font-mono tabular-nums font-medium text-ink-secondary whitespace-nowrap">
                          {s.receiptNumber}
                        </td>
                        <td className="py-3 px-4 max-w-[200px]">
                          <p className={`font-semibold truncate ${s.voided ? 'line-through text-ink-muted' : 'text-ink'}`}>
                            {s.customerName || 'Cliente General'}
                          </p>
                          <p className="text-[11px] text-ink-muted truncate">{s.date}</p>
                        </td>
                        <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${s.voided ? 'line-through text-rose-700 dark:text-rose-400' : 'text-ink'}`}>
                          {formatMoney(s.amountPaidNow)}
                        </td>
                        <td className={`py-3 px-4 font-semibold whitespace-nowrap ${statusClass}`}>
                          {statusLabel}
                        </td>
                        <td className="py-3 px-4 text-ink-secondary whitespace-nowrap">
                          {s.paymentMethod}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => generateSalePDF(s, s.rateAtSale || exchangeRate)}
                            title="Descargar comprobante PDF"
                            aria-label={`Descargar recibo ${s.receiptNumber}`}
                            className="w-8 h-8 inline-flex items-center justify-center rounded-full text-ink-secondary hover:text-orinoco hover:bg-orinoco-soft transition-colors"
                          >
                            <FileDown className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {sales.length > 7 && (
            <div className="px-5 py-3 border-t border-orinoco-line/70 flex justify-end">
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="text-xs font-semibold text-orinoco hover:underline inline-flex items-center gap-1"
              >
                Ver historial completo
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>

        {/* Alertas de reposición */}
        <section className="xl:col-span-4 bento-card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-ink">Reposición</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                {lowStockItems.length} prenda(s) por debajo del mínimo
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-orinoco hover:underline whitespace-nowrap"
            >
              Inventario
            </button>
          </div>

          {lowStockItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <span className="w-12 h-12 rounded-full bg-surface-muted text-ink-muted flex items-center justify-center mb-3">
                <Package className="w-5 h-5" />
              </span>
              <p className="text-sm text-ink-muted">Todo el inventario tiene stock suficiente.</p>
              {products.length === 0 && (
                <button
                  type="button"
                  onClick={onQuickAddProduct}
                  className="mt-3 text-xs font-semibold text-orinoco hover:underline"
                >
                  Registrar primera prenda
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-orinoco-line/70 max-h-[320px] overflow-y-auto pr-1">
              {lowStockItems.slice(0, 8).map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate">{p.name}</p>
                    <p className="text-xs text-ink-muted truncate tabular-nums mt-0.5">
                      {p.sku} · Talla {p.size} ·{' '}
                      <span
                        className={
                          p.stock <= 0
                            ? 'text-rose-700 dark:text-rose-400 font-semibold'
                            : 'text-amber-700 dark:text-amber-400 font-semibold'
                        }
                      >
                        {p.stock <= 0 ? 'Agotado' : `${p.stock} u.`}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickRestock(p.id, 1)}
                    className="min-h-[36px] min-w-[44px] px-3 rounded-full bg-surface-muted hover:bg-orinoco hover:text-white text-xs font-semibold text-ink transition-colors shrink-0"
                  >
                    +1
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
