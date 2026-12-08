import React from 'react';
import { Terminal, Zap, Search, Activity, Cpu, FileText, X } from 'lucide-react';

export function Sidebar({
  backendOnline,
  messageCount,
  onSelectPrompt,
  isOpen = false,
  onClose,
}) {
  const samplePrompts = [
    {
      label: '⚡ Tech Landscape 2026',
      query: 'What are the biggest breakthroughs in AI agent systems in 2026? Search web.',
    },
    {
      label: '🔍 Market Intelligence',
      query: 'Search for recent advances in open-source LLMs and reasoning agents.',
    },
    {
      label: '🧬 Deep Synthesis',
      query: 'Explain quantum error mitigation advances and how search tools verify the data.',
    },
    {
      label: '🚀 Quick Reality Check',
      query: 'What is the current status of space exploration missions this year?',
    },
  ];

  return (
    <>
      <div
        className={`sidebar-backdrop ${isOpen ? 'is-open' : ''}`}
        onClick={() => onClose?.()}
        aria-hidden="true"
      />
      <aside className={`neo-box-lg bg-white sidebar-panel ${isOpen ? 'is-open' : ''}`}>
        <div
          className="mobile-only-btn"
          style={{
            justifyContent: 'space-between',
            alignItems: 'center',
            width: '100%',
            paddingBottom: '0.5rem',
            borderBottom: '2px solid var(--neo-border)',
          }}
        >
          <span style={{ fontWeight: 900, fontSize: '0.85rem', letterSpacing: '0.06em' }}>
            SYSTEM PANEL
          </span>
          <button
            type="button"
            onClick={() => onClose?.()}
            className="neo-btn bg-neo-pink"
            style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}
            aria-label="Close sidebar"
          >
            <X size={14} />
            <span>CLOSE</span>
          </button>
        </div>

        <div
          className="neo-box bg-neo-yellow"
          style={{ padding: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}
        >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 900, fontSize: '0.85rem' }}>
            <Activity size={16} /> SYSTEM TELEMETRY
          </div>
          <span className={`neo-badge ${backendOnline ? 'bg-neo-lime' : 'bg-neo-pink'}`}>
            <span className="pulse-dot" style={{ backgroundColor: backendOnline ? '#10e060' : '#ff5277' }} />
            {backendOnline ? 'ONLINE' : 'OFFLINE'}
          </span>
        </div>

        <div
          style={{
            backgroundColor: '#0d0d0d',
            color: '#00ff66',
            padding: '0.5rem 0.7rem',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.72rem',
            border: '2px solid #000',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.3rem',
          }}
        >
          <div>GRAPH: LANGCHAIN AGENTS</div>
          <div>SEARCH: TAVILY INTELLIGENCE</div>
          <div>SSE: TEXT/EVENT-STREAM</div>
        </div>
      </div>

      <div>
        <div
          style={{
            fontSize: '0.8rem',
            fontWeight: 900,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            marginBottom: '0.6rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <Cpu size={15} /> Active Tools
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div
            className="neo-box"
            style={{
              padding: '0.6rem 0.8rem',
              backgroundColor: 'var(--surface-blue)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Search size={15} />
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.8rem' }}>search_tool</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Tavily Live Web Engine</div>
              </div>
            </div>
            <span className="neo-badge bg-neo-cyan" style={{ fontSize: '0.65rem' }}>LIVE</span>
          </div>

          <div
            className="neo-box"
            style={{
              padding: '0.6rem 0.8rem',
              backgroundColor: 'var(--surface-pink)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Zap size={15} />
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.8rem' }}>ReAct Cycle</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Reasoning & Action Loop</div>
              </div>
            </div>
            <span className="neo-badge bg-neo-lime" style={{ fontSize: '0.65rem' }}>READY</span>
          </div>

          <div
            className="neo-box"
            style={{
              padding: '0.6rem 0.8rem',
              backgroundColor: 'var(--surface-green)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <FileText size={15} />
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.8rem' }}>doc_extractor</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>PDF, DOCX, TXT & Scan OCR</div>
              </div>
            </div>
            <span className="neo-badge bg-neo-lime" style={{ fontSize: '0.65rem' }}>READY</span>
          </div>
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            fontSize: '0.8rem',
            fontWeight: 900,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            marginBottom: '0.6rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <Terminal size={15} /> Rapid Prompts
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          {samplePrompts.map((p, idx) => (
            <button
              key={idx}
              onClick={() => onSelectPrompt(p.query)}
              className="neo-btn bg-white"
              style={{
                fontSize: '0.75rem',
                textAlign: 'left',
                justifyContent: 'flex-start',
                padding: '0.6rem 0.8rem',
                textTransform: 'none',
                fontWeight: 700,
                lineHeight: 1.3,
              }}
            >
              <div>
                <div style={{ fontWeight: 800, color: 'var(--text-main)' }}>{p.label}</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {p.query.slice(0, 42)}...
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div
        className="neo-box bg-neo-purple"
        style={{
          padding: '0.7rem 0.9rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <span style={{ fontWeight: 800, fontSize: '0.75rem', color: '#fff' }}>TOTAL QUERIES</span>
        <span
          className="neo-badge bg-white"
          style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}
        >
          {messageCount}
        </span>
      </div>
    </aside>
    </>
  );
}
