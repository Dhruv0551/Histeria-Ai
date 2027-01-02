import React from 'react';
import { Check } from 'lucide-react';

const STAGES = [
  { key: 'classify', label: 'CLASSIFY' },
  { key: 'research', label: 'RESEARCH' },
  { key: 'synthesize', label: 'SYNTHESIZE' },
  { key: 'ready', label: 'READOUT' },
];

export function resolvePipelineStage(statusText, isStreaming, hasReport) {
  if (!isStreaming) return hasReport ? 'ready' : 'idle';
  const text = (statusText || '').toLowerCase();
  if (text.includes('synth') || text.includes('report')) return 'synthesize';
  if (text.includes('research') || text.includes('tool') || text.includes('document') || text.includes('direct')) {
    return 'research';
  }
  return 'classify';
}

export function PipelineStrip({ activeStage = 'idle', classification = null, statusText = '' }) {
  const activeIdx = STAGES.findIndex((s) => s.key === activeStage);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.45rem',
        padding: '0.55rem 0.75rem',
        background: 'var(--bg-inset)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-xs)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
        {STAGES.map((stage, idx) => {
          const isDone = activeStage === 'ready' || (activeIdx > -1 && idx < activeIdx);
          const isCurrent = activeIdx === idx && activeStage !== 'ready';
          return (
            <React.Fragment key={stage.key}>
              <span
                className={`cc-chip ${
                  isCurrent ? 'cc-chip--amber' : isDone ? 'cc-chip--emerald' : ''
                }`}
                style={{ fontSize: '0.6rem', padding: '0.14rem 0.42rem' }}
              >
                {isDone && <Check size={10} strokeWidth={2.8} />}
                {isCurrent && <span className="cc-led cc-led--amber cc-led--pulse" style={{ width: 5, height: 5 }} />}
                {stage.label}
              </span>
              {idx < STAGES.length - 1 && (
                <span className="font-mono" style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>
                  →
                </span>
              )}
            </React.Fragment>
          );
        })}

        {classification?.complexity && (
          <span className="cc-chip cc-chip--cyan" style={{ marginLeft: 'auto', fontSize: '0.58rem' }}>
            {classification.intent} · {classification.complexity}
          </span>
        )}
      </div>

      {statusText && activeStage !== 'ready' && activeStage !== 'idle' && (
        <div
          className="font-mono"
          style={{ fontSize: '0.68rem', color: 'var(--sig-cyan)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <span className="cc-led cc-led--cyan cc-led--pulse" />
          <span>{statusText}</span>
        </div>
      )}
    </div>
  );
}
