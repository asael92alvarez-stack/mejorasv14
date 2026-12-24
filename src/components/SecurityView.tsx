import React, { useMemo, useState } from 'react';
import { FileDown, KeyRound, Search, Trash2, UserPlus } from 'lucide-react';
import { ActivityLog, LogModule, OperatorUser } from '../types';
import { generateActivityLogPDF } from '../utils/pdf';

interface SecurityViewProps {
  users: OperatorUser[];
  currentUser: OperatorUser;
  logs: ActivityLog[];
  onCreateUser: (fullName: string, username: string, pin: string) => Promise<string | null>;
  onChangePin: (userId: string, newPin: string) => Promise<string | null>;
  onRequestDeleteUser: (user: OperatorUser) => void;
}

const MODULES: LogModule[] = ['Seguridad', 'POS', 'Créditos', 'Inventario', 'Auditoría', 'Sistema'];

export const SecurityView: React.FC<SecurityViewProps> = ({
  users,
  currentUser,
  logs,
  onCreateUser,
  onChangePin,
  onRequestDeleteUser,
}) => {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [formError, setFormError] = useState('');

  const [pinTargetId, setPinTargetId] = useState<string | null>(null);
  const [newPinDraft, setNewPinDraft] = useState('');
  const [pinError, setPinError] = useState('');

  const [logUserFilter, setLogUserFilter] = useState('');
  const [logModuleFilter, setLogModuleFilter] = useState('');
  const [logSearch, setLogSearch] = useState('');

  const uniqueUsers = useMemo(() => {
    return Array.from(new Set([...users.map((u) => u.username), ...logs.map((l) => l.username)])).filter(Boolean);
  }, [users, logs]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((l) => {
      const matchU = !logUserFilter || l.username.toLowerCase() === logUserFilter.toLowerCase();
      const matchM = !logModuleFilter || l.module === logModuleFilter;
      const matchQ =
        !q ||
        l.action.toLowerCase().includes(q) ||
        l.detail.toLowerCase().includes(q) ||
        l.date.toLowerCase().includes(q);
      return matchU && matchM && matchQ;
    });
  }, [logs, logUserFilter, logModuleFilter, logSearch]);

  const hasLegacyPinWarning = users.some((u) => u.needsPinChange);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const err = await onCreateUser(fullName.trim(), username.trim().toLowerCase(), pin.trim());
    if (err) {
      setFormError(err);
      return;
    }
    setFullName('');
    setUsername('');
    setPin('');
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTargetId) return;
    setPinError('');
    const err = await onChangePin(pinTargetId, newPinDraft.trim());
    if (err) {
      setPinError(err);
      return;
    }
    setPinTargetId(null);
    setNewPinDraft('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[26px] sm:text-3xl font-semibold tracking-tight text-ink">Seguridad y bitácora</h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            Operadores con PIN cifrado (SHA-256 con sal) y registro auditable de cada acción.
          </p>
        </div>
        <button
          type="button"
          onClick={() => generateActivityLogPDF(filteredLogs, currentUser.username)}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-orinoco hover:bg-orinoco-hover text-white text-xs font-semibold flex items-center gap-1.5 self-start sm:self-auto"
        >
          <FileDown className="w-4 h-4" />
          Exportar bitácora PDF
        </button>
      </div>

      {hasLegacyPinWarning && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-2xl p-4 text-xs text-amber-900 dark:text-amber-200">
          Se migraron credenciales antiguas desde un respaldo previo y ahora se almacenan cifradas.
          Recomendamos actualizar el PIN de las cuentas marcadas.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Crear usuario */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2 pb-2 border-b border-orinoco-line">
            <UserPlus className="w-4 h-4 text-orinoco" />
            <h3 className="text-sm font-bold text-ink">Nuevo operador</h3>
          </div>
          {formError && (
            <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-xs px-3 py-2 rounded-xl">
              {formError}
            </div>
          )}
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nombre completo"
            className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              autoCapitalize="none"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Usuario"
              className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl text-sm"
            />
            <input
              type="password"
              required
              minLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="PIN (mín. 4)"
              className="w-full min-h-[42px] px-3 border border-orinoco-line rounded-xl text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl bg-orinoco hover:bg-orinoco-hover text-white text-sm font-semibold"
          >
            Crear usuario
          </button>
        </form>

        {/* Lista de operadores */}
        <div className="lg:col-span-8 bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-orinoco-line flex items-center justify-between">
            <h3 className="text-sm font-bold text-ink">Operadores registrados</h3>
            <span className="text-xs text-ink-muted tabular-nums">{users.length} cuenta(s)</span>
          </div>
          <div className="divide-y divide-orinoco-line/60">
            {users.map((u) => {
              const isSelf = u.id === currentUser.id;
              return (
                <div key={u.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate">
                      {u.name}{' '}
                      <span className="font-mono text-xs text-ink-muted font-normal">
                        @{u.username}
                      </span>
                    </p>
                    <p className="text-xs text-ink-muted">
                      {u.isAdmin ? 'Administrador' : 'Operador'}
                      {isSelf ? ' · Sesión actual' : ''}
                      {u.needsPinChange ? ' · Actualizar PIN' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPinTargetId(u.id);
                        setNewPinDraft('');
                        setPinError('');
                      }}
                      title="Cambiar PIN"
                      className="min-h-[38px] px-2.5 rounded-lg bg-surface-muted hover:bg-orinoco-line/70 text-ink text-xs font-semibold flex items-center gap-1"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      PIN
                    </button>
                    {!u.isAdmin && !isSelf && (
                      <button
                        type="button"
                        onClick={() => onRequestDeleteUser(u)}
                        title="Eliminar operador"
                        className="min-h-[38px] px-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {pinTargetId && (
            <form
              onSubmit={handleSavePin}
              className="p-4 border-t border-orinoco-line bg-surface-muted/50 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center"
            >
              <input
                type="password"
                minLength={4}
                required
                value={newPinDraft}
                onChange={(e) => setNewPinDraft(e.target.value)}
                placeholder="Nuevo PIN (mín. 4 caracteres)"
                className="flex-1 min-h-[40px] px-3 bg-surface border border-orinoco-line rounded-xl text-sm"
              />
              {pinError && <span className="text-xs text-rose-700 dark:text-rose-400">{pinError}</span>}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPinTargetId(null)}
                  className="min-h-[40px] px-3 rounded-xl bg-surface border border-orinoco-line text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-xl bg-orinoco text-white text-xs font-semibold"
                >
                  Actualizar PIN
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Bitácora */}
      <div className="bg-surface border border-orinoco-line rounded-[24px] shadow-[var(--orinoco-shadow)] overflow-hidden">
        <div className="p-4 border-b border-orinoco-line flex flex-col md:flex-row gap-2.5 justify-between">
          <div>
            <h3 className="text-sm font-bold text-ink">Bitácora de actividad</h3>
            <p className="text-xs text-ink-muted tabular-nums">{filteredLogs.length} registro(s)</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={logUserFilter}
              onChange={(e) => setLogUserFilter(e.target.value)}
              className="min-h-[40px] px-3 bg-surface-muted/50 border border-orinoco-line rounded-xl text-xs font-medium"
            >
              <option value="">Todos los usuarios</option>
              {uniqueUsers.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            <select
              value={logModuleFilter}
              onChange={(e) => setLogModuleFilter(e.target.value)}
              className="min-h-[40px] px-3 bg-surface-muted/50 border border-orinoco-line rounded-xl text-xs font-medium"
            >
              <option value="">Todos los módulos</option>
              {MODULES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Buscar acción..."
                className="w-full min-h-[40px] pl-8 pr-3 bg-surface-muted/50 border border-orinoco-line rounded-xl text-xs"
              />
            </div>
          </div>
        </div>

        <div className="divide-y divide-orinoco-line/60 max-h-[55vh] overflow-y-auto">
          {filteredLogs.length === 0 ? (
            <p className="p-10 text-center text-sm text-ink-muted">Sin registros con este filtro.</p>
          ) : (
            filteredLogs.slice(0, 200).map((l) => (
              <div key={l.id} className="px-4 py-3 space-y-0.5 text-xs">
                <div className="flex items-center justify-between gap-2 text-ink-muted font-mono">
                  <span>
                    {l.module} · @{l.username}
                  </span>
                  <span className="tabular-nums">{l.date}</span>
                </div>
                <p className="text-sm font-semibold text-ink">{l.action}</p>
                <p className="text-ink-secondary">{l.detail}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
