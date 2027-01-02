import React, { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogIn, LogOut, RefreshCw, Shield, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { FuelGauge, formatResetCountdown } from '../components/cc/FuelGauge';

export function SettingsPage() {
  const navigate = useNavigate();
  const { user, usage, isAuthenticated, signOut, refreshUsage } = useAuth();

  useEffect(() => {
    refreshUsage();
  }, [refreshUsage]);

  const handleLogout = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <div style={{ minHeight: '100dvh', padding: '1.5rem 1rem' }}>
      <div style={{ maxWidth: 720, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
          <Link to="/" className="cc-btn">
            <ArrowLeft size={13} /> Console
          </Link>
          <span className="cc-label">System Configuration & Quotas</span>
          <button type="button" onClick={() => refreshUsage()} className="cc-btn cc-btn--ghost" style={{ fontSize: '0.68rem' }}>
            <RefreshCw size={12} /> Sync
          </button>
        </div>

        {/* Operator Profile */}
        <section className="cc-frame" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <User size={14} color="var(--sig-cyan)" />
            <span className="cc-label" style={{ color: 'var(--text-primary)' }}>Operator Identity</span>
          </div>

          {isAuthenticated && user ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.8rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                {user.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt=""
                    style={{ width: 42, height: 42, borderRadius: 'var(--radius-xs)', border: '1px solid var(--border-strong)' }}
                  />
                ) : (
                  <div
                    className="font-mono"
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--sig-cyan-dim)',
                      border: '1px solid var(--sig-cyan)',
                      color: 'var(--sig-cyan)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                    }}
                  >
                    {(user.display_name || user.email || 'U')[0].toUpperCase()}
                  </div>
                )}
                <div>
                  <div style={{ fontSize: '1rem', fontWeight: 600 }}>{user.display_name || user.email}</div>
                  <div className="font-mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {user.email}
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.3rem' }}>
                    <span className="cc-chip cc-chip--emerald">{user.auth_provider}</span>
                    <span className="cc-chip">{user.role}</span>
                  </div>
                </div>
              </div>

              <button type="button" onClick={handleLogout} className="cc-btn cc-btn--abort">
                <LogOut size={13} /> Sign Out
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600 }}>Demo Mode Active</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  3 queries/day, no file uploads, browser-only logs. Sign in to unlock persistence & uploads.
                </div>
              </div>
              <Link to="/login" className="cc-btn cc-btn--engage">
                <LogIn size={13} /> Sign In
              </Link>
            </div>
          )}
        </section>

        {/* Live Quota Telemetry */}
        <section className="cc-frame" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Shield size={14} color="var(--sig-amber)" />
              <span className="cc-label" style={{ color: 'var(--text-primary)' }}>Quota & Context Limits</span>
            </div>
            {usage?.reset_in_seconds && (
              <span className="cc-chip">RESETS IN {formatResetCountdown(usage.reset_in_seconds)} (UTC)</span>
            )}
          </div>

          <FuelGauge
            label="Daily Research Runs"
            remaining={usage?.queries_remaining ?? (isAuthenticated ? 5 : 3)}
            limit={usage?.queries_limit ?? (isAuthenticated ? 5 : 3)}
          />

          {isAuthenticated && (
            <>
              <FuelGauge
                label="Document + OCR Runs"
                remaining={usage?.doc_queries_remaining ?? 2}
                limit={usage?.doc_queries_limit ?? 2}
                accent="cyan"
              />
              <FuelGauge
                label="Daily Token Budget (K)"
                remaining={Math.round((usage?.tokens_remaining ?? 100000) / 1000)}
                limit={Math.round((usage?.tokens_limit ?? 100000) / 1000)}
                segments={10}
                sublabel={`${(usage?.tokens_used ?? 0).toLocaleString()} / ${(usage?.tokens_limit ?? 100000).toLocaleString()} TOKENS`}
              />
            </>
          )}

          <div
            className="font-mono"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: '0.55rem',
              fontSize: '0.72rem',
            }}
          >
            <div style={{ padding: '0.55rem', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-xs)' }}>
              <div className="cc-label" style={{ fontSize: '0.56rem' }}>Max Prompt Length</div>
              <div style={{ marginTop: 3 }}>{(usage?.max_prompt_chars ?? (isAuthenticated ? 4000 : 1000)).toLocaleString()} chars</div>
            </div>
            <div style={{ padding: '0.55rem', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-xs)' }}>
              <div className="cc-label" style={{ fontSize: '0.56rem' }}>Document Uploads</div>
              <div style={{ marginTop: 3 }}>{usage?.uploads_allowed ? 'ENABLED (3 files / 25p PDF)' : 'LOCKED (Login required)'}</div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
