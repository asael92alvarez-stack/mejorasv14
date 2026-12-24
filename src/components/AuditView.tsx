import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileDown, Minus, Plus, RotateCcw } from 'lucide-react';
import { AuditAdjustment, AuditRecord, CATEGORIES, Product } from '../types';
import { formatBs, formatMoney, round2 } from '../utils/format';
import { generateAuditPDF } from '../utils/pdf';

interface AuditViewProps {
  products: Product[];
  audits: AuditRecord[];
  exchangeRate: number;
  onCommitAudit: (note: string, adjustments: AuditAdjustment[], netUnits: number, netMoney: number) => void;
}

export const AuditView: React.FC<AuditViewProps> = ({
  products,
  audits,
  exchangeRate,
  onCommitAudit,
}) => {
  const [catFilter, setCatFilter] = useState('');
  const [note, setNote] = useState('');
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    const init: Record<string, number> = {};
    for (const p of products) init[p.id] = p.stock;
    setCounts(init);
  }, [products]);

  const resetCounts = () => {
    const init: Record<string, number> = {};
    for (const p of products) init[p.id] = p.stock;
    setCounts(init);
  };

  const filtered = useMemo(
    () => products.filter((p) => !catFilter || p.category === catFilter),
    [products, catFilter],
  );

  const summary = useMemo(() => {
    let diffItems = 0;
    let netUnits = 0;
    let netMoney = 0;
    const adjustments: AuditAdjustment[] = [];

    for (const p of filtered) {
      const phys = counts[p.id] !== undefined ? counts[p.id] : p.stock;
      const diff = phys - p.stock;
      if (diff !== 0) {
        const impact = round2(diff * (Number(p.cost) || 0));
        diffItems++;
        netUnits += diff;
        netMoney = round2(netMoney + impact);
        adjustments.push({
          productId: p.id,
          sku: p.sku,
          name: p.name,
          systemStock: p.stock,
          physicalStock: phys,
          diff,
          impact,
        });
      }
    }
    return { diffItems, netUnits, netMoney, adjustments };
  }, [filtered, counts]);

  const handleSetCount = (productId: string, value: number) => {
    setCounts((prev) => ({ ...prev, [productId]: Math.max(0, value) }));
  };

  const handleApply = () => {
    if (summary.adjustments.length === 0) return;
    onCommitAudit(
      note.trim() || 'Conteo físico general',
      summary.adjustments,
      summary.netUnits,
      summary.netMoney,
    );
    setNote('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[26px] sm:text-3xl font-semibold tracking-tight text-ink">Auditoría física</h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            Compara el conteo real contra el sistema, aplica ajustes y genera el acta en PDF.
          </p>
        </div>
        <button
          type="button"
          onClick={resetCounts}
          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-surface border border-orinoco-line text-xs font-semibold text-ink flex items-center gap-1.5 self-start sm:self-auto hover:bg-surface-muted"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reiniciar conteo
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-4">
          <p className="text-xs font-medium text-ink-muted">Con diferencia</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-ink mt-1">
            {summary.diffItems}
          </p>
        </div>
        <div className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-4">
          <p className="text-xs font-medium text-ink-muted">Dif. neta unds.</p>
          <p
            className={`font-mono tabular-nums text-xl font-semibold mt-1 ${
              summary.netUnits < 0
                ? 'text-rose-700 dark:text-rose-400'
                : summary.netUnits > 0
                  ? 'text-amber-800 dark:text-amber-300'
                  : 'text-ink'
            }`}
          >
            {summary.netUnits > 0 ? `+${summary.netUnits}` : summary.netUnits}
          </p>
        </div>
        <div className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-4">
          <p className="text-xs font-medium text-ink-muted">Impacto costo</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-ink mt-1">
            {formatMoney(summary.netMoney)}
          </p>
          <p className="font-mono tabular-nums text-[11px] text-ink-muted mt-0.5 hidden sm:block">
            {formatBs(summary.netMoney, exchangeRate)}
          </p>
        </div>
      </div>

      {/* Controles */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="min-h-[44px] px-3 bg-surface border border-orinoco-line rounded-xl text-sm font-medium text-ink sm:w-52"
        >
          <option value="">Todas las líneas</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Nota o responsable del conteo..."
          className="flex-1 min-h-[44px] px-3.5 bg-surface border border-orinoco-line rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
        />
        <button
          type="button"
          disabled={summary.adjustments.length === 0}
          onClick={handleApply}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-orinoco hover:bg-orinoco-hover disabled:bg-orinoco-line disabled:text-ink-muted text-white text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
        >
          <CheckCircle2 className="w-4 h-4" />
          Aplicar ajuste
        </button>
      </div>

      {/* Lista de conteo */}
      <div className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] overflow-hidden">
        {filtered.length === 0 ? (
          <p className="p-10 text-center text-sm text-ink-muted">No hay prendas para auditar.</p>
        ) : (
          <div className="divide-y divide-orinoco-line/60">
            {filtered.map((p) => {
              const phys = counts[p.id] !== undefined ? counts[p.id] : p.stock;
              const diff = phys - p.stock;
              const statusText = diff === 0 ? 'Cuadrado' : diff < 0 ? 'Faltante' : 'Sobrante';
              const statusColor =
                diff === 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : diff < 0
                    ? 'text-rose-700 dark:text-rose-400 font-semibold'
                    : 'text-amber-800 dark:text-amber-300 font-semibold';
              return (
                <div
                  key={p.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate">
                      {p.name}{' '}
                      <span className="text-xs text-ink-muted font-normal">
                        ({p.size} · {p.color})
                      </span>
                    </p>
                    <p className="text-xs font-mono text-ink-muted mt-0.5 tabular-nums">
                      {p.sku} · Sistema: {p.stock} ·{' '}
                      <span className={`font-sans ${statusColor}`}>
                        {statusText} {diff !== 0 ? `(${diff > 0 ? `+${diff}` : diff})` : ''}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSetCount(p.id, phys - 1)}
                      aria-label="Restar"
                      className="w-10 h-10 rounded-xl bg-surface-muted hover:bg-orinoco-line flex items-center justify-center"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={phys}
                      onChange={(e) => handleSetCount(p.id, parseInt(e.target.value, 10) || 0)}
                      className="w-16 h-10 text-center border border-orinoco-line rounded-xl font-mono tabular-nums text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-orinoco"
                    />
                    <button
                      type="button"
                      onClick={() => handleSetCount(p.id, phys + 1)}
                      aria-label="Sumar"
                      className="w-10 h-10 rounded-xl bg-surface-muted hover:bg-orinoco-line flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Historial de actas */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-ink">Actas de auditoría anteriores</h3>
        {audits.length === 0 ? (
          <div className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-6 text-center text-sm text-ink-muted">
            Sin auditorías registradas todavía.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {audits.map((a) => (
              <div
                key={a.id}
                className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs text-ink-muted">
                    {a.code} · {a.date}
                  </p>
                  <p className="text-sm font-semibold text-ink truncate mt-0.5">{a.note}</p>
                  <p className="text-xs text-ink-secondary font-mono tabular-nums mt-0.5">
                    {a.adjustments.length} ajuste(s) · Dif. {a.netUnits > 0 ? `+${a.netUnits}` : a.netUnits} ·{' '}
                    {formatMoney(a.netMoney)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => generateAuditPDF(a)}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-surface-muted hover:bg-orinoco-line/70 text-ink text-xs font-semibold flex items-center gap-1.5 shrink-0"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  PDF
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
