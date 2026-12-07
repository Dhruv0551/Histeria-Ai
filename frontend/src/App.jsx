import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { Send, Trash2, AlertTriangle, RefreshCw, Paperclip, FileText, X } from 'lucide-react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { MessageBubble } from './components/MessageBubble';
import { DocsPage } from './components/DocsPage';
import { checkBackendHealth, streamAgentQuery, API_BASE_URL } from './services/api';
import './index.css';
import './neo-style.css';

const MAX_DOC_FILES = 3;
const MAX_DOC_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_DOC_EXTENSIONS = ['.pdf', '.txt', '.docx'];

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function App() {
  const getInitialView = () => (window.location.hash === '#/docs' ? 'docs' : 'console');
  const [currentView, setCurrentView] = useState(getInitialView);
  const [healthData, setHealthData] = useState(null);
  const [latencyMs, setLatencyMs] = useState(null);

  const [messages, setMessages] = useState([
    {
      id: 'welcome-1',
      role: 'assistant',
      content: `⚡ **SYSTEM BOOT SEQUENCE COMPLETE.**\n\nWelcome to **HISTERIA.AI** — an autonomous research agent interface powered by LangChain ReAct loops and real-time web intelligence.\n\nType any inquiry below or select a rapid prompt to trigger real-time tool execution and streaming response!`,
      timestamp: 'SYSTEM INIT',
      toolUpdates: [],
    },
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [attachedFiles, setAttachedFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [backendOnline, setBackendOnline] = useState(false);
  const [activeNode, setActiveNode] = useState(null);

  const chatEndRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  const checkHealth = async () => {
    const res = await checkBackendHealth();
    setBackendOnline(res.ok);
    setLatencyMs(res.latencyMs);
    setHealthData(res);
    return res;
  };

  const handleNavigate = (view) => {
    setCurrentView(view);
    if (view === 'docs') {
      window.location.hash = '#/docs';
    } else {
      window.location.hash = '#/console';
    }
  };

  useEffect(() => {
    const handleHashChange = () => {
      if (window.location.hash === '#/docs') {
        setCurrentView('docs');
      } else {
        setCurrentView('console');
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    // Initial healthcheck on mount
    checkHealth();

    // Periodic healthcheck interval
    const interval = setInterval(checkHealth, 10000);

    // Hit healthcheck whenever window is focused or tab becomes visible
    const handleFocus = () => {
      checkHealth();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkHealth();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, activeNode]);

  const handleFileChange = (e) => {
    const incoming = Array.from(e.target.files || []);
    e.target.value = '';
    if (incoming.length === 0) return;

    setFileError('');
    const next = [...attachedFiles];

    for (const file of incoming) {
      if (next.length >= MAX_DOC_FILES) {
        setFileError(`Maximum ${MAX_DOC_FILES} documents allowed per query.`);
        break;
      }
      const lowerName = file.name.toLowerCase();
      const hasValidExt = ALLOWED_DOC_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
      if (!hasValidExt) {
        setFileError(`Unsupported file '${file.name}'. Only PDF, TXT, and DOCX are allowed.`);
        continue;
      }
      if (file.size > MAX_DOC_SIZE_BYTES) {
        setFileError(`File '${file.name}' exceeds the 10MB size limit.`);
        continue;
      }
      if (file.size === 0) {
        setFileError(`File '${file.name}' is empty.`);
        continue;
      }
      const isDuplicate = next.some((f) => f.name === file.name && f.size === file.size);
      if (!isDuplicate) {
        next.push(file);
      }
    }

    setAttachedFiles(next);
  };

  const handleRemoveFile = (index) => {
    setAttachedFiles((prev) => prev.filter((_, idx) => idx !== index));
    setFileError('');
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    const query = inputQuery.trim();
    if (!query || isStreaming) return;

    const filesToSend = [...attachedFiles];

    // Trigger healthcheck on Render whenever query is called
    checkHealth();

    const userMsgId = `user-${Date.now()}`;
    const assistantMsgId = `bot-${Date.now()}`;

    const newMessages = [
      ...messages,
      {
        id: userMsgId,
        role: 'user',
        content: query,
        attachments: filesToSend.map((f) => ({ name: f.name, size: f.size })),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
      {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        toolUpdates: [],
      },
    ];

    setMessages(newMessages);
    setInputQuery('');
    setAttachedFiles([]);
    setFileError('');
    setIsStreaming(true);
    setActiveNode(filesToSend.length > 0 ? 'Extracting & Analyzing Documents...' : 'Initializing LangGraph Agent...');

    try {
      await streamAgentQuery(query, {
        onToken: (token) => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsgId
                ? { ...msg, content: msg.content + token }
                : msg
            )
          );
        },
        onResult: (result) => {
          let formattedContent = '';
          if (typeof result === 'string') {
            formattedContent = result;
          } else if (result && typeof result === 'object') {
            const parts = [];
            if (result.answer) {
              parts.push(result.answer);
            }
            if (Array.isArray(result.key_points) && result.key_points.length > 0) {
              parts.push('### Key Points\n' + result.key_points.map((pt) => `- ${pt}`).join('\n'));
            }
            if (Array.isArray(result.sources) && result.sources.length > 0) {
              parts.push('### Sources\n' + result.sources.map((s) => `- [${s.title || s.url}](${s.url})${s.relevance ? `: ${s.relevance}` : ''}`).join('\n'));
            }
            if (Array.isArray(result.limitations) && result.limitations.length > 0) {
              parts.push('### Limitations\n' + result.limitations.map((lim) => `- ${lim}`).join('\n'));
            }
            formattedContent = parts.join('\n\n');
          }

          if (!formattedContent.trim()) {
            formattedContent = typeof result === 'object' && result?.answer
              ? result.answer
              : (typeof result === 'string' ? result : JSON.stringify(result, null, 2));
          }

          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsgId
                ? {
                    ...msg,
                    content: formattedContent,
                    report: typeof result === 'object' && result !== null ? result : null,
                  }
                : msg
            )
          );
        },
        onStatus: (nodeName) => {
          setActiveNode(`Executing: ${nodeName}`);
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsgId
                ? {
                    ...msg,
                    toolUpdates: [...new Set([...(msg.toolUpdates || []), nodeName])],
                  }
                : msg
            )
          );
        },
        onDone: () => {
          setIsStreaming(false);
          setActiveNode(null);
          try {
            confetti({
              particleCount: 25,
              spread: 60,
              origin: { y: 0.9 },
              colors: ['#ffee00', '#ff5277', '#00f0ff', '#10e060'],
            });
          } catch {
          }
        },
        onError: (err) => {
          setIsStreaming(false);
          setActiveNode(null);
          const errorText = typeof err === 'string' && err.trim().length > 0 ? err : 'Execution failed';
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsgId
                ? {
                    ...msg,
                    content: `⚠️ **Execution Error**\n\n${errorText}`,
                  }
                : msg
            )
          );
        },
      }, filesToSend);
    } catch (err) {
      setIsStreaming(false);
      setActiveNode(null);
      const errorMsg = err?.message || 'Failed to communicate with backend server';
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === assistantMsgId
            ? {
                ...msg,
                content: `⚠️ **Connection Error**\n\nCould not reach the backend API server at ${API_BASE_URL}.\n\nDetails: ${errorMsg}`,
              }
            : msg
        )
      );
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleClearChat = () => {
    if (window.confirm('Wipe mission log history?')) {
      setMessages([
        {
          id: 'welcome-reset',
          role: 'assistant',
          content: 'Chat session reset. Ready for new parameters.',
          timestamp: 'RESET',
          toolUpdates: [],
        },
      ]);
    }
  };

  return (
    <div
      style={{
        maxWidth: '1360px',
        margin: '0 auto',
        padding: '1rem',
        ...(currentView === 'docs'
          ? { minHeight: '100vh' }
          : { height: '100vh', overflow: 'hidden' }),
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Header
        backendOnline={backendOnline}
        currentView={currentView}
        onNavigate={handleNavigate}
        onTriggerHealthcheck={checkHealth}
        latencyMs={latencyMs}
      />

      {currentView === 'docs' ? (
        <DocsPage
          onBackToConsole={() => handleNavigate('console')}
          backendOnline={backendOnline}
          initialHealthData={healthData}
        />
      ) : (
        <>
          {!backendOnline && (
            <div
              className="neo-box bg-neo-pink"
              style={{
                marginBottom: '1rem',
                padding: '0.8rem 1.2rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                color: '#fff',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', fontWeight: 800 }}>
                <AlertTriangle size={22} color="#fff" />
                <div>
                  <span>BACKEND SERVICE NOT DETECTED AT {API_BASE_URL}</span>
                  <div style={{ fontSize: '0.78rem', opacity: 0.9, marginTop: '2px' }}>
                    Render instance may be asleep or starting up. Click retry or visit the Docs page to test telemetry.
                  </div>
                </div>
              </div>
              <button
                onClick={checkHealth}
                className="neo-btn bg-white"
                style={{ fontSize: '0.75rem', padding: '0.4rem 0.8rem' }}
              >
                <RefreshCw size={13} /> RETRY LINK
              </button>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              gap: '1.25rem',
              flex: 1,
              minHeight: 0,
              alignItems: 'stretch',
              flexDirection: 'row',
            }}
          >
            <Sidebar
              backendOnline={backendOnline}
              messageCount={messages.filter((m) => m.role === 'user').length}
              onSelectPrompt={(prompt) => {
                setInputQuery(prompt);
                textareaRef.current?.focus();
              }}
            />

            <main
              className="neo-box-xl bg-white"
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                backgroundColor: '#ffffff',
              }}
            >
              <div
                style={{
                  backgroundColor: '#ffee00',
                  borderBottom: '3px solid #0d0d0d',
                  padding: '0.75rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span className="neo-badge bg-black" style={{ color: '#00ff66' }}>
                    STREAM // REACT AGENT
                  </span>
                  <span style={{ fontWeight: 900, fontSize: '0.85rem' }}>
                    MISSION CONSOLE ACTIVE
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  {isStreaming && (
                    <span className="neo-badge bg-neo-pink">
                      <span className="pulse-dot" /> STREAMING CHUNKS
                    </span>
                  )}
                  <button
                    onClick={handleClearChat}
                    className="neo-btn bg-white"
                    style={{
                      padding: '0.25rem 0.6rem',
                      fontSize: '0.7rem',
                      borderWidth: '2px',
                      boxShadow: '2px 2px 0px #000',
                    }}
                    title="Clear Chat Logs"
                  >
                    <Trash2 size={13} /> PURGE
                  </button>
                </div>
              </div>

              {activeNode && (
                <div
                  style={{
                    backgroundColor: '#111',
                    color: '#00f0ff',
                    padding: '0.4rem 1.25rem',
                    borderBottom: '2px solid #0d0d0d',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <span className="pulse-dot" style={{ backgroundColor: '#00f0ff' }} />
                  <span>AGENT TRACE: {activeNode}</span>
                </div>
              )}

              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflowY: 'auto',
                  padding: '1.5rem',
                  backgroundColor: '#faf8f2',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {messages.map((message) => (
                  <MessageBubble key={message.id} message={message} />
                ))}
                <div ref={chatEndRef} />
              </div>

              <footer
                style={{
                  flexShrink: 0,
                  padding: '1.25rem',
                  borderTop: '3px solid #0d0d0d',
                  backgroundColor: '#ffffff',
                }}
              >
                {fileError && (
                  <div
                    className="neo-box bg-neo-pink"
                    style={{
                      marginBottom: '0.75rem',
                      padding: '0.5rem 0.75rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      color: '#fff',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <AlertTriangle size={15} />
                      <span>{fileError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFileError('')}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#fff',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}

                {attachedFiles.length > 0 && (
                  <div
                    style={{
                      marginBottom: '0.75rem',
                      padding: '0.6rem 0.75rem',
                      backgroundColor: '#f4f4f0',
                      border: '2px solid #0d0d0d',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <span className="neo-badge bg-neo-cyan" style={{ fontSize: '0.68rem' }}>
                      DOCS: {attachedFiles.length}/{MAX_DOC_FILES}
                    </span>
                    {attachedFiles.map((file, idx) => (
                      <div
                        key={`${file.name}-${file.size}`}
                        className="neo-badge bg-white"
                        style={{
                          fontSize: '0.72rem',
                          textTransform: 'none',
                          gap: '0.4rem',
                        }}
                      >
                        <FileText size={13} />
                        <span>{file.name}</span>
                        <span style={{ opacity: 0.65, fontFamily: 'var(--font-mono)' }}>
                          ({formatBytes(file.size)})
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(idx)}
                          disabled={isStreaming}
                          title="Remove document"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                            padding: 0,
                            display: 'flex',
                            alignItems: 'center',
                          }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                    {!inputQuery.trim() && (
                      <span
                        className="neo-badge bg-neo-yellow"
                        style={{ fontSize: '0.66rem', marginLeft: 'auto' }}
                      >
                        PROMPT REQUIRED TO RESEARCH DOCS
                      </span>
                    )}
                  </div>
                )}

                <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '0.75rem' }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.txt,.docx"
                    multiple
                    onChange={handleFileChange}
                    style={{ display: 'none' }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isStreaming || attachedFiles.length >= MAX_DOC_FILES}
                    className="neo-btn bg-neo-cyan"
                    title="Attach up to 3 PDF, TXT, or DOCX files (max 10MB each)"
                    style={{
                      padding: '0 0.9rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.15rem',
                      minWidth: '72px',
                    }}
                  >
                    <Paperclip size={17} />
                    <span
                      style={{
                        fontSize: '0.62rem',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 800,
                      }}
                    >
                      {attachedFiles.length}/{MAX_DOC_FILES}
                    </span>
                  </button>

                  <div style={{ flex: 1, position: 'relative' }}>
                    <textarea
                      ref={textareaRef}
                      value={inputQuery}
                      onChange={(e) => setInputQuery(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder={
                        attachedFiles.length > 0
                          ? 'Prompt required: what do you want to research from your attached docs?'
                          : 'Dispatch query or instruction to the agent (Shift+Enter for newline)...'
                      }
                      rows={2}
                      disabled={isStreaming}
                      className="neo-input"
                      style={{
                        resize: 'none',
                        fontWeight: 600,
                        fontSize: '0.92rem',
                        lineHeight: 1.4,
                      }}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isStreaming || !inputQuery.trim()}
                    className="neo-btn bg-neo-yellow"
                    style={{
                      padding: '0 1.6rem',
                      fontSize: '0.95rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.2rem',
                      minWidth: '120px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Send size={16} />
                      <span>TRANSMIT</span>
                    </div>
                    <span
                      style={{
                        fontSize: '0.62rem',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 700,
                        opacity: 0.8,
                      }}
                    >
                      [ENTER ↵]
                    </span>
                  </button>
                </form>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginTop: '0.6rem',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#666',
                  }}
                >
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <span className="neo-badge bg-neo-cyan" style={{ fontSize: '0.65rem', padding: '0.1rem 0.4rem' }}>
                      HINT
                    </span>
                    <span>Queries automatically invoke search_tool when current data is required.</span>
                  </div>
                  <div style={{ fontFamily: 'var(--font-mono)' }}>
                    VITE + REACT 19 // SSE STREAMING
                  </div>
                </div>
              </footer>
            </main>
          </div>
        </>
      )}
    </div>
  );
}
