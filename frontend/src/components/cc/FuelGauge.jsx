import React from 'react';

export function formatResetCountdown(seconds) {
  if (!seconds || seconds <= 0) return '00:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function FuelGauge({
  label,
  remaining = 0,
  limit = 5,
  segments = null,
  sublabel = null,
  accent = 'auto',
}) {
  const safeLimit = Math.max(1, limit);
  const segCount = segments || Math.min(safeLimit, 12);
  const ratio = Math.max(0, Math.min(1, remaining / safeLimit));
  const filledCount = Math.round(ratio * segCount);

  let color = accent;
  if (accent === 'auto') {
    if (remaining <= 0) color = 'red';
    else if (ratio <= 0.34) color = 'amber';
    else color = 'emerald';
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.4rem' }}>
        <span className="cc-label">{label}</span>
        <span
          className="font-mono"
          style={{
            fontSize: '0.72rem',
            fontWeight: 600,
            color: color === 'red' ? 'var(--sig-red)' : 'var(--text-primary)',
          }}
        >
          {remaining}/{limit}
        </span>
      </div>

      <div className="cc-gauge-segments" role="meter" aria-valuenow={remaining} aria-valuemin={0} aria-valuemax={limit}>
        {Array.from({ length: segCount }).map((_, idx) => (
          <span
            key={idx}
            className={`cc-gauge-seg ${idx < filledCount ? `cc-gauge-seg--${color}` : ''}`}
          />
        ))}
      </div>

      {sublabel && (
        <div className="font-mono" style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>
          {sublabel}
        </div>
      )}
    </div>
  );
}
