const SESSION_LIMIT = 128;
const EVENT_LIMIT = 500;
const FINISH_REASONS = new Set(['stop', 'length', 'content_filter', 'tool_calls', 'function_call']);
const KNOWN_ERRORS = new Set([
  '接口未返回有效 JSON', '接口未返回模型列表', '响应传输中断', '响应异常结束',
  '流式响应读取失败', '流式响应缺少结束标志', '流式响应内容为空', '流式接口返回异常',
  '流式内容格式无效', '流式内容异常', '流式内容片段无效', '结束后仍收到内容或结束原因',
  '响应中的 HTML 不完整', '响应中未找到 HTML', '响应代码块不完整', '响应内容片段无效',
  '响应包含请求密钥，未保存内容'
]);

export function failure_details(failure) {
  if (failure?.idle) return { error_type: 'idle_timeout', message: '流式响应等待数据超时' };
  if (failure?.timeout) return { error_type: 'timeout', message: '接口请求超时' };
  if (Number.isInteger(failure?.status)) {
    return failure.status > 0
      ? { error_type: 'http', status: failure.status, message: `上游请求失败，HTTP ${failure.status}` }
      : { error_type: 'network', message: '上游连接失败' };
  }
  const error_type = ['interrupted', 'truncated', 'request_failed'].includes(failure?.error_type)
    ? failure.error_type : 'invalid_response';
  const message = KNOWN_ERRORS.has(failure?.message) ? failure.message
    : error_type === 'truncated' ? '模型输出被截断' : '模型响应异常';
  return { error_type, message };
}

export function safe_reason(reason) {
  if (!reason) return null;
  return FINISH_REASONS.has(reason) ? reason : 'other';
}

export function create_diagnostics() {
  const sessions = new Map();
  let sequence = 0;

  function record(owner, level, scope, message, fields = {}) {
    if (!owner) return;
    const entries = sessions.get(owner) ?? [];
    entries.push({ id: ++sequence, time: new Date().toISOString(), level, scope, message, ...fields });
    if (entries.length > EVENT_LIMIT) entries.shift();
    sessions.delete(owner);
    sessions.set(owner, entries);
    if (sessions.size > SESSION_LIMIT) sessions.delete(sessions.keys().next().value);
  }

  function read(owner) {
    return { entries: sessions.get(owner) ?? [], limit: EVENT_LIMIT };
  }

  return { record, read };
}
