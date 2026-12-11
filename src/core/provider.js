const LIMITS = [
  ['context_window', '上下文窗口', ['context_window', 'context_length', 'max_context_length', 'max_model_len']],
  ['max_output_tokens', '最大输出长度', ['max_output_tokens', 'max_completion_tokens', 'max_output_length', 'max_tokens']]
];

export const DEFAULT_TIMEOUT_MS = 120_000;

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

function reason_error(reason) {
  if (reason?.cancelled) return cancelled_error();
  if (reason?.timeout) return timeout_error();
  return null;
}

export function is_cancelled(error) {
  return error?.cancelled === true;
}

export async function request(fetcher, endpoint, key, path, body, options = {}) {
  const { signal, timeout_ms = DEFAULT_TIMEOUT_MS } = options ?? {};
  if (signal?.aborted) throw cancelled_error();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(timeout_error()), timeout_ms);
  const forward_abort = () => controller.abort(cancelled_error());
  signal?.addEventListener('abort', forward_abort, { once: true });
  const headers = { Accept: 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;
  if (body) headers['Content-Type'] = 'application/json';
  try {
    let response;
    try {
      response = await fetcher(`${endpoint}/${path}`, {
        headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
        credentials: 'omit', redirect: 'error', signal: controller.signal
      });
    } catch {
      throw reason_error(controller.signal.reason) ?? new Error('接口连接失败，请检查地址、网络和跨域配置');
    }
    if (!response.ok) throw new Error(`接口请求失败，HTTP ${response.status}`);
    try {
      return await response.json();
    } catch {
      throw reason_error(controller.signal.reason) ?? new Error('接口未返回有效 JSON');
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forward_abort);
  }
}

function positive_integer(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function read_models(payload) {
  if (!Array.isArray(payload?.data)) throw new Error('接口未返回模型列表');
  const models = new Map();
  for (const item of payload.data) {
    if (typeof item?.id !== 'string' || !item.id.trim() || models.has(item.id)) continue;
    const model = { id: item.id, name: typeof item.name === 'string' ? item.name : item.id };
    model.parameters = LIMITS.map(([key, label, aliases]) => {
      const fallback = key === 'max_output_tokens' ? positive_integer(item.top_provider?.max_completion_tokens) : null;
      const value = aliases.map(alias => positive_integer(item[alias])).find(number => number !== null) ?? fallback;
      model[key] = value;
      return { key, label: value === null ? `${label} · 未知，可补填` : label, type: 'integer', default: value };
    });
    models.set(item.id, model);
  }
  return [...models.values()];
}

export function completion_body(model, settings) {
  const { context_window = model.context_window, max_output_tokens = model.max_output_tokens, ...extra } =
    Object.hasOwn(settings.model_parameters, model.id) ? settings.model_parameters[model.id] : {};
  for (const value of [context_window, max_output_tokens]) {
    if (value != null && positive_integer(value) === null) throw new Error('模型长度参数须为正整数');
  }
  const body = { ...extra, model: model.id, messages: [{ role: 'user', content: settings.prompt }], stream: false };
  if (max_output_tokens != null && !Object.hasOwn(extra, 'max_tokens') && !Object.hasOwn(extra, 'max_completion_tokens')) {
    body.max_tokens = positive_integer(max_output_tokens);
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
