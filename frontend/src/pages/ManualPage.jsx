import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Cpu, Database, Lock, Shield, Zap } from 'lucide-react';
import { API_BASE_URL } from '../services/api';

const ENDPOINTS = [
  { method: 'GET', path: '/health/ready', auth: 'PUBLIC', desc: 'PostgreSQL, Redis, and provider readiness probe.' },
  { method: 'GET', path: '/usage', auth: 'OPTIONAL', desc: 'Returns remaining daily quota, doc sub-cap, token usage, and UTC reset timer.' },
  { method: 'GET', path: '/auth/me', auth: 'BEARER', desc: 'Verifies Supabase JWT and returns synced operator profile.' },
  { method: 'GET', path: '/threads', auth: 'BEARER', desc: 'Lists persisted research runs with ?q= search and ?include_archived=.' },
  { method: 'POST', path: '/threads/import', auth: 'BEARER', desc: 'Imports a browser-only demo session into the operator account.' },
  { method: 'POST', path: '/query', auth: 'OPTIONAL', desc: 'Streams SSE research events (demo: 3/day, logged-in: 5/day).' },
  { method: 'POST', path: '/query-with-docs', auth: 'BEARER', desc: 'Multipart upload for PDF/DOCX/TXT (max 3 files, 10MB each, 25 PDF pages).' },
];

export function ManualPage() {
  return (
    <div style={{ minHeight: '100dvh', padding: '1.5rem 1rem' }}>
      <div style={{ maxWidth: 860, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
          <Link to="/" className="cc-btn">
            <ArrowLeft size={13} /> Console
          </Link>
          <span className="cc-label">System Manual // Histeria.AI v2.0</span>
          <span className="cc-chip cc-chip--cyan">{API_BASE_URL}</span>
        </div>

        <section className="cc-frame" style={{ padding: '1.25rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
          {[
            { icon: Cpu, title: 'Multi-Stage Pipeline', body: 'Classifier (20B) routes intent & complexity to a ReAct researcher (120B) and structured JSON synthesizer (20B).' },
            { icon: Database, title: 'Durable Persistence', body: 'PostgreSQL stores users, threads, dossiers, attachment metadata, and token events with Alembic migrations.' },
            { icon: Shield, title: 'Hardened Controls', body: 'Redis-backed burst/daily limits, concurrency lock, SSRF-blocked URL fetching, TTL search cache, and abort cancellation.' },
            { icon: Lock, title: 'Supabase OAuth', body: 'Email/password plus Google and GitHub OAuth. JWT verified server-side via HS256 secret or JWKS.' },
          ].map((item) => (
            <div key={item.title} style={{ padding: '0.8rem', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-xs)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.35rem' }}>
                <item.icon size={14} color="var(--sig-amber)" />
                <span className="font-display" style={{ fontSize: '0.84rem', fontWeight: 600, letterSpacing: '0.04em' }}>
                  {item.title}
                </span>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{item.body}</p>
            </div>
          ))}
        </section>

        <section className="cc-frame" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Zap size={14} color="var(--sig-cyan)" />
            <span className="cc-label" style={{ color: 'var(--text-primary)' }}>API Endpoints</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {ENDPOINTS.map((ep) => (
              <div
                key={`${ep.method}-${ep.path}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                  flexWrap: 'wrap',
                  padding: '0.55rem 0.7rem',
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-xs)',
                }}
              >
                <span className={`cc-chip ${ep.method === 'POST' ? 'cc-chip--amber' : 'cc-chip--emerald'}`} style={{ minWidth: 50, justifyContent: 'center' }}>
                  {ep.method}
                </span>
                <code className="font-mono" style={{ fontSize: '0.78rem', color: 'var(--sig-cyan)' }}>
                  {ep.path}
                </code>
                <span className="cc-chip" style={{ fontSize: '0.58rem' }}>{ep.auth}</span>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', flex: '1 1 220px' }}>{ep.desc}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
