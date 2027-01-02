export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'
).replace(/\/+$/, '');

function authHeaders(accessToken, extra = {}) {
  const headers = { ...extra };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

async function parseErrorResponse(res) {
  let detail = `HTTP ${res.status}: ${res.statusText || 'Request failed'}`;
  let code = null;
  let retryAfter = null;

  const retryHeader = res.headers.get('Retry-After');
  if (retryHeader) {
    const parsed = parseInt(retryHeader, 10);
    if (!Number.isNaN(parsed)) retryAfter = parsed;
  }

  try {
    const data = await res.json();
    if (data?.detail) {
      if (typeof data.detail === 'string') {
        detail = data.detail;
      } else if (typeof data.detail === 'object') {
        detail = data.detail.message || JSON.stringify(data.detail);
        code = data.detail.code || null;
        if (typeof data.detail.retry_after === 'number') {
          retryAfter = data.detail.retry_after;
        }
      }
    }
  } catch {
  }

  const err = new Error(detail);
  err.status = res.status;
  err.code = code;
  err.retryAfter = retryAfter;
  return err;
}

export async function checkBackendHealth(targetUrl = API_BASE_URL) {
  const startTime = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const cleanUrl = (targetUrl || API_BASE_URL).replace(/\/+$/, '');
    const res = await fetch(`${cleanUrl}/health/ready`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startTime;
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok,
      degraded: res.status === 503,
      status: res.status,
      latencyMs,
      data,
      checkedAt: new Date().toISOString(),
      url: cleanUrl,
    };
  } catch (err) {
    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startTime;
    const isTimeout = err.name === 'AbortError';
    return {
      ok: false,
      degraded: false,
      status: isTimeout ? 408 : 0,
      latencyMs,
      error: isTimeout ? 'Backend probe timed out after 12s' : err.message,
      checkedAt: new Date().toISOString(),
      url: targetUrl || API_BASE_URL,
    };
  }
}

export async function fetchAuthConfig() {
  const res = await fetch(`${API_BASE_URL}/auth/config`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function fetchCurrentUser(accessToken) {
  const res = await fetch(`${API_BASE_URL}/auth/me`, {
    method: 'GET',
    credentials: 'include',
    headers: authHeaders(accessToken),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function fetchUsage(accessToken) {
  const res = await fetch(`${API_BASE_URL}/usage`, {
    method: 'GET',
    credentials: 'include',
    headers: authHeaders(accessToken),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function listThreads(accessToken, { q = '', includeArchived = false } = {}) {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (includeArchived) params.set('include_archived', 'true');
  const qs = params.toString();
  const res = await fetch(`${API_BASE_URL}/threads${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    credentials: 'include',
    headers: authHeaders(accessToken),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function createThread(accessToken, title = null) {
  const res = await fetch(`${API_BASE_URL}/threads`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(accessToken, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(title ? { title } : {}),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function getThread(accessToken, threadId) {
  const res = await fetch(`${API_BASE_URL}/threads/${threadId}`, {
    method: 'GET',
    credentials: 'include',
    headers: authHeaders(accessToken),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function updateThread(accessToken, threadId, payload) {
  const res = await fetch(`${API_BASE_URL}/threads/${threadId}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: authHeaders(accessToken, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function deleteThread(accessToken, threadId) {
  const res = await fetch(`${API_BASE_URL}/threads/${threadId}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: authHeaders(accessToken),
  });
  if (!res.ok && res.status !== 204) throw await parseErrorResponse(res);
}

export async function importDemoThread(accessToken, messages, title = null) {
  const payload = {
    title: title || undefined,
    messages: messages
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content?.trim())
      .slice(0, 20)
      .map((m) => ({
        role: m.role,
        content: m.content,
        report_json: m.report || m.report_json || null,
        tool_updates_json: m.toolUpdates || m.tool_updates_json || null,
      })),
  };
  const res = await fetch(`${API_BASE_URL}/threads/import`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(accessToken, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function streamAgentQuery(
  query,
  callbacks,
  { files = [], threadId = null, accessToken = null, signal = undefined } = {}
) {
  const {
    onToken,
    onResult,
    onStatus,
    onClassification,
    onThread,
    onUsage,
    onDone,
    onError,
  } = callbacks || {};

  let finished = false;
  const finishOnce = () => {
    if (!finished) {
      finished = true;
      onDone?.();
    }
  };

  try {
    const hasFiles = Array.isArray(files) && files.length > 0;
    let response;

    if (hasFiles) {
      const formData = new FormData();
      formData.append('query', query);
      if (threadId) formData.append('thread_id', threadId);
      for (const file of files) {
        formData.append('files', file);
      }
      response = await fetch(`${API_BASE_URL}/query-with-docs`, {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(accessToken),
        body: formData,
        signal,
      });
    } else {
      const body = { query };
      if (threadId) body.thread_id = threadId;
      response = await fetch(`${API_BASE_URL}/query`, {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(body),
        signal,
      });
    }

    if (!response.ok) {
      const err = await parseErrorResponse(response);
      onError?.(err);
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    const handleLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data: ')) return;
      const jsonStr = trimmed.slice(6);
      try {
        const parsed = JSON.parse(jsonStr);
        if (parsed.type === 'token') onToken?.(parsed.content);
        else if (parsed.type === 'result') onResult?.(parsed.content);
        else if (parsed.type === 'status') onStatus?.(parsed.content);
        else if (parsed.type === 'classification') onClassification?.(parsed.content);
        else if (parsed.type === 'thread') onThread?.(parsed.content);
        else if (parsed.type === 'usage') onUsage?.(parsed.content);
        else if (parsed.type === 'error') onError?.(new Error(parsed.content || 'Execution failed'));
        else if (parsed.type === 'done') finishOnce();
      } catch (err) {
        console.warn('Failed to parse SSE event:', jsonStr, err);
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';
      for (const block of blocks) {
        handleLine(block);
      }
    }

    if (buffer.trim()) handleLine(buffer);
    finishOnce();
  } catch (err) {
    if (err.name === 'AbortError') {
      finishOnce();
      return;
    }
    onError?.(err);
  }
}
