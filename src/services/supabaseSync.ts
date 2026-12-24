import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import {
  ActivityLog,
  AuditAdjustment,
  AuditRecord,
  CATEGORIES,
  Category,
  Credit,
  CreditPayment,
  Installment,
  LogModule,
  Product,
  Sale,
  StoreState,
} from '../types';
import { CLIENT_INSTANCE_ID, computeSafeCounters } from '../utils/storage';
import { formatNowDateTime, formatShortDate, round2 } from '../utils/format';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function hash32(input: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Conserva UUIDs válidos y transforma IDs locales (ej. prod_123, sale_abc)
 * en UUIDs deterministas RFC-4122 para evitar duplicados al sincronizar.
 */
export function ensureUuid(rawId: string): string {
  const clean = String(rawId || '').trim();
  if (UUID_REGEX.test(clean)) return clean.toLowerCase();

  const h1 = hash32(clean, 0x811c9dc5);
  const h2 = hash32(clean, 0x9e3779b1);
  const h3 = hash32(clean, 0x85ebca6b);
  const h4 = hash32(clean, 0xc2b2ae35);

  const hex =
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0');

  const variantNibble = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variantNibble}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function parseDisplayDateToDate(raw?: string, fallbackMs?: number): Date {
  if (raw) {
    const trimmed = raw.trim();
    // Formatos locales: DD/MM/YYYY o DD/MM/YYYY, HH:MM(:SS)
    const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[, ]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(
      trimmed,
    );
    if (dmy) {
      const day = Number(dmy[1]);
      const month = Number(dmy[2]) - 1;
      const year = Number(dmy[3]);
      const hour = dmy[4] ? Number(dmy[4]) : 12;
      const minute = dmy[5] ? Number(dmy[5]) : 0;
      const second = dmy[6] ? Number(dmy[6]) : 0;
      const parsed = new Date(year, month, day, hour, minute, second);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }

    const iso = new Date(trimmed);
    if (!Number.isNaN(iso.getTime())) return iso;
  }

  return new Date(fallbackMs && fallbackMs > 0 ? fallbackMs : Date.now());
}

function toIsoTimestamp(raw?: string, fallbackMs?: number): string {
  return parseDisplayDateToDate(raw, fallbackMs).toISOString();
}

function toSqlDate(raw?: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return raw.trim();
  const d = parseDisplayDateToDate(raw);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isoToDisplayDateTime(iso?: string | null): string {
  if (!iso) return formatNowDateTime();
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatNowDateTime();
  return d.toLocaleString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isoToShortDate(iso?: string | null): string {
  if (!iso) return formatShortDate();
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatShortDate();
  return d.toLocaleDateString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function normalizeCategory(raw?: string | null): Category {
  const match = CATEGORIES.find((c) => c.toLowerCase() === String(raw || '').toLowerCase());
  return match || 'Accesorios';
}

function normalizeLogModule(raw?: string | null): LogModule {
  const valid: LogModule[] = ['Seguridad', 'POS', 'Créditos', 'Inventario', 'Auditoría', 'Sistema'];
  const match = valid.find((m) => m.toLowerCase() === String(raw || '').toLowerCase());
  return match || 'Sistema';
}

function isUniqueError(err: { code?: string; message?: string } | null): boolean {
  return Boolean(err && (err.code === '23505' || err.message?.includes('duplicate key')));
}

async function resolveCurrentUsuarioId(client: SupabaseClient): Promise<string | null> {
  try {
    const { data: userData } = await client.auth.getUser();
    const uid = userData.user?.id;
    if (!uid) return null;
    const { data } = await client.from('usuarios').select('id').eq('id', uid).maybeSingle();
    return data?.id || null;
  } catch {
    return null;
  }
}

async function chunkedUpsert(
  client: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  options: { onConflict?: string; ignoreDuplicates?: boolean } = {},
): Promise<void> {
  if (rows.length === 0) return;
  const CHUNK = 200;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK);
    const { error } = await client.from(table).upsert(slice, {
      onConflict: options.onConflict ?? 'id',
      ignoreDuplicates: options.ignoreDuplicates ?? false,
    });
    if (error && !isUniqueError(error)) {
      throw new Error(`Error sincronizando "${table}": ${error.message}`);
    }
  }
}

function mapCreditStatusToDb(credit: Credit): 'ACTIVO' | 'VENCIDO' | 'PAGADO' | 'ANULADO' {
  if (credit.status === 'voided') return 'ANULADO';
  if (credit.status === 'paid' || credit.balance <= 0.01) return 'PAGADO';
  const today = toSqlDate();
  const hasOverdue = (credit.schedule || []).some(
    (inst) => !inst.paid && toSqlDate(inst.dueDate) < today,
  );
  return hasOverdue ? 'VENCIDO' : 'ACTIVO';
}

function mapInstallmentStatusToDb(inst: Installment): 'PENDIENTE' | 'PARCIAL' | 'PAGADA' | 'VENCIDA' {
  if (inst.paid || inst.amount - (inst.paidAmount || 0) <= 0.01) return 'PAGADA';
  if ((inst.paidAmount || 0) > 0.01) return 'PARCIAL';
  const today = toSqlDate();
  return toSqlDate(inst.dueDate) < today ? 'VENCIDA' : 'PENDIENTE';
}

export async function pushStoreToSupabase(
  client: SupabaseClient,
  state: StoreState,
): Promise<{ pushedAt: string }> {
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) {
    throw new Error('Inicia sesión en la pestaña Supabase para sincronizar datos.');
  }

  const usuarioId = await resolveCurrentUsuarioId(client);
  const nowIso = new Date().toISOString();

  // 1. Configuración global
  await chunkedUpsert(client, 'configuracion', [
    {
      id: 'main',
      tasa_bcv: round2(state.exchangeRate),
      modo_tasa: state.rateSource === 'manual' ? 'MAN' : 'BCV',
      ultima_actualizacion_tasa: nowIso,
      nombre_tienda: 'ORINOCO Accesorios',
      auto_bcv: Boolean(state.autoBcvRate),
      fecha_bcv: state.bcvLastDate || '',
      updated_at: nowIso,
    },
  ]);

  // 2. Inventario
  const productUuidSet = new Set<string>();
  const productRows = state.products.map((p) => {
    const id = ensureUuid(p.id);
    productUuidSet.add(id);
    return {
      id,
      codigo: p.sku,
      nombre: p.name,
      categoria: p.category,
      talla: p.size || 'Única',
      color: p.color || '',
      costo_usd: round2(p.cost),
      precio_usd: round2(p.price),
      stock: Math.max(0, Math.round(Number(p.stock) || 0)),
      stock_minimo: Math.max(0, Math.round(Number(p.minStock) || 0)),
      activo: true,
      updated_at: new Date(p.updatedAt || Date.now()).toISOString(),
    };
  });
  await chunkedUpsert(client, 'inventario', productRows, { onConflict: 'id' });

  // 3. Ventas (sin filas 'abono', que viven en abonos_creditos)
  const baseSales = state.sales.filter((s) => s.saleMode !== 'abono');
  const saleUuidSet = new Set<string>();
  const saleRows = baseSales.map((s) => {
    const id = ensureUuid(s.id);
    saleUuidSet.add(id);
    const itemsCost = (s.items || []).reduce((acc, it) => acc + (it.cost || 0) * (it.qty || 1), 0);
    const profit = round2((s.total || 0) - itemsCost);
    return {
      id,
      numero_recibo: s.receiptNumber,
      fecha: toIsoTimestamp(s.date, s.createdAt),
      cliente_nombre: s.customerName || 'Cliente General',
      cliente_telefono: s.customerPhone || '',
      cliente_cedula: s.customerId || '',
      tipo_venta: s.saleMode === 'credit' ? 'CREDITO' : 'CONTADO',
      metodo_pago: s.paymentMethod || 'Efectivo ($)',
      moneda_cobro: s.currency === 'VES' ? 'VES' : 'USD',
      subtotal_usd: round2(s.subtotal),
      descuento_usd: round2(s.discount),
      total_usd: round2(s.total),
      total_bs: round2((s.total || 0) * (s.rateAtSale || state.exchangeRate)),
      abono_inicial_usd: round2(s.amountPaidNow),
      tasa_aplicada: round2(s.rateAtSale || state.exchangeRate),
      utilidad_usd: profit,
      anulada: Boolean(s.voided),
      fecha_anulacion: s.voided ? toIsoTimestamp(s.voidedAt, s.updatedAt) : null,
      motivo_anulacion: s.voidReason || '',
      usuario_id: usuarioId,
      updated_at: new Date(s.updatedAt || Date.now()).toISOString(),
    };
  });
  await chunkedUpsert(client, 'ventas', saleRows, { onConflict: 'id' });

  // 4. Detalle de ventas
  const detailRows: Record<string, unknown>[] = [];
  for (const s of baseSales) {
    const ventaId = ensureUuid(s.id);
    (s.items || []).forEach((it, idx) => {
      const candidateProductId = it.productId ? ensureUuid(it.productId) : null;
      detailRows.push({
        id: ensureUuid(`det_${s.id}_${idx}_${it.productId || it.sku}`),
        venta_id: ventaId,
        producto_id: candidateProductId && productUuidSet.has(candidateProductId) ? candidateProductId : null,
        sku: it.sku || '',
        nombre_producto: it.name,
        categoria: it.category || 'Accesorios',
        talla: it.size || 'Única',
        color: it.color || '',
        cantidad: Math.max(1, Math.round(Number(it.qty) || 1)),
        precio_unitario_usd: round2(it.price),
        costo_unitario_usd: round2(it.cost),
        subtotal_usd: round2((it.price || 0) * (it.qty || 1)),
      });
    });
  }
  await chunkedUpsert(client, 'detalle_ventas', detailRows, { onConflict: 'id' });

  // 5. Créditos
  const creditRows = state.credits.map((c) => {
    const candidateSaleId = c.saleId ? ensureUuid(c.saleId) : null;
    return {
      id: ensureUuid(c.id),
      venta_id: candidateSaleId && saleUuidSet.has(candidateSaleId) ? candidateSaleId : null,
      numero_recibo: c.receiptNumber || '',
      cliente_nombre: c.customerName,
      cliente_telefono: c.customerPhone || '',
      cliente_cedula: c.customerId || '',
      monto_total_usd: round2(c.totalAmount),
      inicial_usd: round2(c.initialPaid),
      saldo_pendiente_usd: round2(c.balance),
      num_cuotas: Math.max(1, Math.round(Number(c.installmentsCount) || 1)),
      frecuencia_dias: Math.max(1, Math.round(Number(c.frequencyDays) || 15)),
      estado: mapCreditStatusToDb(c),
      fecha_inicio: toIsoTimestamp(c.date, c.updatedAt),
      usuario_id: usuarioId,
      updated_at: new Date(c.updatedAt || Date.now()).toISOString(),
    };
  });
  await chunkedUpsert(client, 'creditos', creditRows, { onConflict: 'id' });

  // 6. Cuotas y 7. Abonos
  const installmentRows: Record<string, unknown>[] = [];
  const paymentRows: Record<string, unknown>[] = [];

  for (const c of state.credits) {
    const creditoId = ensureUuid(c.id);
    (c.schedule || []).forEach((inst) => {
      installmentRows.push({
        id: ensureUuid(`cuota_${c.id}_${inst.number}`),
        credito_id: creditoId,
        numero_cuota: inst.number,
        fecha_vencimiento: toSqlDate(inst.dueDate),
        monto_cuota_usd: round2(inst.amount),
        monto_pagado_usd: round2(inst.paidAmount || 0),
        estado: mapInstallmentStatusToDb(inst),
      });
    });

    (c.payments || []).forEach((pay) => {
      const rate = Number(pay.rateAtPayment) > 0 ? Number(pay.rateAtPayment) : state.exchangeRate;
      paymentRows.push({
        id: ensureUuid(pay.id),
        credito_id: creditoId,
        fecha: toIsoTimestamp(pay.date, c.updatedAt),
        monto_usd: round2(pay.amount),
        monto_bs: round2(pay.amountBs > 0 ? pay.amountBs : pay.amount * rate),
        tasa_aplicada: round2(rate),
        metodo_pago: pay.method || 'Efectivo ($)',
        moneda_cobro: pay.currency === 'VES' ? 'VES' : 'USD',
        referencia: pay.note || '',
        anulado: c.status === 'voided',
        usuario_id: usuarioId,
        updated_at: new Date(c.updatedAt || Date.now()).toISOString(),
      });
    });
  }
  await chunkedUpsert(client, 'cuotas_creditos', installmentRows, { onConflict: 'id' });
  await chunkedUpsert(client, 'abonos_creditos', paymentRows, { onConflict: 'id' });

  // 8. Auditorías físicas (1 fila por ajuste agrupada por codigo_acta)
  const auditRows: Record<string, unknown>[] = [];
  for (const a of state.audits) {
    (a.adjustments || []).forEach((adj, idx) => {
      const candidateProdId = adj.productId ? ensureUuid(adj.productId) : null;
      auditRows.push({
        id: ensureUuid(`aud_${a.id}_${idx}_${adj.sku}`),
        codigo_acta: a.code,
        fecha: toIsoTimestamp(a.date, a.updatedAt),
        producto_id: candidateProdId && productUuidSet.has(candidateProdId) ? candidateProdId : null,
        stock_sistema: Math.round(Number(adj.systemStock) || 0),
        stock_fisico: Math.round(Number(adj.physicalStock) || 0),
        diferencia: Math.round(Number(adj.diff) || 0),
        impacto_usd: round2(adj.impact),
        observacion: `${a.note || 'Ajuste físico'} | ${adj.sku} · ${adj.name}`,
        usuario_id: usuarioId,
      });
    });
  }
  await chunkedUpsert(client, 'auditorias_fisicas', auditRows, { onConflict: 'id' });

  // 9. Bitácora de seguridad (append-only, ignora duplicados)
  const logRows = state.activityLogs.slice(0, 500).map((l) => ({
    id: ensureUuid(l.id),
    fecha_hora: toIsoTimestamp(l.date, l.timestamp),
    usuario_id: usuarioId,
    username: l.username || 'sistema',
    modulo: l.module || 'Sistema',
    accion: l.action || '',
    detalle: l.detail || '',
  }));
  await chunkedUpsert(client, 'bitacora_seguridad', logRows, {
    onConflict: 'id',
    ignoreDuplicates: true,
  });

  return { pushedAt: formatNowDateTime() };
}

export async function pullStoreFromSupabase(
  client: SupabaseClient,
  localFallback: StoreState,
): Promise<StoreState> {
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) {
    throw new Error('Inicia sesión en la pestaña Supabase para descargar datos.');
  }

  const [
    configRes,
    invRes,
    ventasRes,
    detRes,
    credRes,
    cuotasRes,
    abonosRes,
    audRes,
    logRes,
  ] = await Promise.all([
    client.from('configuracion').select('*').eq('id', 'main').maybeSingle(),
    client.from('inventario').select('*').eq('activo', true),
    client.from('ventas').select('*').order('fecha', { ascending: false }),
    client.from('detalle_ventas').select('*'),
    client.from('creditos').select('*').order('fecha_inicio', { ascending: false }),
    client.from('cuotas_creditos').select('*').order('numero_cuota', { ascending: true }),
    client.from('abonos_creditos').select('*').order('fecha', { ascending: true }),
    client.from('auditorias_fisicas').select('*').order('fecha', { ascending: false }),
    client.from('bitacora_seguridad').select('*').order('fecha_hora', { ascending: false }).limit(500),
  ]);

  const firstError =
    configRes.error ||
    invRes.error ||
    ventasRes.error ||
    detRes.error ||
    credRes.error ||
    cuotasRes.error ||
    abonosRes.error ||
    audRes.error ||
    logRes.error;

  if (firstError) {
    throw new Error(`Error al leer Supabase: ${firstError.message}`);
  }

  const cfg = configRes.data;
  const exchangeRate =
    Number(cfg?.tasa_bcv) > 0 ? round2(Number(cfg.tasa_bcv)) : localFallback.exchangeRate;

  const localProdByKey = new Map<string, string>();
  for (const lp of localFallback.products) {
    localProdByKey.set(ensureUuid(lp.id), lp.id);
    if (lp.sku) localProdByKey.set(`sku:${lp.sku.toUpperCase()}`, lp.id);
  }
  const prodUuidToResolvedId = new Map<string, string>();

  const products: Product[] = (invRes.data || []).map((row) => {
    const dbId = String(row.id);
    const sku = String(row.codigo || '');
    const resolvedId =
      localProdByKey.get(dbId) || (sku ? localProdByKey.get(`sku:${sku.toUpperCase()}`) : undefined) || dbId;
    prodUuidToResolvedId.set(dbId, resolvedId);
    return {
      id: resolvedId,
      sku,
      category: normalizeCategory(row.categoria),
      name: String(row.nombre || ''),
      size: String(row.talla || 'Única'),
      color: String(row.color || ''),
      cost: round2(Number(row.costo_usd) || 0),
      price: round2(Number(row.precio_usd) || 0),
      stock: Math.max(0, Math.round(Number(row.stock) || 0)),
      minStock: Math.max(0, Math.round(Number(row.stock_minimo) || 0)),
      updatedAt: row.updated_at ? new Date(row.updated_at).getTime() : Date.now(),
    };
  });

  const prodById = new Map<string, Product>();
  products.forEach((p) => prodById.set(p.id, p));

  const detailsBySale = new Map<string, typeof detRes.data>();
  for (const d of detRes.data || []) {
    const key = String(d.venta_id);
    const list = detailsBySale.get(key) || [];
    list.push(d);
    detailsBySale.set(key, list);
  }

  const localSaleByKey = new Map<string, string>();
  for (const ls of localFallback.sales) {
    if (ls.saleMode === 'abono') continue;
    localSaleByKey.set(ensureUuid(ls.id), ls.id);
    if (ls.receiptNumber) localSaleByKey.set(`rcp:${ls.receiptNumber}`, ls.id);
  }
  const saleUuidToResolvedId = new Map<string, string>();

  const localCreditByKey = new Map<string, string>();
  const localPayByUuid = new Map<string, string>();
  for (const lc of localFallback.credits) {
    localCreditByKey.set(ensureUuid(lc.id), lc.id);
    if (lc.receiptNumber) localCreditByKey.set(`rcp:${lc.receiptNumber}`, lc.id);
    for (const lp of lc.payments || []) {
      localPayByUuid.set(ensureUuid(lp.id), lp.id);
    }
  }
  const creditUuidToResolvedId = new Map<string, string>();
  for (const c of credRes.data || []) {
    const dbCredId = String(c.id);
    const rcp = String(c.numero_recibo || '');
    const resolvedCredId =
      localCreditByKey.get(dbCredId) || (rcp ? localCreditByKey.get(`rcp:${rcp}`) : undefined) || dbCredId;
    creditUuidToResolvedId.set(dbCredId, resolvedCredId);
  }

  const creditIdBySaleId = new Map<string, string>();
  for (const c of credRes.data || []) {
    if (c.venta_id) {
      creditIdBySaleId.set(
        String(c.venta_id),
        creditUuidToResolvedId.get(String(c.id)) || String(c.id),
      );
    }
  }

  const sales: Sale[] = (ventasRes.data || []).map((row) => {
    const dbSaleId = String(row.id);
    const receiptNumber = String(row.numero_recibo || 'OA-0000');
    const resolvedSaleId =
      localSaleByKey.get(dbSaleId) || localSaleByKey.get(`rcp:${receiptNumber}`) || dbSaleId;
    saleUuidToResolvedId.set(dbSaleId, resolvedSaleId);
    const rate = Number(row.tasa_aplicada) > 0 ? Number(row.tasa_aplicada) : exchangeRate;
    const total = round2(Number(row.total_usd) || 0);
    const isCredit = row.tipo_venta === 'CREDITO';
    const paidNow =
      row.abono_inicial_usd !== null && row.abono_inicial_usd !== undefined
        ? round2(Number(row.abono_inicial_usd) || 0)
        : isCredit
          ? 0
          : total;
    const items = (detailsBySale.get(dbSaleId) || []).map((d) => {
      const dbProdId = d.producto_id ? String(d.producto_id) : '';
      const resolvedProdId = dbProdId ? prodUuidToResolvedId.get(dbProdId) || dbProdId : '';
      return {
        productId: resolvedProdId,
        sku: String(d.sku || (resolvedProdId ? prodById.get(resolvedProdId)?.sku || '' : '')),
        name: String(d.nombre_producto || ''),
        category: normalizeCategory(d.categoria),
        size: String(d.talla || 'Única'),
        color: String(d.color || ''),
        cost: round2(Number(d.costo_unitario_usd) || 0),
        price: round2(Number(d.precio_unitario_usd) || 0),
        qty: Math.max(1, Math.round(Number(d.cantidad) || 1)),
      };
    });
    const createdMs = row.fecha ? new Date(row.fecha).getTime() : Date.now();
    return {
      id: resolvedSaleId,
      receiptNumber,
      date: isoToDisplayDateTime(row.fecha),
      createdAt: createdMs,
      customerName: String(row.cliente_nombre || 'Cliente General'),
      customerId: String(row.cliente_cedula || ''),
      customerPhone: String(row.cliente_telefono || ''),
      paymentMethod: String(row.metodo_pago || 'Efectivo ($)'),
      saleMode: isCredit ? 'credit' : 'cash',
      currency: row.moneda_cobro === 'VES' ? 'VES' : 'USD',
      rateAtSale: round2(rate),
      amountPaidNow: paidNow,
      amountPaidBs: round2(paidNow * rate),
      pendingBalance: isCredit ? Math.max(0, round2(total - paidNow)) : 0,
      items,
      subtotal: round2(Number(row.subtotal_usd) || total),
      discount: round2(Number(row.descuento_usd) || 0),
      total,
      creditId: creditIdBySaleId.get(dbSaleId),
      voided: Boolean(row.anulada),
      voidedAt: row.fecha_anulacion ? isoToDisplayDateTime(row.fecha_anulacion) : undefined,
      voidReason: row.motivo_anulacion || undefined,
      updatedAt: row.updated_at ? new Date(row.updated_at).getTime() : createdMs,
    };
  });

  const saleById = new Map<string, Sale>();
  sales.forEach((s) => saleById.set(s.id, s));

  const cuotasByCredit = new Map<string, Installment[]>();
  for (const q of cuotasRes.data || []) {
    const key = String(q.credito_id);
    const list = cuotasByCredit.get(key) || [];
    const amount = round2(Number(q.monto_cuota_usd) || 0);
    const paidAmount = round2(Number(q.monto_pagado_usd) || 0);
    list.push({
      number: Number(q.numero_cuota) || list.length + 1,
      dueDate: String(q.fecha_vencimiento || toSqlDate()),
      amount,
      paidAmount,
      paid: q.estado === 'PAGADA' || amount - paidAmount <= 0.01,
    });
    cuotasByCredit.set(key, list);
  }

  const abonosByCredit = new Map<string, CreditPayment[]>();
  for (const ab of abonosRes.data || []) {
    const key = String(ab.credito_id);
    const list = abonosByCredit.get(key) || [];
    const rate = Number(ab.tasa_aplicada) > 0 ? Number(ab.tasa_aplicada) : exchangeRate;
    const amount = round2(Number(ab.monto_usd) || 0);
    const dbPayId = String(ab.id);
    list.push({
      id: localPayByUuid.get(dbPayId) || dbPayId,
      date: isoToDisplayDateTime(ab.fecha),
      amount,
      amountBs: round2(Number(ab.monto_bs) > 0 ? Number(ab.monto_bs) : amount * rate),
      rateAtPayment: round2(rate),
      currency: ab.moneda_cobro === 'VES' ? 'VES' : 'USD',
      method: String(ab.metodo_pago || 'Efectivo ($)'),
      note: String(ab.referencia || ''),
    });
    abonosByCredit.set(key, list);
  }

  const credits: Credit[] = (credRes.data || []).map((row) => {
    const dbCreditId = String(row.id);
    const resolvedCreditId = creditUuidToResolvedId.get(dbCreditId) || dbCreditId;
    const resolvedSaleId = row.venta_id
      ? saleUuidToResolvedId.get(String(row.venta_id)) || String(row.venta_id)
      : '';
    const linkedSale = resolvedSaleId ? saleById.get(resolvedSaleId) : undefined;
    const totalAmount = round2(Number(row.monto_total_usd) || 0);
    const balance = round2(Number(row.saldo_pendiente_usd) || 0);
    const payments = abonosByCredit.get(dbCreditId) || [];
    const status =
      row.estado === 'ANULADO'
        ? 'voided'
        : row.estado === 'PAGADO' || balance <= 0.01
          ? 'paid'
          : 'active';
    const amountPaid =
      payments.length > 0
        ? round2(payments.reduce((acc, p) => acc + p.amount, 0))
        : Math.max(0, round2(totalAmount - balance));

    return {
      id: resolvedCreditId,
      saleId: resolvedSaleId,
      receiptNumber: String(row.numero_recibo || linkedSale?.receiptNumber || 'OA-0000'),
      customerName: String(row.cliente_nombre || ''),
      customerId: String(row.cliente_cedula || ''),
      customerPhone: String(row.cliente_telefono || ''),
      date: isoToShortDate(row.fecha_inicio),
      items: linkedSale?.items || [],
      totalAmount,
      initialPaid: round2(Number(row.inicial_usd) || 0),
      amountPaid,
      balance,
      installmentsCount: Math.max(1, Number(row.num_cuotas) || 1),
      frequencyDays: Math.max(1, Number(row.frecuencia_dias) || 15),
      status,
      schedule: (cuotasByCredit.get(dbCreditId) || []).sort((a, b) => a.number - b.number),
      payments,
      updatedAt: row.updated_at
        ? new Date(row.updated_at).getTime()
        : row.fecha_inicio
          ? new Date(row.fecha_inicio).getTime()
          : Date.now(),
    };
  });

  // Agrupar filas de auditoría física por código de acta
  const localAuditByCode = new Map<string, string>();
  for (const la of localFallback.audits) {
    if (la.code) localAuditByCode.set(la.code, la.id);
  }
  const auditGroups = new Map<string, AuditRecord>();
  for (const row of audRes.data || []) {
    const code = String(row.codigo_acta || `AUD-${isoToShortDate(row.fecha)}`);
    const dbProdId = row.producto_id ? String(row.producto_id) : '';
    const resolvedProdId = dbProdId ? prodUuidToResolvedId.get(dbProdId) || dbProdId : undefined;
    const prod = resolvedProdId ? prodById.get(resolvedProdId) : undefined;
    const rawObs = String(row.observacion || '');
    const obsNote = rawObs.includes('|') ? rawObs.split('|')[0].trim() : rawObs || 'Ajuste físico';
    const diff = Math.round(Number(row.diferencia) || 0);
    const impact = round2(Number(row.impacto_usd) || 0);
    const adj: AuditAdjustment = {
      productId: resolvedProdId,
      sku: prod?.sku || (rawObs.includes('|') ? rawObs.split('|')[1]?.split('·')[0]?.trim() || 'SKU' : 'SKU'),
      name: prod?.name || (rawObs.includes('·') ? rawObs.split('·').slice(1).join('·').trim() : 'Prenda'),
      systemStock: Math.round(Number(row.stock_sistema) || 0),
      physicalStock: Math.round(Number(row.stock_fisico) || 0),
      diff,
      impact,
    };

    const existing = auditGroups.get(code);
    const rowMs = row.fecha ? new Date(row.fecha).getTime() : Date.now();
    if (existing) {
      existing.adjustments.push(adj);
      existing.netUnits += diff;
      existing.netMoney = round2(existing.netMoney + impact);
    } else {
      auditGroups.set(code, {
        id: localAuditByCode.get(code) || ensureUuid(`acta_${code}`),
        code,
        date: isoToDisplayDateTime(row.fecha),
        note: obsNote,
        adjustments: [adj],
        netUnits: diff,
        netMoney: impact,
        updatedAt: rowMs,
      });
    }
  }
  const audits = Array.from(auditGroups.values()).sort((a, b) => b.updatedAt - a.updatedAt);

  const localLogByUuid = new Map<string, string>();
  for (const ll of localFallback.activityLogs) {
    localLogByUuid.set(ensureUuid(ll.id), ll.id);
  }
  const activityLogs: ActivityLog[] = (logRes.data || []).map((row) => {
    const dbLogId = String(row.id);
    return {
      id: localLogByUuid.get(dbLogId) || dbLogId,
      timestamp: row.fecha_hora ? new Date(row.fecha_hora).getTime() : Date.now(),
      date: isoToDisplayDateTime(row.fecha_hora),
      username: String(row.username || 'sistema'),
      userName: String(row.username || 'Sistema'),
      module: normalizeLogModule(row.modulo),
      action: String(row.accion || ''),
      detail: String(row.detalle || ''),
    };
  });

  return {
    app: 'ORINOCO_ACCESORIOS',
    version: 4,
    updatedAt: Date.now(),
    updatedBy: CLIENT_INSTANCE_ID,
    exchangeRate,
    autoBcvRate: typeof cfg?.auto_bcv === 'boolean' ? cfg.auto_bcv : localFallback.autoBcvRate,
    rateSource: cfg?.modo_tasa === 'MAN' ? 'manual' : 'bcv',
    bcvLastDate: typeof cfg?.fecha_bcv === 'string' ? cfg.fecha_bcv : localFallback.bcvLastDate,
    counters: computeSafeCounters(products, sales, audits, localFallback.counters),
    products,
    sales,
    credits,
    audits,
    users: localFallback.users,
    activityLogs,
  };
}

export function subscribeSupabaseRealtime(
  client: SupabaseClient,
  onRemoteChange: () => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const trigger = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      onRemoteChange();
    }, 1200);
  };

  const tables = [
    'configuracion',
    'inventario',
    'ventas',
    'creditos',
    'cuotas_creditos',
    'abonos_creditos',
    'auditorias_fisicas',
  ];

  let channel: RealtimeChannel = client.channel('orinoco-live-sync');
  for (const tbl of tables) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: tbl },
      trigger,
    );
  }
  channel.subscribe();

  return () => {
    if (timer) clearTimeout(timer);
    void client.removeChannel(channel);
  };
}
