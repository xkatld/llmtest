import { createHash, randomUUID } from 'node:crypto';
import { create_diagnostics, failure_details, safe_reason } from './diagnostics.js';
import {
  completion_body, extract_html, normalize_endpoint, read_models, request, request_stream
} from '../src/core/provider.js';
import { complete_html } from '../src/core/sanitize.js';
import { clone_run_parameters, DEFAULT_RUN_PARAMETERS, validate_run_parameters } from '../src/core/settings.js';

const MAX_RUNS = 1000;
const MAX_CONCURRENCY = 8;

export function log_event(scope, message, fields = {}) {
  console.log(JSON.stringify({ time: new Date().toISOString(), scope, message, ...fields }));
}

export class RequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function connection(input) {
  if (typeof input.endpoint !== 'string') throw new RequestError('请填写接口地址');
  const api_key = input.api_key ?? '';
  if (typeof api_key !== 'string' || /[\r\n]/.test(api_key)) throw new RequestError('密钥格式无效');
  try {
    return { endpoint: normalize_endpoint(input.endpoint), api_key: api_key.trim() };
  } catch (error) {
    throw new RequestError(error.message);
  }
}

function count(value, max, label) {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new RequestError(`${label}须为 1 到 ${max} 的整数`);
  }
  return value;
}

function prepare(input) {
  const { endpoint, api_key } = connection(input);
  const ids = input.selected_model_ids ?? input.model_ids;
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string' || !id.trim() || id.length > 512)) {
    throw new RequestError('请提供有效的模型清单');
  }
  const selected_model_ids = [...new Set(ids.map(id => id.trim()))];
  if (typeof input.prompt !== 'string' || !input.prompt.trim()) throw new RequestError('提示词不能为空');
  const concurrency = count(input.concurrency ?? 1, MAX_CONCURRENCY, '并发数');
  const repeat_count = count(input.repeat_count ?? 1, MAX_RUNS, '重复次数');
  const total = selected_model_ids.length * repeat_count;
  if (total > MAX_RUNS) throw new RequestError(`单个任务最多执行 ${MAX_RUNS} 次`);
  const batch_size = count(input.batch_size ?? total, MAX_RUNS, '批次大小');
  const parameters = input.run_parameters ?? DEFAULT_RUN_PARAMETERS;
  const error = validate_run_parameters(parameters);
  if (error) throw new RequestError(error);
  const settings = {
    endpoint, selected_model_ids, prompt: input.prompt, concurrency, repeat_count, batch_size,
    run_parameters: clone_run_parameters(parameters)
  };
  const entries = Array.from({ length: total }, (_, index) => ({
    id: randomUUID(), model_id: selected_model_ids[index % selected_model_ids.length],
    repeat_index: Math.floor(index / selected_model_ids.length) + 1,
    batch_index: Math.floor(index / batch_size) + 1
  }));
  return { id: randomUUID(), settings, entries, api_key };
}

function fingerprint(settings, api_key) {
  const parameters = settings.run_parameters;
  const custom = Object.fromEntries(Object.keys(parameters.custom).sort().map(name => [name, parameters.custom[name]]));
  const normalized = { ...settings, run_parameters: { ...parameters, custom } };
  return createHash('sha256').update(JSON.stringify([normalized, api_key])).digest('hex');
}

export function create_tasks(storage, fetcher = globalThis.fetch, global_concurrency = MAX_CONCURRENCY) {
  const queue = new Map();
  const diagnostics = create_diagnostics();
  let active = 0;
  let closed = false;

  async function run_model(task, entry) {
    const { settings, api_key, controller } = task;
    const started = performance.now();
    if (!storage.start(task.id, entry.id)) return;
    const stream = settings.run_parameters.stream === true;
    const scope = stream ? 'stream' : 'run';
    const context = {
      task_id: task.id, run_id: entry.id, batch_index: entry.batch_index,
      model_index: settings.selected_model_ids.indexOf(entry.model_id) + 1, stream
    };
    log_event('run', '运行开始', context);
    diagnostics.record(task.owner, 'info', scope, '运行开始', context);
    const frames = [];
    let frame_count = 0;
    let ignored = 0;
    let status;
    let failure_info;
    let received = 0;
    let last_update = -Infinity;
    let last_phase = 'waiting';
    let html = null;
    let error = null;
    let error_type = null;
    let stream_done = null;
    let finish_reason = null;
    const options = {
      signal: controller.signal,
      on_response(code) { status = code; },
      on_frame(kind, length) {
        if (kind === 'ignored') ignored++;
        frames.push({ index: ++frame_count, kind, length, elapsed_ms: Math.round(performance.now() - started) });
        if (frames.length > 8) frames.shift();
      },
      on_progress(size, phase) {
        received = size;
        const current_phase = phase === 'thinking' || phase === 'streaming' ? phase : last_phase;
        const now = performance.now();
        if (!controller.signal.aborted && (current_phase !== last_phase || now - last_update >= 250)) {
          if (current_phase !== last_phase) {
            diagnostics.record(task.owner, 'info', scope, current_phase === 'thinking' ? '开始推理' : '开始接收正文', {
              ...context, phase: current_phase, received, duration_ms: Math.round(now - started)
            });
          }
          storage.progress(entry.id, size, current_phase);
          last_update = now;
          last_phase = current_phase;
        }
      }
    };
    try {
      const body = completion_body({ id: entry.model_id }, settings);
      const send = body.stream ? request_stream : request;
      const payload = await send(fetcher, settings.endpoint, api_key, 'chat/completions', body, options);
      const reason = payload?.choices?.[0]?.finish_reason;
      if (body.stream) {
        stream_done = typeof payload?.stream_done === 'boolean' ? payload.stream_done : true;
        finish_reason = typeof reason === 'string' ? reason : 'stop';
      } else if (typeof reason === 'string') {
        finish_reason = reason;
      }
      html = extract_html(payload);
      if (!complete_html(html)) throw Object.assign(new Error('响应中的 HTML 不完整'), { error_type: 'truncated' });
      if (api_key && html.includes(api_key)) {
        html = null;
        throw new Error('响应包含请求密钥，未保存内容');
      }
      if (!body.stream) received = html.length;
    } catch (failure) {
      error = failure?.message || '模型请求失败';
      failure_info = failure_details(failure);
      if (settings.run_parameters.stream) {
        if (typeof failure?.stream_done === 'boolean') stream_done = failure.stream_done;
        if (typeof failure?.finish_reason === 'string') finish_reason = failure.finish_reason;
        error_type = failure?.error_type ?? 'invalid_response';
      }
    }
    if (controller.signal.aborted) return;
    if (api_key && finish_reason?.includes(api_key)) finish_reason = null;
    if (api_key && error?.includes(api_key)) error = '响应包含请求密钥，未保存内容';
    const duration_ms = Math.round(performance.now() - started);
    storage.finish(entry.id, html, error, received, duration_ms, task.id, stream_done, finish_reason, error_type);
    const result = { ...context, received, duration_ms, finish_reason: safe_reason(finish_reason) };
    if (stream) Object.assign(result, { phase: last_phase, frame_count, ignored, stream_done });
    const details = { ...result, status, ...failure_info };
    if (stream && (error || ignored)) details.frames = frames;
    if (ignored && !error) {
      diagnostics.record(task.owner, 'warn', scope, '已跳过异常数据帧', details);
    } else {
      diagnostics.record(task.owner, error ? 'error' : 'info', scope, failure_info?.message ?? '运行完成', details);
    }
    log_event('run', '运行结束', { ...result, status: error ? 'failed' : 'success', error_type: failure_info?.error_type });
  }

  function enqueue(task, owner) {
    queue.set(task.id, { ...task, owner, controller: new AbortController(), cursor: 0, active: 0 });
    diagnostics.record(owner, 'info', 'task', '任务入队', { task_id: task.id, runs: task.entries.length });
    setImmediate(drain);
  }

  async function execute(task, entry) {
    active += 1;
    task.active += 1;
    try {
      await run_model(task, entry);
    } catch {
      if (!task.controller.signal.aborted) {
        queue.delete(task.id);
        task.controller.abort();
        diagnostics.record(task.owner, 'error', 'task', '任务执行中断', { task_id: task.id, run_id: entry.id });
        storage.stop(task.id, 'failed', '任务执行中断');
        log_event('task', '任务中断', { task_id: task.id });
      }
    } finally {
      active -= 1;
      task.active -= 1;
      if (!task.active && task.cursor === task.entries.length) queue.delete(task.id);
      setImmediate(drain);
    }
  }

  function eligible(task) {
    return Boolean(task.entries[task.cursor]) && task.active < task.settings.concurrency;
  }

  function drain() {
    while (!closed && active < global_concurrency) {
      const task = [...queue.values()].find(eligible);
      if (!task) return;
      queue.delete(task.id);
      queue.set(task.id, task);
      execute(task, task.entries[task.cursor++]).catch(() => log_event('task', '任务状态保存失败', { task_id: task.id }));
    }
  }

  function restore(owner, id, settings, api_key) {
    if (queue.size >= 100) throw new RequestError('任务队列已满', 429);
    const entries = storage.resume(owner, id);
    if (!entries.length) return false;
    enqueue({ id, settings, entries, api_key }, owner);
    log_event('task', '任务恢复', { task_id: id, runs: entries.length });
    return true;
  }

  for (const task of storage.recover()) {
    if (task.request_hash === fingerprint(task.settings, '')) restore(task.owner, task.id, task.settings, '');
  }

  return {
    diagnostics,
    async models(input, signal, owner) {
      const { endpoint, api_key } = connection(input);
      const started = performance.now();
      try {
        const models = read_models(await request(fetcher, endpoint, api_key, 'models', null, { signal }));
        diagnostics.record(owner, 'info', 'models', '已获取模型列表', {
          count: models.length, duration_ms: Math.round(performance.now() - started)
        });
        return models;
      } catch (error) {
        if (!signal?.aborted) diagnostics.record(owner, 'error', 'models', '获取模型失败', {
          ...failure_details(error), duration_ms: Math.round(performance.now() - started)
        });
        throw Object.assign(new RequestError(error.message, 502), { diagnosed: true });
      }
    },
    create(owner, key, input) {
      if (typeof key !== 'string' || !/^[\x21-\x2b\x2d-\x7e]{1,128}$/.test(key)) {
        throw new RequestError('请提供有效的 Idempotency-Key 请求头');
      }
      const task = prepare(input);
      const request_hash = fingerprint(task.settings, task.api_key);
      const submission = storage.create(owner, key, request_hash, task, queue.size < 100);
      if (!submission) throw new RequestError('任务队列已满', 429);
      if (submission.deleted) throw new RequestError('该提交对应的任务已被删除，请重新发起测试', 409);
      if (submission.request_hash !== request_hash) throw new RequestError('幂等键已用于其他请求', 409);
      if (submission.id === task.id) {
        log_event('task', '任务创建', {
          task_id: task.id, runs: task.entries.length, concurrency: task.settings.concurrency,
          batch_size: task.settings.batch_size, stream: task.settings.run_parameters.stream === true
        });
        enqueue(task, owner);
      } else if (submission.status === 'paused') restore(owner, submission.id, task.settings, task.api_key);
      return storage.get(owner, submission.id);
    },
    get: storage.get,
    list: storage.list,
    remove(owner, id) {
      const outcome = storage.remove(owner, id);
      if (outcome === 'missing') throw new RequestError('任务不存在', 404);
      if (outcome === 'conflict') throw new RequestError('仅可删除已结束的任务', 409);
      log_event('task', '任务删除', { task_id: id });
    },
    snapshot: storage.snapshot,
    result: storage.result,
    resume(owner, id, input) {
      const task = storage.resume_info(owner, id);
      if (!task) return null;
      if (task.status !== 'paused') throw new RequestError('仅可恢复暂停的任务', 409);
      if (typeof input.api_key !== 'string') throw new RequestError('请提供请求密钥');
      const { api_key } = connection({ endpoint: task.settings.endpoint, api_key: input.api_key });
      if (fingerprint(task.settings, api_key) !== task.request_hash) throw new RequestError('密钥与原任务不匹配', 403);
      if (!restore(owner, id, task.settings, api_key)) throw new RequestError('没有可恢复的子任务', 409);
      return storage.get(owner, id);
    },
    cancel(owner, id) {
      const status = storage.owned_status(owner, id);
      if (!status) return null;
      const task = queue.get(id);
      if (task || status === 'paused') {
        storage.stop(id, 'cancelled', '已取消');
        task?.controller.abort();
        queue.delete(id);
        diagnostics.record(owner, 'info', 'task', '任务取消', { task_id: id });
        log_event('task', '任务取消', { task_id: id });
      }
      return storage.get(owner, id);
    },
    close() {
      closed = true;
      for (const task of queue.values()) task.controller.abort();
      queue.clear();
      storage.close();
    }
  };
}
