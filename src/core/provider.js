const LIMIT_ALIASES = {
  context_window: ['context_window', 'context_length', 'max_context_length', 'max_model_len'],
  max_output_tokens: ['max_output_tokens', 'max_completion_tokens', 'max_output_length', 'max_tokens']
};

const STRUCTURAL_PARAM_KEYS = ['model', 'messages', 'stream', 'reasoning_effort'];

export const DEFAULT_TIMEOUT_MS = 300_000;
export const STREAM_IDLE_TIMEOUT_MS = 60_000;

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
  const error = new Error('流式响应中断，已 60 秒无数据');
  error.name = 'TimeoutError';
  error.timeout = true;
  error.idle = true;
  return error;
}

function reason_error(reason) {
  if (reason?.cancelled) return cancelled_error();
  if (reason?.idle) return idle_error();
  if (reason?.timeout) return timeout_error();
  return null;
}

export function is_cancelled(error) {
  return error?.cancelled === true;
}

function open_request(fetcher, endpoint, key, path, body, options = {}) {
  const { signal, timeout_ms = DEFAULT_TIMEOUT_MS, idle_timeout_ms = null } = options ?? {};
  if (signal?.aborted) throw cancelled_error();
  const controller = new AbortController();
  const limit = idle_timeout_ms ?? timeout_ms;
  const fail = idle_timeout_ms ? idle_error : timeout_error;
  let timer = setTimeout(() => controller.abort(fail()), limit);
  const forward_abort = () => controller.abort(cancelled_error());
  signal?.addEventListener('abort', forward_abort, { once: true });
  const headers = { Accept: 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;
  if (body) headers['Content-Type'] = 'application/json';
  return {
    controller,
    touch() {
      if (!idle_timeout_ms || controller.signal.aborted) return;
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(fail()), idle_timeout_ms);
    },
    send: () => fetcher(`${endpoint}/${path}`, {
      headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      credentials: 'omit', redirect: 'error', signal: controller.signal
    }),
    close() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forward_abort);
    }
  };
}

async function send_request(pending) {
  try {
    return await pending.send();
  } catch {
    throw reason_error(pending.controller.signal.reason) ?? new Error('接口连接失败，请检查地址、网络和跨域配置');
  }
}

export async function request(fetcher, endpoint, key, path, body, options = {}) {
  const pending = open_request(fetcher, endpoint, key, path, body, options);
  try {
    const response = await send_request(pending);
    if (!response.ok) throw new Error(`接口请求失败，HTTP ${response.status}`);
    try {
      return await response.json();
    } catch {
      throw reason_error(pending.controller.signal.reason) ?? new Error('接口未返回有效 JSON');
    }
  } finally {
    pending.close();
  }
}

export function stream_line_content(line) {
  const text = typeof line === 'string' ? line.trim() : '';
  if (!text.startsWith('data:')) return null;
  const payload = text.slice(5).trim();
  if (payload === '[DONE]') return { done: true, content: '' };
  let parsed;
  try { parsed = JSON.parse(payload); } catch { return null; }
  const content = parsed?.choices?.[0]?.delta?.content;
  const value = Array.isArray(content)
    ? content.map(part => part?.text ?? '').join('')
    : typeof content === 'string' ? content : '';
  return { done: false, content: value };
}

async function read_lines(response, handle, on_data) {
  const body = response?.body;
  if (typeof body?.getReader !== 'function') {
    const raw = typeof response?.text === 'function' ? await response.text() : '';
    on_data?.();
    for (const line of raw.split('\n')) {
      if (handle(line)) return;
    }
    return;
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let stopped = false;
  while (!stopped) {
    const chunk = await reader.read();
    on_data?.();
    if (chunk.done) {
      buffer += decoder.decode();
      break;
    }
    buffer += decoder.decode(chunk.value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (handle(line)) {
        stopped = true;
        break;
      }
    }
  }
  if (!stopped && buffer) handle(buffer);
  if (stopped) {
    try { await reader.cancel(); } catch { return; }
  }
}

export async function request_stream(fetcher, endpoint, key, path, body, options = {}) {
  const { on_progress } = options ?? {};
  const idle_timeout_ms = options?.idle_timeout_ms ?? STREAM_IDLE_TIMEOUT_MS;
  const pending = open_request(fetcher, endpoint, key, path, body, { ...options, idle_timeout_ms });
  try {
    const response = await send_request(pending);
    if (!response.ok) throw new Error(`接口请求失败，HTTP ${response.status}`);
    let text = '';
    const handle = line => {
      const piece = stream_line_content(line);
      if (!piece) return false;
      if (piece.done) return true;
      if (!piece.content) return false;
      text += piece.content;
      if (typeof on_progress === 'function') on_progress(text.length);
      return false;
    };
    try {
      await read_lines(response, handle, () => pending.touch());
    } catch {
      throw reason_error(pending.controller.signal.reason) ?? new Error('流式响应读取失败');
    }
    return { choices: [{ message: { content: text } }] };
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
  const content = payload?.choices?.[0]?.message?.content;
  const text = (Array.isArray(content) ? content.map(part => part?.text ?? '').join('') : typeof content === 'string' ? content : '').trim();
  for (const match of text.matchAll(/^\s*```(?:html)?[^\S\n]*\n([\s\S]*?)^\s*```[^\S\n]*$/gim)) {
    if (/<[a-z][\w:-]*(?:\s|\/?>)/i.test(match[1])) return match[1].trim();
  }
  const start = text.search(/<!doctype\s+html\b|<html(?:\s|>)/i);
  if (start >= 0) {
    const end = /<\/html\s*>/i.exec(text.slice(start));
    return text.slice(start, end ? start + end.index + end[0].length : undefined);
  }
  if (/^<[a-z][\w:-]*(?:\s|\/?>)/i.test(text) && text.endsWith('>')) return text;
  throw new Error('响应中未找到 HTML');
}
