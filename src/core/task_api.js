import { cancelled_error, request } from './provider.js';
import { client_event } from './client_log.js';

const RUN_PHASES = new Set(['waiting', 'thinking', 'streaming']);
const MAX_LIST_LIMIT = 100;
const DEFAULT_LIST_LIMIT = 20;
export const TOMBSTONE_MESSAGE = '该提交对应的任务已被删除，请重新发起测试';

export function task_number(value) {
  const id = typeof value === 'string' ? value.trim() : '';
  return /^[a-zA-Z0-9_-]+$/.test(id) ? id : '';
}

export function run_phase(value) {
  return RUN_PHASES.has(value) ? value : '';
}

export function run_started_at(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function passthrough_run(run) {
  if (!run || typeof run !== 'object') return run;
  return { ...run, phase: run_phase(run.phase), started_at: run_started_at(run.started_at) };
}

function count_of(sources, names) {
  for (const source of sources) {
    for (const name of names) {
      const value = source?.[name];
      if (Number.isSafeInteger(value) && value >= 0) return value;
    }
  }
  return 0;
}

function text_of(source, names) {
  for (const name of names) {
    const value = source?.[name];
    if (typeof value === 'string' && value) return value;
  }
  return null;
}

export function task_summary(item) {
  const progress = item?.progress ?? {};
  return {
    id: task_number(item?.id),
    status: typeof item?.status === 'string' ? item.status : '',
    created_at: text_of(item, ['created_at']),
    finished_at: text_of(item, ['finished_at', 'ended_at']),
    done: count_of([item, progress], ['done']),
    total: count_of([item, progress], ['total']),
    model_count: count_of([item, progress], ['model_count', 'models', 'model_total']),
    success: count_of([item, progress], ['success', 'success_count']),
    failed: count_of([item, progress], ['failed', 'failed_count']),
    cancelled: count_of([item, progress], ['cancelled', 'cancelled_count'])
  };
}

function page_value(value, fallback, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}

export function create_task_api(fetcher, timeout_ms) {
  let session = null;
  let create_error = '';

  async function probe_fetcher(url, options) {
    const response = await fetcher(url, options);
    create_error = '';
    if (response?.ok) return response;
    try {
      const source = typeof response?.clone === 'function' ? response.clone() : response;
      const payload = await source.json();
      create_error = typeof payload?.error === 'string' ? payload.error : '';
    } catch {
      create_error = '';
    }
    return response;
  }

  async function dispatch(path, body, signal, idempotency_key) {
    try {
      return await request(path === 'tasks' && body ? probe_fetcher : fetcher,
        '/api', '', path, body, { signal, timeout_ms, idempotency_key });
    } catch (error) {
      if (!signal?.aborted && !error.cancelled && !error.status) {
        client_event(error.timeout ? '应用请求超时' : '应用连接或响应异常', { operation: path.split(/[/?]/)[0] });
      }
      throw error;
    }
  }

  function init_session() {
    if (!session) {
      session = dispatch('session', null).then(result => {
        if (result?.ok !== true) throw new Error('会话初始化失败');
      }).catch(error => {
        session = null;
        throw error;
      });
    }
    return session;
  }

  async function send(path, body, signal, idempotency_key) {
    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted();
      const current = init_session();
      await current;
      try {
        return await dispatch(path, body, signal, idempotency_key);
      } catch (error) {
        if (error.status === 404 && path.startsWith('tasks/') && !path.includes('/runs/')) {
          error.message = path.endsWith('/resume') ? '恢复接口不可用或任务不存在' : '任务不存在或原会话已失效';
        }
        if (error.status === 409 && path === 'tasks' && body) {
          if (create_error) error.message = create_error;
          if (error.message === TOMBSTONE_MESSAGE) error.tombstone = true;
        }
        if (error.status !== 401) throw error;
        if (session === current) session = null;
        if (path === 'tasks' && body) {
          throw Object.assign(new Error('会话失效，任务执行状态未知，原请求未自动重发'), { status: 401 });
        }
        if (attempt || (body && path !== 'models')) {
          throw Object.assign(new Error('会话失效，请刷新任务历史后重试'), { status: 401 });
        }
      }
    }
  }

  async function task_request(path, body, signal, id, idempotency_key) {
    const task = await send(path, body, signal, idempotency_key);
    if (!task_number(task?.id) || (id && task.id !== id) || !Array.isArray(task.runs) ||
      (!path.endsWith('/progress') && !path.endsWith('/resume') && !Array.isArray(task.settings?.selected_model_ids)) ||
      typeof task.status !== 'string' || !Number.isInteger(task.progress?.total) ||
      !Number.isInteger(task.progress?.done)) {
      throw new Error('任务响应格式无效');
    }
    return { ...task, runs: task.runs.map(passthrough_run) };
  }

  async function remove_request(id, signal) {
    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted();
      const current = init_session();
      await current;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout_ms);
      const forward = () => controller.abort();
      signal?.addEventListener('abort', forward, { once: true });
      let response;
      try {
        response = await fetcher(`/api/tasks/${encodeURIComponent(id)}`, {
          method: 'DELETE', headers: { Accept: 'application/json' },
          credentials: 'same-origin', redirect: 'error', signal: controller.signal
        });
      } catch {
        if (signal?.aborted) throw signal.reason ?? cancelled_error();
        client_event(controller.signal.aborted ? '删除请求超时' : '删除请求连接失败');
        throw controller.signal.aborted
          ? Object.assign(new Error('删除请求超时，请刷新任务列表后重试'), { status: 0, timeout: true })
          : Object.assign(new Error('接口连接失败，请检查网络后重试'), { status: 0, retryable: true });
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', forward);
      }
      if (response.ok) return;
      let message = '';
      try { message = (await response.json())?.error ?? ''; } catch { message = ''; }
      const status = response.status;
      if (status === 401) {
        if (session === current) session = null;
        if (attempt) throw Object.assign(new Error('会话失效，请刷新任务列表后重试'), { status: 401 });
        continue;
      }
      if (status === 404) throw Object.assign(new Error(message || '任务不存在或不属于当前会话'), { status: 404 });
      if (status === 409) throw Object.assign(new Error(message || '运行中、排队中或已暂停的任务不可删除'), { status: 409 });
      throw Object.assign(new Error(message || `删除失败，HTTP ${status}`), { status });
    }
  }

  return {
    async models(endpoint, api_key, signal) {
      const result = await send('models', { endpoint, api_key }, signal);
      if (!Array.isArray(result?.models)) throw new Error('接口未返回模型列表');
      return result.models;
    },
    async history(signal) {
      const result = await send('tasks', null, signal);
      const tasks = Array.isArray(result) ? result : result?.tasks;
      if (!Array.isArray(tasks)) throw new Error('任务历史格式无效');
      return tasks.filter(task => task_number(task?.id));
    },
    async list(limit, offset, signal) {
      const safe_limit = page_value(limit, DEFAULT_LIST_LIMIT, 1, MAX_LIST_LIMIT);
      const safe_offset = page_value(offset, 0, 0, Number.MAX_SAFE_INTEGER);
      const result = await send(`tasks?limit=${safe_limit}&offset=${safe_offset}`, null, signal);
      const tasks = Array.isArray(result) ? result : result?.tasks;
      if (!Array.isArray(tasks)) throw new Error('任务列表格式无效');
      const items = tasks.map(task_summary).filter(item => item.id);
      const total = Number.isSafeInteger(result?.total) && result.total >= 0 ? result.total : safe_offset + items.length;
      return { tasks: items, total: Math.max(total, safe_offset + items.length) };
    },
    async remove(id, signal) {
      const task = task_number(id);
      if (!task) throw new Error('请输入有效的任务编号');
      return remove_request(task, signal);
    },
    async result(id, run_id, signal) {
      let response;
      try {
        response = await send(`tasks/${id}/runs/${encodeURIComponent(run_id)}/result`, null, signal);
      } catch (error) {
        if (error.status !== 404) throw error;
        const task = await task_request(`tasks/${id}`, null, signal, id);
        response = task.runs.find(run => run.id === run_id);
      }
      const result = response?.result ?? response?.run ?? response;
      if ((result?.task_id && result.task_id !== id) || (result?.run_id && result.run_id !== run_id) || (result?.id && result.id !== run_id) ||
        typeof result?.html !== 'string') throw new Error('运行结果格式无效');
      return result;
    },
    start: (settings, api_key, selected_model_ids, signal, idempotency_key) => task_request('tasks', {
      endpoint: settings.endpoint, api_key, selected_model_ids, prompt: settings.prompt,
      concurrency: settings.concurrency, run_parameters: settings.run_parameters,
      repeat_count: settings.repeat_count, batch_size: settings.batch_size
    }, signal, null, idempotency_key),
    query: (id, signal) => task_request(`tasks/${id}`, null, signal, id),
    progress: (id, signal) => task_request(`tasks/${id}/progress`, null, signal, id),
    resume: (id, api_key, signal) => task_request(`tasks/${id}/resume`, { api_key }, signal, id),
    cancel: (id, signal) => task_request(`tasks/${id}/cancel`, {}, signal, id)
  };
}
