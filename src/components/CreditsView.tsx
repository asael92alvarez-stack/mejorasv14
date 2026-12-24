import React, { useMemo, useState } from 'react';
import { FileDown, MessageCircle, Plus, Search, X } from 'lucide-react';
import { Credit, CurrencyMode, PAYMENT_METHODS } from '../types';
import {
  buildWhatsAppUrl,
  evaluateCreditAlerts,
  formatBs,
  formatMoney,
  getInstallmentAlertStatus,
  round2,
} from '../utils/format';
import { generateCreditStatementPDF } from '../utils/pdf';

interface CreditsViewProps {
  credits: Credit[];
  exchangeRate: number;
  filter: 'all' | 'alerts' | 'active' | 'paid';
  onFilterChange: (f: 'all' | 'alerts' | 'active' | 'paid') => void;
  onNewCreditSale: () => void;
  onRegisterPayment: (
    creditId: string,
    amountUsd: number,
    currency: CurrencyMode,
    method: string,
    note: string,
  ) => void;
}

export const CreditsView: React.FC<CreditsViewProps> = ({
  credits,
  exchangeRate,
  filter,
  onFilterChange,
  onNewCreditSale,
  onRegisterPayment,
}) => {
  const [search, setSearch] = useState('');
  const [activeCredit, setActiveCredit] = useState<Credit | null>(null);
  const [payCurrency, setPayCurrency] = useState<CurrencyMode>('USD');
  const [payInput, setPayInput] = useState('');
  const [payMethod, setPayMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState('');

  const alerts = useMemo(() => evaluateCreditAlerts(credits), [credits]);
  const visibleCredits = useMemo(() => credits.filter((c) => c.status !== 'voided'), [credits]);

  const summary = useMemo(() => {
    const pending = visibleCredits
      .filter((c) => c.status === 'active')
      .reduce((acc, c) => acc + (Number(c.balance) || 0), 0);
    const collected = visibleCredits.reduce((acc, c) => acc + (Number(c.amountPaid) || 0), 0);
    return { pending, collected };
  }, [visibleCredits]);

  const filteredCredits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleCredits.filter((c) => {
      const matchQ =
        !q ||
        c.customerName.toLowerCase().includes(q) ||
        c.customerPhone.toLowerCase().includes(q) ||
        c.receiptNumber.toLowerCase().includes(q);
      if (!matchQ) return false;
      if (filter === 'active') return c.status === 'active';
      if (filter === 'paid') return c.status === 'paid';
      if (filter === 'alerts') {
        return (
          c.status === 'active' &&
          (c.schedule || []).some((inst) => {
            const st = getInstallmentAlertStatus(inst);
            return st === 'overdue' || st === 'due_soon';
          })
        );
      }
      return true;
    });
  }, [visibleCredits, search, filter]);

  const openPaymentModal = (credit: Credit) => {
    const nextInst = (credit.schedule || []).find((i) => !i.paid);
    const suggestedUsd = nextInst
      ? Math.min(credit.balance, Math.max(0, nextInst.amount - (nextInst.paidAmount || 0)))
      : credit.balance;
    setActiveCredit(credit);
    setPayCurrency('USD');
    setPayInput(suggestedUsd.toFixed(2));
    setPayNote('');
    setPayError('');
  };

  const handlePayCurrencyToggle = (next: CurrencyMode) => {
    if (next === payCurrency) return;
    const raw = parseFloat(payInput) || 0;
    const converted = next === 'VES' ? raw * exchangeRate : raw / exchangeRate;
    setPayInput(converted > 0 ? round2(converted).toFixed(2) : '');
    setPayCurrency(next);
  };

  const handleFillAmount = (usdAmount: number) => {
    setPayInput(
      payCurrency === 'VES'
        ? round2(usdAmount * exchangeRate).toFixed(2)
        : usdAmount.toFixed(2),
    );
  };

  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCredit) return;
    const raw = parseFloat(payInput) || 0;
    const amountUsd =
      payCurrency === 'VES' ? round2(raw / exchangeRate) : round2(raw);

    if (amountUsd <= 0 || amountUsd > activeCredit.balance + 0.02) {
      setPayError(
        `El monto debe ser mayor a $0.00 y no exceder el saldo (${formatMoney(activeCredit.balance)}).`,
      );
      return;
    }

    onRegisterPayment(
      activeCredit.id,
      Math.min(activeCredit.balance, amountUsd),
      payCurrency,
      payMethod,
      payNote.trim(),
    );
    setActiveCredit(null);
  };

  const parsedPayUsd = useMemo(() => {
    const raw = parseFloat(payInput) || 0;
    return payCurrency === 'VES' ? raw / exchangeRate : raw;
  }, [payInput, payCurrency, exchangeRate]);

  const recoveryPct = useMemo(() => {
    const totalCreditVolume = summary.collected + summary.pending;
    return totalCreditVolume > 0
      ? Math.min(100, Math.round((summary.collected / totalCreditVolume) * 100))
      : 100;
  }, [summary]);

  return (
    <div className="space-y-5 bento-enter">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
        <div>
          <h2 className="font-editorial text-[28px] sm:text-[34px] font-semibold tracking-tight text-ink">
            Créditos y cuotas
          </h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            Seguimiento de vencimientos, abonos en $ o Bs. y recordatorios por WhatsApp.
          </p>
        </div>
      </div>

      {/* Banner principal en gradiente Orinoco (inspirado en el card destacado del video) */}
      <section className="orinoco-hero-gradient rounded-[28px] p-6 sm:p-7 text-white shadow-[0_14px_34px_-12px_rgba(217,56,140,0.45)]">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 w-52 h-52 rounded-full bg-white/12"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-20 -bottom-16 w-40 h-40 rounded-full bg-[#facc15]/18"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <p className="text-xs font-medium text-white/85">Saldo total por cobrar</p>
            <div className="flex items-baseline gap-3 flex-wrap">
              <p className="font-mono tabular-nums text-[36px] sm:text-[42px] font-bold tracking-tight leading-none">
                {formatMoney(summary.pending)}
              </p>
              <span className="font-mono tabular-nums text-sm text-white/85">
                {formatBs(summary.pending, exchangeRate)}
              </span>
            </div>

            <div className="pt-2 max-w-sm">
              <div className="flex justify-between text-xs text-white/90 mb-1.5 tabular-nums">
                <span>Cobrado en créditos: {formatMoney(summary.collected)}</span>
                <span className="font-mono font-bold text-[#facc15]">{recoveryPct}%</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-white/25 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#facc15] transition-all duration-300"
                  style={{ width: `${recoveryPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onNewCreditSale}
              className="min-h-[44px] px-5 rounded-full bg-white hover:bg-[#fff7fb] text-[#18131a] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#d9388c]" />
              Nuevo crédito
            </button>
            <button
              type="button"
              onClick={() => onFilterChange('alerts')}
              className="min-h-[44px] px-4 rounded-full bg-white/18 hover:bg-white/26 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              Alertas ({alerts.alertCreditsCount})
            </button>
          </div>
        </div>
      </section>

      {/* KPIs secundarios */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="bento-card p-4 sm:p-5">
          <p className="text-xs font-medium text-ink-muted">Cuentas activas</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-ink mt-1">
            {visibleCredits.filter((c) => c.status === 'active').length}
          </p>
          <p className="text-xs text-ink-secondary mt-0.5">En seguimiento</p>
        </div>

        <div className="bento-card p-4 sm:p-5">
          <p className="text-xs font-medium text-ink-muted">Cuotas vencidas</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1">
            {alerts.overdueCount}
          </p>
          <p className="font-mono tabular-nums text-xs text-rose-700/85 dark:text-rose-400/85 mt-0.5">
            {formatMoney(alerts.overdueAmount)}
          </p>
        </div>

        <div className="bento-card p-4 sm:p-5">
          <p className="text-xs font-medium text-ink-muted">Por vencer (≤ 3 días)</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1">
            {alerts.dueSoonCount}
          </p>
          <p className="font-mono tabular-nums text-xs text-amber-700/85 dark:text-amber-400/85 mt-0.5">
            {formatMoney(alerts.dueSoonAmount)}
          </p>
        </div>

        <div className="bento-card p-4 sm:p-5">
          <p className="text-xs font-medium text-ink-muted">Cobrado en créditos</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
            {formatMoney(summary.collected)}
          </p>
          <p className="font-mono tabular-nums text-xs text-ink-secondary mt-0.5">
            {formatBs(summary.collected, exchangeRate)}
          </p>
        </div>
      </div>

      {/* Filtros y búsqueda */}
      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar clienta, teléfono o recibo..."
            className="w-full min-h-[44px] pl-10 pr-3.5 bg-surface border border-orinoco-line rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-surface border border-orinoco-line rounded-full overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'alerts', label: `Alertas (${alerts.alertCreditsCount})` },
              { id: 'active', label: 'Pendientes' },
              { id: 'paid', label: 'Pagados' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => onFilterChange(btn.id)}
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                filter === btn.id
                  ? 'orinoco-active-pill'
                  : 'text-ink-secondary hover:text-orinoco'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lista de créditos */}
      {filteredCredits.length === 0 ? (
        <div className="bento-card p-10 text-center text-sm text-ink-muted">
          No hay cuentas a crédito con este filtro.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredCredits.map((c) => {
            const pct =
              c.totalAmount > 0 ? Math.min(100, Math.round((c.amountPaid / c.totalAmount) * 100)) : 100;
            const nextInst = (c.schedule || []).find((i) => !i.paid);
            const waMessage = `Hola ${c.customerName}, te saludamos de Orinoco Accesorios. Estado de cuenta del recibo ${c.receiptNumber}: saldo pendiente ${formatMoney(c.balance)} (${formatBs(c.balance, exchangeRate)}).${
              nextInst
                ? ` Próxima cuota: ${formatMoney(Math.max(0, nextInst.amount - (nextInst.paidAmount || 0)))} (${formatBs(Math.max(0, nextInst.amount - (nextInst.paidAmount || 0)), exchangeRate)}) el ${nextInst.dueDate}.`
                : ''
            } Gracias por tu preferencia.`;
            const waUrl = buildWhatsAppUrl(c.customerPhone, waMessage);

            return (
              <div
                key={c.id}
                className="bento-card p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-ink-muted">
                      {c.receiptNumber} · {c.date} ·{' '}
                      <span className={c.status === 'paid' ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                        {c.status === 'paid' ? 'Pagado' : 'Pendiente'}
                      </span>
                    </p>
                    <h4 className="text-base font-bold text-ink mt-1 truncate">
                      {c.customerName}
                    </h4>
                    <p className="text-xs text-ink-secondary">
                      {c.customerPhone || 'Sin teléfono'}
                      {c.customerId ? ` · ${c.customerId}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs text-ink-muted">Saldo</p>
                    <p className="font-mono tabular-nums text-lg font-semibold text-orinoco">
                      {formatMoney(c.balance)}
                    </p>
                    <p className="font-mono tabular-nums text-xs text-ink-secondary">
                      {formatBs(c.balance, exchangeRate)}
                    </p>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5 tabular-nums">
                    <span className="text-ink-secondary">
                      Pagado {formatMoney(c.amountPaid)} de {formatMoney(c.totalAmount)}
                    </span>
                    <span className="font-mono font-semibold text-ink">{pct}%</span>
                  </div>
                  <div className="w-full h-2.5 progress-striped rounded-full overflow-hidden">
                    <div
                      className="h-full bg-orinoco rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="divide-y divide-orinoco-line/60 text-xs">
                  {(c.schedule || []).map((inst) => {
                    const st = getInstallmentAlertStatus(inst);
                    const stateText =
                      st === 'paid'
                        ? 'Pagada'
                        : st === 'overdue'
                          ? 'Vencida'
                          : st === 'due_soon'
                            ? 'Por vencer'
                            : 'Al día';
                    const stateColor =
                      st === 'paid'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : st === 'overdue'
                          ? 'text-rose-700 dark:text-rose-400 font-semibold'
                          : st === 'due_soon'
                            ? 'text-amber-700 dark:text-amber-400 font-semibold'
                            : 'text-ink-muted';
                    return (
                      <div key={inst.number} className="py-2 flex items-center justify-between gap-2">
                        <span className="font-mono text-ink-secondary">
                          Cuota #{inst.number} · {inst.dueDate}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatMoney(inst.amount)}{' '}
                          <span className={`font-sans ml-1 ${stateColor}`}>· {stateText}</span>
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-orinoco-line/70">
                  {c.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => openPaymentModal(c)}
                      className="flex-1 min-h-[42px] px-4 py-2 rounded-full bg-orinoco hover:bg-orinoco-hover text-white text-xs font-semibold transition-colors"
                    >
                      Registrar abono
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => generateCreditStatementPDF(c, exchangeRate)}
                    className="min-h-[42px] px-3.5 py-2 rounded-full bg-surface-muted hover:bg-orinoco-line/70 text-ink text-xs font-semibold flex items-center gap-1.5"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-3.5 py-2 rounded-full bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  ) : (
                    <span className="min-h-[42px] px-3 py-2 text-xs text-ink-muted flex items-center">
                      Sin tel. válido
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal registrar abono */}
      {activeCredit && (
        <div className="fixed inset-0 z-50 bg-[#0d0a10]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="sheet-enter bg-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-[24px] border border-orinoco-line shadow-xl overflow-hidden pb-safe">
            <div className="px-5 py-4 border-b border-orinoco-line flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-ink">Registrar abono</h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  {activeCredit.customerName} · {activeCredit.receiptNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveCredit(null)}
                aria-label="Cerrar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:text-ink"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitPayment} className="p-5 space-y-4">
              {payError && (
                <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-xs font-medium px-3 py-2 rounded-xl">
                  {payError}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pb-3 border-b border-orinoco-line">
                <div>
                  <p className="text-xs text-ink-muted">Saldo pendiente</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-orinoco">
                    {formatMoney(activeCredit.balance)}
                  </p>
                  <p className="font-mono tabular-nums text-xs text-ink-secondary">
                    {formatBs(activeCredit.balance, exchangeRate)}
                  </p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const next = (activeCredit.schedule || []).find((i) => !i.paid);
                      const sug = next
                        ? Math.min(activeCredit.balance, Math.max(0, next.amount - (next.paidAmount || 0)))
                        : activeCredit.balance;
                      handleFillAmount(sug);
                    }}
                    className="min-h-[34px] px-3 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs font-semibold"
                  >
                    1 cuota
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFillAmount(activeCredit.balance)}
                    className="min-h-[34px] px-3 rounded-full bg-surface-muted text-ink text-xs font-semibold"
                  >
                    Liquidar todo
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-ink-secondary">
                  Monto a abonar ({payCurrency === 'VES' ? 'Bs.' : '$'})
                </label>
                <div className="flex gap-1 p-1 bg-surface-muted rounded-full">
                  <button
                    type="button"
                    onClick={() => handlePayCurrencyToggle('USD')}
                    className={`px-3 py-1 text-xs font-semibold rounded-full transition-all ${
                      payCurrency === 'USD' ? 'orinoco-active-pill' : 'text-ink-secondary hover:text-orinoco'
                    }`}
                  >
                    USD $
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePayCurrencyToggle('VES')}
                    className={`px-3 py-1 text-xs font-semibold rounded-full transition-all ${
                      payCurrency === 'VES' ? 'orinoco-active-pill' : 'text-ink-secondary hover:text-orinoco'
                    }`}
                  >
                    Bs.
                  </button>
                </div>
              </div>

              <div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={payInput}
                  onChange={(e) => {
                    setPayError('');
                    setPayInput(e.target.value);
                  }}
                  className="w-full min-h-[46px] px-3.5 py-2.5 border border-orinoco-line rounded-xl font-mono tabular-nums text-lg font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-orinoco"
                />
                <p className="font-mono tabular-nums text-xs text-ink-muted mt-1">
                  Equivalente:{' '}
                  {payCurrency === 'VES'
                    ? formatMoney(parsedPayUsd)
                    : formatBs(parsedPayUsd, exchangeRate)}
                </p>
              </div>

              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="w-full min-h-[44px] px-3 border border-orinoco-line rounded-xl text-sm font-medium text-ink"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="Referencia / nota (opcional)"
                className="w-full min-h-[44px] px-3 border border-orinoco-line rounded-xl text-sm"
              />

              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-orinoco hover:bg-orinoco-hover text-white font-semibold text-sm"
              >
                Confirmar abono y generar PDF
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
