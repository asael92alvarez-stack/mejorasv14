import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  Download,
  LogOut,
  RefreshCw,
  UploadCloud,
  X,
} from 'lucide-react';
import { StoreState, SyncConfig } from '../types';
import {
  APPS_SCRIPT_TEMPLATE,
  isValidAppsScriptUrl,
  parseAndValidateStorePayload,
} from '../utils/storage';

interface SyncModalProps {
  open: boolean;
  syncConfig: SyncConfig;
  supabaseConfigured: boolean;
  supabaseUserEmail: string | null;
  supabaseSyncing: boolean;
  onClose: () => void;
  onExportJson: () => void;
  onApplyImport: (incoming: StoreState, mode: 'replace' | 'merge', filename: string) => void;
  onSaveSyncConfig: (cfg: SyncConfig) => void;
  onPushSheets: (cfg: SyncConfig) => Promise<void>;
  onPullSheets: (cfg: SyncConfig) => Promise<void>;
  onSupabaseSignIn: (email: string, password: string) => Promise<string | null>;
  onSupabaseSignOut: () => Promise<void>;
  onPushSupabase: () => Promise<void>;
  onPullSupabase: () => Promise<void>;
  onToggleSupabaseAutoSync: (enabled: boolean) => void;
}

export const SyncModal: React.FC<SyncModalProps> = ({
  open,
  syncConfig,
  supabaseConfigured,
  supabaseUserEmail,
  supabaseSyncing,
  onClose,
  onExportJson,
  onApplyImport,
  onSaveSyncConfig,
  onPushSheets,
  onPullSheets,
  onSupabaseSignIn,
  onSupabaseSignOut,
  onPushSupabase,
  onPullSupabase,
  onToggleSupabaseAutoSync,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<'supabase' | 'json' | 'sheets'>(
    supabaseConfigured ? 'supabase' : 'json',
  );
  const [dragOver, setDragOver] = useState(false);

  const [pendingState, setPendingState] = useState<StoreState | null>(null);
  const [pendingFile, setPendingFile] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importError, setImportError] = useState('');

  const [sheetsUrl, setSheetsUrl] = useState(syncConfig.sheetsUrl);
  const [sheetsToken, setSheetsToken] = useState(syncConfig.sheetsToken);
  const [sheetsAuto, setSheetsAuto] = useState(syncConfig.sheetsAutoSync);
  const [sheetsError, setSheetsError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const [sbEmail, setSbEmail] = useState('');
  const [sbPassword, setSbPassword] = useState('');
  const [sbError, setSbError] = useState('');

  useEffect(() => {
    if (open) {
      setSheetsUrl(syncConfig.sheetsUrl);
      setSheetsToken(syncConfig.sheetsToken);
      setSheetsAuto(syncConfig.sheetsAutoSync);
      setSheetsError('');
      setImportError('');
      setSbError('');
    }
  }, [open, syncConfig.sheetsUrl, syncConfig.sheetsToken, syncConfig.sheetsAutoSync]);

  if (!open) return null;

  const inspectFile = async (file: File) => {
    setImportError('');
    try {
      const text = await file.text();
      const raw = JSON.parse(text);
      const res = await parseAndValidateStorePayload(raw);
      if (!res.state) {
        setImportError(res.error || 'Archivo JSON inválido.');
        return;
      }
      setPendingState(res.state);
      setPendingFile(file.name);
    } catch {
      setImportError('No se pudo leer el archivo JSON.');
    }
  };

  const handleConfirmImport = () => {
    if (!pendingState) return;
    onApplyImport(pendingState, importMode, pendingFile);
    setPendingState(null);
    setPendingFile('');
    onClose();
  };

  const buildCfg = (): SyncConfig | null => {
    setSheetsError('');
    const cleanUrl = sheetsUrl.trim();
    if (cleanUrl && !isValidAppsScriptUrl(cleanUrl)) {
      setSheetsError('Ingresa una URL válida de Google Apps Script (https://script.google.com/...).');
      return null;
    }
    return {
      ...syncConfig,
      sheetsUrl: cleanUrl,
      sheetsToken: sheetsToken.trim(),
      sheetsAutoSync: sheetsAuto,
    };
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0d0a10]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="sheet-enter bg-surface w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl border border-orinoco-line shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-orinoco-line flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-bold text-ink">Datos y sincronización</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Supabase (10 tablas), respaldos JSON y Google Sheets
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:text-ink"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-3 flex gap-1 bg-surface-muted/50 border-b border-orinoco-line shrink-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setTab('supabase')}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              tab === 'supabase'
                ? 'border-orinoco text-orinoco'
                : 'border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            Supabase
          </button>
          <button
            type="button"
            onClick={() => setTab('json')}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              tab === 'json'
                ? 'border-orinoco text-orinoco'
                : 'border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            Respaldos JSON
          </button>
          <button
            type="button"
            onClick={() => setTab('sheets')}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              tab === 'sheets'
                ? 'border-orinoco text-orinoco'
                : 'border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            Google Sheets
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 pb-safe">
          {tab === 'supabase' ? (
            <div className="space-y-4">
              {!supabaseConfigured ? (
                <div className="bg-surface-muted/70 border border-orinoco-line rounded-2xl p-4 space-y-2">
                  <h4 className="text-sm font-bold text-ink">Modo local activo</h4>
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    Esta vista aún no tiene variables de entorno de Supabase configuradas. Tus ventas, créditos e inventario se siguen guardando de forma segura en este dispositivo.
                  </p>
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    Para conectar tu proyecto en Vercel, agrega <span className="font-mono font-semibold text-ink">VITE_SUPABASE_URL</span> y <span className="font-mono font-semibold text-ink">VITE_SUPABASE_ANON_KEY</span> en Environment Variables y ejecuta la migración SQL incluida en <span className="font-mono">supabase/migrations/</span>.
                  </p>
                </div>
              ) : !supabaseUserEmail ? (
                <form
                  className="space-y-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSbError('');
                    if (!sbEmail.trim() || !sbPassword) {
                      setSbError('Ingresa tu correo y contraseña de Supabase Auth.');
                      return;
                    }
                    setBusy(true);
                    try {
                      const err = await onSupabaseSignIn(sbEmail.trim(), sbPassword);
                      if (err) setSbError(err);
                      else setSbPassword('');
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <div className="bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl p-3.5 text-xs text-emerald-900 dark:text-emerald-200">
                    Proyecto Supabase detectado. Inicia sesión con tu usuario de Supabase Auth para habilitar la sincronización protegida con RLS.
                  </div>

                  {sbError && (
                    <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-xs px-3 py-2 rounded-xl">
                      {sbError}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-ink-secondary mb-1">
                      Correo de Supabase
                    </label>
                    <input
                      type="email"
                      autoComplete="email"
                      value={sbEmail}
                      onChange={(e) => setSbEmail(e.target.value)}
                      placeholder="tu-correo@ejemplo.com"
                      className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl text-xs bg-surface text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink-secondary mb-1">
                      Contraseña
                    </label>
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={sbPassword}
                      onChange={(e) => setSbPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl text-xs bg-surface text-ink"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[42px] px-4 rounded-xl bg-orinoco hover:bg-orinoco-hover text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    {busy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    Conectar sesión Supabase
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                        Conectado a Supabase
                      </p>
                      <p className="text-[11px] font-mono text-emerald-800/80 dark:text-emerald-300/80 truncate">
                        {supabaseUserEmail}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onSupabaseSignOut()}
                      className="min-h-[34px] px-3 rounded-xl bg-surface border border-orinoco-line text-xs font-semibold text-ink-secondary hover:text-rose-600 inline-flex items-center gap-1 shrink-0"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Salir
                    </button>
                  </div>

                  <p className="text-xs text-ink-secondary leading-relaxed">
                    Sincronización bidireccional sobre tus 10 tablas (inventario, ventas, detalle, créditos, cuotas, abonos, auditorías, configuración y bitácora) con cambios en tiempo real.
                  </p>

                  <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(syncConfig.supabaseAutoSync)}
                      onChange={(e) => onToggleSupabaseAutoSync(e.target.checked)}
                      className="w-4 h-4 accent-orinoco"
                    />
                    Auto-sincronizar cambios al guardar
                  </label>

                  {syncConfig.lastSupabaseSyncAt && (
                    <p className="text-[11px] text-ink-muted font-mono">
                      Última sincronización: {syncConfig.lastSupabaseSyncAt}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy || supabaseSyncing}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onPushSupabase();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-orinoco hover:bg-orinoco-hover text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      {(busy || supabaseSyncing) && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                      Subir a Supabase
                    </button>
                    <button
                      type="button"
                      disabled={busy || supabaseSyncing}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onPullSupabase();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      {(busy || supabaseSyncing) && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                      Descargar y combinar
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : tab === 'json' ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-orinoco-line">
                <div>
                  <h4 className="text-sm font-bold text-ink">Exportar respaldo</h4>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Descarga un archivo .json con tus datos (contraseñas cifradas, nunca en texto plano).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onExportJson}
                  className="min-h-[42px] px-4 rounded-xl bg-orinoco hover:bg-orinoco-hover text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Descargar JSON
                </button>
              </div>

              <div className="space-y-3">
                <h4 className="text-sm font-bold text-ink">Importar respaldo</h4>
                {importError && (
                  <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-xs px-3 py-2 rounded-xl">
                    {importError}
                  </div>
                )}

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) inspectFile(file);
                  }}
                  onClick={() => fileRef.current?.click()}
                  className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-colors ${
                    dragOver
                      ? 'border-orinoco bg-orinoco-soft'
                      : 'border-orinoco-line hover:border-orinoco/60 bg-surface-muted/30'
                  }`}
                >
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) inspectFile(file);
                      e.target.value = '';
                    }}
                  />
                  <UploadCloud className="w-7 h-7 text-orinoco mx-auto mb-2" />
                  <p className="text-xs font-semibold text-ink">
                    Haz clic o arrastra un respaldo .json
                  </p>
                  <p className="text-[11px] text-ink-muted mt-1">
                    Compatible con orinocoPC, orinocoMOVIL y esta versión unificada.
                  </p>
                </div>

                {pendingState && (
                  <div className="bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-2xl p-4 space-y-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-ink">{pendingFile}</p>
                        <p className="text-xs text-ink-secondary font-mono tabular-nums mt-0.5">
                          {pendingState.products.length} prendas · {pendingState.sales.length} ventas ·{' '}
                          {pendingState.credits.length} créditos · Tasa Bs. {pendingState.exchangeRate.toFixed(2)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingState(null)}
                        className="text-xs text-ink-muted hover:text-rose-700 dark:hover:text-rose-400"
                      >
                        Descartar
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="flex items-start gap-2.5 p-3 bg-surface rounded-xl border border-amber-200 dark:border-amber-800/60 cursor-pointer">
                        <input
                          type="radio"
                          checked={importMode === 'merge'}
                          onChange={() => setImportMode('merge')}
                          className="mt-0.5 accent-orinoco"
                        />
                        <div className="text-xs">
                          <span className="font-semibold text-ink block">Combinar sin duplicar</span>
                          <span className="text-ink-muted">Conserva la versión más reciente por ID.</span>
                        </div>
                      </label>
                      <label className="flex items-start gap-2.5 p-3 bg-surface rounded-xl border border-amber-200 dark:border-amber-800/60 cursor-pointer">
                        <input
                          type="radio"
                          checked={importMode === 'replace'}
                          onChange={() => setImportMode('replace')}
                          className="mt-0.5 accent-orinoco"
                        />
                        <div className="text-xs">
                          <span className="font-semibold text-ink block">Reemplazar todo</span>
                          <span className="text-ink-muted">Sobrescribe los datos de este dispositivo.</span>
                        </div>
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={handleConfirmImport}
                      className="w-full min-h-[42px] rounded-xl bg-orinoco hover:bg-orinoco-hover text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Aplicar importación
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-ink-secondary leading-relaxed">
                Conecta tu propia hoja de Google usando el script actualizado: el PIN viaja en el cuerpo POST (nunca en la URL) y al descargar se <strong>combinan</strong> cambios para evitar perder ventas hechas sin conexión.
              </p>

              {sheetsError && (
                <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-xs px-3 py-2 rounded-xl">
                  {sheetsError}
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    URL de Web App (Apps Script)
                  </label>
                  <input
                    type="url"
                    value={sheetsUrl}
                    onChange={(e) => setSheetsUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    PIN / Clave (opcional)
                  </label>
                  <input
                    type="password"
                    value={sheetsToken}
                    onChange={(e) => setSheetsToken(e.target.value)}
                    placeholder="Igual al SECRET_PIN de tu script"
                    className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl text-xs"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sheetsAuto}
                    onChange={(e) => setSheetsAuto(e.target.checked)}
                    className="w-4 h-4 accent-orinoco"
                  />
                  Auto-subir cambios a Google Sheets al guardar
                </label>
                {syncConfig.lastSheetsSyncAt && (
                  <p className="text-[11px] text-ink-muted font-mono">
                    Última sync: {syncConfig.lastSheetsSyncAt}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const cfg = buildCfg();
                    if (cfg) onSaveSyncConfig(cfg);
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-surface-muted text-ink text-xs font-semibold"
                >
                  Guardar config
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const cfg = buildCfg();
                    if (!cfg) return;
                    setBusy(true);
                    try {
                      await onPushSheets(cfg);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-orinoco hover:bg-orinoco-hover text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {busy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  Subir
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const cfg = buildCfg();
                    if (!cfg) return;
                    setBusy(true);
                    try {
                      await onPullSheets(cfg);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold disabled:opacity-60"
                >
                  Combinar desde Sheets
                </button>
              </div>

              <details className="bg-surface-muted/60 border border-orinoco-line rounded-2xl p-3.5 text-xs">
                <summary className="font-semibold text-ink cursor-pointer select-none">
                  Ver código actualizado de Google Apps Script
                </summary>
                <div className="mt-3 space-y-2.5">
                  <button
                    type="button"
                    onClick={handleCopyScript}
                    className="px-3 py-1.5 rounded-lg bg-surface border border-orinoco-line text-ink text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copied ? 'Copiado' : 'Copiar código'}
                  </button>
                  <pre className="bg-[#18131a] text-emerald-300 p-3 rounded-xl overflow-x-auto text-[10px] leading-relaxed font-mono">
                    {APPS_SCRIPT_TEMPLATE}
                  </pre>
                </div>
              </details>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
