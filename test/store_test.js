import assert from 'node:assert/strict';
import test from 'node:test';
import { create_store, work_title } from '../src/core/store.js';
import { TOMBSTONE_MESSAGE } from '../src/core/task_api.js';
import { DEFAULT_RUN_PARAMETERS } from '../src/core/settings.js';

const SETTINGS_KEY = 'llmtest.settings.v1';
const WORKS_KEY = 'llmtest.works.v1';
const SUBMISSION_KEY = 'llmtest.submission.v1';

function create_storage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); },
    map
  };
}

function json_response(payload, ok = true, status = 200) {
  return { ok, status, json: async () => payload };
}

function settle() {
  return new Promise(resolve => setTimeout(resolve, 10));
}

async function with_confirm(action) {
  const previous = globalThis.confirm;
  globalThis.confirm = () => true;
  try {
    return await action();
  } finally {
    if (previous === undefined) delete globalThis.confirm;
    else globalThis.confirm = previous;
  }
}

function create_task_server(options = {}) {
  const tasks = new Map();
  const calls = [];
  let created = 0;

  function build_task(body) {
    created += 1;
    const id = `task${created}`;
    const settings = {
      endpoint: body.endpoint,
      selected_model_ids: [...body.selected_model_ids],
      prompt: body.prompt,
      concurrency: body.concurrency,
      repeat_count: body.repeat_count,
      batch_size: body.batch_size,
      run_parameters: body.run_parameters
    };
    const total = settings.selected_model_ids.length * settings.repeat_count;
    const now = new Date().toISOString();
    const task = { id, status: 'success', settings, created_at: now, started_at: now, finished_at: now, runs: [] };
    task.runs = Array.from({ length: total }, (_, index) => ({
      id: `${id}-run${index + 1}`,
      task_id: id,
      model_id: settings.selected_model_ids[index % settings.selected_model_ids.length],
      repeat_index: Math.floor(index / settings.selected_model_ids.length) + 1,
      batch_index: Math.floor(index / settings.batch_size) + 1,
      status: 'success',
      received: 0,
      html: '<div>作品</div>',
      error: null,
      duration_ms: 5,
      started_at: Date.now(),
      finished_at: Date.now(),
      stream_done: null,
      finish_reason: null,
      error_type: null,
      phase: null
    }));
    return task;
  }

  function progress_of(task) {
    return {
      total: task.runs.length,
      done: task.runs.filter(run => !['queued', 'running'].includes(run.status)).length,
      success: task.runs.filter(run => run.status === 'success').length,
      failed: task.runs.filter(run => run.status === 'failed').length
    };
  }

  function snapshot(task) {
    return {
      id: task.id,
      status: task.status,
      created_at: task.created_at,
      started_at: task.started_at,
      finished_at: task.finished_at,
      progress: progress_of(task),
      runs: task.runs.map(run => ({
        id: run.id, model_id: run.model_id, repeat_index: run.repeat_index, batch_index: run.batch_index,
        status: run.status, received: run.received, duration_ms: run.duration_ms, started_at: run.started_at,
        finished_at: run.finished_at, stream_done: run.stream_done, finish_reason: run.finish_reason,
        error_type: run.error_type, phase: run.phase
      }))
    };
  }

  function summary_of(task) {
    return {
      id: task.id,
      status: task.status,
      created_at: task.created_at,
      finished_at: task.finished_at,
      progress: progress_of(task),
      model_count: new Set(task.runs.map(run => run.model_id)).size,
      cancelled: task.runs.filter(run => run.status === 'cancelled').length
    };
  }

  function detail(task) {
    return { ...snapshot(task), settings: task.settings, runs: task.runs.map(run => ({ ...run })) };
  }

  function cancel_task(task) {
    task.status = 'cancelled';
    task.finished_at = new Date().toISOString();
    for (const run of task.runs) {
      if (!['queued', 'running'].includes(run.status)) continue;
      run.status = 'cancelled';
      run.error = '已取消';
      run.finished_at = Date.now();
      run.phase = null;
    }
  }

  async function fetcher(url, request_options = {}) {
    const method = request_options.method ?? 'GET';
    const full_path = url.replace(/^\/api/, '');
    const [path, search = ''] = full_path.split('?');
    const query = new URLSearchParams(search);
    const body = request_options.body ? JSON.parse(request_options.body) : null;
    calls.push({ path: full_path, method, body, headers: request_options.headers });
    if (path === '/session') return json_response({ ok: true });
    if (path === '/models') {
      return json_response({ models: options.models ?? [{ id: 'm1', name: 'm1' }, { id: 'm2', name: 'm2' }] });
    }
    if (path === '/tasks' && method === 'GET') {
      const all = [...tasks.values()].reverse();
      const limit = Number(query.get('limit') ?? 20);
      const offset = Number(query.get('offset') ?? 0);
      return json_response({ tasks: all.slice(offset, offset + limit).map(summary_of), total: all.length });
    }
    if (path === '/tasks' && method === 'POST') {
      if (options.create_conflict) return json_response({ error: options.create_conflict }, false, 409);
      if (options.hold_create) {
        return new Promise((resolve, reject) => {
          request_options.signal.addEventListener('abort', () => reject(request_options.signal.reason), { once: true });
        });
      }
      if (options.create_delay_ms) await new Promise(resolve => setTimeout(resolve, options.create_delay_ms));
      const task = build_task(body);
      options.on_create?.(body, task);
      tasks.set(task.id, task);
      return json_response(detail(task), true, 202);
    }
    const route = /^\/tasks\/([^/]+)(?:\/(cancel|progress|resume)|\/runs\/([^/]+)\/result)?$/.exec(path);
    if (!route) return json_response({ error: '接口不存在' }, false, 404);
    const [, id, action, run_id] = route;
    const task = tasks.get(id);
    if (!task) return json_response({ error: '任务不存在' }, false, 404);
    if (run_id) {
      const run = task.runs.find(item => item.id === run_id);
      return run ? json_response({ ...run }) : json_response({ error: '任务不存在' }, false, 404);
    }
    if (action === 'cancel') {
      cancel_task(task);
      return json_response(detail(task));
    }
    if (action === 'resume') {
      task.status = 'running';
      return json_response(detail(task), true, 202);
    }
    if (action === 'progress') return json_response(snapshot(task));
    return json_response(detail(task));
  }

  return { fetcher, calls, tasks };
}

function base_settings(extra = {}) {
  return {
    endpoint: 'https://example.com/v1',
    concurrency: 1,
    prompt: '画一只猫',
    selected_model_ids: [],
    run_parameters: { ...DEFAULT_RUN_PARAMETERS, custom: {} },
    remember_key: false,
    ...extra
  };
}

async function ready_store(server, storage = create_storage()) {
  const store = create_store({ fetcher: server.fetcher, storage });
  store.save_settings(base_settings({ selected_model_ids: ['m1'] }));
  await store.fetch_models();
  return store;
}

function created_call(server) {
  return server.calls.find(call => call.path === '/tasks' && call.method === 'POST');
}

test('设置持久化与版本回退', () => {
  const storage = create_storage();
  const store = create_store({ fetcher: async () => { throw new Error('未触网'); }, storage });
  assert.equal(store.save_settings(base_settings({ concurrency: 3, selected_model_ids: ['m1', 'm1'], prompt: '提示词' })), true);
  const stored = JSON.parse(storage.getItem(SETTINGS_KEY));
  assert.equal(stored.version, 2);
  assert.deepEqual(stored.selected_model_ids, ['m1']);
  assert.equal('api_key' in stored, false);
  assert.equal('model_parameters' in stored, false);
  const restored = create_store({ fetcher: async () => { throw new Error('未触网'); }, storage });
  assert.deepEqual(restored.get_state().settings, store.get_state().settings);
  const stale = create_storage({
    [SETTINGS_KEY]: JSON.stringify({ version: 3, endpoint: 'https://old.example.com/v1', concurrency: 9, prompt: '旧' })
  });
  const fallback = create_store({ fetcher: async () => { throw new Error('未触网'); }, storage: stale });
  assert.equal(fallback.get_state().settings.endpoint, 'https://api.openai.com/v1');
  assert.equal(fallback.get_state().settings.concurrency, 1);
  assert.equal(fallback.get_state().settings.prompt, '');
});

test('版本 1 存储迁移到运行参数', () => {
  const storage = create_storage({
    [SETTINGS_KEY]: JSON.stringify({
      version: 1,
      endpoint: 'https://example.com/v1',
      concurrency: 2,
      prompt: '旧提示词',
      selected_model_ids: ['m1'],
      model_parameters: { m1: { max_output_tokens: 512 } },
      remember_key: true,
      api_key: 'sk-1234567890'
    })
  });
  const store = create_store({ fetcher: async () => { throw new Error('未触网'); }, storage });
  const state = store.get_state();
  assert.equal(state.settings.concurrency, 2);
  assert.equal(state.settings.prompt, '旧提示词');
  assert.deepEqual(state.settings.selected_model_ids, ['m1']);
  assert.deepEqual(state.settings.run_parameters, DEFAULT_RUN_PARAMETERS);
  assert.equal('model_parameters' in state.settings, false);
  assert.equal(state.has_key, true);
});

test('运行参数非法时拒绝保存', () => {
  const storage = create_storage();
  const store = create_store({ fetcher: async () => { throw new Error('未触网'); }, storage });
  const before = store.get_state().settings;
  let published = 0;
  const unsubscribe = store.subscribe(() => { published += 1; });
  assert.equal(store.save_settings(base_settings({ run_parameters: { context_window: 1, max_output_tokens: 16384, reasoning_effort: 'off', custom: {} } })), false);
  assert.equal(store.save_settings(base_settings({ run_parameters: { context_window: 131072, max_output_tokens: 16384, reasoning_effort: 'off', custom: { model: 1 } } })), false);
  assert.equal(store.save_settings(base_settings({ run_parameters: { context_window: 131072, max_output_tokens: 16384, reasoning_effort: 'off', custom: { temperature: {} } } })), false);
  unsubscribe();
  assert.equal(published, 0);
  assert.deepEqual(store.get_state().settings, before);
  assert.equal(storage.getItem(SETTINGS_KEY), null);
});

test('运行参数保存后写入存储', () => {
  const storage = create_storage();
  const store = create_store({ fetcher: async () => { throw new Error('未触网'); }, storage });
  const run_parameters = { context_window: 262144, max_output_tokens: 65536, reasoning_effort: 'xhigh', stream: true, custom: { temperature: 0.3 } };
  assert.equal(store.save_settings(base_settings({ run_parameters })), true);
  assert.deepEqual(store.get_state().settings.run_parameters, run_parameters);
  assert.deepEqual(JSON.parse(storage.getItem(SETTINGS_KEY)).run_parameters, run_parameters);
  const restored = create_store({ fetcher: async () => { throw new Error('未触网'); }, storage });
  assert.deepEqual(restored.get_state().settings.run_parameters, run_parameters);
  assert.notEqual(restored.get_state().settings.run_parameters.custom, run_parameters.custom);
});

test('设置写入失败回报 false', () => {
  const storage = {
    getItem: () => null,
    setItem: () => { throw new Error('配额已满'); },
    removeItem: () => {}
  };
  const store = create_store({ fetcher: async () => { throw new Error('未触网'); }, storage });
  assert.equal(store.save_settings(base_settings()), false);
});

test('记住与清除密钥', () => {
  const storage = create_storage();
  const fetcher = async () => { throw new Error('未触网'); };
  const store = create_store({ fetcher, storage });
  assert.equal(store.get_state().has_key, false);
  store.save_settings(base_settings({ api_key: 'sk-1234567890', remember_key: true }));
  assert.equal(store.get_state().has_key, true);
  assert.equal(JSON.parse(storage.getItem(SETTINGS_KEY)).api_key, 'sk-1234567890');
  const restored = create_store({ fetcher, storage });
  assert.equal(restored.get_state().has_key, true);
  store.save_settings(base_settings({ api_key: '   ', remember_key: true }));
  assert.equal(store.get_state().has_key, true);
  let published = 0;
  const unsubscribe = restored.subscribe(() => { published += 1; });
  assert.equal(restored.clear_key(), true);
  unsubscribe();
  assert.equal(published, 1);
  assert.equal(restored.get_state().has_key, false);
  assert.equal(restored.get_state().settings.remember_key, false);
  const after = JSON.parse(storage.getItem(SETTINGS_KEY));
  assert.equal('api_key' in after, false);
  assert.equal(after.remember_key, false);
  assert.equal(create_store({ fetcher, storage }).get_state().has_key, false);
});

test('清除密钥在写入失败时直接移除存储项', () => {
  const map = new Map([[SETTINGS_KEY, JSON.stringify({ version: 1, remember_key: true, api_key: 'sk-1234567890' })]]);
  const storage = {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: () => { throw new Error('配额已满'); },
    removeItem: key => { map.delete(key); }
  };
  const store = create_store({ fetcher: async () => { throw new Error('未触网'); }, storage });
  assert.equal(store.get_state().has_key, true);
  assert.equal(store.clear_key(), true);
  assert.equal(map.has(SETTINGS_KEY), false);
  const broken = create_store({
    fetcher: async () => { throw new Error('未触网'); },
    storage: { getItem: () => null, setItem: () => { throw new Error('配额已满'); }, removeItem: () => { throw new Error('只读'); } }
  });
  assert.equal(broken.clear_key(), false);
  assert.equal(broken.get_state().has_key, false);
});

test('获取模型成功与失败', async () => {
  const server = create_task_server();
  const store = await ready_store(server);
  const state = store.get_state();
  assert.equal(state.models_status, 'ready');
  assert.equal(state.models_error, '');
  assert.deepEqual(state.models.map(model => model.id), ['m1', 'm2']);
  assert.equal(state.busy, false);
  assert.equal(server.calls.some(call => call.path === '/session'), true);
  const failing = create_store({
    fetcher: async () => json_response({}, false, 401),
    storage: create_storage()
  });
  await assert.rejects(failing.fetch_models(), /HTTP 401/);
  assert.equal(failing.get_state().models_status, 'failed');
  assert.equal(failing.get_state().models_error, '接口请求失败，HTTP 401');
  assert.equal(failing.get_state().busy, false);
});

test('取消与重试不产生状态错乱', async () => {
  let first = true;
  const server = create_task_server({
    on_create: (body, task) => {
      if (!first) return;
      first = false;
      task.status = 'running';
      task.finished_at = null;
      for (const run of task.runs) {
        run.status = 'running';
        run.html = null;
        run.finished_at = null;
        run.phase = 'waiting';
      }
    }
  });
  const store = await ready_store(server);
  const running = store.start_test();
  await settle();
  const started = store.get_state();
  assert.equal(started.busy, true);
  assert.equal(started.tracking, true);
  assert.equal(await store.cancel(), true);
  await running;
  const cancelled_state = store.get_state();
  assert.equal(cancelled_state.busy, false);
  assert.equal(cancelled_state.cancelling, false);
  assert.equal(cancelled_state.task_status, 'cancelled');
  assert.equal(cancelled_state.runs[0].status, 'cancelled');
  assert.equal(cancelled_state.runs[0].error, '已取消');
  assert.equal(cancelled_state.progress.total, 1);
  assert.equal(cancelled_state.progress.done, 1);
  assert.equal(cancelled_state.works.length, 0);
  assert.equal(await store.cancel(), false);
  await with_confirm(() => store.retry_run(cancelled_state.runs[0].id));
  await settle();
  const retried = store.get_state();
  assert.equal(retried.busy, false);
  assert.equal(retried.runs[0].status, 'success');
  assert.equal(retried.runs[0].error, null);
  assert.equal(retried.works.length, 1);
  assert.equal(retried.works[0].html, '<div>作品</div>');
  assert.equal(retried.progress.total, 1);
  assert.equal(retried.progress.done, 1);
  await assert.rejects(store.retry_run('不存在'), /未找到可重试的模型运行记录/);
});

test('并发运行与进度', async () => {
  const server = create_task_server();
  const store = create_store({ fetcher: server.fetcher, storage: create_storage() });
  store.save_settings(base_settings({ concurrency: 2, selected_model_ids: ['m1', 'm2'] }));
  await store.fetch_models();
  await store.start_test();
  await settle();
  const state = store.get_state();
  assert.equal(state.progress.total, 2);
  assert.equal(state.progress.done, 2);
  assert.deepEqual(state.runs.map(run => run.status), ['success', 'success']);
  assert.equal(state.works.length, 2);
  assert.equal(state.busy, false);
  const created = created_call(server);
  assert.equal(created.body.concurrency, 2);
  assert.deepEqual(created.body.selected_model_ids, ['m1', 'm2']);
});

test('短密钥不替换并给出提示', async () => {
  const server = create_task_server({
    on_create: (body, task) => { for (const run of task.runs) run.html = '<div>sk-abc</div>'; }
  });
  const store = await ready_store(server);
  store.save_settings(base_settings({ selected_model_ids: ['m1'], api_key: 'sk-abc' }));
  await store.start_test();
  await settle();
  const state = store.get_state();
  assert.equal(state.runs[0].status, 'success');
  assert.equal(state.runs[0].html, '<div>sk-abc</div>');
  assert.equal(state.runs[0].notice, undefined);
  assert.equal(state.works[0].html, '<div>sk-abc</div>');
});

test('长密钥在归档前替换', async () => {
  const server = create_task_server({
    on_create: (body, task) => { for (const run of task.runs) run.html = '<div>sk-1234567890</div>'; }
  });
  const storage = create_storage();
  const store = await ready_store(server, storage);
  store.save_settings(base_settings({ selected_model_ids: ['m1'], api_key: 'sk-1234567890' }));
  await store.start_test();
  await settle();
  const state = store.get_state();
  assert.equal(state.runs[0].html, '<div>[已隐藏]</div>');
  assert.equal(state.runs[0].notice, undefined);
  assert.equal(state.works[0].html, '<div>[已隐藏]</div>');
  assert.equal(JSON.parse(storage.getItem(WORKS_KEY))[0].html.includes('sk-1234567890'), false);
});

test('删除重命名清空', () => {
  const storage = create_storage({
    [WORKS_KEY]: JSON.stringify([
      { id: 'w1', model_id: 'm1', html: '<div>一</div>' },
      { id: 'w2', model_id: 'm2', html: '<div>二</div>', title: '旧标题' },
      { id: 'w3', model_id: 'm3', html: '<div>三</div>' }
    ])
  });
  const store = create_store({ fetcher: async () => { throw new Error('未触网'); }, storage });
  assert.equal(store.get_state().works.length, 3);
  assert.equal(store.get_state().works[0].title, '');
  assert.equal(work_title(store.get_state().works[0]), 'm1');
  assert.equal(work_title({}), '作品');
  assert.equal(store.rename_work('w1', '  新标题  '), true);
  assert.equal(work_title(store.get_state().works.find(work => work.id === 'w1')), '新标题');
  assert.equal(JSON.parse(storage.getItem(WORKS_KEY))[0].title, '新标题');
  assert.equal(store.rename_work('w1', '   '), true);
  assert.equal(work_title(store.get_state().works.find(work => work.id === 'w1')), 'm1');
  assert.equal(store.remove_work('w2'), true);
  assert.deepEqual(store.get_state().works.map(work => work.id), ['w1', 'w3']);
  assert.equal(store.remove_works(['w1', '不存在']), true);
  assert.deepEqual(store.get_state().works.map(work => work.id), ['w3']);
  assert.equal(JSON.parse(storage.getItem(WORKS_KEY)).length, 1);
  assert.equal(store.clear_works(), true);
  assert.deepEqual(store.get_state().works, []);
  assert.deepEqual(JSON.parse(storage.getItem(WORKS_KEY)), []);
});

test('作品写入失败回报 false', () => {
  const storage = {
    getItem: () => null,
    setItem: () => { throw new Error('配额已满'); },
    removeItem: () => {}
  };
  const store = create_store({ fetcher: async () => { throw new Error('未触网'); }, storage });
  assert.equal(store.clear_works(), false);
  assert.equal(store.remove_work('w1'), false);
  assert.equal(store.rename_work('w1', '标题'), false);
});

test('运行中拒绝并发操作', async () => {
  const server = create_task_server({ hold_create: true });
  const store = await ready_store(server);
  const running = store.start_test();
  assert.equal(store.get_state().busy, true);
  assert.throws(() => store.save_settings(base_settings()), /已有操作正在执行/);
  await assert.rejects(store.start_test(), /已有操作正在执行/);
  await assert.rejects(store.fetch_models(), /已有操作正在执行/);
  assert.equal(await store.cancel(), true);
  await running;
  const state = store.get_state();
  assert.equal(state.busy, false);
  assert.equal(state.pending_submission, true);
});

test('运行中拒绝清除密钥', async () => {
  const server = create_task_server({
    create_delay_ms: 20,
    on_create: (body, task) => { for (const run of task.runs) run.html = '<div>sk-1234567890</div>'; }
  });
  const storage = create_storage();
  const store = await ready_store(server, storage);
  store.save_settings(base_settings({ selected_model_ids: ['m1'], api_key: 'sk-1234567890', remember_key: true }));
  let published = 0;
  const unsubscribe = store.subscribe(() => { published += 1; });
  const running = store.start_test();
  assert.equal(store.get_state().busy, true);
  assert.equal(store.clear_key(), false);
  assert.equal(store.get_state().has_key, true);
  assert.equal(JSON.parse(storage.getItem(SETTINGS_KEY)).api_key, 'sk-1234567890');
  await running;
  await settle();
  unsubscribe();
  const state = store.get_state();
  assert.equal(state.runs[0].html, '<div>[已隐藏]</div>');
  assert.equal(state.works[0].html, '<div>[已隐藏]</div>');
  assert.equal(JSON.parse(storage.getItem(WORKS_KEY))[0].html.includes('sk-1234567890'), false);
  assert.equal(store.clear_key(), true);
  assert.equal(store.get_state().has_key, false);
  assert.equal(published > 0, true);
});

test('归档脱敏使用当次运行的密钥快照', async () => {
  const server = create_task_server({
    create_delay_ms: 20,
    on_create: (body, task) => { for (const run of task.runs) run.html = '<div>sk-1234567890</div>'; }
  });
  const store = await ready_store(server);
  store.save_settings(base_settings({ selected_model_ids: ['m1'], api_key: 'sk-1234567890' }));
  const running = store.start_test();
  assert.equal(store.clear_key(), false);
  await running;
  await settle();
  assert.equal(created_call(server).body.api_key, 'sk-1234567890');
  assert.equal(store.get_state().has_key, true);
  const state = store.get_state();
  assert.equal(state.runs[0].html, '<div>[已隐藏]</div>');
  assert.equal(state.works[0].html, '<div>[已隐藏]</div>');
});

test('启动条件校验', async () => {
  const store = create_store({ fetcher: create_task_server().fetcher, storage: create_storage() });
  await assert.rejects(store.start_test(), /请获取并选择模型/);
  store.save_settings(base_settings({ prompt: '   ' }));
  await assert.rejects(store.start_test(), /请获取并选择模型/);
});

test('运行请求体使用共用运行参数', async () => {
  const server = create_task_server();
  const store = await ready_store(server);
  store.save_settings(base_settings({
    selected_model_ids: ['m1'],
    run_parameters: { context_window: 524288, max_output_tokens: 32768, reasoning_effort: 'high', stream: false, custom: { temperature: 0.4 } }
  }));
  await store.start_test();
  await settle();
  assert.equal(store.get_state().runs[0].status, 'success');
  assert.deepEqual(created_call(server).body, {
    endpoint: 'https://example.com/v1',
    api_key: '',
    selected_model_ids: ['m1'],
    prompt: '画一只猫',
    concurrency: 1,
    run_parameters: { context_window: 524288, max_output_tokens: 32768, reasoning_effort: 'high', stream: false, custom: { temperature: 0.4 } },
    repeat_count: 1,
    batch_size: 1
  });
});

test('运行参数非法时启动测试被拒绝', async () => {
  const store = await ready_store(create_task_server());
  const state = store.get_state();
  state.settings.run_parameters.reasoning_effort = 'none';
  await assert.rejects(store.start_test(), /思考等级取值不合法/);
  assert.equal(store.get_state().busy, false);
  assert.deepEqual(store.get_state().runs, []);
});

test('关闭记住密钥且未填新密钥时清空内存密钥', () => {
  const storage = create_storage();
  const fetcher = async () => { throw new Error('未触网'); };
  const store = create_store({ fetcher, storage });
  store.save_settings(base_settings({ api_key: 'sk-1234567890', remember_key: true }));
  assert.equal(store.get_state().has_key, true);
  store.save_settings(base_settings({ remember_key: false }));
  assert.equal(store.get_state().has_key, false);
  assert.equal(store.get_state().settings.remember_key, false);
  assert.equal('api_key' in JSON.parse(storage.getItem(SETTINGS_KEY)), false);
  store.save_settings(base_settings({ api_key: 'sk-0987654321', remember_key: false }));
  assert.equal(store.get_state().has_key, true);
  assert.equal('api_key' in JSON.parse(storage.getItem(SETTINGS_KEY)), false);
  store.save_settings(base_settings({ api_key: 'sk-0987654321', remember_key: true }));
  assert.equal(store.get_state().has_key, true);
  assert.equal(JSON.parse(storage.getItem(SETTINGS_KEY)).api_key, 'sk-0987654321');
});

test('流式运行累计接收字符并归档', async () => {
  const server = create_task_server({
    on_create: (body, task) => {
      for (const run of task.runs) {
        run.html = '<div>流式</div>';
        run.received = 13;
        run.stream_done = true;
        run.finish_reason = 'stop';
      }
    }
  });
  const store = await ready_store(server);
  store.save_settings(base_settings({
    selected_model_ids: ['m1'],
    run_parameters: { ...DEFAULT_RUN_PARAMETERS, stream: true, custom: {} }
  }));
  await store.start_test();
  await settle();
  const state = store.get_state();
  assert.equal(created_call(server).body.run_parameters.stream, true);
  assert.equal(state.runs[0].status, 'success');
  assert.equal(state.runs[0].received, 13);
  assert.equal(state.runs[0].html, '<div>流式</div>');
  assert.equal(state.works[0].html, '<div>流式</div>');
});

test('非流式请求不更新接收字符数', async () => {
  const store = await ready_store(create_task_server());
  store.save_settings(base_settings({ selected_model_ids: ['m1'] }));
  await store.start_test();
  await settle();
  assert.equal(store.get_state().runs[0].received, 0);
});

test('运行结束后清空已选模型并记录上一批', async () => {
  const storage = create_storage();
  const server = create_task_server();
  const store = await ready_store(server, storage);
  store.save_settings(base_settings({ selected_model_ids: ['m1', 'm2'] }));
  await store.start_test();
  await settle();
  const state = store.get_state();
  assert.deepEqual(state.settings.selected_model_ids, []);
  assert.deepEqual(JSON.parse(storage.getItem(SETTINGS_KEY)).selected_model_ids, []);
  assert.deepEqual(state.last_run_model_ids, ['m1', 'm2']);
  await assert.rejects(store.start_test(), /请获取并选择模型/);
  await with_confirm(() => store.retry_run());
  await settle();
  const again = store.get_state();
  assert.deepEqual(again.runs.map(run => run.model_id), ['m1', 'm2']);
  assert.deepEqual(again.last_run_model_ids, ['m1', 'm2']);
  assert.deepEqual(again.settings.selected_model_ids, []);
});

test('清空选择落盘失败不阻塞运行结果', async () => {
  const map = new Map();
  const storage = {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      if (key === SETTINGS_KEY) throw new Error('配额已满');
      map.set(key, String(value));
    },
    removeItem: key => { map.delete(key); }
  };
  const store = await ready_store(create_task_server(), storage);
  store.save_settings(base_settings({ selected_model_ids: ['m1'] }));
  await store.start_test();
  await settle();
  const state = store.get_state();
  assert.equal(state.runs[0].status, 'success');
  assert.deepEqual(state.settings.selected_model_ids, []);
  assert.deepEqual(state.last_run_model_ids, ['m1']);
  assert.equal(map.has(SETTINGS_KEY), false);
});

test('任务列表分页按接口总数返回', async () => {
  const server = create_task_server();
  const store = await ready_store(server);
  for (let index = 0; index < 3; index += 1) {
    store.save_settings(base_settings({ selected_model_ids: ['m1'] }));
    await store.start_test();
  }
  await settle();
  await store.load_task_list(2, 0);
  const first_page = store.get_state();
  assert.equal(first_page.task_total, 3);
  assert.equal(first_page.task_list_loading, false);
  assert.equal(first_page.task_list_error, '');
  assert.deepEqual(first_page.task_list.map(item => item.id), ['task3', 'task2']);
  await store.load_task_list(2, 2);
  const second_page = store.get_state();
  assert.equal(second_page.task_total, 3);
  assert.deepEqual(second_page.task_list.map(item => item.id), ['task1']);
  assert.equal(second_page.task_list[0].status, 'success');
  assert.equal(second_page.task_list[0].model_count, 1);
  assert.equal(second_page.task_list[0].total, 1);
  assert.equal(second_page.task_list[0].done, 1);
  assert.equal(second_page.task_list[0].success, 1);
  assert.equal(second_page.task_list[0].cancelled, 0);
  assert.equal(typeof second_page.task_list[0].created_at, 'string');
  assert.equal(server.calls.some(call => call.path === '/tasks?limit=2&offset=2' && call.method === 'GET'), true);
});

test('删除任务后待确认提交与本地提交记录保持不变', async () => {
  const options = {};
  const server = create_task_server(options);
  const storage = create_storage();
  const store = await ready_store(server, storage);
  await store.start_test();
  await settle();
  const target = store.get_state().task_id;
  assert.equal(target, 'task1');
  store.save_settings(base_settings({ selected_model_ids: ['m1'] }));
  options.hold_create = true;
  const running = store.start_test();
  await settle();
  assert.equal(store.get_state().pending_submission, true);
  assert.equal(await store.cancel(), true);
  await running;
  assert.equal(store.get_state().pending_submission, true);
  const saved = storage.getItem(SUBMISSION_KEY);
  assert.notEqual(saved, null);
  await store.delete_task(target);
  const state = store.get_state();
  assert.equal(state.pending_submission, true);
  assert.equal(storage.getItem(SUBMISSION_KEY), saved);
  assert.equal(state.task_notice, '');
  assert.equal(create_store({ fetcher: server.fetcher, storage }).get_state().pending_submission, true);
});

test('创建任务返回约定 409 文案时才清空待确认提交', async () => {
  const server = create_task_server({ create_conflict: TOMBSTONE_MESSAGE });
  const storage = create_storage();
  const store = await ready_store(server, storage);
  await assert.rejects(store.start_test(), new RegExp(TOMBSTONE_MESSAGE));
  const state = store.get_state();
  assert.equal(state.pending_submission, false);
  assert.equal(JSON.parse(storage.getItem(SUBMISSION_KEY)), null);
  assert.equal(state.task_notice, TOMBSTONE_MESSAGE);
  assert.equal(create_store({ fetcher: server.fetcher, storage }).get_state().pending_submission, false);
  await assert.rejects(store.retry_submission(), /没有待确认的提交/);
});
