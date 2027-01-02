import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  PanelLeft,
  PanelRight,
  Radar,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  checkBackendHealth,
  deleteThread,
  getThread,
  importDemoThread,
  listThreads,
  streamAgentQuery,
  updateThread,
} from '../services/api';
import { MissionDeck } from '../components/cc/MissionDeck';
import { TelemetryInspector } from '../components/cc/TelemetryInspector';
import { ControlDeck } from '../components/cc/ControlDeck';
import { MessageLog } from '../components/cc/MessageLog';
import { ConfirmDialog } from '../components/cc/ConfirmDialog';

const DEMO_STORAGE_KEY = 'histeria-demo-messages';
const MAX_DOC_FILES = 3;
const MAX_DOC_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_DOC_EXTENSIONS = ['.pdf', '.txt', '.docx'];

const STARTER_DIRECTIVES = [
  { tag: 'TECH', label: 'AI Agent Breakthroughs', query: 'What are the biggest breakthroughs in AI agent systems recently? Search the web and cite primary sources.' },
  { tag: 'MARKET', label: 'Open-Source Reasoning LLMs', query: 'Compare leading open-source reasoning LLMs on benchmarks, license, and inference efficiency.' },
  { tag: 'SCIENCE', label: 'Quantum Error Correction', query: 'Summarize recent experimental milestones in quantum error correction with citations.' },
  { tag: 'SPACE', label: 'Launch Manifest Update', query: 'What is the current status of major orbital and lunar spaceflight missions this year?' },
];

function loadDemoMessages() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function formatDossierMarkdown(result) {
  if (typeof result === 'string') return result;
  if (!result || typeof result !== 'object') return '';
  const parts = [];
  if (result.answer) parts.push(result.answer);
  if (Array.isArray(result.key_points) && result.key_points.length > 0) {
    parts.push('### Key Points\n' + result.key_points.map((pt) => `- ${pt}`).join('\n'));
  }
  if (Array.isArray(result.sources) && result.sources.length > 0) {
    parts.push(
      '### Sources\n' +
        result.sources
          .map((s) => `- [${s.title || s.url}](${s.url})${s.relevance ? `: ${s.relevance}` : ''}`)
          .join('\n')
    );
  }
  if (Array.isArray(result.limitations) && result.limitations.length > 0) {
    parts.push('### Limitations\n' + result.limitations.map((l) => `- ${l}`).join('\n'));
  }
  return parts.join('\n\n');
}

function formatTime(isoOrNow) {
  const date = isoOrNow ? new Date(isoOrNow) : new Date();
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ConsolePage({ theme, onToggleTheme }) {
  const { threadId: routeThreadId } = useParams();
  const navigate = useNavigate();
  const { user, accessToken, usage, setUsage, isAuthenticated, signOut, refreshUsage } = useAuth();

  const [railOpen, setRailOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 1120 : true
  );
  const [healthData, setHealthData] = useState(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [latencyMs, setLatencyMs] = useState(null);

  const [threads, setThreads] = useState([]);
  const [threadSearch, setThreadSearch] = useState('');
  const [activeThreadId, setActiveThreadId] = useState(routeThreadId || null);
  const [activeThreadTitle, setActiveThreadTitle] = useState('New Research Run');
  const [messages, setMessages] = useState(() => (isAuthenticated ? [] : loadDemoMessages()));
  const [hasDemoToImport, setHasDemoToImport] = useState(() => loadDemoMessages().length > 0);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [purgeDemoOpen, setPurgeDemoOpen] = useState(false);

  const [inputQuery, setInputQuery] = useState('');
  const [attachedFiles, setAttachedFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState(null);
  const [activeStatus, setActiveStatus] = useState('');
  const [lastUsage, setLastUsage] = useState(null);
  const [lastClassification, setLastClassification] = useState(null);

  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [rateLimitMessage, setRateLimitMessage] = useState('');

  const abortRef = useRef(null);
  const endRef = useRef(null);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);

  const probeHealth = useCallback(async () => {
    const res = await checkBackendHealth();
    setBackendOnline(res.ok || res.degraded);
    setLatencyMs(res.latencyMs);
    setHealthData(res);
    return res;
  }, []);

  const loadThreads = useCallback(async () => {
    if (!isAuthenticated || !accessToken) {
      setThreads([]);
      return;
    }
    try {
      const data = await listThreads(accessToken, { q: threadSearch });
      setThreads(data.threads || []);
    } catch (err) {
      console.warn('Failed to list threads:', err);
    }
  }, [isAuthenticated, accessToken, threadSearch]);

  // Initial health probe (lightweight — no 10s aggressive polling)
  useEffect(() => {
    probeHealth();
  }, [probeHealth]);

  // Load persisted threads when signed in
  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  // Sync demo import availability when auth flips
  useEffect(() => {
    setHasDemoToImport(loadDemoMessages().length > 0);
  }, [isAuthenticated]);

  // Load thread messages when route changes
  useEffect(() => {
    let active = true;
    if (!isAuthenticated || !accessToken) {
      setActiveThreadId(null);
      setActiveThreadTitle('Demo Session');
      setMessages(loadDemoMessages());
      return () => {
        active = false;
      };
    }

    if (!routeThreadId) {
      setActiveThreadId(null);
      setActiveThreadTitle('New Research Run');
      setMessages([]);
      setLastUsage(null);
      setLastClassification(null);
      return () => {
        active = false;
      };
    }

    getThread(accessToken, routeThreadId)
      .then((detail) => {
        if (!active) return;
        setActiveThreadId(detail.id);
        setActiveThreadTitle(detail.title);
        setMessages(
          (detail.messages || []).map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            report: m.report_json,
            classification: m.classification_json,
            toolUpdates: m.tool_updates_json || [],
            attachments: m.attachments || [],
            status: m.status,
            timestamp: formatTime(m.created_at),
          }))
        );
        const lastAssistant = [...(detail.messages || [])].reverse().find((m) => m.role === 'assistant');
        setLastClassification(lastAssistant?.classification_json || null);
      })
      .catch(() => {
        if (active) navigate('/', { replace: true });
      });

    return () => {
      active = false;
    };
  }, [routeThreadId, isAuthenticated, accessToken, navigate]);

  // Persist demo messages locally
  useEffect(() => {
    if (isAuthenticated) return;
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(messages.slice(-12)));
    } catch {
    }
  }, [messages, isAuthenticated]);

  // Auto-scroll readout viewport
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeStatus]);

  // Live 429 cooldown ticker
  useEffect(() => {
    if (cooldownSeconds <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => {
        if (prev <= 1) {
          setRateLimitMessage('');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  // Live UTC quota reset countdown ticker inside usage state
  useEffect(() => {
    if (!usage?.reset_in_seconds) return undefined;
    const timer = setInterval(() => {
      setUsage((prev) =>
        prev && prev.reset_in_seconds > 0
          ? { ...prev, reset_in_seconds: prev.reset_in_seconds - 1 }
          : prev
      );
    }, 1000);
    return () => clearInterval(timer);
  }, [usage?.reset_in_seconds, setUsage]);

  const handleFileChange = (e) => {
    const incoming = Array.from(e.target.files || []);
    e.target.value = '';
    if (incoming.length === 0) return;

    setFileError('');
    const next = [...attachedFiles];
    for (const file of incoming) {
      if (next.length >= MAX_DOC_FILES) {
        setFileError(`Maximum ${MAX_DOC_FILES} documents per run.`);
        break;
      }
      const lower = file.name.toLowerCase();
      if (!ALLOWED_DOC_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
        setFileError(`Unsupported '${file.name}'. Allowed: PDF, TXT, DOCX.`);
        continue;
      }
      if (file.size > MAX_DOC_SIZE_BYTES) {
        setFileError(`'${file.name}' exceeds the 10MB limit.`);
        continue;
      }
      if (file.size === 0) {
        setFileError(`'${file.name}' is empty.`);
        continue;
      }
      if (!next.some((f) => f.name === file.name && f.size === file.size)) {
        next.push(file);
      }
    }
    setAttachedFiles(next);
  };

  const handleNewRun = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingMsgId(null);
    setActiveStatus('');
    setAttachedFiles([]);
    setFileError('');
    if (isAuthenticated) {
      navigate('/');
      setActiveThreadId(null);
      setActiveThreadTitle('New Research Run');
      setMessages([]);
      setLastUsage(null);
      setLastClassification(null);
    } else {
      setPurgeDemoOpen(true);
    }
  };

  const handleClearDemo = () => {
    localStorage.removeItem(DEMO_STORAGE_KEY);
    setMessages([]);
    setHasDemoToImport(false);
    setLastUsage(null);
    setLastClassification(null);
    setPurgeDemoOpen(false);
  };

  const handleImportDemo = async () => {
    const demoMsgs = loadDemoMessages();
    if (!demoMsgs.length || !accessToken) return;
    try {
      const imported = await importDemoThread(accessToken, demoMsgs);
      localStorage.removeItem(DEMO_STORAGE_KEY);
      setHasDemoToImport(false);
      await loadThreads();
      navigate(`/chat/${imported.id}`);
    } catch (err) {
      console.warn('Demo import failed:', err);
    }
  };

  const handleRenameThread = async (threadId, newTitle) => {
    if (!accessToken) return;
    const updated = await updateThread(accessToken, threadId, { title: newTitle });
    setThreads((prev) => prev.map((t) => (t.id === threadId ? updated : t)));
    if (threadId === activeThreadId) setActiveThreadTitle(updated.title);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || !accessToken) return;
    const targetId = pendingDelete.id;
    await deleteThread(accessToken, targetId);
    setPendingDelete(null);
    setThreads((prev) => prev.filter((t) => t.id !== targetId));
    if (targetId === activeThreadId) {
      navigate('/');
    }
  };

  const handleAbort = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setActiveStatus('Run aborted by operator.');
    setStreamingMsgId(null);
  };

  const handleSubmit = async () => {
    const query = inputQuery.trim();
    if (!query || isStreaming) return;

    const filesToSend = isAuthenticated ? [...attachedFiles] : [];
    const userMsgId = `user-${Date.now()}`;
    const botMsgId = `bot-${Date.now()}`;
    const stamp = formatTime();

    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: 'user',
        content: query,
        attachments: filesToSend.map((f) => ({ name: f.name, size: f.size })),
        timestamp: stamp,
      },
      {
        id: botMsgId,
        role: 'assistant',
        content: '',
        toolUpdates: [],
        timestamp: stamp,
      },
    ]);

    setInputQuery('');
    setAttachedFiles([]);
    setFileError('');
    setIsStreaming(true);
    setStreamingMsgId(botMsgId);
    setActiveStatus(filesToSend.length > 0 ? 'Extracting & validating documents…' : 'Initializing pipeline…');

    const controller = new AbortController();
    abortRef.current = controller;

    let createdThreadId = activeThreadId;

    await streamAgentQuery(
      query,
      {
        onThread: (meta) => {
          if (!meta?.id) return;
          createdThreadId = meta.id;
          setActiveThreadId(meta.id);
          setActiveThreadTitle(meta.title || 'Research Run');
          if (routeThreadId !== meta.id) {
            window.history.replaceState(null, '', `/chat/${meta.id}`);
          }
          loadThreads();
        },
        onClassification: (cls) => {
          setLastClassification(cls);
          setMessages((prev) =>
            prev.map((m) => (m.id === botMsgId ? { ...m, classification: cls } : m))
          );
        },
        onStatus: (statusText) => {
          setActiveStatus(statusText);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === botMsgId
                ? { ...m, toolUpdates: [...new Set([...(m.toolUpdates || []), statusText])] }
                : m
            )
          );
        },
        onToken: (chunk) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === botMsgId ? { ...m, content: m.content + chunk } : m))
          );
        },
        onResult: (result) => {
          const formatted = formatDossierMarkdown(result);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === botMsgId
                ? {
                    ...m,
                    content: formatted || JSON.stringify(result, null, 2),
                    report: typeof result === 'object' ? result : null,
                    status: 'completed',
                  }
                : m
            )
          );
        },
        onUsage: (info) => {
          setLastUsage(info);
          if (typeof info?.remaining_today === 'number') {
            setUsage((prev) =>
              prev
                ? {
                    ...prev,
                    queries_remaining: info.remaining_today,
                    queries_used: Math.max(0, (prev.queries_limit || 0) - info.remaining_today),
                  }
                : prev
            );
          }
        },
        onError: (err) => {
          setIsStreaming(false);
          setStreamingMsgId(null);
          setActiveStatus('');
          if (err?.status === 429) {
            const wait = err.retryAfter || 20;
            setCooldownSeconds(wait);
            setRateLimitMessage(err.message);
            // Remove the empty optimistic pair since the request was rejected before starting
            setMessages((prev) => prev.filter((m) => m.id !== userMsgId && m.id !== botMsgId));
            setInputQuery(query);
            refreshUsage();
            return;
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === botMsgId
                ? {
                    ...m,
                    status: 'error',
                    content: `**Execution Fault**\n\n${err?.message || 'Unknown error occurred.'}`,
                  }
                : m
            )
          );
          refreshUsage();
        },
        onDone: () => {
          setIsStreaming(false);
          setStreamingMsgId(null);
          setActiveStatus('');
          refreshUsage();
          if (createdThreadId && isAuthenticated) {
            loadThreads();
          }
        },
      },
      {
        files: filesToSend,
        threadId: activeThreadId,
        accessToken,
        signal: controller.signal,
      }
    );
  };

  const quotaExhausted = Boolean(usage && usage.queries_remaining <= 0);
  const maxPromptChars = usage?.max_prompt_chars ?? (isAuthenticated ? 4000 : 1000);
  const sourceCount = [...messages]
    .reverse()
    .find((m) => m.report?.sources?.length)?.report?.sources?.length || 0;

  return (
    <div className={`cc-shell ${inspectorOpen ? '' : 'cc-shell--no-inspector'}`}>
      <MissionDeck
        isOpen={railOpen}
        onClose={() => setRailOpen(false)}
        threads={threads}
        activeThreadId={activeThreadId}
        searchQuery={threadSearch}
        onSearchChange={setThreadSearch}
        onNewRun={handleNewRun}
        onSelectThread={(id) => navigate(`/chat/${id}`)}
        onRenameThread={handleRenameThread}
        onDeleteThread={(thread) => setPendingDelete(thread)}
        backendOnline={backendOnline}
        latencyMs={latencyMs}
        user={user}
        usage={usage}
        isAuthenticated={isAuthenticated}
        onSignOut={async () => {
          await signOut();
          navigate('/');
        }}
        theme={theme}
        onToggleTheme={onToggleTheme}
      />

      <main className="cc-main">
        {/* Top Command Bar */}
        <header className="cc-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
            <button
              type="button"
              className="cc-btn cc-btn--ghost cc-btn--icon cc-mobile-only"
              onClick={() => setRailOpen(true)}
              aria-label="Open mission log"
            >
              <PanelLeft size={15} />
            </button>

            <span className={`cc-chip ${isAuthenticated ? 'cc-chip--emerald' : 'cc-chip--amber'}`}>
              {isAuthenticated ? 'AUTHENTICATED' : 'DEMO MODE'}
            </span>

            <span
              className="font-display cc-desktop-only"
              style={{
                fontSize: '0.84rem',
                fontWeight: 600,
                letterSpacing: '0.04em',
                color: 'var(--text-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {activeThreadTitle}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            {isStreaming && (
              <span className="cc-chip cc-chip--amber">
                <span className="cc-led cc-led--amber cc-led--pulse" style={{ width: 5, height: 5 }} />
                LIVE
              </span>
            )}
            {!isAuthenticated && messages.length > 0 && (
              <button
                type="button"
                onClick={() => setPurgeDemoOpen(true)}
                className="cc-btn cc-btn--ghost"
                style={{ fontSize: '0.64rem', padding: '0.26rem 0.5rem' }}
              >
                <Trash2 size={12} /> Clear
              </button>
            )}
            <button
              type="button"
              className="cc-btn cc-btn--ghost cc-btn--icon"
              onClick={() => setInspectorOpen((prev) => !prev)}
              title="Toggle Telemetry Inspector"
              aria-label="Toggle Telemetry Inspector"
            >
              {inspectorOpen ? <PanelRight size={15} /> : <Activity size={15} />}
            </button>
          </div>
        </header>

        {/* Main Output Viewport */}
        <div className="cc-viewport">
          <div className="cc-viewport-inner">
            {!backendOnline && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.65rem 0.85rem',
                  background: 'var(--sig-red-dim)',
                  border: '1px solid var(--sig-red)',
                  borderRadius: 'var(--radius-xs)',
                  fontSize: '0.8rem',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--sig-red)' }}>
                  <AlertTriangle size={14} />
                  Backend link unavailable. Ensure the API server is running.
                </span>
                <button type="button" onClick={probeHealth} className="cc-btn" style={{ fontSize: '0.66rem', padding: '0.26rem 0.6rem' }}>
                  <RefreshCw size={11} /> Retry Link
                </button>
              </div>
            )}

            {isAuthenticated && hasDemoToImport && (
              <div
                className="cc-frame"
                style={{
                  padding: '0.65rem 0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  borderColor: 'var(--sig-cyan)',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Unsaved demo session detected in this browser. Import it into your account log?
                </span>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem(DEMO_STORAGE_KEY);
                      setHasDemoToImport(false);
                    }}
                    className="cc-btn cc-btn--ghost"
                    style={{ fontSize: '0.66rem', padding: '0.26rem 0.55rem' }}
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={handleImportDemo}
                    className="cc-btn cc-btn--engage"
                    style={{ fontSize: '0.66rem', padding: '0.26rem 0.6rem' }}
                  >
                    <Upload size={11} /> Import Run
                  </button>
                </div>
              </div>
            )}

            {messages.length === 0 ? (
              <div style={{ padding: '2.5rem 0.5rem', display: 'flex', flexDirection: 'column', gap: '1.6rem', alignItems: 'center', textAlign: 'center' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                  <span
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--sig-amber-dim)',
                      border: '1px solid var(--sig-amber)',
                      color: 'var(--sig-amber)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 0 28px var(--sig-amber-dim)',
                    }}
                  >
                    <Radar size={26} />
                  </span>
                  <h1 className="font-display" style={{ fontSize: '1.6rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase' }}>
                    Awaiting Research Directive
                  </h1>
                  <p style={{ maxWidth: 520, fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    Multi-stage autonomous research engine with live web search, structured dossier synthesis, and verified citations.
                  </p>
                </div>

                <div
                  style={{
                    width: '100%',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
                    gap: '0.6rem',
                    textAlign: 'left',
                  }}
                >
                  {STARTER_DIRECTIVES.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setInputQuery(item.query);
                        textareaRef.current?.focus();
                      }}
                      className="cc-frame"
                      style={{
                        padding: '0.8rem 0.9rem',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.35rem',
                        textAlign: 'left',
                        color: 'inherit',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="cc-chip cc-chip--cyan" style={{ fontSize: '0.56rem', padding: '0.08rem 0.32rem' }}>
                          {item.tag}
                        </span>
                        <ArrowUpRight size={13} color="var(--text-muted)" />
                      </div>
                      <div className="font-display" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                        {item.label}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                        {item.query.slice(0, 74)}…
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <MessageLog
                  key={msg.id}
                  message={msg}
                  isActiveStream={isStreaming && msg.id === streamingMsgId}
                  activeStatus={msg.id === streamingMsgId ? activeStatus : ''}
                />
              ))
            )}
            <div ref={endRef} />
          </div>
        </div>

        <ControlDeck
          inputQuery={inputQuery}
          onInputChange={setInputQuery}
          onSubmit={handleSubmit}
          onAbort={handleAbort}
          isStreaming={isStreaming}
          isAuthenticated={isAuthenticated}
          maxPromptChars={maxPromptChars}
          attachedFiles={attachedFiles}
          onFileChange={handleFileChange}
          onRemoveFile={(idx) => {
            setAttachedFiles((prev) => prev.filter((_, i) => i !== idx));
            setFileError('');
          }}
          fileError={fileError}
          onClearFileError={() => setFileError('')}
          fileInputRef={fileInputRef}
          textareaRef={textareaRef}
          cooldownSeconds={cooldownSeconds}
          rateLimitMessage={rateLimitMessage}
          quotaExhausted={quotaExhausted}
        />
      </main>

      {inspectorOpen && (
        <TelemetryInspector
          isOpen={inspectorOpen}
          onClose={() => setInspectorOpen(false)}
          usage={usage}
          isAuthenticated={isAuthenticated}
          lastUsage={lastUsage}
          lastClassification={lastClassification}
          sourceCount={sourceCount}
          attachedCount={attachedFiles.length}
          healthData={healthData}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        title="Delete Research Run?"
        message={`Permanently delete "${pendingDelete?.title || ''}" and all saved dossiers inside it?`}
        confirmLabel="Delete Run"
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmDialog
        isOpen={purgeDemoOpen}
        title="Clear Demo Session?"
        message="This removes the local demo transcript from this browser. Your daily demo quota stays unchanged."
        confirmLabel="Clear Log"
        onConfirm={handleClearDemo}
        onCancel={() => setPurgeDemoOpen(false)}
      />
    </div>
  );
}
