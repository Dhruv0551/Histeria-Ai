import React from 'react';
import { Link } from 'react-router-dom';
import { Send, Square, Paperclip, Lock, FileText, X, AlertTriangle, Clock } from 'lucide-react';
import { formatResetCountdown } from './FuelGauge';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ControlDeck({
  inputQuery,
  onInputChange,
  onSubmit,
  onAbort,
  isStreaming,
  isAuthenticated,
  maxPromptChars = 1000,
  attachedFiles = [],
  onFileChange,
  onRemoveFile,
  fileError,
  onClearFileError,
  fileInputRef,
  textareaRef,
  cooldownSeconds = 0,
  rateLimitMessage = '',
  quotaExhausted = false,
}) {
  const charCount = inputQuery.length;
  const overLimit = charCount > maxPromptChars;
  const canSend = !isStreaming && !overLimit && cooldownSeconds <= 0 && !quotaExhausted && Boolean(inputQuery.trim());

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) onSubmit?.();
    }
  };

  return (
    <footer className="cc-control-deck">
      <div className="cc-control-inner">
        {(cooldownSeconds > 0 || quotaExhausted) && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.6rem',
              padding: '0.45rem 0.7rem',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--sig-red-dim)',
              border: '1px solid var(--sig-red)',
              color: 'var(--sig-red)',
              fontSize: '0.76rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Clock size={13} />
              <span className="font-mono" style={{ fontWeight: 600 }}>
                {quotaExhausted && !isAuthenticated
                  ? 'DEMO LIMIT REACHED'
                  : `COOLING: ${formatResetCountdown(cooldownSeconds)}`}
              </span>
              <span style={{ color: 'var(--text-primary)', fontSize: '0.74rem' }}>
                {rateLimitMessage}
              </span>
            </div>
            {!isAuthenticated && (
              <Link to="/login" className="cc-btn cc-btn--engage" style={{ padding: '0.24rem 0.6rem', fontSize: '0.64rem' }}>
                Unlock via Login
              </Link>
            )}
          </div>
        )}

        {fileError && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.42rem 0.65rem',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--sig-amber-dim)',
              border: '1px solid var(--sig-amber)',
              color: 'var(--sig-amber)',
              fontSize: '0.75rem',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <AlertTriangle size={13} /> {fileError}
            </span>
            <button type="button" onClick={onClearFileError} className="cc-btn cc-btn--ghost cc-btn--icon" style={{ minWidth: 20, minHeight: 20 }}>
              <X size={12} />
            </button>
          </div>
        )}

        {attachedFiles.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
            {attachedFiles.map((file, idx) => (
              <span key={`${file.name}-${file.size}`} className="cc-chip cc-chip--cyan" style={{ textTransform: 'none' }}>
                <FileText size={11} />
                <span>{file.name}</span>
                <span style={{ opacity: 0.7 }}>({formatBytes(file.size)})</span>
                <button
                  type="button"
                  onClick={() => onRemoveFile?.(idx)}
                  disabled={isStreaming}
                  style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', display: 'flex' }}
                  aria-label="Remove file"
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div
          className={`cc-frame ${isStreaming ? 'cc-frame--active' : ''}`}
          style={{ padding: '0.55rem 0.65rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
        >
          <textarea
            ref={textareaRef}
            value={inputQuery}
            onChange={(e) => onInputChange?.(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isStreaming}
            rows={2}
            placeholder={
              attachedFiles.length > 0
                ? 'Specify directive for attached document(s)…'
                : 'Enter research directive (Enter to engage, Shift+Enter for newline)…'
            }
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              resize: 'none',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-sans)',
              fontSize: '0.92rem',
              lineHeight: 1.48,
            }}
          />

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              paddingTop: '0.45rem',
              borderTop: '1px solid var(--border-subtle)',
              flexWrap: 'wrap',
            }}
          >
            {/* Left hardware controls: Doc Bay Slots */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,.docx"
                multiple
                onChange={onFileChange}
                style={{ display: 'none' }}
              />
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => fileInputRef?.current?.click()}
                  disabled={isStreaming || attachedFiles.length >= 3}
                  className="cc-btn"
                  style={{ padding: '0.28rem 0.6rem', fontSize: '0.66rem' }}
                  title="Attach up to 3 PDF, DOCX, or TXT files (max 10MB each, 25 pages total)"
                >
                  <Paperclip size={12} />
                  <span>DOCS {attachedFiles.length}/3</span>
                </button>
              ) : (
                <Link
                  to="/login"
                  className="cc-chip cc-chip--amber"
                  style={{ textDecoration: 'none', padding: '0.28rem 0.55rem' }}
                  title="Sign in to unlock document analysis & OCR"
                >
                  <Lock size={10} />
                  <span>DOCS · AUTH SEAL</span>
                </Link>
              )}

              <span
                className="font-mono"
                style={{
                  fontSize: '0.64rem',
                  color: overLimit ? 'var(--sig-red)' : 'var(--text-muted)',
                }}
              >
                {charCount.toLocaleString()} / {maxPromptChars.toLocaleString()}
              </span>
            </div>

            {/* Right Actuator: ENGAGE / ABORT */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              {isStreaming ? (
                <button type="button" onClick={onAbort} className="cc-btn cc-btn--abort">
                  <Square size={12} fill="currentColor" />
                  <span>Abort</span>
                </button>
              ) : (
                <button type="button" onClick={onSubmit} disabled={!canSend} className="cc-btn cc-btn--engage">
                  <Send size={13} />
                  <span>Engage</span>
                  <span className="cc-keycap cc-desktop-only">↵</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
