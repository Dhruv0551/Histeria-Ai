import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  AlertCircle,
  CheckCircle2,
  BookOpen,
  Sparkles,
} from 'lucide-react';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { InlineMarkdown } from '../InlineMarkdown';
import { extractDomain } from '../../services/dossierParser';

export function DossierReadout({ report, rawContent }) {
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);

  if (!report) return null;
  const { answer = '', key_points = [], sources = [], limitations = [] } = report;

  const buildMarkdown = () => {
    if (rawContent?.trim()) return rawContent;
    const parts = [];
    if (answer) parts.push(answer);
    if (key_points.length > 0) parts.push('### Key Points\n' + key_points.map((pt) => `- ${pt}`).join('\n'));
    if (sources.length > 0) {
      parts.push(
        '### Sources\n' +
          sources
            .map((s) => `- [${s.title || s.url}](${s.url})${s.relevance ? `: ${s.relevance}` : ''}`)
            .join('\n')
      );
    }
    if (limitations.length > 0) {
      parts.push('### Limitations\n' + limitations.map((l) => `- ${l}`).join('\n'));
    }
    return parts.join('\n\n');
  };

  const handleCopySummary = () => {
    navigator.clipboard.writeText(answer);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 1800);
  };

  const handleCopyAll = () => {
    navigator.clipboard.writeText(buildMarkdown());
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 1800);
  };

  const handleDownloadMd = () => {
    const blob = new Blob([buildMarkdown()], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `histeria-dossier-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Dossier Header Strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
          padding: '0.45rem 0.7rem',
          background: 'var(--bg-inset)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-xs)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span className="cc-chip cc-chip--emerald">
            <span className="cc-led cc-led--emerald" style={{ width: 5, height: 5 }} />
            INTELLIGENCE DOSSIER
          </span>
          <span className="font-mono" style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>
            {key_points.length} PTS · {sources.length} SRC
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <button
            type="button"
            onClick={handleCopySummary}
            className="cc-btn cc-btn--ghost"
            style={{ fontSize: '0.62rem', padding: '0.2rem 0.45rem' }}
          >
            {copiedSummary ? <Check size={11} color="var(--sig-emerald)" /> : <Copy size={11} />}
            <span>{copiedSummary ? 'Copied' : 'Summary'}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyAll}
            className="cc-btn cc-btn--ghost"
            style={{ fontSize: '0.62rem', padding: '0.2rem 0.45rem' }}
          >
            {copiedAll ? <Check size={11} color="var(--sig-emerald)" /> : <Copy size={11} />}
            <span>{copiedAll ? 'Copied' : 'Copy All'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadMd}
            className="cc-btn cc-btn--ghost"
            style={{ fontSize: '0.62rem', padding: '0.2rem 0.45rem' }}
            title="Download Markdown dossier"
          >
            <Download size={11} />
            <span>.MD</span>
          </button>
        </div>
      </div>

      {/* Section 01: Executive Synthesis */}
      {answer && (
        <section className="cc-frame" style={{ padding: '1rem 1.15rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.65rem' }}>
            <Sparkles size={14} color="var(--sig-cyan)" />
            <span className="cc-label" style={{ color: 'var(--text-primary)' }}>
              01 // Executive Synthesis
            </span>
          </div>
          <MarkdownRenderer content={answer} />
        </section>
      )}

      {/* Section 02: Key Findings */}
      {key_points.length > 0 && (
        <section className="cc-frame" style={{ padding: '1rem 1.15rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <CheckCircle2 size={14} color="var(--sig-emerald)" />
              <span className="cc-label" style={{ color: 'var(--text-primary)' }}>
                02 // Key Findings
              </span>
            </div>
            <span className="cc-chip cc-chip--cyan">{key_points.length}</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {key_points.map((point, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.65rem',
                  padding: '0.6rem 0.75rem',
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-xs)',
                }}
              >
                <span
                  className="font-mono"
                  style={{
                    fontSize: '0.65rem',
                    fontWeight: 600,
                    color: 'var(--sig-amber)',
                    marginTop: '0.18rem',
                    flexShrink: 0,
                  }}
                >
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <div style={{ fontSize: '0.9rem', lineHeight: 1.55, color: 'var(--text-primary)', flex: 1 }}>
                  <InlineMarkdown text={point} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Section 03: Verified Sources */}
      {sources.length > 0 && (
        <section className="cc-frame" style={{ padding: '1rem 1.15rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <BookOpen size={14} color="var(--sig-amber)" />
              <span className="cc-label" style={{ color: 'var(--text-primary)' }}>
                03 // Cited Sources
              </span>
            </div>
            <span className="cc-chip cc-chip--emerald">{sources.length}</span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
              gap: '0.55rem',
            }}
          >
            {sources.map((src, idx) => (
              <a
                key={idx}
                href={src.url || '#'}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '0.4rem',
                  padding: '0.7rem 0.8rem',
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-xs)',
                  textDecoration: 'none',
                  color: 'inherit',
                  transition: 'border-color 120ms ease',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                    <span
                      className="font-mono"
                      style={{ fontSize: '0.64rem', color: 'var(--sig-cyan)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                      <Globe size={11} /> {extractDomain(src.url)}
                    </span>
                    <ExternalLink size={11} color="var(--text-muted)" />
                  </div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 600, lineHeight: 1.35, color: 'var(--text-primary)' }}>
                    {src.title || src.url}
                  </div>
                  {src.relevance && (
                    <div style={{ fontSize: '0.74rem', lineHeight: 1.4, color: 'var(--text-muted)' }}>
                      {src.relevance}
                    </div>
                  )}
                </div>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* Section 04: Analytical Boundaries */}
      {limitations.length > 0 && (
        <section
          style={{
            padding: '0.8rem 1rem',
            background: 'var(--sig-amber-dim)',
            border: '1px solid var(--sig-amber)',
            borderRadius: 'var(--radius-xs)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.45rem' }}>
            <AlertCircle size={13} color="var(--sig-amber)" />
            <span className="cc-label" style={{ color: 'var(--sig-amber)' }}>
              04 // Analytical Boundaries
            </span>
          </div>
          <ul style={{ marginLeft: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            {limitations.map((lim, idx) => (
              <li key={idx}>
                <InlineMarkdown text={lim} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
