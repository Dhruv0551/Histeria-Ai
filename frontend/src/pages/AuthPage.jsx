import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Github, Mail, Radar, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AuthPage({ mode = 'login' }) {
  const isRegister = mode === 'register';
  const navigate = useNavigate();
  const { supabaseConfigured, signInWithEmail, signUpWithEmail, signInWithOAuth, isAuthenticated } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (isRegister) {
        const res = await signUpWithEmail(email.trim(), password, displayName.trim());
        if (res?.session) {
          navigate('/', { replace: true });
        } else {
          setNotice('Verification link dispatched. Confirm your email to activate operator access.');
        }
      } else {
        await signInWithEmail(email.trim(), password);
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOAuth = async (provider) => {
    setError('');
    setBusy(true);
    try {
      await signInWithOAuth(provider);
    } catch (err) {
      setError(err.message || `Could not start ${provider} sign-in.`);
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem 1rem',
      }}
    >
      <div style={{ width: '100%', maxWidth: 430, display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <Link
          to="/"
          className="cc-btn cc-btn--ghost"
          style={{ alignSelf: 'flex-start', fontSize: '0.7rem', padding: '0.3rem 0.5rem' }}
        >
          <ArrowLeft size={13} /> Back to Demo Console
        </Link>

        <div className="cc-frame" style={{ padding: '1.6rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 'var(--radius-xs)',
                background: 'var(--sig-amber-dim)',
                border: '1px solid var(--sig-amber)',
                color: 'var(--sig-amber)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Radar size={18} />
            </span>
            <div>
              <h1 className="font-display" style={{ fontSize: '1.18rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase' }}>
                {isRegister ? 'Register Operator' : 'Operator Access'}
              </h1>
              <div className="cc-label">Histeria.AI // 5 runs/day + Doc OCR + Cloud Log</div>
            </div>
          </div>

          {!supabaseConfigured && (
            <div
              style={{
                padding: '0.65rem 0.8rem',
                background: 'var(--sig-amber-dim)',
                border: '1px solid var(--sig-amber)',
                borderRadius: 'var(--radius-xs)',
                color: 'var(--sig-amber)',
                fontSize: '0.76rem',
                display: 'flex',
                gap: '0.5rem',
                lineHeight: 1.45,
              }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to <code>frontend/.env</code> to enable Google, GitHub, and Email login. Demo mode works right now without login.
              </span>
            </div>
          )}

          {error && (
            <div
              style={{
                padding: '0.55rem 0.75rem',
                background: 'var(--sig-red-dim)',
                border: '1px solid var(--sig-red)',
                borderRadius: 'var(--radius-xs)',
                color: 'var(--sig-red)',
                fontSize: '0.78rem',
              }}
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              style={{
                padding: '0.55rem 0.75rem',
                background: 'var(--sig-emerald-dim)',
                border: '1px solid var(--sig-emerald)',
                borderRadius: 'var(--radius-xs)',
                color: 'var(--sig-emerald)',
                fontSize: '0.78rem',
              }}
            >
              {notice}
            </div>
          )}

          {/* OAuth Providers: Google & GitHub */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
            <button
              type="button"
              disabled={busy || !supabaseConfigured}
              onClick={() => handleOAuth('google')}
              className="cc-btn"
              style={{ fontSize: '0.72rem', padding: '0.58rem 0.75rem' }}
            >
              <ShieldCheck size={14} color="var(--sig-cyan)" />
              <span>Google</span>
            </button>
            <button
              type="button"
              disabled={busy || !supabaseConfigured}
              onClick={() => handleOAuth('github')}
              className="cc-btn"
              style={{ fontSize: '0.72rem', padding: '0.58rem 0.75rem' }}
            >
              <Github size={14} />
              <span>GitHub</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
            <span className="cc-label">OR EMAIL</span>
            <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {isRegister && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                <label className="cc-label">Display Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ada Lovelace"
                  className="cc-input"
                />
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
              <label className="cc-label">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@domain.com"
                className="cc-input"
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
              <label className="cc-label">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="cc-input"
              />
            </div>

            <button
              type="submit"
              disabled={busy || !supabaseConfigured}
              className="cc-btn cc-btn--engage"
              style={{ width: '100%', padding: '0.62rem' }}
            >
              <Mail size={14} />
              <span>{busy ? 'Authenticating…' : isRegister ? 'Create Account' : 'Sign In'}</span>
            </button>
          </form>

          <div style={{ textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            {isRegister ? (
              <>
                Already registered?{' '}
                <Link to="/login" style={{ color: 'var(--sig-cyan)', textDecoration: 'none', fontWeight: 600 }}>
                  Sign in
                </Link>
              </>
            ) : (
              <>
                New operator?{' '}
                <Link to="/register" style={{ color: 'var(--sig-cyan)', textDecoration: 'none', fontWeight: 600 }}>
                  Register account
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
