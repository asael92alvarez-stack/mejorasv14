import React, { useState } from 'react';
import { X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  requireReason?: boolean;
  reasonPlaceholder?: string;
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  destructive = false,
  requireReason = false,
  reasonPlaceholder = 'Motivo (opcional)',
  onConfirm,
  onCancel,
}) => {
  const [reason, setReason] = useState('');

  if (!open) return null;

  const handleConfirm = () => {
    const val = reason.trim();
    setReason('');
    onConfirm(val || undefined);
  };

  const handleCancel = () => {
    setReason('');
    onCancel();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0d0a10]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="sheet-enter bg-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-orinoco-line shadow-xl overflow-hidden pb-safe">
        <div className="px-5 py-4 border-b border-orinoco-line flex items-center justify-between">
          <h3 className="text-base font-bold text-ink">{title}</h3>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-ink-secondary leading-relaxed">{description}</p>
          {requireReason && (
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              className="w-full px-3.5 py-2.5 rounded-xl border border-orinoco-line text-sm focus:outline-none focus:ring-2 focus:ring-orinoco"
            />
          )}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleCancel}
              className="min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-ink-secondary bg-surface-muted hover:bg-orinoco-line/60 transition-colors"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className={`min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-white transition-colors ${
                destructive
                  ? 'bg-rose-700 hover:bg-rose-800'
                  : 'bg-orinoco hover:bg-orinoco-hover'
              }`}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
