import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { RateSource } from '../types';

interface RateModalProps {
  open: boolean;
  exchangeRate: number;
  rateSource: RateSource;
  autoBcvRate: boolean;
  bcvLastDate: string;
  fetchingBcv: boolean;
  onClose: () => void;
  onSaveManual: (rate: number) => void;
  onFetchBcv: () => void;
  onToggleAutoBcv: (enabled: boolean) => void;
}

export const RateModal: React.FC<RateModalProps> = ({
  open,
  exchangeRate,
  rateSource,
  autoBcvRate,
  bcvLastDate,
  fetchingBcv,
  onClose,
  onSaveManual,
  onFetchBcv,
  onToggleAutoBcv,
}) => {
  const [draft, setDraft] = useState(exchangeRate.toFixed(2));

  useEffect(() => {
    if (open) setDraft(exchangeRate.toFixed(2));
  }, [open, exchangeRate]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(draft);
    if (!Number.isNaN(num) && num > 0) {
      onSaveManual(Number(num.toFixed(2)));
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0d0a10]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="sheet-enter bg-surface w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl border border-orinoco-line shadow-xl overflow-hidden pb-safe">
        <div className="px-5 py-4 border-b border-orinoco-line flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-ink">Tasa de cambio (Bs/$)</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              {rateSource === 'bcv'
                ? `Oficial BCV${bcvLastDate ? ` · ${bcvLastDate}` : ''}`
                : 'Tasa personalizada manual'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label htmlFor="rate-input" className="block text-xs font-semibold text-ink-secondary mb-1.5">
              Bolívares por $1 USD
            </label>
            <input
              id="rate-input"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full px-4 py-3 border border-orinoco-line rounded-xl font-mono tabular-nums text-xl font-semibold text-center text-ink focus:outline-none focus:ring-2 focus:ring-orinoco"
            />
          </div>

          <button
            type="button"
            disabled={fetchingBcv}
            onClick={onFetchBcv}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${fetchingBcv ? 'animate-spin' : ''}`} />
            {fetchingBcv ? 'Consultando BCV...' : 'Actualizar con tasa oficial BCV'}
          </button>

          <label className="flex items-center gap-2.5 text-sm text-ink-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoBcvRate}
              onChange={(e) => onToggleAutoBcv(e.target.checked)}
              className="w-4 h-4 accent-orinoco rounded"
            />
            Auto-actualizar con BCV al abrir la app
          </label>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-surface-muted text-ink-secondary text-sm font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-orinoco hover:bg-orinoco-hover text-white text-sm font-semibold"
            >
              Guardar manual
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
