import React from 'react';
import { Skull, Radio, BookOpen, Terminal, Sun, Moon, PanelLeft } from 'lucide-react';

export function Header({
  backendOnline,
  currentView = 'console',
  onNavigate,
  onTriggerHealthcheck,
  latencyMs,
  theme = 'light',
  onToggleTheme,
  onToggleSidebar,
}) {
  return (
    <header style={{ marginBottom: '1rem', width: '100%', flexShrink: 0 }}>
      <div
        style={{
          backgroundColor: '#0d0d0d',
          color: '#ffee00',
          border: '2px solid var(--neo-border)',
          padding: '0.35rem 0',
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          fontSize: '0.75rem',
          fontWeight: 900,
          fontFamily: 'var(--font-mono)',
          letterSpacing: '0.12em',
        }}
      >
        <div className="animate-marquee">
          <span>
            ⚠️ HISTERIA AGENTIC SYSTEM ACTIVE // LANGGRAPH POWERED // TAVILY REALTIME SEARCH // ⚡ HIGH VELOCITY STREAMING // CORS ENABLED // 
          </span>
          <span>
            ⚠️ HISTERIA AGENTIC SYSTEM ACTIVE // LANGGRAPH POWERED // TAVILY REALTIME SEARCH // ⚡ HIGH VELOCITY STREAMING // CORS ENABLED // 
          </span>
        </div>
      </div>

      <div className="neo-box-lg bg-white header-card">
        <div
          onClick={() => onNavigate?.('console')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.8rem',
            cursor: 'pointer',
          }}
          title="Return to Mission Console"
        >
          <div
            className="neo-box bg-neo-yellow"
            style={{
              width: '44px',
              height: '44px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Skull size={26} strokeWidth={2.6} />
          </div>
          <div>
            <div className="header-brand-title">
              HISTERIA<span style={{ color: '#ff5277' }}>.AI</span>
            </div>
            <div className="header-brand-sub">
              AUTONOMOUS RESEARCH AGENT
            </div>
          </div>
        </div>

        <div className="header-actions">
          {currentView !== 'docs' && (
            <button
              type="button"
              onClick={() => onToggleSidebar?.()}
              className="neo-btn bg-white mobile-only-btn"
              style={{
                padding: '0.4rem 0.7rem',
                fontSize: '0.75rem',
              }}
              title="Open Tools & Rapid Prompts"
            >
              <PanelLeft size={14} />
              <span>TOOLS</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onTriggerHealthcheck?.()}
            className={`neo-badge ${backendOnline ? 'bg-neo-lime' : 'bg-neo-pink'}`}
            style={{
              padding: '0.4rem 0.8rem',
              fontSize: '0.75rem',
              cursor: 'pointer',
              border: '2px solid var(--neo-border)',
            }}
            title="Click to probe Render healthcheck now"
          >
            <Radio size={14} className={backendOnline ? 'pulse-dot' : ''} />
            <span>RENDER API: {backendOnline ? 'ONLINE' : 'CONNECTING / SLEEPING'}</span>
            {latencyMs != null && backendOnline && (
              <span style={{ opacity: 0.8, fontSize: '0.7rem' }}>({latencyMs}ms)</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleTheme?.()}
            className="neo-btn bg-white"
            style={{
              padding: '0.4rem 0.75rem',
              fontSize: '0.75rem',
            }}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            <span>{theme === 'dark' ? 'LIGHT' : 'DARK'}</span>
          </button>

          {currentView === 'docs' ? (
            <button
              type="button"
              onClick={() => onNavigate?.('console')}
              className="neo-btn bg-neo-yellow"
              style={{
                padding: '0.4rem 0.8rem',
                fontSize: '0.75rem',
                color: '#0d0d0d',
              }}
            >
              <Terminal size={14} />
              <span>MISSION CONSOLE</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate?.('docs')}
              className="neo-btn bg-neo-cyan"
              style={{
                padding: '0.4rem 0.8rem',
                fontSize: '0.75rem',
                color: '#0d0d0d',
              }}
            >
              <BookOpen size={14} />
              <span>DOCS</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
