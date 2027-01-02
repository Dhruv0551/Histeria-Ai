import React from 'react';
import { AlertTriangle } from 'lucide-react';

export function ConfirmDialog({
  isOpen,
  title = 'Confirm Action',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}) {
  if (!isOpen) return null;

  return (
    <div className="cc-modal-backdrop" onClick={onCancel}>
      <div
        className="cc-frame"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 420, padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
          <span
            style={{
              width: 30,
              height: 30,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--sig-red-dim)',
              border: '1px solid var(--sig-red)',
              color: 'var(--sig-red)',
            }}
          >
            <AlertTriangle size={15} />
          </span>
          <h3 className="font-display" style={{ fontSize: '0.95rem', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            {title}
          </h3>
        </div>

        <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{message}</p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" onClick={onCancel} className="cc-btn">
            {cancelLabel}
          </button>
          <button type="button" onClick={onConfirm} className="cc-btn cc-btn--abort">
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
