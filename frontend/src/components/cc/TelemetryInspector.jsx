import React from 'react';
import { Activity, Cpu, Database, FileText, Globe, ShieldCheck, X } from 'lucide-react';
import { FuelGauge } from './FuelGauge';

export function TelemetryInspector({
  isOpen,
  onClose,
  usage,
  isAuthenticated,
  lastUsage,
  lastClassification,
  sourceCount = 0,
  attachedCount = 0,
  healthData,
}) {
  const models = healthData?.data?.models || {};
  const tokenLimit = usage?.tokens_limit || 100000;
  const tokensUsed = usage?.tokens_used || 0;
  const tokenRemaining = Math.max(0, tokenLimit - tokensUsed);

  return (
    <aside className={`cc-inspector ${isOpen ? 'is-open' : ''}`}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <Activity size={14} color="var(--sig-cyan)" />
          <span className="cc-label" style={{ color: 'var(--text-primary)' }}>
            Telemetry Inspector
          </span>
        </div>
        <button
          type="button"
          className="cc-btn cc-btn--ghost cc-btn--icon cc-mobile-only"
          onClick={onClose}
          aria-label="Close inspector"
        >
          <X size={14} />
        </button>
      </div>

      {/* Run Telemetry */}
      <div className="cc-frame" style={{ padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        <span className="cc-label">Active Run</span>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
          <div style={{ padding: '0.45rem', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-xs)' }}>
            <div className="cc-label" style={{ fontSize: '0.56rem' }}>Tokens</div>
            <div className="font-mono" style={{ fontSize: '0.86rem', fontWeight: 600, marginTop: 2 }}>
              {lastUsage?.total_tokens ?? 0}
            </div>
          </div>
          <div style={{ padding: '0.45rem', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-xs)' }}>
            <div className="cc-label" style={{ fontSize: '0.56rem' }}>Searches</div>
            <div className="font-mono" style={{ fontSize: '0.86rem', fontWeight: 600, marginTop: 2 }}>
              {lastUsage?.search_calls ?? 0}/{lastUsage?.search_limit ?? (isAuthenticated ? 5 : 2)}
            </div>
          </div>
          <div style={{ padding: '0.45rem', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-xs)' }}>
            <div className="cc-label" style={{ fontSize: '0.56rem' }}>Sources</div>
            <div className="font-mono" style={{ fontSize: '0.86rem', fontWeight: 600, marginTop: 2, color: 'var(--sig-emerald)' }}>
              {sourceCount}
            </div>
          </div>
          <div style={{ padding: '0.45rem', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-xs)' }}>
            <div className="cc-label" style={{ fontSize: '0.56rem' }}>Doc Bays</div>
            <div className="font-mono" style={{ fontSize: '0.86rem', fontWeight: 600, marginTop: 2 }}>
              {attachedCount}/3
            </div>
          </div>
        </div>

        {lastClassification && (
          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
            <span className="cc-chip cc-chip--cyan">{lastClassification.intent}</span>
            <span className="cc-chip">{lastClassification.complexity}</span>
            <span className={`cc-chip ${lastClassification.needs_tools ? 'cc-chip--amber' : ''}`}>
              {lastClassification.needs_tools ? 'TOOLS ON' : 'DIRECT'}
            </span>
          </div>
        )}

        {lastUsage?.history_truncated && (
          <div className="cc-chip cc-chip--amber" style={{ width: '100%', justifyContent: 'center' }}>
            CONTEXT WINDOW COMPACTED
          </div>
        )}
      </div>

      {/* Quotas */}
      {isAuthenticated && (
        <div className="cc-frame" style={{ padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
          <span className="cc-label">Account Capacity</span>
          <FuelGauge
            label="Doc Analysis"
            remaining={usage?.doc_queries_remaining ?? 2}
            limit={usage?.doc_queries_limit ?? 2}
            accent="cyan"
          />
          <FuelGauge
            label="Token Budget"
            remaining={Math.round(tokenRemaining / 1000)}
            limit={Math.round(tokenLimit / 1000)}
            segments={10}
            sublabel={`${tokensUsed.toLocaleString()} / ${tokenLimit.toLocaleString()} TOKENS`}
          />
        </div>
      )}

      {/* Model Routing */}
      <div className="cc-frame" style={{ padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <Cpu size={12} color="var(--sig-amber)" />
          <span className="cc-label">Model Routing</span>
        </div>
        <div className="font-mono" style={{ fontSize: '0.68rem', display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.3rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>CLS</span>
            <span style={{ color: 'var(--text-primary)' }}>{models.classifier || 'gpt-oss-20b'}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.3rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>RES</span>
            <span style={{ color: 'var(--text-primary)' }}>{models.research || 'gpt-oss-120b'}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.3rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>SYN</span>
            <span style={{ color: 'var(--text-primary)' }}>{models.synthesizer || 'gpt-oss-20b'}</span>
          </div>
        </div>
      </div>

      {/* Subsystems */}
      <div className="cc-frame" style={{ padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <ShieldCheck size={12} color="var(--sig-emerald)" />
          <span className="cc-label">Subsystems</span>
        </div>
        {[
          { icon: Database, name: 'PostgreSQL', ok: healthData?.data?.checks?.database?.ok },
          { icon: Activity, name: 'Redis Limiter', ok: healthData?.data?.checks?.redis?.ok },
          { icon: Globe, name: 'Tavily Search', ok: healthData?.data?.checks?.tavily_configured },
          { icon: FileText, name: 'Doc + OCR', ok: isAuthenticated, lock: !isAuthenticated },
        ].map((sub) => (
          <div
            key={sub.name}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.74rem' }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-secondary)' }}>
              <sub.icon size={12} /> {sub.name}
            </span>
            <span
              className={`cc-chip ${
                sub.lock ? 'cc-chip--amber' : sub.ok ? 'cc-chip--emerald' : 'cc-chip--red'
              }`}
              style={{ fontSize: '0.55rem', padding: '0.08rem 0.32rem' }}
            >
              {sub.lock ? 'AUTH' : sub.ok ? 'OK' : 'OFF'}
            </span>
          </div>
        ))}
      </div>
    </aside>
  );
}
