import React, { useState } from 'react';
import { ChevronDown, ChevronRight, FileText, Terminal, User } from 'lucide-react';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { DossierReadout } from './DossierReadout';
import { extractReportFromText } from '../../services/dossierParser';
import { PipelineStrip, resolvePipelineStage } from './PipelineStrip';

export function MessageLog({ message, isActiveStream = false, activeStatus = '' }) {
  const [traceOpen, setTraceOpen] = useState(false);
  const isUser = message.role === 'user';
  const toolUpdates = message.toolUpdates || message.tool_updates_json || [];
  const attachments = message.attachments || [];
  const report =
    !isUser && (message.report || message.report_json)
      ? message.report || message.report_json
      : !isUser && message.content
      ? extractReportFromText(message.content)
      : null;

  if (isUser) {
    return (
      <div
        style={{
          alignSelf: 'flex-end',
          maxWidth: '82%',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.35rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.45rem' }}>
          <span className="cc-label">Operator</span>
          <span className="font-mono" style={{ fontSize: '0.6rem', color: 'var(--text-muted)' }}>
            {message.timestamp}
          </span>
          <User size={11} color="var(--sig-amber)" />
        </div>
        <div
          className="cc-frame"
          style={{
            padding: '0.75rem 0.95rem',
            background: 'var(--bg-panel-raised)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <div style={{ fontSize: '0.92rem', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
            {message.content}
          </div>
          {attachments.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.55rem' }}>
              {attachments.map((att, idx) => (
                <span key={`${att.filename || att.name}-${idx}`} className="cc-chip cc-chip--cyan" style={{ textTransform: 'none' }}>
                  <FileText size={10} /> {att.filename || att.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const stage = resolvePipelineStage(activeStatus, isActiveStream, Boolean(report));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <Terminal size={12} color="var(--sig-cyan)" />
          <span className="cc-label" style={{ color: 'var(--sig-cyan)' }}>Histeria Core</span>
          {message.timestamp && (
            <span className="font-mono" style={{ fontSize: '0.6rem', color: 'var(--text-muted)' }}>
              {message.timestamp}
            </span>
          )}
        </div>

        {toolUpdates.length > 0 && !isActiveStream && (
          <button
            type="button"
            onClick={() => setTraceOpen((prev) => !prev)}
            className="cc-btn cc-btn--ghost"
            style={{ fontSize: '0.6rem', padding: '0.16rem 0.42rem' }}
          >
            {traceOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
            <span>Trace ({toolUpdates.length})</span>
          </button>
        )}
      </div>

      {isActiveStream && (
        <>
          <div className="cc-sweep-track">
            <div className="cc-sweep-bar" />
          </div>
          <PipelineStrip
            activeStage={stage}
            classification={message.classification}
            statusText={activeStatus || 'Initializing research pipeline…'}
          />
        </>
      )}

      {traceOpen && toolUpdates.length > 0 && (
        <div
          className="font-mono"
          style={{
            padding: '0.55rem 0.75rem',
            background: 'var(--bg-inset)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-xs)',
            fontSize: '0.68rem',
            color: 'var(--text-secondary)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.25rem',
          }}
        >
          {toolUpdates.map((step, idx) => (
            <div key={idx} style={{ display: 'flex', gap: '0.5rem' }}>
              <span style={{ color: 'var(--sig-emerald)' }}>[{String(idx + 1).padStart(2, '0')}]</span>
              <span>{step}</span>
            </div>
          ))}
        </div>
      )}

      {report ? (
        <DossierReadout report={report} rawContent={message.content} />
      ) : message.content ? (
        <div
          className="cc-frame"
          style={{
            padding: '0.95rem 1.1rem',
            borderColor: message.status === 'error' ? 'var(--sig-red)' : 'var(--border-subtle)',
          }}
        >
          <MarkdownRenderer content={message.content} />
        </div>
      ) : isActiveStream ? null : (
        <div className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
          NO OUTPUT RECORDED
        </div>
      )}
    </div>
  );
}
