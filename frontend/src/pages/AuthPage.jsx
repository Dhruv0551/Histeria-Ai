import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Mail, Radar } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function GoogleIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.2 1.77 1.2 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.26 5.67.42.36.79 1.07.79 2.16v3.2c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
    </svg>
  );
}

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
              <GoogleIcon />
              <span>Google</span>
            </button>
            <button
              type="button"
              disabled={busy || !supabaseConfigured}
              onClick={() => handleOAuth('github')}
              className="cc-btn"
              style={{ fontSize: '0.72rem', padding: '0.58rem 0.75rem' }}
            >
              <GitHubIcon />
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
