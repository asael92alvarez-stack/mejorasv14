import React, { useMemo, useState } from 'react';
import { Ban, FileDown, MessageCircle, Search } from 'lucide-react';
import { Sale } from '../types';
import {
  buildWhatsAppUrl,
  formatBs,
  formatMoney,
  getSaleProfit,
} from '../utils/format';
import { generateSalePDF } from '../utils/pdf';

interface SalesViewProps {
  sales: Sale[];
  exchangeRate: number;
  onRequestVoidSale: (sale: Sale) => void;
}

export const SalesView: React.FC<SalesViewProps> = ({
  sales,
  exchangeRate,
  onRequestVoidSale,
}) => {
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | 'cash' | 'credit' | 'abono' | 'voided'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      const matchQ =
        !q ||
        s.receiptNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.date.toLowerCase().includes(q);
      if (!matchQ) return false;
      if (modeFilter === 'voided') return Boolean(s.voided);
      if (modeFilter !== 'all') return !s.voided && s.saleMode === modeFilter;
      return true;
    });
  }, [sales, search, modeFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[26px] sm:text-3xl font-semibold tracking-tight text-ink">Historial de ventas</h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            Comprobantes PDF, envío por WhatsApp y anulación con reintegro automático de stock.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar recibo, clienta o fecha..."
            className="w-full min-h-[44px] pl-10 pr-3.5 bg-surface border border-orinoco-line rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
          />
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-surface-muted rounded-xl overflow-x-auto no-scrollbar w-fit max-w-full">
        {(
          [
            { id: 'all', label: 'Todas' },
            { id: 'cash', label: 'Contado' },
            { id: 'credit', label: 'Crédito' },
            { id: 'abono', label: 'Abonos' },
            { id: 'voided', label: 'Anuladas' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setModeFilter(f.id)}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              modeFilter === f.id ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-10 text-center text-sm text-ink-muted">
          No hay operaciones con este filtro.
        </div>
      ) : (
        <>
          {/* Tabla desktop */}
          <div className="hidden md:block bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-orinoco-line bg-surface-muted/60 text-xs font-semibold text-ink-secondary">
                    <th className="py-3 px-4">Recibo</th>
                    <th className="py-3 px-4">Fecha / Hora</th>
                    <th className="py-3 px-4">Clienta</th>
                    <th className="py-3 px-4">Método</th>
                    <th className="py-3 px-4 text-right">Utilidad</th>
                    <th className="py-3 px-4 text-right">Cobrado</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orinoco-line/60 text-sm">
                  {filtered.map((s) => {
                    const prof = getSaleProfit(s);
                    const rate = s.rateAtSale || exchangeRate;
                    const modeLabel = s.voided
                      ? 'Anulada'
                      : s.saleMode === 'credit'
                        ? 'Crédito'
                        : s.saleMode === 'abono'
                          ? 'Abono'
                          : 'Contado';
                    const waUrl = buildWhatsAppUrl(
                      s.customerPhone,
                      `Hola ${s.customerName}, te enviamos el resumen de tu recibo ${s.receiptNumber} de Orinoco Accesorios: Total ${formatMoney(s.total)} (${formatBs(s.total, rate)}). Cobrado: ${formatMoney(s.amountPaidNow)}.${
                        s.pendingBalance > 0.01 ? ` Saldo pendiente: ${formatMoney(s.pendingBalance)}.` : ''
                      }`,
                    );

                    return (
                      <tr key={s.id} className={s.voided ? 'bg-rose-50/30 dark:bg-rose-950/40 text-ink-muted' : 'hover:bg-surface-muted/40'}>
                        <td className="py-3 px-4 font-mono text-xs">
                          <span className={s.voided ? 'line-through' : 'font-semibold text-ink'}>
                            {s.receiptNumber}
                          </span>
                          <span className={`block font-sans text-[11px] ${s.voided ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-ink-muted'}`}>
                            {modeLabel}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-ink-secondary whitespace-nowrap">
                          {s.date}
                        </td>
                        <td className="py-3 px-4 font-medium">{s.customerName}</td>
                        <td className="py-3 px-4 text-xs text-ink-secondary">{s.paymentMethod}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-emerald-700 dark:text-emerald-400">
                          {s.voided || s.saleMode === 'abono' ? '—' : formatMoney(prof.profit)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className={`font-mono tabular-nums font-semibold ${s.voided ? 'line-through' : 'text-ink'}`}>
                            {formatMoney(s.amountPaidNow)}
                          </span>
                          <span className="block font-mono tabular-nums text-[11px] text-ink-muted">
                            {formatBs(s.amountPaidNow, rate)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => generateSalePDF(s, exchangeRate)}
                              title="Descargar PDF"
                              className="p-2 rounded-lg text-ink-secondary hover:text-orinoco hover:bg-surface-muted"
                            >
                              <FileDown className="w-4 h-4" />
                            </button>
                            {waUrl && !s.voided && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Enviar resumen por WhatsApp"
                                className="p-2 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/45"
                              >
                                <MessageCircle className="w-4 h-4" />
                              </a>
                            )}
                            {!s.voided && s.saleMode !== 'abono' && (
                              <button
                                type="button"
                                onClick={() => onRequestVoidSale(s)}
                                title="Anular venta y reintegrar stock"
                                className="p-2 rounded-lg text-ink-muted hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/45"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tarjetas móvil */}
          <div className="md:hidden space-y-2.5">
            {filtered.map((s) => {
              const rate = s.rateAtSale || exchangeRate;
              const modeLabel = s.voided
                ? 'Anulada'
                : s.saleMode === 'credit'
                  ? 'Crédito'
                  : s.saleMode === 'abono'
                    ? 'Abono'
                    : 'Contado';
              return (
                <div
                  key={s.id}
                  className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs text-ink-muted">
                        {s.receiptNumber} ·{' '}
                        <span className={s.voided ? 'text-rose-700 dark:text-rose-400 font-semibold' : ''}>
                          {modeLabel}
                        </span>
                      </p>
                      <p className={`text-sm font-bold truncate mt-0.5 ${s.voided ? 'line-through text-ink-muted' : 'text-ink'}`}>
                        {s.customerName}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {s.date} · {s.paymentMethod}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`font-mono tabular-nums text-sm font-bold ${s.voided ? 'line-through text-rose-700 dark:text-rose-400' : 'text-ink'}`}>
                        {formatMoney(s.amountPaidNow)}
                      </p>
                      <p className="font-mono tabular-nums text-[11px] text-ink-muted">
                        {formatBs(s.amountPaidNow, rate)}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2 pt-1.5 border-t border-orinoco-line/60">
                    <button
                      type="button"
                      onClick={() => generateSalePDF(s, exchangeRate)}
                      className="flex-1 min-h-[38px] rounded-xl bg-surface-muted text-ink text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      PDF
                    </button>
                    {!s.voided && s.saleMode !== 'abono' && (
                      <button
                        type="button"
                        onClick={() => onRequestVoidSale(s)}
                        className="min-h-[38px] px-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 text-xs font-semibold"
                      >
                        Anular
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
