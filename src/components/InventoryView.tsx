import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { CATEGORIES, Category, Product, SIZE_OPTIONS } from '../types';
import { formatBs, formatMoney, round2 } from '../utils/format';

export interface ProductDraft {
  id?: string;
  sku: string;
  category: Category;
  name: string;
  size: string;
  color: string;
  cost: number;
  price: number;
  stock: number;
  minStock: number;
}

interface InventoryViewProps {
  products: Product[];
  exchangeRate: number;
  nextProductSeq: number;
  openModalSignal: number;
  onSaveProduct: (draft: ProductDraft) => string | null;
  onAdjustStock: (productId: string, delta: number) => void;
  onRequestDelete: (product: Product) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  exchangeRate,
  nextProductSeq,
  openModalSignal,
  onSaveProduct,
  onAdjustStock,
  onRequestDelete,
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [isDuplicate, setIsDuplicate] = useState(false);
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState<Category>('Moda Femenina');
  const [name, setName] = useState('');
  const [size, setSize] = useState('M');
  const [color, setColor] = useState('');
  const [cost, setCost] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('1');
  const [minStock, setMinStock] = useState('5');
  const [formError, setFormError] = useState('');

  const openNewModal = () => {
    setEditingId(undefined);
    setIsDuplicate(false);
    setSku(`OA-${nextProductSeq}`);
    setCategory('Moda Femenina');
    setName('');
    setSize('M');
    setColor('');
    setCost('');
    setPrice('');
    setStock('1');
    setMinStock('5');
    setFormError('');
    setModalOpen(true);
  };

  useEffect(() => {
    if (openModalSignal > 0) {
      openNewModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openModalSignal]);

  const openEditModal = (prod: Product, duplicate = false) => {
    setEditingId(duplicate ? undefined : prod.id);
    setIsDuplicate(duplicate);
    setSku(duplicate ? `${prod.sku}-2` : prod.sku);
    setCategory(prod.category);
    setName(prod.name);
    setSize(prod.size);
    setColor(prod.color);
    setCost(String(prod.cost));
    setPrice(String(prod.price));
    setStock(String(prod.stock));
    setMinStock(String(prod.minStock || 5));
    setFormError('');
    setModalOpen(true);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q);
      const matchCat = !catFilter || p.category === catFilter;
      const matchStock =
        stockFilter === 'all' ||
        (stockFilter === 'out' && p.stock <= 0) ||
        (stockFilter === 'low' && p.stock > 0 && p.stock <= (p.minStock || 5));
      return matchQ && matchCat && matchStock;
    });
  }, [products, search, catFilter, stockFilter]);

  const previewCost = parseFloat(cost) || 0;
  const previewPrice = parseFloat(price) || 0;
  const previewProfit = round2(previewPrice - previewCost);
  const previewMargin = previewPrice > 0 ? (previewProfit / previewPrice) * 100 : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = onSaveProduct({
      id: editingId,
      sku: sku.trim().toUpperCase(),
      category,
      name: name.trim(),
      size,
      color: color.trim(),
      cost: Math.max(0, parseFloat(cost) || 0),
      price: Math.max(0.01, parseFloat(price) || 0),
      stock: Math.max(0, parseInt(stock, 10) || 0),
      minStock: Math.max(1, parseInt(minStock, 10) || 5),
    });
    if (err) {
      setFormError(err);
      return;
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[26px] sm:text-3xl font-semibold tracking-tight text-ink">Inventario</h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            {products.length} referencia(s) · Precios, margen unitario y existencias por talla.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-orinoco hover:bg-orinoco-hover text-white text-sm font-semibold flex items-center justify-center gap-2 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Nueva prenda
        </button>
      </div>

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar prenda, SKU o color..."
            className="w-full min-h-[44px] pl-10 pr-3.5 bg-surface border border-orinoco-line rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="min-h-[44px] px-3 bg-surface border border-orinoco-line rounded-xl text-sm font-medium text-ink"
        >
          <option value="">Todas las líneas</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1 p-1 bg-surface-muted rounded-xl shrink-0">
          {(
            [
              { id: 'all', label: 'Todo' },
              { id: 'low', label: 'Bajo' },
              { id: 'out', label: 'Agotado' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStockFilter(f.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                stockFilter === f.id ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-10 text-center text-sm text-ink-muted">
          No hay prendas con este filtro.
          <div className="mt-3">
            <button
              type="button"
              onClick={openNewModal}
              className="text-xs font-semibold text-orinoco hover:underline"
            >
              Registrar primera prenda
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Tabla desktop */}
          <div className="hidden md:block bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-orinoco-line bg-surface-muted/60 text-xs font-semibold text-ink-secondary">
                    <th className="py-3 px-4">SKU</th>
                    <th className="py-3 px-4">Prenda</th>
                    <th className="py-3 px-4">Línea</th>
                    <th className="py-3 px-4">Talla / Color</th>
                    <th className="py-3 px-4 text-right">Costo</th>
                    <th className="py-3 px-4 text-right">Venta</th>
                    <th className="py-3 px-4 text-right">Utilidad</th>
                    <th className="py-3 px-4 text-center">Stock</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orinoco-line/60 text-sm">
                  {filtered.map((p) => {
                    const prof = round2(p.price - p.cost);
                    const marg = p.price > 0 ? (prof / p.price) * 100 : 0;
                    const stockColor =
                      p.stock <= 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : p.stock <= (p.minStock || 5)
                          ? 'text-amber-800 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-emerald-400';
                    return (
                      <tr key={p.id} className="hover:bg-surface-muted/40">
                        <td className="py-3 px-4 font-mono text-xs text-ink-secondary">{p.sku}</td>
                        <td className="py-3 px-4 font-medium text-ink">{p.name}</td>
                        <td className="py-3 px-4 text-xs text-ink-secondary">{p.category}</td>
                        <td className="py-3 px-4 text-xs text-ink-secondary">
                          {p.size} · {p.color}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-ink-secondary">
                          {formatMoney(p.cost)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="font-mono tabular-nums font-semibold text-ink">
                            {formatMoney(p.price)}
                          </span>
                          <span className="block font-mono tabular-nums text-[11px] text-ink-muted">
                            {formatBs(p.price, exchangeRate)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                          {formatMoney(prof)} ({marg.toFixed(0)}%)
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onAdjustStock(p.id, -1)}
                              disabled={p.stock <= 0}
                              className="w-6 h-6 rounded bg-surface-muted hover:bg-orinoco-line disabled:opacity-40 text-xs font-bold"
                            >
                              -
                            </button>
                            <span className={`font-mono tabular-nums font-semibold w-8 text-center ${stockColor}`}>
                              {p.stock}
                            </span>
                            <button
                              type="button"
                              onClick={() => onAdjustStock(p.id, 1)}
                              className="w-6 h-6 rounded bg-surface-muted hover:bg-orinoco-line text-xs font-bold"
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditModal(p, true)}
                            title="Duplicar variante"
                            className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p, false)}
                            title="Editar"
                            className="p-2 rounded-lg text-ink-muted hover:text-orinoco hover:bg-surface-muted"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDelete(p)}
                            title="Eliminar"
                            className="p-2 rounded-lg text-ink-muted hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/45"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tarjetas móvil */}
          <div className="md:hidden space-y-3">
            {filtered.map((p) => {
              const prof = round2(p.price - p.cost);
              const stockText =
                p.stock <= 0
                  ? 'Agotado'
                  : p.stock <= (p.minStock || 5)
                    ? `Bajo: ${p.stock}`
                    : `Stock: ${p.stock}`;
              const stockColor =
                p.stock <= 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : p.stock <= (p.minStock || 5)
                    ? 'text-amber-800 dark:text-amber-300'
                    : 'text-emerald-700 dark:text-emerald-400';

              return (
                <div
                  key={p.id}
                  className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs text-ink-muted">
                        {p.sku} · {p.category}
                      </p>
                      <h4 className="text-sm font-bold text-ink mt-0.5 truncate">{p.name}</h4>
                      <p className="text-xs text-ink-secondary">
                        Talla {p.size} · {p.color}
                      </p>
                    </div>
                    <span className={`font-mono tabular-nums text-xs font-semibold shrink-0 ${stockColor}`}>
                      {stockText}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2 border-t border-orinoco-line/60">
                    <div>
                      <span className="font-mono tabular-nums font-bold text-ink text-sm">
                        {formatMoney(p.price)}
                      </span>{' '}
                      <span className="font-mono tabular-nums text-ink-muted">
                        ({formatBs(p.price, exchangeRate)})
                      </span>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      +{formatMoney(prof)}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAdjustStock(p.id, 1)}
                      className="min-h-[40px] rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs font-semibold"
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(p, true)}
                      className="min-h-[40px] rounded-xl bg-surface-muted text-ink text-xs font-semibold"
                    >
                      Duplicar
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(p, false)}
                      className="min-h-[40px] rounded-xl bg-surface-muted text-orinoco text-xs font-semibold"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDelete(p)}
                      className="min-h-[40px] rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 text-xs font-semibold"
                    >
                      Borrar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Modal crear / editar prenda */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0d0a10]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="sheet-enter bg-surface w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-orinoco-line shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-orinoco-line flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-ink">
                {editingId
                  ? 'Editar prenda'
                  : isDuplicate
                    ? 'Duplicar prenda'
                    : 'Registrar nueva prenda'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:text-ink"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-3.5 pb-safe">
              {formError && (
                <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-xs font-medium px-3 py-2 rounded-xl">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">SKU *</label>
                  <input
                    type="text"
                    required
                    value={sku}
                    onChange={(e) => {
                      setFormError('');
                      setSku(e.target.value);
                    }}
                    className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl font-mono text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Línea *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as Category)}
                    className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Nombre *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Vestido midi de lino"
                  className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Talla *</label>
                  <select
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                    className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl text-sm"
                  >
                    {SIZE_OPTIONS.map((grp) => (
                      <optgroup key={grp.group} label={grp.group}>
                        {grp.sizes.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Color *</label>
                  <input
                    type="text"
                    required
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="Ej. Rosa palo"
                    className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Costo ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl font-mono tabular-nums text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Precio venta ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl font-mono tabular-nums text-sm"
                  />
                </div>
              </div>

              {previewPrice > 0 && (
                <p className="text-xs text-ink-secondary bg-surface-muted px-3 py-2 rounded-xl font-mono tabular-nums">
                  Bs. {formatBs(previewPrice, exchangeRate).replace('Bs. ', '')} · Ganancia unitaria:{' '}
                  <span className={previewProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-700 dark:text-rose-400 font-semibold'}>
                    {formatMoney(previewProfit)} ({previewMargin.toFixed(1)}%)
                  </span>
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Stock</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl font-mono tabular-nums text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Alerta mínima</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value)}
                    className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl font-mono tabular-nums text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl bg-surface-muted text-ink-secondary text-sm font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-orinoco hover:bg-orinoco-hover text-white text-sm font-semibold"
                >
                  Guardar prenda
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
