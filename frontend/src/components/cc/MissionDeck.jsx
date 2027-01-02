import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Search,
  Trash2,
  Pencil,
  Check,
  X,
  BookOpen,
  Settings,
  LogIn,
  LogOut,
  Sun,
  Moon,
  Radar,
  Lock,
} from 'lucide-react';
import { FuelGauge, formatResetCountdown } from './FuelGauge';

function shortId(id) {
  return String(id || '').replace(/-/g, '').slice(0, 4).toUpperCase();
}

export function MissionDeck({
  isOpen,
  onClose,
  threads,
  activeThreadId,
  searchQuery,
  onSearchChange,
  onNewRun,
  onSelectThread,
  onRenameThread,
  onDeleteThread,
  backendOnline,
  latencyMs,
  user,
  usage,
  isAuthenticated,
  onSignOut,
  theme,
  onToggleTheme,
}) {
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState('');

  const startRename = (thread) => {
    setEditingId(thread.id);
    setEditValue(thread.title);
  };

  const commitRename = async (threadId) => {
    const trimmed = editValue.trim();
    if (trimmed) await onRenameThread?.(threadId, trimmed);
    setEditingId(null);
  };

  const remaining = usage?.queries_remaining ?? (isAuthenticated ? 5 : 3);
  const limit = usage?.queries_limit ?? (isAuthenticated ? 5 : 3);
  const resetSub = usage?.reset_in_seconds
    ? `RESET IN ${formatResetCountdown(usage.reset_in_seconds)} (UTC)`
    : null;

  return (
    <>
      <div
        className={`cc-backdrop ${isOpen ? 'is-open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className={`cc-rail ${isOpen ? 'is-open' : ''}`}>
        {/* Brand Header */}
        <div
          style={{
            height: 'var(--topbar-height)',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 0.85rem',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <Link
            to="/"
            onClick={onClose}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.55rem',
              textDecoration: 'none',
              color: 'var(--text-primary)',
            }}
          >
            <span
              style={{
                width: 26,
                height: 26,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 'var(--radius-xs)',
                background: 'var(--sig-amber-dim)',
                border: '1px solid var(--sig-amber)',
                color: 'var(--sig-amber)',
              }}
            >
              <Radar size={15} />
            </span>
            <div>
              <div
                className="font-display"
                style={{ fontSize: '0.96rem', fontWeight: 700, letterSpacing: '0.08em', lineHeight: 1 }}
              >
                HISTERIA<span style={{ color: 'var(--sig-amber)' }}>.AI</span>
              </div>
              <div className="cc-label" style={{ fontSize: '0.56rem', marginTop: 2 }}>
                CMD // V2.0
              </div>
            </div>
          </Link>

          <button
            type="button"
            className="cc-btn cc-btn--ghost cc-btn--icon cc-mobile-only"
            onClick={onClose}
            aria-label="Close navigation"
          >
            <X size={15} />
          </button>
        </div>

        {/* New Run + System Status */}
        <div style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <button
            type="button"
            className="cc-btn cc-btn--engage"
            onClick={() => {
              onNewRun?.();
              onClose?.();
            }}
            style={{ width: '100%' }}
          >
            <Plus size={14} strokeWidth={2.6} />
            <span>New Run</span>
          </button>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.35rem 0.55rem',
              background: 'var(--bg-inset)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-xs)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span
                className={`cc-led ${backendOnline ? 'cc-led--emerald cc-led--pulse' : 'cc-led--red'}`}
              />
              <span className="font-mono" style={{ fontSize: '0.64rem', color: 'var(--text-secondary)' }}>
                {backendOnline ? 'LINK NOMINAL' : 'LINK OFFLINE'}
              </span>
            </div>
            {latencyMs != null && backendOnline && (
              <span className="font-mono" style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>
                {latencyMs}ms
              </span>
            )}
          </div>
        </div>

        {/* Persisted Session Log */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            borderTop: '1px solid var(--border-subtle)',
            padding: '0.65rem 0.75rem 0',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
            <span className="cc-label">Mission Log</span>
            {!isAuthenticated && (
              <span className="cc-chip cc-chip--amber" style={{ fontSize: '0.55rem', padding: '0.08rem 0.32rem' }}>
                <Lock size={8} /> LOCAL
              </span>
            )}
          </div>

          {isAuthenticated ? (
            <>
              <div style={{ position: 'relative', marginBottom: '0.5rem' }}>
                <Search
                  size={12}
                  style={{
                    position: 'absolute',
                    left: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange?.(e.target.value)}
                  placeholder="Filter sessions…"
                  className="cc-input"
                  style={{ padding: '0.35rem 0.5rem 0.35rem 1.7rem', fontSize: '0.76rem' }}
                />
              </div>

              <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.28rem', paddingBottom: '0.6rem' }}>
                {threads.length === 0 ? (
                  <div className="font-mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)', padding: '0.8rem 0.25rem' }}>
                    NO SAVED RUNS
                  </div>
                ) : (
                  threads.map((thread) => {
                    const isActive = thread.id === activeThreadId;
                    const isEditing = editingId === thread.id;
                    return (
                      <div
                        key={thread.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.42rem 0.5rem',
                          borderRadius: 'var(--radius-xs)',
                          border: `1px solid ${isActive ? 'var(--sig-cyan)' : 'transparent'}`,
                          background: isActive ? 'var(--bg-active)' : 'transparent',
                          cursor: 'pointer',
                        }}
                        onClick={() => {
                          if (!isEditing) {
                            onSelectThread?.(thread.id);
                            onClose?.();
                          }
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="font-mono" style={{ fontSize: '0.58rem', color: isActive ? 'var(--sig-cyan)' : 'var(--text-muted)' }}>
                            RUN-{shortId(thread.id)}
                          </div>
                          {isEditing ? (
                            <input
                              type="text"
                              autoFocus
                              value={editValue}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setEditValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitRename(thread.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className="cc-input"
                              style={{ padding: '0.18rem 0.35rem', fontSize: '0.75rem', marginTop: 2 }}
                            />
                          ) : (
                            <div
                              style={{
                                fontSize: '0.78rem',
                                fontWeight: isActive ? 600 : 400,
                                color: 'var(--text-primary)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {thread.title}
                            </div>
                          )}
                        </div>

                        {isEditing ? (
                          <button
                            type="button"
                            className="cc-btn cc-btn--ghost cc-btn--icon"
                            onClick={(e) => {
                              e.stopPropagation();
                              commitRename(thread.id);
                            }}
                            style={{ minWidth: 22, minHeight: 22, padding: 2 }}
                            aria-label="Save name"
                          >
                            <Check size={12} color="var(--sig-emerald)" />
                          </button>
                        ) : (
                          <div style={{ display: 'flex', gap: 2 }}>
                            <button
                              type="button"
                              className="cc-btn cc-btn--ghost cc-btn--icon"
                              onClick={(e) => {
                                e.stopPropagation();
                                startRename(thread);
                              }}
                              style={{ minWidth: 22, minHeight: 22, padding: 2 }}
                              aria-label="Rename session"
                            >
                              <Pencil size={11} />
                            </button>
                            <button
                              type="button"
                              className="cc-btn cc-btn--ghost cc-btn--icon"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteThread?.(thread);
                              }}
                              style={{ minWidth: 22, minHeight: 22, padding: 2 }}
                              aria-label="Delete session"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div
              style={{
                padding: '0.75rem',
                background: 'var(--bg-inset)',
                border: '1px dashed var(--border-strong)',
                borderRadius: 'var(--radius-xs)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                Demo mode runs locally. Sign in with Google, GitHub, or Email to save research logs & unlock document uploads.
              </div>
              <Link to="/login" onClick={onClose} className="cc-btn" style={{ fontSize: '0.7rem', padding: '0.36rem 0.65rem' }}>
                <LogIn size={12} /> Sign In / Sync
              </Link>
            </div>
          )}
        </div>

        {/* Bottom Gauges & Profile Deck */}
        <div
          style={{
            flexShrink: 0,
            padding: '0.75rem',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
            background: 'var(--bg-panel)',
          }}
        >
          <FuelGauge
            label={isAuthenticated ? 'Daily Quota' : 'Demo Fuel'}
            remaining={remaining}
            limit={limit}
            sublabel={resetSub}
          />

          <div style={{ display: 'flex', gap: '0.35rem' }}>
            <Link to="/docs" onClick={onClose} className="cc-btn cc-btn--ghost" style={{ flex: 1, fontSize: '0.66rem', padding: '0.32rem' }}>
              <BookOpen size={12} /> Docs
            </Link>
            <Link to="/settings" onClick={onClose} className="cc-btn cc-btn--ghost" style={{ flex: 1, fontSize: '0.66rem', padding: '0.32rem' }}>
              <Settings size={12} /> System
            </Link>
            <button
              type="button"
              onClick={onToggleTheme}
              className="cc-btn cc-btn--ghost cc-btn--icon"
              aria-label="Toggle theme"
              title={theme === 'dark' ? 'Switch to Lab Paper theme' : 'Switch to Machined Obsidian theme'}
            >
              {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
            </button>
          </div>

          {isAuthenticated && user ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                paddingTop: '0.5rem',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt=""
                  style={{ width: 26, height: 26, borderRadius: 'var(--radius-xs)', border: '1px solid var(--border-strong)' }}
                />
              ) : (
                <div
                  className="font-mono"
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 'var(--radius-xs)',
                    background: 'var(--sig-cyan-dim)',
                    border: '1px solid var(--sig-cyan)',
                    color: 'var(--sig-cyan)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                  }}
                >
                  {(user.display_name || user.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user.display_name || user.email}
                </div>
                <div className="font-mono" style={{ fontSize: '0.58rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  {user.auth_provider}
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="cc-btn cc-btn--ghost cc-btn--icon"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut size={13} />
              </button>
            </div>
          ) : (
            <Link to="/login" onClick={onClose} className="cc-btn" style={{ width: '100%', fontSize: '0.72rem' }}>
              <LogIn size={13} /> Operator Login
            </Link>
          )}
        </div>
      </aside>
    </>
  );
}
