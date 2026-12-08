import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

export function ConfirmModal({
  isOpen,
  title = 'CONFIRM PURGE',
  message = 'Wipe mission log history? All current messages, agent traces, and research dossiers will be cleared.',
  confirmLabel = 'PURGE LOGS',
  cancelLabel = 'CANCEL',
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onCancel?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCancel?.();
        }
      }}
    >
      <div className="neo-box-xl bg-white modal-card">
        <div
          className="bg-neo-pink"
          style={{
            padding: '0.85rem 1.15rem',
            borderBottom: '3px solid var(--neo-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 900 }}>
            <AlertTriangle size={20} strokeWidth={2.5} />
            <span id="confirm-modal-title" style={{ letterSpacing: '0.04em', fontSize: '0.95rem' }}>
              {title}
            </span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close modal"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#ffffff',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              padding: '2px',
            }}
          >
            <X size={18} strokeWidth={2.8} />
          </button>
        </div>

        <div style={{ padding: '1.25rem' }}>
          <div
            className="neo-box"
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: 'var(--surface-soft)',
              marginBottom: '1.2rem',
              fontSize: '0.9rem',
              lineHeight: 1.55,
              fontWeight: 600,
              color: 'var(--text-main)',
            }}
          >
            {message}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              onClick={onCancel}
              className="neo-btn bg-white"
              style={{ fontSize: '0.8rem', padding: '0.55rem 1rem' }}
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className="neo-btn bg-neo-pink"
              style={{ fontSize: '0.8rem', padding: '0.55rem 1.1rem' }}
            >
              <Trash2 size={15} />
              <span>{confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
