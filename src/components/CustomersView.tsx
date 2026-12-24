import React, { useMemo, useState } from 'react';
import { MessageCircle, Search, ShoppingBag } from 'lucide-react';
import { CustomerSummary } from '../types';
import { buildWhatsAppUrl, formatBs, formatMoney } from '../utils/format';

interface CustomersViewProps {
  customers: CustomerSummary[];
  exchangeRate: number;
  onSellToCustomer: (customer: CustomerSummary) => void;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  exchangeRate,
  onSellToCustomer,
}) => {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q),
    );
  }, [customers, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[26px] sm:text-3xl font-semibold tracking-tight text-ink">Clientes</h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            Directorio consolidado de compras, saldo pendiente y contacto directo.
          </p>
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar nombre, cédula o teléfono..."
            className="w-full min-h-[44px] pl-10 pr-3.5 bg-surface border border-orinoco-line rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-10 text-center text-sm text-ink-muted">
          No hay clientas registradas todavía. Aparecerán automáticamente al registrar ventas.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c) => {
            const waUrl = buildWhatsAppUrl(
              c.phone,
              `Hola ${c.name}, te saludamos de Orinoco Accesorios.`,
            );
            return (
              <div
                key={c.key}
                className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-4 space-y-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-ink truncate">{c.name}</h4>
                    <p className="text-xs text-ink-muted truncate mt-0.5">
                      {c.id || 'Sin cédula'} · {c.phone || 'Sin teléfono'}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      c.pendingBalance > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {c.pendingBalance > 0 ? 'Saldo pend.' : 'Al día'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-orinoco-line/60 text-xs">
                  <div>
                    <p className="text-ink-muted">Total comprado</p>
                    <p className="font-mono tabular-nums font-semibold text-ink mt-0.5">
                      {formatMoney(c.totalPurchased)}
                    </p>
                    <p className="text-ink-muted">{c.salesCount} compra(s)</p>
                  </div>
                  <div>
                    <p className="text-ink-muted">Por cobrar</p>
                    <p className="font-mono tabular-nums font-semibold text-orinoco mt-0.5">
                      {formatMoney(c.pendingBalance)}
                    </p>
                    <p className="font-mono tabular-nums text-ink-muted">
                      {formatBs(c.pendingBalance, exchangeRate)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  ) : (
                    <span className="min-h-[40px] rounded-xl bg-surface-muted text-ink-muted text-xs flex items-center justify-center">
                      Sin teléfono
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onSellToCustomer(c)}
                    className="min-h-[40px] rounded-xl bg-orinoco hover:bg-orinoco-hover text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    Vender
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
