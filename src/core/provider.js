const LIMIT_ALIASES = {
  context_window: ['context_window', 'context_length', 'max_context_length', 'max_model_len'],
  max_output_tokens: ['max_output_tokens', 'max_completion_tokens', 'max_output_length', 'max_tokens']
};

const STRUCTURAL_PARAM_KEYS = ['model', 'messages', 'stream', 'reasoning_effort'];

export const DEFAULT_TIMEOUT_MS = 300_000;
export const STREAM_IDLE_TIMEOUT_MS = 60_000;
export const STREAM_MAX_DURATION_MS = 1_800_000;

export const CONTEXT_WINDOW_OPTIONS = [
  { label: '128K', value: 131072 },
  { label: '256K', value: 262144 },
  { label: '512K', value: 524288 },
  { label: '1M', value: 1048576 }
];

export const MAX_OUTPUT_OPTIONS = [
  { label: '16K', value: 16384 },
  { label: '32K', value: 32768 },
  { label: '64K', value: 65536 },
  { label: '128K', value: 131072 }
];

export const REASONING_OPTIONS = [
  { label: '关', value: 'off' },
  { label: '低', value: 'low' },
  { label: '中', value: 'medium' },
  { label: '高', value: 'high' },
  { label: '超高', value: 'xhigh' }
];

export const DEFAULT_RUN_PARAMETERS = {
  context_window: 131072,
  max_output_tokens: 16384,
  reasoning_effort: 'off',
  stream: false,
  custom: {}
};

export const RESERVED_PARAM_KEYS = ['model', 'messages', 'stream', 'max_tokens', 'max_completion_tokens', 'reasoning_effort'];

export function normalize_endpoint(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('接口地址无效'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('请填写不含凭证、查询或片段的 HTTP 或 HTTPS 接口基址');
  }
  return url.href.replace(/\/+$/, '');
}

export function cancelled_error() {
  const error = new Error('请求已取消');
  error.name = 'AbortError';
  error.cancelled = true;
  return error;
}

function timeout_error() {
  const error = new Error('接口请求超时');
  error.name = 'TimeoutError';
  error.timeout = true;
  return error;
}

function idle_error() {
  const error = new Error(`流式响应中断，已 ${STREAM_IDLE_TIMEOUT_MS / 1000} 秒无数据`);
  error.name = 'TimeoutError';
  error.timeout = true;
  error.idle = true;
  return error;
}

function request_error(message, status = 0) {
  return Object.assign(new Error(message), {
    status, retryable: !status || status === 408 || status === 429 || status >= 500
  });
}

export function is_cancelled(error) {
  return error?.cancelled === true;
}

function open_request(fetcher, endpoint, key, path, body, options = {}) {
  const { signal, timeout_ms = DEFAULT_TIMEOUT_MS, idle_timeout_ms = null } = options ?? {};
  if (signal?.aborted) throw cancelled_error();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(timeout_error()), timeout_ms);
  let idle_timer;
  let hard_timer;
  function touch() {
    if (!idle_timeout_ms || controller.signal.aborted) return;
    clearTimeout(idle_timer);
    idle_timer = setTimeout(() => controller.abort(idle_error()), idle_timeout_ms);
  }
  touch();
  const forward_abort = () => controller.abort(cancelled_error());
  signal?.addEventListener('abort', forward_abort, { once: true });
  const headers = { Accept: body?.stream ? 'text/event-stream' : 'application/json' };
  if (options?.idempotency_key) headers['Idempotency-Key'] = options.idempotency_key;
  if (key) headers.Authorization = `Bearer ${key}`;
  if (body) headers['Content-Type'] = 'application/json';
  return {
    controller,
    touch,
    async wait(promise) {
      const current = controller.signal;
      current.throwIfAborted();
      let abort;
      const stopped = new Promise((resolve, reject) => {
        abort = () => reject(current.reason);
        current.addEventListener('abort', abort, { once: true });
      });
      try { return await Promise.race([promise, stopped]); }
      finally { current.removeEventListener('abort', abort); }
    },
    send: () => fetcher(`${endpoint}/${path}`, {
      headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      credentials: endpoint === '/api' ? 'same-origin' : 'omit', redirect: 'error', signal: controller.signal
    }),
    close() {
      clearTimeout(timer);
      clearTimeout(hard_timer);
      clearTimeout(idle_timer);
      signal?.removeEventListener('abort', forward_abort);
    },
    limit(ms) {
      clearTimeout(timer);
      hard_timer = setTimeout(() => controller.abort(timeout_error()), ms);
    }
  };
}

async function send_request(pending) {
  let response;
  try {
    response = await pending.wait(pending.send());
  } catch {
    throw pending.controller.signal.reason ?? request_error('接口连接失败，请检查地址、网络和跨域配置');
  }
  if (!response.ok) throw request_error(`接口请求失败，HTTP ${response.status}`, response.status);
  return response;
}

export async function request(fetcher, endpoint, key, path, body, options = {}) {
  const pending = open_request(fetcher, endpoint, key, path, body, options);
  try {
    const response = await send_request(pending);
    options?.on_response?.(response.status);
    try {
      return await pending.wait(response.json());
    } catch (error) {
      throw pending.controller.signal.reason ?? (error instanceof TypeError ? request_error('响应传输中断') : new Error('接口未返回有效 JSON'));
    }
  } finally {
    pending.close();
  }
}

function response_error(message, error_type, finish_reason = null) {
  return Object.assign(new Error(message), { error_type, finish_reason });
}

export function stream_line_content(line) {
  const text = typeof line === 'string' ? line.trim() : '';
  if (!text.startsWith('data:')) return null;
  const payload = text.slice(5).trim();
  if (payload === '[DONE]') return { done: true, content: '' };
  if (!payload) return null;
  let parsed;
  try { parsed = JSON.parse(payload); } catch { return null; }
  if (parsed?.error) throw response_error('流式接口返回异常', 'invalid_response');
  if (!Array.isArray(parsed?.choices)) return null;
  const choice = parsed.choices[0];
  const reason = choice?.finish_reason;
  const invalid = message => response_error(message, 'invalid_response', typeof reason === 'string' ? reason : null);
  if (!choice && parsed.choices.length) throw invalid('流式内容格式无效');
  if (choice && (typeof choice !== 'object' || (choice.index != null && choice.index !== 0) ||
    (reason != null && typeof reason !== 'string') || (choice.delta == null && reason == null))) throw invalid('流式内容格式无效');
  const delta = choice?.delta;
  const content = delta?.content;
  if (delta?.refusal || (content != null && typeof content !== 'string' && !Array.isArray(content))) {
    throw invalid('流式内容异常');
  }
  if (Array.isArray(content) && content.some(part => typeof part?.text !== 'string')) throw invalid('流式内容片段无效');
  const value = Array.isArray(content)
    ? content.map(part => part?.text ?? '').join('')
    : typeof content === 'string' ? content : '';
  const reasoning = delta?.reasoning_content ?? delta?.reasoning;
  const thinking = Array.isArray(reasoning)
    ? reasoning.map(part => part?.text ?? '').join('')
    : typeof reasoning === 'string' ? reasoning : '';
  const piece = { done: false, content: value };
  if (typeof reason === 'string') piece.finish_reason = reason;
  if (thinking) piece.thinking = true;
  return piece;
}

async function read_lines(response, handle, pending) {
  const body = response?.body;
  if (typeof body?.getReader !== 'function') {
    const raw = typeof response?.text === 'function' ? await pending.wait(response.text()) : '';
    pending.touch();
    for (const line of raw.split('\n')) {
      if (handle(line)) return;
    }
    return;
  }
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '';
  try {
    while (true) {
      const chunk = await pending.wait(reader.read());
      pending.touch();
      buffer += decoder.decode(chunk.value, { stream: !chunk.done });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) if (handle(line)) return;
      if (chunk.done) {
        if (buffer) handle(buffer);
        return;
      }
    }
  } finally {
    reader.cancel?.()?.catch?.(() => {});
  }
}

export async function request_stream(fetcher, endpoint, key, path, body, options = {}) {
  const { on_progress } = options ?? {};
  const idle_timeout_ms = options?.content_timeout_ms ?? options?.idle_timeout_ms ?? STREAM_IDLE_TIMEOUT_MS;
  const pending = open_request(fetcher, endpoint, key, path, body, { ...options, idle_timeout_ms });
  let stream_done = false;
  let finish_reason = null;
  let error_type = 'request_failed';
  let phase = 'waiting';
  try {
    const response = await send_request(pending);
    options?.on_response?.(response.status);
    pending.limit(STREAM_MAX_DURATION_MS);
    error_type = 'interrupted';
    let text = '';
    const handle = line => {
      if (/^event:\s*error\s*$/i.test(line.trim())) {
        options?.on_frame?.('error', line.length);
        throw response_error('流式接口返回异常', 'invalid_response');
      }
      let piece;
      try {
        piece = stream_line_content(line);
      } catch (error) {
        options?.on_frame?.('error', line.length);
        throw error;
      }
      if (!piece) {
        if (/^\s*data:\s*\S/.test(line)) options?.on_frame?.('ignored', line.length);
        return false;
      }
      const kind = piece.done ? 'done' : piece.finish_reason != null ? 'finish' : piece.content ? 'content' : piece.thinking ? 'thinking' : 'metadata';
      options?.on_frame?.(kind, line.length);
      if (piece.done) {
        stream_done = true;
        return true;
      }
      if (finish_reason != null && (piece.content || piece.finish_reason != null)) {
        throw response_error('结束后仍收到内容或结束原因', 'invalid_response');
      }
      finish_reason ??= piece.finish_reason ?? null;
      if (piece.content) {
        text += piece.content;
        phase = 'streaming';
      } else if (piece.thinking && phase !== 'streaming') {
        phase = 'thinking';
      }
      if ((piece.content || piece.thinking) && typeof on_progress === 'function') on_progress(text.length, phase);
      return false;
    };
    try {
      await read_lines(response, handle, pending);
    } catch (error) {
      throw pending.controller.signal.reason ?? (error instanceof TypeError ? new Error('流式响应读取失败') : error);
    }
    if (finish_reason === 'length') throw response_error('流式响应异常结束：length', 'truncated');
    if (!stream_done) throw new Error('流式响应缺少结束标志');
    error_type = 'invalid_response';
    if (finish_reason && finish_reason !== 'stop') throw new Error(`流式响应异常结束：${finish_reason}`);
    if (!text.trim()) throw new Error('流式响应内容为空');
    return { choices: [{ message: { content: text } }] };
  } catch (failure) {
    const error = failure instanceof Error ? failure : new Error('流式响应读取失败');
    throw Object.assign(error, {
      stream_done, finish_reason: finish_reason ?? error.finish_reason ?? null,
      error_type: error.timeout ? 'timeout' : error.error_type ?? error_type
    });
  } finally {
    pending.close();
  }
}

function positive_integer(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function is_plain_object(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function read_models(payload) {
  if (!Array.isArray(payload?.data)) throw new Error('接口未返回模型列表');
  const models = new Map();
  for (const item of payload.data) {
    if (typeof item?.id !== 'string' || !item.id.trim() || models.has(item.id)) continue;
    const model = { id: item.id, name: typeof item.name === 'string' ? item.name : item.id };
    for (const [key, aliases] of Object.entries(LIMIT_ALIASES)) {
      const fallback = key === 'max_output_tokens' ? positive_integer(item.top_provider?.max_completion_tokens) : null;
      model[key] = aliases.map(alias => positive_integer(item[alias])).find(number => number !== null) ?? fallback;
    }
    models.set(item.id, model);
  }
  return [...models.values()];
}

export function completion_body(model, settings) {
  const run = is_plain_object(settings?.run_parameters) ? settings.run_parameters : DEFAULT_RUN_PARAMETERS;
  const custom = is_plain_object(run.custom) ? run.custom : {};
  const max_output_tokens = positive_integer(run.max_output_tokens);
  if (max_output_tokens === null) throw new Error('最大输出长度须为正整数');
  const body = { model: model.id, messages: [{ role: 'user', content: settings?.prompt }], stream: run.stream === true };
  for (const [key, value] of Object.entries(custom)) {
    if (!STRUCTURAL_PARAM_KEYS.includes(key)) body[key] = value;
  }
  if (!Object.hasOwn(custom, 'max_tokens') && !Object.hasOwn(custom, 'max_completion_tokens')) {
    body.max_tokens = max_output_tokens;
  }
  if (typeof run.reasoning_effort === 'string' && run.reasoning_effort !== 'off') {
    body.reasoning_effort = run.reasoning_effort;
  }
  return body;
}

export function extract_html(payload) {
  const choice = payload?.choices?.[0];
  if (payload?.error || choice?.message?.refusal || payload?.stream_done === false || (payload?.stream_done && !choice?.finish_reason) ||
    (choice?.finish_reason != null && choice.finish_reason !== 'stop')) throw new Error('响应异常结束');
  const content = choice?.message?.content;
  if (Array.isArray(content) && content.some(part => typeof part?.text !== 'string')) throw new Error('响应内容片段无效');
  const text = (Array.isArray(content) ? content.map(part => part?.text ?? '').join('') : typeof content === 'string' ? content : '').trim();
  let html = text;
  for (const match of text.matchAll(/^\s*```(?:html)?[^\S\n]*\n([\s\S]*?)^\s*```[^\S\n]*$/gim)) {
    if (/<[a-z][\w:-]*(?:\s|\/?>)/i.test(match[1])) {
      html = match[1].trim();
      break;
    }
  }
  if (html === text && /^\s*```(?:html)?\s*$/im.test(text)) throw response_error('响应代码块不完整', 'truncated');
  if (!html.startsWith('<')) {
    const start = html.search(/<!doctype\s+html\b|<html(?:\s|>)/i);
    if (start < 0) throw new Error('响应中未找到 HTML');
    html = html.slice(start);
  }
  const endings = [...html.matchAll(/<\/html\s*>/gi)];
  const last = endings.at(-1);
  if (last) html = html.slice(0, last.index + last[0].length);
  return html;
}
