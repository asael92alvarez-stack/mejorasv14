import React from 'react';
import { Download, X } from 'lucide-react';

interface InstallGuideModalProps {
  open: boolean;
  isInstallable: boolean;
  onClose: () => void;
  onInstall: () => void;
}

export const InstallGuideModal: React.FC<InstallGuideModalProps> = ({
  open,
  isInstallable,
  onClose,
  onInstall,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#0d0a10]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="sheet-enter bg-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-orinoco-line shadow-xl overflow-hidden pb-safe">
        <div className="px-5 py-4 border-b border-orinoco-line flex items-center justify-between">
          <h3 className="text-base font-bold text-ink">Instalar Orinoco POS</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm text-ink-secondary">
          {isInstallable && (
            <button
              type="button"
              onClick={() => {
                onInstall();
                onClose();
              }}
              className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-orinoco hover:bg-orinoco-hover text-white font-semibold flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Instalar ahora en este dispositivo
            </button>
          )}

          <div className="space-y-2 border-t border-orinoco-line pt-3 first:border-t-0 first:pt-0">
            <h4 className="font-semibold text-ink">En iPhone o iPad (Safari)</h4>
            <ol className="list-decimal list-inside space-y-1.5 text-xs leading-relaxed">
              <li>Abre este enlace en <strong>Safari</strong>.</li>
              <li>Toca el ícono de <strong>Compartir</strong> en la barra del navegador.</li>
              <li>Selecciona <strong>Agregar a inicio</strong> y pulsa <strong>Agregar</strong>.</li>
            </ol>
          </div>

          <div className="space-y-2 border-t border-orinoco-line pt-3">
            <h4 className="font-semibold text-ink">En Android o PC (Chrome / Edge)</h4>
            <ol className="list-decimal list-inside space-y-1.5 text-xs leading-relaxed">
              <li>Abre el menú del navegador (tres puntos arriba a la derecha).</li>
              <li>Selecciona <strong>Instalar aplicación</strong> o <strong>Agregar a pantalla principal</strong>.</li>
            </ol>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-surface-muted text-ink font-semibold text-sm"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
