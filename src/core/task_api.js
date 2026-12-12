import { request } from './provider.js';

export function task_number(value) {
  const id = typeof value === 'string' ? value.trim() : '';
  return /^[a-zA-Z0-9_-]+$/.test(id) ? id : '';
}

export function create_task_api(fetcher, timeout_ms) {
  let session = null;
  const dispatch = (path, body, signal, idempotency_key) => request(fetcher, '/api', '', path, body, { signal, timeout_ms, idempotency_key });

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
    return task;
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
