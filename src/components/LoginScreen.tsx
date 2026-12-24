import React, { useRef, useState } from 'react';
import { LogIn, ShieldCheck, UploadCloud } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { OperatorUser } from '../types';
import { verifySecret } from '../utils/crypto';

interface LoginScreenProps {
  users: OperatorUser[];
  onAuthenticated: (user: OperatorUser) => void;
  onSetupAdmin: (fullName: string, username: string, pin: string) => Promise<void>;
  onImportBackupFile: (file: File) => Promise<void>;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  users,
  onAuthenticated,
  onSetupAdmin,
  onImportBackupFile,
}) => {
  const isFirstRun = users.length === 0;
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const normalized = username.trim().toLowerCase();
    const secret = password.trim();
    if (!normalized || !secret) {
      setError('Ingresa tu usuario y contraseña o PIN.');
      return;
    }

    setSubmitting(true);
    try {
      const target = users.find((u) => u.username.toLowerCase() === normalized);
      if (!target) {
        setError('Usuario o contraseña incorrectos.');
        return;
      }
      const ok = await verifySecret(secret, target.passwordSalt, target.passwordHash);
      if (!ok) {
        setError('Usuario o contraseña incorrectos.');
        return;
      }
      setPassword('');
      onAuthenticated(target);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = fullName.trim();
    const cleanUser = username.trim().toLowerCase().replace(/\s+/g, '');
    const secret = password.trim();

    if (!cleanName || cleanUser.length < 3) {
      setError('Ingresa tu nombre y un usuario de al menos 3 caracteres.');
      return;
    }
    if (secret.length < 4) {
      setError('El PIN o contraseña debe tener al menos 4 caracteres.');
      return;
    }
    if (secret !== confirmPassword.trim()) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setSubmitting(true);
    try {
      await onSetupAdmin(cleanName, cleanUser, secret);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      await onImportBackupFile(file);
    } catch {
      setError('No se pudo leer el archivo JSON de respaldo.');
    }
    e.target.value = '';
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-center p-5 pt-safe pb-safe">
      <div className="w-full max-w-md bento-card overflow-hidden bento-enter">
        <div className="px-6 pt-8 pb-5 text-center border-b border-orinoco-line">
          <div className="flex justify-center mb-4">
            <BrandLogo />
          </div>
          <h1 className="font-editorial text-2xl font-semibold text-ink">
            {isFirstRun ? 'Configuración inicial' : 'Acceso al sistema'}
          </h1>
          <p className="text-sm text-ink-secondary mt-1.5 max-w-xs mx-auto">
            {isFirstRun
              ? 'Crea el usuario administrador con su PIN cifrado. Sin claves fijas por defecto.'
              : 'Ingresa con tu usuario para registrar ventas, créditos y movimientos.'}
          </p>
        </div>

        <form onSubmit={isFirstRun ? handleSetup : handleLogin} className="p-6 space-y-4">
          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-xs font-medium px-3.5 py-2.5 rounded-xl">
              {error}
            </div>
          )}

          {isFirstRun && (
            <div>
              <label htmlFor="setup-fullname" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Nombre completo
              </label>
              <input
                id="setup-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej. María González"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-orinoco-line text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
              />
            </div>
          )}

          <div>
            <label htmlFor="login-username" className="block text-xs font-semibold text-ink-secondary mb-1.5">
              Usuario
            </label>
            <input
              id="login-username"
              type="text"
              required
              autoComplete="username"
              autoCapitalize="none"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={isFirstRun ? 'Ej. admin' : 'Ingresa tu usuario'}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-orinoco-line text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold text-ink-secondary mb-1.5">
              {isFirstRun ? 'PIN / Contraseña (mín. 4 caracteres)' : 'Contraseña / PIN'}
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete={isFirstRun ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-orinoco-line text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
            />
          </div>

          {isFirstRun && (
            <div>
              <label htmlFor="setup-confirm" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Confirmar PIN / Contraseña
              </label>
              <input
                id="setup-confirm"
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-orinoco-line text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] bg-orinoco hover:bg-orinoco-hover text-white font-semibold text-sm rounded-full flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            {isFirstRun ? <ShieldCheck className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
            {submitting
              ? 'Verificando...'
              : isFirstRun
                ? 'Crear administrador y entrar'
                : 'Iniciar sesión'}
          </button>

          <div className="pt-3 border-t border-orinoco-line text-center">
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-orinoco transition-colors py-2"
            >
              <UploadCloud className="w-4 h-4" />
              Restaurar respaldo JSON existente
            </button>
            <p className="text-[11px] text-ink-muted mt-1">
              Compatible con respaldos de orinocoPC y orinocoMOVIL.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
};
