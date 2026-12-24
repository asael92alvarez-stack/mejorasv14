import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardCheck,
  Cloud,
  Download,
  Grid,
  LayoutDashboard,
  LogOut,
  Moon,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Sun,
  Users,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { LoginScreen } from './components/LoginScreen';
import { DashboardView } from './components/DashboardView';
import { CheckoutPayload, PosView } from './components/PosView';
import { CreditsView } from './components/CreditsView';
import { CustomersView } from './components/CustomersView';
import { InventoryView, ProductDraft } from './components/InventoryView';
import { AuditView } from './components/AuditView';
import { SalesView } from './components/SalesView';
import { SecurityView } from './components/SecurityView';
import { SyncModal } from './components/SyncModal';
import { RateModal } from './components/RateModal';
import { ConfirmModal } from './components/ConfirmModal';
import { InstallGuideModal } from './components/InstallGuideModal';
import {
  ActivityLog,
  AuditAdjustment,
  CartItem,
  Credit,
  CurrencyMode,
  CustomerSummary,
  LogModule,
  OperatorUser,
  Product,
  Sale,
  SaleMode,
  StoreState,
  SyncConfig,
  TabId,
  ToastMessage,
} from './types';
import {
  CLIENT_INSTANCE_ID,
  computeSafeCounters,
  createEmptyState,
  loadInitialState,
  loadSyncConfig,
  mergeStoreStates,
  parseAndValidateStorePayload,
  saveStateToStorage,
  saveSyncConfig,
} from './utils/storage';
import { generateSalt, hashSecret } from './utils/crypto';
import { fetchOfficialBcvRate } from './utils/bcv';
import {
  buildInstallmentSchedule,
  createId,
  evaluateCreditAlerts,
  formatMoney,
  formatNowDateTime,
  formatShortDate,
  round2,
} from './utils/format';
import { generatePaymentReceiptPDF, generateSalePDF } from './utils/pdf';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWA';
import { getSupabaseClient, isSupabaseConfigured } from './lib/supabase';
import {
  pullStoreFromSupabase,
  pushStoreToSupabase,
  subscribeSupabaseRealtime,
} from './services/supabaseSync';

type MobileTab = TabId | 'more';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Resumen', icon: LayoutDashboard },
  { id: 'pos', label: 'POS', icon: ShoppingBag },
  { id: 'credits', label: 'Créditos', icon: Wallet },
  { id: 'customers', label: 'Clientes', icon: Users },
  { id: 'inventory', label: 'Inventario', icon: Shirt },
  { id: 'audit', label: 'Auditoría', icon: ClipboardCheck },
  { id: 'sales', label: 'Ventas', icon: Receipt },
  { id: 'security', label: 'Seguridad', icon: ShieldCheck },
];

export default function App() {
  const [store, setStore] = useState<StoreState>(() => createEmptyState());
  const [ready, setReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<OperatorUser | null>(null);
  const [syncConfig, setSyncConfig] = useState<SyncConfig>(() => loadSyncConfig());
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('orinoco_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('orinoco_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const [activeTab, setActiveTab] = useState<MobileTab>('dashboard');
  const [creditsFilter, setCreditsFilter] = useState<'all' | 'alerts' | 'active' | 'paid'>('all');
  const [posInitialMode, setPosInitialMode] = useState<Exclude<SaleMode, 'abono'>>('cash');
  const [prefilledCustomer, setPrefilledCustomer] = useState<{
    name: string;
    id: string;
    phone: string;
  } | null>(null);
  const [openProductModalSignal, setOpenProductModalSignal] = useState(0);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [fetchingBcv, setFetchingBcv] = useState(false);

  const [rateModalOpen, setRateModalOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  const [pendingDeleteProduct, setPendingDeleteProduct] = useState<Product | null>(null);
  const [pendingDeleteUser, setPendingDeleteUser] = useState<OperatorUser | null>(null);
  const [pendingVoidSale, setPendingVoidSale] = useState<Sale | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const storeRef = useRef(store);
  storeRef.current = store;
  const syncConfigRef = useRef(syncConfig);
  syncConfigRef.current = syncConfig;

  const supabaseConfigured = isSupabaseConfigured();
  const [supabaseUserEmail, setSupabaseUserEmail] = useState<string | null>(null);
  const [supabaseSyncing, setSupabaseSyncing] = useState(false);
  const lastPushAtRef = useRef<number>(0);

  const pushToast = useCallback((text: string, type: ToastMessage['type'] = 'success') => {
    const id = createId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const pushToSupabaseInternal = useCallback(
    async (data: StoreState, silent = false) => {
      const client = getSupabaseClient();
      if (!client) {
        if (!silent) pushToast('Supabase no está configurado en este entorno.', 'warning');
        return;
      }
      setSupabaseSyncing(true);
      try {
        lastPushAtRef.current = Date.now();
        const { pushedAt } = await pushStoreToSupabase(client, data);
        lastPushAtRef.current = Date.now();
        const nextCfg = { ...syncConfigRef.current, lastSupabaseSyncAt: pushedAt };
        setSyncConfig(nextCfg);
        saveSyncConfig(nextCfg);
        if (!silent) pushToast('Datos sincronizados con Supabase');
      } catch (err) {
        if (!silent) {
          pushToast(
            err instanceof Error ? err.message : 'Error al subir datos a Supabase',
            'error',
          );
        }
      } finally {
        setSupabaseSyncing(false);
      }
    },
    [pushToast],
  );

  const pushToSheetsInternal = useCallback(
    async (data: StoreState, cfg: SyncConfig, silent = false) => {
      if (!cfg.sheetsUrl) {
        if (!silent) pushToast('Configura primero la URL de Google Sheets', 'warning');
        return;
      }
      try {
        const resp = await fetch(cfg.sheetsUrl, {
          method: 'POST',
          body: JSON.stringify({
            action: 'push',
            token: cfg.sheetsToken,
            data,
          }),
        });
        const json = (await resp.json()) as { ok?: boolean; error?: string };
        if (json?.ok) {
          const updatedCfg = { ...cfg, lastSheetsSyncAt: formatNowDateTime() };
          setSyncConfig(updatedCfg);
          saveSyncConfig(updatedCfg);
          if (!silent) pushToast('Datos subidos a Google Sheets');
        } else if (!silent) {
          pushToast(json?.error || 'Error al subir a Google Sheets', 'error');
        }
      } catch {
        if (!silent) pushToast('Sin conexión con Google Sheets', 'error');
      }
    },
    [pushToast],
  );

  const commitStore = useCallback(
    (updater: (prev: StoreState) => StoreState, triggerRemote = true) => {
      const nextBase = updater(storeRef.current);
      const next: StoreState = {
        ...nextBase,
        updatedAt: Date.now(),
        updatedBy: CLIENT_INSTANCE_ID,
      };
      storeRef.current = next;
      setStore(next);
      saveStateToStorage(next);
      const cfg = syncConfigRef.current;
      if (triggerRemote && cfg.sheetsAutoSync && cfg.sheetsUrl) {
        void pushToSheetsInternal(next, cfg, true);
      }
      if (
        triggerRemote &&
        supabaseConfigured &&
        supabaseUserEmail &&
        cfg.supabaseAutoSync !== false
      ) {
        void pushToSupabaseInternal(next, true);
      }
    },
    [pushToSheetsInternal, pushToSupabaseInternal, supabaseConfigured, supabaseUserEmail],
  );

  const appendLog = useCallback(
    (
      logs: ActivityLog[],
      module: LogModule,
      action: string,
      detail: string,
      actor?: OperatorUser | null,
    ): ActivityLog[] => {
      const u = actor ?? currentUser;
      const entry: ActivityLog = {
        id: createId('log'),
        timestamp: Date.now(),
        date: formatNowDateTime(),
        username: u?.username || 'sistema',
        userName: u?.name || 'Sistema',
        module,
        action,
        detail,
      };
      return [entry, ...logs].slice(0, 2000);
    },
    [currentUser],
  );

  const handleFetchBcv = useCallback(
    async (manual: boolean) => {
      setFetchingBcv(true);
      try {
        const res = await fetchOfficialBcvRate();
        if (res && res.rate > 0) {
          const prev = storeRef.current.exchangeRate;
          const changed = Math.abs(res.rate - prev) >= 0.01;
          commitStore(
            (s) => ({
              ...s,
              exchangeRate: res.rate,
              autoBcvRate: true,
              rateSource: 'bcv',
              bcvLastDate: res.date,
              activityLogs:
                changed || manual
                  ? appendLog(
                      s.activityLogs,
                      'Sistema',
                      'Tasa BCV actualizada',
                      `Bs. ${prev.toFixed(2)} → Bs. ${res.rate.toFixed(2)} / $ (${res.date})`,
                    )
                  : s.activityLogs,
            }),
            manual,
          );
          if (manual) pushToast(`Tasa oficial BCV: Bs. ${res.rate.toFixed(2)} / $`);
        } else if (manual) {
          pushToast('No se pudo consultar el BCV. Puedes ajustarla manualmente.', 'warning');
        }
      } finally {
        setFetchingBcv(false);
      }
    },
    [commitStore, appendLog, pushToast],
  );

  // Initial load & optional legacy migration
  useEffect(() => {
    let active = true;
    (async () => {
      const { state, migratedLegacy, migratedPlaintext } = await loadInitialState();
      if (!active) return;
      setStore(state);
      setReady(true);
      if (migratedLegacy) {
        pushToast('Datos previos migrados automáticamente');
      } else if (migratedPlaintext) {
        pushToast('PINs antiguos cifrados con SHA-256', 'warning');
      }
      if (state.autoBcvRate && navigator.onLine) {
        void handleFetchBcv(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePullSupabase = useCallback(
    async (silent = false) => {
      const client = getSupabaseClient();
      if (!client) {
        if (!silent) pushToast('Supabase no está configurado en este entorno.', 'warning');
        return;
      }
      setSupabaseSyncing(true);
      try {
        const incoming = await pullStoreFromSupabase(client, storeRef.current);
        commitStore(
          (s) => {
            const merged = mergeStoreStates(s, incoming);
            return {
              ...merged,
              users: merged.users.length > 0 ? merged.users : s.users,
              activityLogs: silent
                ? merged.activityLogs
                : appendLog(
                    merged.activityLogs,
                    'Sistema',
                    'Sincronización Supabase',
                    'Datos combinados desde la base remota',
                  ),
            };
          },
          false,
        );
        const nextCfg = {
          ...syncConfigRef.current,
          lastSupabaseSyncAt: formatNowDateTime(),
        };
        setSyncConfig(nextCfg);
        saveSyncConfig(nextCfg);
        if (!silent) pushToast('Datos combinados desde Supabase');
      } catch (err) {
        if (!silent) {
          pushToast(
            err instanceof Error ? err.message : 'Error al descargar datos de Supabase',
            'error',
          );
        }
      } finally {
        setSupabaseSyncing(false);
      }
    },
    [commitStore, appendLog, pushToast],
  );

  // Supabase Auth session listener & Realtime sync (solo cuando VITE_SUPABASE_* están definidas)
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let active = true;

    void client.auth.getSession().then(({ data }) => {
      if (active) setSupabaseUserEmail(data.session?.user?.email || null);
    });

    const { data: authSub } = client.auth.onAuthStateChange((_event, session) => {
      if (active) setSupabaseUserEmail(session?.user?.email || null);
    });

    return () => {
      active = false;
      authSub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client || !supabaseUserEmail || syncConfig.supabaseAutoSync === false) return;

    const unsubscribe = subscribeSupabaseRealtime(client, () => {
      // Evitar re-descargar justo después de subir nuestros propios cambios
      if (Date.now() - lastPushAtRef.current < 3000) return;
      void handlePullSupabase(true);
    });

    return unsubscribe;
  }, [supabaseUserEmail, syncConfig.supabaseAutoSync, handlePullSupabase]);

  const alerts = useMemo(() => evaluateCreditAlerts(store.credits), [store.credits]);

  const customers: CustomerSummary[] = useMemo(() => {
    const map = new Map<string, CustomerSummary>();
    const upsert = (name: string, id: string, phone: string, date: string) => {
      const clean = (name || '').trim();
      if (!clean || clean.toLowerCase() === 'cliente general') return null;
      const key = (id || phone || clean).trim().toLowerCase();
      let rec = map.get(key);
      if (!rec) {
        rec = {
          key,
          name: clean,
          id: (id || '').trim(),
          phone: (phone || '').trim(),
          totalPurchased: 0,
          totalPaid: 0,
          salesCount: 0,
          pendingBalance: 0,
          activeCreditsCount: 0,
          lastActivityDate: date,
        };
        map.set(key, rec);
      } else {
        if (!rec.id && id) rec.id = id.trim();
        if (!rec.phone && phone) rec.phone = phone.trim();
        if (date) rec.lastActivityDate = date;
      }
      return rec;
    };

    for (const s of store.sales) {
      if (s.voided || s.saleMode === 'abono') continue;
      const rec = upsert(s.customerName, s.customerId, s.customerPhone, s.date);
      if (rec) {
        rec.totalPurchased = round2(rec.totalPurchased + s.total);
        rec.salesCount += 1;
        if (s.saleMode === 'cash') {
          rec.totalPaid = round2(rec.totalPaid + s.amountPaidNow);
        }
      }
    }
    for (const c of store.credits) {
      if (c.status === 'voided') continue;
      const rec = upsert(c.customerName, c.customerId, c.customerPhone, c.date);
      if (rec) {
        rec.totalPaid = round2(rec.totalPaid + c.amountPaid);
        if (c.status === 'active' && c.balance > 0.01) {
          rec.pendingBalance = round2(rec.pendingBalance + c.balance);
          rec.activeCreditsCount += 1;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.pendingBalance - a.pendingBalance || b.totalPurchased - a.totalPurchased);
  }, [store.sales, store.credits]);

  // Auth handlers
  const handleSetupAdmin = async (fullName: string, username: string, pin: string) => {
    const salt = generateSalt();
    const passwordHash = await hashSecret(pin, salt);
    const adminUser: OperatorUser = {
      id: createId('usr'),
      username,
      name: fullName,
      passwordHash,
      passwordSalt: salt,
      isAdmin: true,
      needsPinChange: false,
      createdAt: formatNowDateTime(),
      updatedAt: Date.now(),
    };
    commitStore((s) => ({
      ...s,
      users: [adminUser],
      activityLogs: appendLog(
        s.activityLogs,
        'Seguridad',
        'Configuración inicial',
        `Administrador "${username}" creado con PIN cifrado.`,
        adminUser,
      ),
    }));
    setCurrentUser(adminUser);
    pushToast(`Bienvenido(a), ${fullName}`);
  };

  const handleAuthenticated = (user: OperatorUser) => {
    setCurrentUser(user);
    commitStore((s) => ({
      ...s,
      activityLogs: appendLog(
        s.activityLogs,
        'Seguridad',
        'Inicio de sesión',
        `Ingreso como ${user.name} (@${user.username})`,
        user,
      ),
    }));
    pushToast(`Bienvenido(a), ${user.name}`);
  };

  const handleLogout = () => {
    if (currentUser) {
      commitStore((s) => ({
        ...s,
        activityLogs: appendLog(
          s.activityLogs,
          'Seguridad',
          'Cierre de sesión',
          `Salida de ${currentUser.name} (@${currentUser.username})`,
          currentUser,
        ),
      }));
    }
    setCurrentUser(null);
    setCart([]);
  };

  const handleImportFromLogin = async (file: File) => {
    const text = await file.text();
    const raw = JSON.parse(text);
    const res = await parseAndValidateStorePayload(raw);
    if (!res.state) {
      pushToast(res.error || 'Archivo inválido', 'error');
      return;
    }
    const nextState = res.state;
    setStore(nextState);
    saveStateToStorage(nextState);
    pushToast(
      res.migratedPlaintext
        ? 'Respaldo restaurado y claves migradas a hash seguro'
        : 'Respaldo restaurado correctamente',
    );
  };

  // Cart & POS handlers
  const handleAddToCart = (product: Product) => {
    if (product.stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        if (existing.qty >= product.stock) {
          pushToast('Stock máximo alcanzado para esta prenda', 'warning');
          return prev;
        }
        return prev.map((i) => (i.productId === product.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [
        ...prev,
        {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          category: product.category,
          size: product.size,
          color: product.color,
          cost: product.cost,
          price: product.price,
          qty: 1,
        },
      ];
    });
  };

  const handleUpdateCartQty = (productId: string, delta: number) => {
    const prod = store.products.find((p) => p.id === productId);
    setCart((prev) => {
      const target = prev.find((i) => i.productId === productId);
      if (!target) return prev;
      const nextQty = target.qty + delta;
      if (nextQty <= 0) return prev.filter((i) => i.productId !== productId);
      if (prod && nextQty > prod.stock) {
        pushToast('No hay más unidades disponibles', 'warning');
        return prev;
      }
      return prev.map((i) => (i.productId === productId ? { ...i, qty: nextQty } : i));
    });
  };

  const handleCheckout = (payload: CheckoutPayload): boolean => {
    if (cart.length === 0) {
      pushToast('Agrega al menos una prenda a la bolsa', 'warning');
      return false;
    }
    if (
      payload.saleMode === 'credit' &&
      (payload.customerName === 'Cliente General' || !payload.customerPhone)
    ) {
      pushToast('Nombre y WhatsApp son obligatorios para crédito', 'error');
      return false;
    }

    for (const item of cart) {
      const p = store.products.find((x) => x.id === item.productId);
      if (!p || p.stock < item.qty) {
        pushToast(`Stock insuficiente para ${item.name}`, 'error');
        return false;
      }
    }

    const rate = store.exchangeRate;
    const now = Date.now();
    const formattedDate = formatNowDateTime();
    const receiptNumber = `OA-${store.counters.saleSeq}`;
    const saleId = createId('sale');
    const creditId = payload.saleMode === 'credit' && payload.financedBalanceUsd > 0.01 ? createId('cred') : undefined;

    const newSale: Sale = {
      id: saleId,
      receiptNumber,
      date: formattedDate,
      createdAt: now,
      customerName: payload.customerName,
      customerId: payload.customerId,
      customerPhone: payload.customerPhone,
      paymentMethod: payload.paymentMethod,
      saleMode: payload.saleMode,
      currency: payload.currency,
      rateAtSale: rate,
      amountPaidNow: payload.initialPaidUsd,
      amountPaidBs: round2(payload.initialPaidUsd * rate),
      pendingBalance: payload.financedBalanceUsd,
      items: cart.map((i) => ({ ...i })),
      subtotal: payload.subtotal,
      discount: payload.discount,
      total: payload.total,
      creditId,
      updatedAt: now,
    };

    const newCredit: Credit | null = creditId
      ? {
          id: creditId,
          saleId,
          receiptNumber,
          customerName: payload.customerName,
          customerId: payload.customerId,
          customerPhone: payload.customerPhone,
          date: formatShortDate(),
          items: cart.map((i) => ({ ...i })),
          totalAmount: payload.total,
          initialPaid: payload.initialPaidUsd,
          amountPaid: payload.initialPaidUsd,
          balance: payload.financedBalanceUsd,
          installmentsCount: payload.installmentsCount,
          frequencyDays: payload.frequencyDays,
          status: 'active',
          schedule: buildInstallmentSchedule(
            payload.financedBalanceUsd,
            payload.installmentsCount,
            payload.frequencyDays,
          ),
          payments:
            payload.initialPaidUsd > 0
              ? [
                  {
                    id: createId('pay'),
                    date: formattedDate,
                    amount: payload.initialPaidUsd,
                    amountBs: round2(payload.initialPaidUsd * rate),
                    rateAtPayment: rate,
                    currency: payload.currency,
                    method: payload.paymentMethod,
                    note: 'Inicial abonada',
                  },
                ]
              : [],
          updatedAt: now,
        }
      : null;

    commitStore((s) => ({
      ...s,
      counters: {
        ...s.counters,
        saleSeq: s.counters.saleSeq + 1,
      },
      products: s.products.map((p) => {
        const line = cart.find((i) => i.productId === p.id);
        return line ? { ...p, stock: Math.max(0, p.stock - line.qty), updatedAt: now } : p;
      }),
      sales: [newSale, ...s.sales],
      credits: newCredit ? [newCredit, ...s.credits] : s.credits,
      activityLogs: appendLog(
        s.activityLogs,
        'POS',
        payload.saleMode === 'credit' ? 'Venta a crédito' : 'Venta de contado',
        `${receiptNumber} · ${payload.customerName} · Total ${formatMoney(payload.total)} · Cobrado ${formatMoney(payload.initialPaidUsd)} (${payload.paymentMethod})`,
      ),
    }));

    setCart([]);
    generateSalePDF(newSale, rate);
    pushToast(`Operación ${receiptNumber} registrada`);
    return true;
  };

  // Void sale handler (restores stock & cancels linked credit)
  const handleConfirmVoidSale = (reason?: string) => {
    const sale = pendingVoidSale;
    setPendingVoidSale(null);
    if (!sale || sale.voided) return;

    const now = Date.now();
    const voidedAt = formatNowDateTime();
    const reasonText = reason || 'Anulación manual';
    commitStore((s) => {
      const linkedCreditIds = new Set(
        s.credits.filter((c) => c.saleId === sale.id).map((c) => c.id),
      );
      if (sale.creditId) linkedCreditIds.add(sale.creditId);
      return {
        ...s,
        products: s.products.map((p) => {
          const line = sale.items.find((i) => i.productId === p.id);
          return line ? { ...p, stock: p.stock + line.qty, updatedAt: now } : p;
        }),
        sales: s.sales.map((x) => {
          if (x.id === sale.id) {
            return { ...x, voided: true, voidedAt, voidReason: reasonText, updatedAt: now };
          }
          if (
            x.saleMode === 'abono' &&
            !x.voided &&
            x.creditId &&
            linkedCreditIds.has(x.creditId)
          ) {
            return {
              ...x,
              voided: true,
              voidedAt,
              voidReason: `Venta ${sale.receiptNumber} anulada`,
              updatedAt: now,
            };
          }
          return x;
        }),
        credits: s.credits.map((c) =>
          c.saleId === sale.id ? { ...c, status: 'voided', balance: 0, updatedAt: now } : c,
        ),
        activityLogs: appendLog(
          s.activityLogs,
          'POS',
          'Anulación de venta',
          `${sale.receiptNumber} · ${sale.customerName} · ${reason || 'Sin motivo'} · Stock reintegrado`,
        ),
      };
    });
    pushToast(`Venta ${sale.receiptNumber} anulada y stock reintegrado`, 'warning');
  };

  // Credit payment handler
  const handleRegisterPayment = (
    creditId: string,
    amountUsd: number,
    currency: CurrencyMode,
    method: string,
    note: string,
  ) => {
    const target = store.credits.find((c) => c.id === creditId);
    if (!target) return;

    const now = Date.now();
    const date = formatNowDateTime();
    const rate = store.exchangeRate;
    const nextBalance = Math.max(0, round2(target.balance - amountUsd));
    const settled = nextBalance <= 0.01;
    const paymentIndex = (target.payments?.length || 0) + 1;

    const paymentRec = {
      id: createId('pay'),
      date,
      amount: amountUsd,
      amountBs: round2(amountUsd * rate),
      rateAtPayment: rate,
      currency,
      method,
      note: note || `Abono #${paymentIndex}`,
    };

    let rem = amountUsd;
    const updatedSchedule = (target.schedule || []).map((inst) => {
      if (inst.paid || rem <= 0.001) return inst;
      const due = Math.max(0, inst.amount - (inst.paidAmount || 0));
      const applied = Math.min(due, rem);
      const newPaid = round2((inst.paidAmount || 0) + applied);
      rem = round2(rem - applied);
      return {
        ...inst,
        paidAmount: newPaid,
        paid: inst.amount - newPaid <= 0.01,
      };
    });

    const updatedCredit: Credit = {
      ...target,
      amountPaid: round2(target.amountPaid + amountUsd),
      balance: settled ? 0 : nextBalance,
      status: settled ? 'paid' : 'active',
      schedule: updatedSchedule,
      payments: [...(target.payments || []), paymentRec],
      updatedAt: now,
    };

    const abonoSale: Sale = {
      id: createId('abono'),
      receiptNumber: `${target.receiptNumber}-AB${paymentIndex}`,
      date,
      createdAt: now,
      customerName: target.customerName,
      customerId: target.customerId,
      customerPhone: target.customerPhone,
      paymentMethod: method,
      saleMode: 'abono',
      currency,
      rateAtSale: rate,
      amountPaidNow: amountUsd,
      amountPaidBs: round2(amountUsd * rate),
      pendingBalance: updatedCredit.balance,
      items: [],
      subtotal: amountUsd,
      discount: 0,
      total: amountUsd,
      creditId: target.id,
      updatedAt: now,
    };

    commitStore((s) => ({
      ...s,
      credits: s.credits.map((c) => (c.id === creditId ? updatedCredit : c)),
      sales: [abonoSale, ...s.sales],
      activityLogs: appendLog(
        s.activityLogs,
        'Créditos',
        'Abono registrado',
        `${target.receiptNumber} · ${target.customerName} · ${formatMoney(amountUsd)} (${method}) · Saldo ${formatMoney(updatedCredit.balance)}`,
      ),
    }));

    generatePaymentReceiptPDF(updatedCredit, paymentRec, rate);
    pushToast(`Abono de ${formatMoney(amountUsd)} registrado`);
  };

  // Inventory handlers
  const handleSaveProduct = (draft: ProductDraft): string | null => {
    const duplicateSku = store.products.some(
      (p) => p.sku.toUpperCase() === draft.sku.toUpperCase() && p.id !== draft.id,
    );
    if (duplicateSku) {
      return `El código SKU "${draft.sku}" ya existe en el inventario.`;
    }
    const now = Date.now();
    if (draft.id) {
      commitStore((s) => ({
        ...s,
        products: s.products.map((p) =>
          p.id === draft.id ? { ...draft, id: p.id, updatedAt: now } : p,
        ),
        activityLogs: appendLog(
          s.activityLogs,
          'Inventario',
          'Editar prenda',
          `${draft.sku} · ${draft.name} (${draft.size}/${draft.color}) · ${formatMoney(draft.price)} · Stock ${draft.stock}`,
        ),
      }));
      pushToast('Prenda actualizada');
    } else {
      const newProd: Product = { ...draft, id: createId('prod'), updatedAt: now };
      commitStore((s) => ({
        ...s,
        counters: { ...s.counters, productSeq: s.counters.productSeq + 1 },
        products: [newProd, ...s.products],
        activityLogs: appendLog(
          s.activityLogs,
          'Inventario',
          'Registrar prenda',
          `${draft.sku} · ${draft.name} (${draft.size}/${draft.color}) · ${formatMoney(draft.price)} · Stock ${draft.stock}`,
        ),
      }));
      pushToast('Prenda registrada');
    }
    return null;
  };

  const handleAdjustStock = (productId: string, delta: number) => {
    const prod = store.products.find((p) => p.id === productId);
    if (!prod) return;
    const nextStock = Math.max(0, prod.stock + delta);
    if (nextStock === prod.stock) return;
    commitStore((s) => ({
      ...s,
      products: s.products.map((p) =>
        p.id === productId ? { ...p, stock: nextStock, updatedAt: Date.now() } : p,
      ),
      activityLogs: appendLog(
        s.activityLogs,
        'Inventario',
        delta > 0 ? 'Reposición rápida' : 'Ajuste salida rápida',
        `${prod.sku} · ${prod.name}: ${prod.stock} → ${nextStock}`,
      ),
    }));
    pushToast(`${prod.name}: stock ${nextStock}`);
  };

  const handleConfirmDeleteProduct = () => {
    const prod = pendingDeleteProduct;
    setPendingDeleteProduct(null);
    if (!prod) return;
    setCart((prev) => prev.filter((i) => i.productId !== prod.id));
    commitStore((s) => ({
      ...s,
      products: s.products.filter((p) => p.id !== prod.id),
      activityLogs: appendLog(
        s.activityLogs,
        'Inventario',
        'Eliminar prenda',
        `${prod.sku} · ${prod.name} (${prod.size}/${prod.color})`,
      ),
    }));
    pushToast('Prenda eliminada', 'warning');
  };

  // Audit handler
  const handleCommitAudit = (
    note: string,
    adjustments: AuditAdjustment[],
    netUnits: number,
    netMoney: number,
  ) => {
    const now = Date.now();
    const code = `AUD-${store.counters.auditSeq}`;
    const newAudit = {
      id: createId('aud'),
      code,
      date: formatNowDateTime(),
      note,
      responsible: currentUser?.username,
      adjustments,
      netUnits,
      netMoney,
      updatedAt: now,
    };

    commitStore((s) => ({
      ...s,
      counters: { ...s.counters, auditSeq: s.counters.auditSeq + 1 },
      products: s.products.map((p) => {
        const adj = adjustments.find((a) => a.productId === p.id || a.sku === p.sku);
        return adj ? { ...p, stock: adj.physicalStock, updatedAt: now } : p;
      }),
      audits: [newAudit, ...s.audits],
      activityLogs: appendLog(
        s.activityLogs,
        'Auditoría',
        'Ajuste físico aplicado',
        `${code} · ${adjustments.length} prenda(s) · Dif. ${netUnits} unds. (${formatMoney(netMoney)}) · ${note}`,
      ),
    }));
    pushToast(`Auditoría ${code} aplicada`);
  };

  // User management
  const handleCreateUser = async (
    fullName: string,
    username: string,
    pin: string,
  ): Promise<string | null> => {
    const clean = username.replace(/\s+/g, '').toLowerCase();
    if (clean.length < 3 || pin.length < 4) {
      return 'Usuario mín. 3 caracteres y PIN mín. 4 caracteres.';
    }
    if (store.users.some((u) => u.username.toLowerCase() === clean)) {
      return `El usuario "${clean}" ya existe.`;
    }
    const salt = generateSalt();
    const passwordHash = await hashSecret(pin, salt);
    const newUser: OperatorUser = {
      id: createId('usr'),
      username: clean,
      name: fullName,
      passwordHash,
      passwordSalt: salt,
      isAdmin: false,
      createdAt: formatNowDateTime(),
      updatedAt: Date.now(),
    };
    commitStore((s) => ({
      ...s,
      users: [...s.users, newUser],
      activityLogs: appendLog(s.activityLogs, 'Seguridad', 'Crear usuario', `@${clean} (${fullName})`),
    }));
    pushToast(`Usuario @${clean} creado`);
    return null;
  };

  const handleChangePin = async (userId: string, newPin: string): Promise<string | null> => {
    if (newPin.length < 4) return 'El PIN debe tener al menos 4 caracteres.';
    const target = store.users.find((u) => u.id === userId);
    if (!target) return 'Usuario no encontrado.';
    const salt = generateSalt();
    const passwordHash = await hashSecret(newPin, salt);
    commitStore((s) => ({
      ...s,
      users: s.users.map((u) =>
        u.id === userId
          ? { ...u, passwordHash, passwordSalt: salt, needsPinChange: false, updatedAt: Date.now() }
          : u,
      ),
      activityLogs: appendLog(s.activityLogs, 'Seguridad', 'Actualizar PIN', `PIN actualizado para @${target.username}`),
    }));
    pushToast(`PIN actualizado para @${target.username}`);
    return null;
  };

  const handleConfirmDeleteUser = () => {
    const target = pendingDeleteUser;
    setPendingDeleteUser(null);
    if (!target || target.isAdmin || target.id === currentUser?.id) return;
    commitStore((s) => ({
      ...s,
      users: s.users.filter((u) => u.id !== target.id),
      activityLogs: appendLog(s.activityLogs, 'Seguridad', 'Eliminar usuario', `@${target.username} (${target.name})`),
    }));
    pushToast(`Usuario @${target.username} eliminado`, 'warning');
  };

  // Sync / Backup handlers
  const handleExportJson = () => {
    const payload: StoreState = {
      ...store,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `OrinocoAccesorios_Respaldo_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    commitStore(
      (s) => ({
        ...s,
        activityLogs: appendLog(s.activityLogs, 'Sistema', 'Exportar respaldo JSON', 'Descarga de respaldo local'),
      }),
      false,
    );
    pushToast('Respaldo JSON descargado');
  };

  const handleApplyImport = (incoming: StoreState, mode: 'replace' | 'merge', filename: string) => {
    commitStore((s) => {
      const next = mode === 'merge' ? mergeStoreStates(s, incoming) : {
        ...incoming,
        counters: computeSafeCounters(incoming.products, incoming.sales, incoming.audits, incoming.counters),
        users: incoming.users.length > 0 ? incoming.users : s.users,
      };
      return {
        ...next,
        activityLogs: appendLog(
          next.activityLogs,
          'Sistema',
          'Importar respaldo JSON',
          `${mode === 'merge' ? 'Combinado' : 'Reemplazado'} desde ${filename}`,
        ),
      };
    }, false);
    setCart([]);
    pushToast(mode === 'merge' ? 'Respaldo combinado sin duplicados' : 'Respaldo aplicado');
  };

  const handlePullSheets = async (cfg: SyncConfig) => {
    if (!cfg.sheetsUrl) {
      pushToast('Configura primero la URL de Google Sheets', 'warning');
      return;
    }
    try {
      const resp = await fetch(cfg.sheetsUrl, {
        method: 'POST',
        body: JSON.stringify({ action: 'pull', token: cfg.sheetsToken }),
      });
      const json = (await resp.json()) as { ok?: boolean; data?: unknown; error?: string };
      if (!json?.ok || !json.data) {
        pushToast(json?.error || 'Sin datos disponibles en Google Sheets', 'warning');
        return;
      }
      const parsed = await parseAndValidateStorePayload(json.data);
      if (!parsed.state) {
        pushToast(parsed.error || 'Datos remotos inválidos', 'error');
        return;
      }
      const incoming = parsed.state;
      commitStore(
        (s) => {
          const merged = mergeStoreStates(s, incoming);
          return {
            ...merged,
            users: merged.users.length > 0 ? merged.users : s.users,
            activityLogs: appendLog(
              merged.activityLogs,
              'Sistema',
              'Sincronización Google Sheets',
              'Datos combinados desde la hoja remota',
            ),
          };
        },
        false,
      );
      const updatedCfg = { ...cfg, lastSheetsSyncAt: formatNowDateTime() };
      setSyncConfig(updatedCfg);
      saveSyncConfig(updatedCfg);
      pushToast('Datos combinados desde Google Sheets');
    } catch {
      pushToast('Error al conectar con Google Sheets', 'error');
    }
  };

  const navigate = (tab: TabId, nextCreditsFilter?: 'all' | 'alerts' | 'active' | 'paid') => {
    if (nextCreditsFilter) setCreditsFilter(nextCreditsFilter);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  if (!ready) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <BrandLogo />
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginScreen
        users={store.users}
        onAuthenticated={handleAuthenticated}
        onSetupAdmin={handleSetupAdmin}
        onImportBackupFile={handleImportFromLogin}
      />
    );
  }

  const mobileBottomActive: MobileTab = ['dashboard', 'pos', 'credits', 'inventory', 'more'].includes(
    activeTab,
  )
    ? activeTab
    : 'more';

  const userInitials = currentUser.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'OA';

  const shortUserName = currentUser.name.trim().split(/\s+/)[0] || currentUser.username;

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Toasts */}
      <div className="fixed top-4 right-4 left-4 sm:left-auto z-[70] flex flex-col sm:items-end gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2.5 rounded-2xl text-xs font-semibold shadow-lg pointer-events-auto ${
              t.type === 'error'
                ? 'bg-rose-700 text-white'
                : t.type === 'warning'
                  ? 'bg-orinoco-sun text-[#18131a]'
                  : 'bg-[#18131a] dark:bg-[#f7f3f8] text-white dark:text-[#18131a]'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>

      {/* Offline indicator */}
      {!isOnline && (
        <div className="fixed bottom-24 lg:bottom-4 left-4 z-50 bg-orinoco-sun text-[#18131a] px-3.5 py-2 rounded-full text-xs font-semibold shadow-md flex items-center gap-2">
          <WifiOff className="w-4 h-4" />
          Sin conexión — guardado local activo
        </div>
      )}

      {/* Top Navigation Bar (estilo pill flotante superior) */}
      <header className="sticky top-0 z-30 w-full bg-canvas/90 backdrop-blur-md pt-safe">
        <div className="max-w-[1480px] mx-auto px-2.5 sm:px-5 lg:px-6 h-16 lg:h-[72px] flex items-center justify-between gap-1.5 sm:gap-3">
          {/* Brand */}
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex items-center shrink-0 focus:outline-none"
          >
            <span className="lg:hidden">
              <BrandLogo compact />
            </span>
            <span className="hidden lg:inline-flex items-center">
              <BrandLogo />
            </span>
          </button>

          {/* Navegación central en cápsula (desktop) */}
          <nav
            aria-label="Navegación principal"
            className="hidden lg:flex items-center gap-0.5 p-1 bg-surface border border-orinoco-line rounded-full shadow-[0_2px_10px_-2px_rgba(24,19,26,0.04)] overflow-x-auto no-scrollbar max-w-full"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`min-h-[38px] px-3.5 xl:px-4 rounded-full text-[13px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all duration-150 ${
                    active
                      ? 'orinoco-active-pill font-semibold'
                      : 'text-ink-secondary hover:text-orinoco hover:bg-orinoco-soft'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'credits' && alerts.totalAlerts > 0 && (
                    <span
                      className={`font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none ${
                        active
                          ? 'bg-orinoco-sun text-[#18131a]'
                          : 'bg-orinoco text-white'
                      }`}
                    >
                      {alerts.totalAlerts}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Controles derechos */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRateModalOpen(true)}
              className="h-[34px] sm:min-h-[38px] px-2 sm:px-3 rounded-full bg-surface hover:bg-surface-muted border border-orinoco-line text-[11px] sm:text-xs flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shadow-[0_1px_2px_rgba(24,19,26,0.03)] transition-colors"
              title="Configurar tasa de cambio"
            >
              <span className="text-orinoco font-bold">Bs<span className="hidden sm:inline">/$</span></span>
              <span className="font-mono tabular-nums font-semibold text-ink">
                {store.exchangeRate.toFixed(2)}
              </span>
              {fetchingBcv && <RefreshCw className="w-3 h-3 animate-spin text-orinoco" />}
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Activar modo claro' : 'Activar modo oscuro'}
              title={darkMode ? 'Modo claro' : 'Modo oscuro'}
              className="lg:hidden h-[34px] w-[34px] sm:h-[38px] sm:w-[38px] rounded-full bg-surface border border-orinoco-line flex items-center justify-center text-ink-secondary hover:text-orinoco transition-colors shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4 text-orinoco-sun" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              aria-label="Datos y respaldos"
              title="Datos y respaldos"
              className="h-[34px] w-[34px] sm:h-[38px] sm:w-[38px] rounded-full bg-surface hover:bg-surface-muted border border-orinoco-line flex items-center justify-center text-ink-secondary hover:text-orinoco transition-colors shrink-0"
            >
              <Cloud className="w-4 h-4" />
            </button>

            {/* Perfil compacto desktop */}
            <div className="hidden xl:flex items-center gap-2 pl-1.5 pr-1 py-1 rounded-full bg-surface border border-orinoco-line shadow-[0_1px_2px_rgba(24,19,26,0.03)]">
              <span className="w-7 h-7 rounded-full bg-orinoco-soft text-orinoco text-[11px] font-bold flex items-center justify-center shrink-0">
                {userInitials}
              </span>
              <div className="leading-tight pr-1 max-w-[110px]">
                <p className="text-xs font-semibold text-ink truncate">{shortUserName}</p>
                <p className="text-[10px] font-mono text-ink-muted truncate">@{currentUser.username}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="h-7 px-2.5 rounded-full bg-rose-50 dark:bg-rose-950/65 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-200 hover:bg-rose-600 hover:border-rose-600 hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Salir</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              className="xl:hidden h-[34px] w-[34px] sm:h-[38px] sm:w-[38px] rounded-full bg-rose-50 dark:bg-rose-950/65 border border-rose-200 dark:border-rose-800/70 flex items-center justify-center text-rose-700 dark:text-rose-200 hover:bg-rose-600 hover:border-rose-600 hover:text-white transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Cuerpo con riel lateral de iconos flotante (desktop) + contenido principal */}
      <div className="flex-1 w-full max-w-[1480px] mx-auto px-3.5 sm:px-5 lg:px-6 flex gap-5 lg:gap-6 items-start">
        {/* Riel lateral izquierdo estilo V14 (desktop) */}
        <aside className="hidden lg:flex flex-col items-center gap-3 sticky top-[88px] shrink-0 pb-6">
          {/* Switch claro / oscuro */}
          <div className="p-1.5 bg-surface border border-orinoco-line rounded-full shadow-[0_2px_10px_-2px_rgba(24,19,26,0.04)] flex flex-col gap-1">
            <button
              type="button"
              onClick={() => setDarkMode(false)}
              title="Modo claro"
              aria-label="Modo claro"
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                !darkMode
                  ? 'bg-orinoco-soft text-orinoco'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Sun className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setDarkMode(true)}
              title="Modo oscuro"
              aria-label="Modo oscuro"
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                darkMode
                  ? 'bg-orinoco-soft text-orinoco-sun'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Moon className="w-4 h-4" />
            </button>
          </div>

          {/* Iconos de módulos */}
          <div className="p-1.5 bg-surface border border-orinoco-line rounded-full shadow-[0_2px_10px_-2px_rgba(24,19,26,0.04)] flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-all duration-150 ${
                    active
                      ? 'orinoco-active-pill'
                      : 'text-ink-secondary hover:text-orinoco hover:bg-orinoco-soft'
                  }`}
                >
                  <Icon className="w-[17px] h-[17px]" />
                  {item.id === 'credits' && alerts.totalAlerts > 0 && !active && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-orinoco" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Utilidades inferiores */}
          <div className="p-1.5 bg-surface border border-orinoco-line rounded-full shadow-[0_2px_10px_-2px_rgba(24,19,26,0.04)] flex flex-col gap-1">
            {!isInstalled && (isInstallable || isIOS) && (
              <button
                type="button"
                onClick={() => (isInstallable ? void install() : setInstallModalOpen(true))}
                title="Instalar app"
                aria-label="Instalar app"
                className="w-9 h-9 rounded-full flex items-center justify-center text-orinoco hover:bg-orinoco-soft transition-colors"
              >
                <Download className="w-[17px] h-[17px]" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              title="Datos y respaldos"
              aria-label="Datos y respaldos"
              className="w-9 h-9 rounded-full flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors"
            >
              <Cloud className="w-[17px] h-[17px]" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="w-9 h-9 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-200/90 dark:border-rose-800/70 flex items-center justify-center text-rose-700 dark:text-rose-200 hover:bg-rose-600 hover:border-rose-600 hover:text-white transition-colors"
            >
              <LogOut className="w-[17px] h-[17px]" />
            </button>
          </div>
        </aside>

        {/* Contenido principal */}
        <main className="flex-1 min-w-0 py-3 lg:py-4 pb-[calc(env(safe-area-inset-bottom,0px)+6.5rem)] lg:pb-10">
          {activeTab === 'dashboard' && (
            <DashboardView
              userName={shortUserName}
              products={store.products}
              sales={store.sales}
              credits={store.credits}
              exchangeRate={store.exchangeRate}
              onNavigate={navigate}
              onQuickAddProduct={() => {
                navigate('inventory');
                setOpenProductModalSignal((n) => n + 1);
              }}
              onQuickNewCredit={() => {
                setPosInitialMode('credit');
                navigate('pos');
              }}
              onQuickRestock={handleAdjustStock}
            />
          )}

          {activeTab === 'pos' && (
            <PosView
              products={store.products}
              customers={customers}
              cart={cart}
              exchangeRate={store.exchangeRate}
              initialSaleMode={posInitialMode}
              prefilledCustomer={prefilledCustomer}
              onClearPrefilledCustomer={() => setPrefilledCustomer(null)}
              onAddToCart={handleAddToCart}
              onUpdateCartQty={handleUpdateCartQty}
              onClearCart={() => setCart([])}
              onCheckout={handleCheckout}
            />
          )}

          {activeTab === 'credits' && (
            <CreditsView
              credits={store.credits}
              exchangeRate={store.exchangeRate}
              filter={creditsFilter}
              onFilterChange={setCreditsFilter}
              onNewCreditSale={() => {
                setPosInitialMode('credit');
                navigate('pos');
              }}
              onRegisterPayment={handleRegisterPayment}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersView
              customers={customers}
              exchangeRate={store.exchangeRate}
              onSellToCustomer={(c) => {
                setPrefilledCustomer({ name: c.name, id: c.id, phone: c.phone });
                setPosInitialMode('cash');
                navigate('pos');
              }}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryView
              products={store.products}
              exchangeRate={store.exchangeRate}
              nextProductSeq={store.counters.productSeq}
              openModalSignal={openProductModalSignal}
              onSaveProduct={handleSaveProduct}
              onAdjustStock={handleAdjustStock}
              onRequestDelete={(p) => setPendingDeleteProduct(p)}
            />
          )}

          {activeTab === 'audit' && (
            <AuditView
              products={store.products}
              audits={store.audits}
              exchangeRate={store.exchangeRate}
              onCommitAudit={handleCommitAudit}
            />
          )}

          {activeTab === 'sales' && (
            <SalesView
              sales={store.sales}
              exchangeRate={store.exchangeRate}
              onRequestVoidSale={(s) => setPendingVoidSale(s)}
            />
          )}

          {activeTab === 'security' && (
            <SecurityView
              users={store.users}
              currentUser={currentUser}
              logs={store.activityLogs}
              onCreateUser={handleCreateUser}
              onChangePin={handleChangePin}
              onRequestDeleteUser={(u) => setPendingDeleteUser(u)}
            />
          )}

          {activeTab === 'more' && (
            <div className="space-y-4 bento-enter">
              <div>
                <h2 className="font-editorial text-[26px] font-semibold tracking-tight text-ink">Más módulos</h2>
                <p className="text-sm text-ink-secondary mt-0.5">
                  Operador actual: {currentUser.name} · @{currentUser.username}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: 'customers' as TabId, label: 'Clientes', desc: 'Directorio y saldos', icon: Users },
                  { id: 'sales' as TabId, label: 'Ventas', desc: 'Recibos PDF y anulaciones', icon: Receipt },
                  { id: 'audit' as TabId, label: 'Auditoría', desc: 'Conteo físico y actas', icon: ClipboardCheck },
                  { id: 'security' as TabId, label: 'Seguridad', desc: 'Operadores y bitácora', icon: ShieldCheck },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => navigate(m.id)}
                      className="text-left bento-card p-4 space-y-2.5 min-h-[112px] hover:border-orinoco/40 transition-colors"
                    >
                      <span className="w-9 h-9 rounded-full bg-orinoco-soft text-orinoco flex items-center justify-center">
                        <Icon className="w-4 h-4" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-ink">{m.label}</p>
                        <p className="text-xs text-ink-muted mt-0.5">{m.desc}</p>
                      </div>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setSyncModalOpen(true)}
                  className="text-left bento-card p-4 space-y-2.5 min-h-[112px] hover:border-orinoco/40 transition-colors"
                >
                  <span className="w-9 h-9 rounded-full bg-orinoco-soft text-orinoco flex items-center justify-center">
                    <Cloud className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-ink">Datos / Sync</p>
                    <p className="text-xs text-ink-muted mt-0.5">Supabase, JSON y Sheets</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setInstallModalOpen(true)}
                  className="text-left bento-card p-4 space-y-2.5 min-h-[112px] hover:border-orinoco/40 transition-colors"
                >
                  <span className="w-9 h-9 rounded-full bg-orinoco-soft text-orinoco flex items-center justify-center">
                    <Download className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-ink">Instalar app</p>
                    <p className="text-xs text-ink-muted mt-0.5">Android, iPhone o PC</p>
                  </div>
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Navegación inferior móvil flotante */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 px-3 pb-[calc(env(safe-area-inset-bottom,0px)+10px)] pt-1 pointer-events-none">
        <div className="pointer-events-auto mx-auto max-w-md bg-surface/95 backdrop-blur-md border border-orinoco-line rounded-full shadow-lg grid grid-cols-5 p-1.5 gap-0.5">
          {(
            [
              { id: 'dashboard', label: 'Resumen', icon: LayoutDashboard },
              { id: 'pos', label: 'POS', icon: ShoppingBag },
              { id: 'credits', label: 'Créditos', icon: Wallet },
              { id: 'inventory', label: 'Prendas', icon: Shirt },
              { id: 'more', label: 'Más', icon: Grid },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mobileBottomActive === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                }}
                className={`relative min-h-[48px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-all ${
                  active
                    ? 'orinoco-active-pill font-semibold'
                    : 'text-ink-muted hover:text-orinoco'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="leading-none">{tab.label}</span>
                {tab.id === 'credits' && alerts.totalAlerts > 0 && (
                  <span className="absolute top-1 right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-orinoco-sun text-[#18131a] font-mono text-[9px] font-bold flex items-center justify-center tabular-nums">
                    {alerts.totalAlerts}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modales */}
      <RateModal
        open={rateModalOpen}
        exchangeRate={store.exchangeRate}
        rateSource={store.rateSource}
        autoBcvRate={store.autoBcvRate}
        bcvLastDate={store.bcvLastDate}
        fetchingBcv={fetchingBcv}
        onClose={() => setRateModalOpen(false)}
        onFetchBcv={() => void handleFetchBcv(true)}
        onToggleAutoBcv={(enabled) => {
          commitStore((s) => ({ ...s, autoBcvRate: enabled }), false);
          if (enabled) void handleFetchBcv(true);
        }}
        onSaveManual={(rate) => {
          const prev = store.exchangeRate;
          commitStore((s) => ({
            ...s,
            exchangeRate: rate,
            rateSource: 'manual',
            autoBcvRate: false,
            activityLogs: appendLog(
              s.activityLogs,
              'Sistema',
              'Cambio de tasa (manual)',
              `Bs. ${prev.toFixed(2)} → Bs. ${rate.toFixed(2)} / $`,
            ),
          }));
          pushToast(`Tasa manual: Bs. ${rate.toFixed(2)} / $`);
        }}
      />

      <SyncModal
        open={syncModalOpen}
        syncConfig={syncConfig}
        supabaseConfigured={supabaseConfigured}
        supabaseUserEmail={supabaseUserEmail}
        supabaseSyncing={supabaseSyncing}
        onClose={() => setSyncModalOpen(false)}
        onExportJson={handleExportJson}
        onApplyImport={handleApplyImport}
        onSaveSyncConfig={(cfg) => {
          setSyncConfig(cfg);
          saveSyncConfig(cfg);
          pushToast('Configuración de Google Sheets guardada');
        }}
        onPushSheets={async (cfg) => {
          setSyncConfig(cfg);
          saveSyncConfig(cfg);
          await pushToSheetsInternal(store, cfg, false);
        }}
        onPullSheets={handlePullSheets}
        onSupabaseSignIn={async (email, password) => {
          const client = getSupabaseClient();
          if (!client) return 'Supabase no está configurado.';
          const { data, error } = await client.auth.signInWithPassword({ email, password });
          if (error) return error.message;
          setSupabaseUserEmail(data.user?.email || email);
          pushToast('Sesión de Supabase iniciada');
          return null;
        }}
        onSupabaseSignOut={async () => {
          const client = getSupabaseClient();
          if (!client) return;
          await client.auth.signOut();
          setSupabaseUserEmail(null);
          pushToast('Sesión de Supabase cerrada', 'warning');
        }}
        onPushSupabase={async () => {
          await pushToSupabaseInternal(storeRef.current, false);
        }}
        onPullSupabase={async () => {
          await handlePullSupabase(false);
        }}
        onToggleSupabaseAutoSync={(enabled) => {
          const nextCfg = { ...syncConfigRef.current, supabaseAutoSync: enabled };
          setSyncConfig(nextCfg);
          saveSyncConfig(nextCfg);
          pushToast(
            enabled ? 'Auto-sincronización Supabase activa' : 'Auto-sincronización en pausa',
          );
        }}
      />

      <InstallGuideModal
        open={installModalOpen}
        isInstallable={isInstallable}
        onClose={() => setInstallModalOpen(false)}
        onInstall={() => void install()}
      />

      <ConfirmModal
        open={Boolean(pendingDeleteProduct)}
        title="Eliminar prenda"
        description={
          pendingDeleteProduct
            ? `¿Seguro que deseas eliminar "${pendingDeleteProduct.name}" (${pendingDeleteProduct.sku}) del inventario? Esta acción no se puede deshacer.`
            : ''
        }
        confirmLabel="Eliminar prenda"
        destructive
        onConfirm={handleConfirmDeleteProduct}
        onCancel={() => setPendingDeleteProduct(null)}
      />

      <ConfirmModal
        open={Boolean(pendingDeleteUser)}
        title="Eliminar operador"
        description={
          pendingDeleteUser
            ? `¿Deseas eliminar la cuenta de ${pendingDeleteUser.name} (@${pendingDeleteUser.username})? Su historial en la bitácora se conservará.`
            : ''
        }
        confirmLabel="Eliminar usuario"
        destructive
        onConfirm={handleConfirmDeleteUser}
        onCancel={() => setPendingDeleteUser(null)}
      />

      <ConfirmModal
        open={Boolean(pendingVoidSale)}
        title="Anular venta"
        description={
          pendingVoidSale
            ? `Al anular ${pendingVoidSale.receiptNumber} (${formatMoney(pendingVoidSale.total)}), el stock de las prendas regresará al inventario y cualquier crédito asociado se cancelará.`
            : ''
        }
        confirmLabel="Anular y reintegrar stock"
        destructive
        requireReason
        reasonPlaceholder="Motivo de anulación (Ej. devolución o error de carga)"
        onConfirm={handleConfirmVoidSale}
        onCancel={() => setPendingVoidSale(null)}
      />
    </div>
  );
}
