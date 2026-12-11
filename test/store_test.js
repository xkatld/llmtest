import assert from 'node:assert/strict';
import test from 'node:test';
import { create_store, work_title } from '../src/core/store.js';
import { DEFAULT_RUN_PARAMETERS } from '../src/core/settings.js';

const SETTINGS_KEY = 'llmtest.settings.v1';
const WORKS_KEY = 'llmtest.works.v1';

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

function stream_response(chunks) {
  const encoder = new TextEncoder();
  let index = 0;
  return {
    ok: true,
    status: 200,
    body: {
      getReader() {
        return {
          read: async () => (index < chunks.length
            ? { done: false, value: encoder.encode(chunks[index++]) }
            : { done: true, value: undefined }),
          cancel: async () => {}
        };
      }
    }
  };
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

function model_fetcher(content) {
  return async (url, options) => {
    if (url.endsWith('/models')) return json_response({ data: [{ id: 'm1' }, { id: 'm2' }] });
    if (typeof content === 'function') return content(url, options);
    return json_response({ choices: [{ message: { content } }] });
  };
}

async function ready_store(fetcher, storage = create_storage()) {
  const store = create_store({ fetcher, storage });
  store.save_settings(base_settings({ selected_model_ids: ['m1'] }));
  await store.fetch_models();
  return store;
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
  const store = await ready_store(model_fetcher('<div>作品</div>'));
  const state = store.get_state();
  assert.equal(state.models_status, 'ready');
  assert.equal(state.models_error, '');
  assert.deepEqual(state.models.map(model => model.id), ['m1', 'm2']);
  assert.equal(state.busy, false);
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
  let calls = 0;
  const fetcher = model_fetcher((url, options) => {
    calls += 1;
    if (calls === 1) {
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
      });
    }
    return json_response({ choices: [{ message: { content: '<div>重试成功</div>' } }] });
  });
  const store = await ready_store(fetcher);
  const running = store.start_test();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(store.get_state().busy, true);
  assert.equal(store.cancel(), true);
  await running;
  const cancelled_state = store.get_state();
  assert.equal(cancelled_state.busy, false);
  assert.equal(cancelled_state.runs[0].status, 'cancelled');
  assert.equal(cancelled_state.runs[0].error, '已取消');
  assert.deepEqual(cancelled_state.progress, { total: 1, done: 1 });
  assert.equal(cancelled_state.works.length, 0);
  assert.equal(store.cancel(), false);
  await store.retry_run('m1');
  const retried = store.get_state();
  assert.equal(retried.busy, false);
  assert.equal(retried.runs[0].status, 'success');
  assert.equal(retried.runs[0].error, '');
  assert.equal(retried.works.length, 1);
  assert.equal(retried.works[0].html, '<div>重试成功</div>');
  assert.deepEqual(retried.progress, { total: 1, done: 1 });
  await assert.rejects(store.retry_run('不存在'), /未找到可重试的模型运行记录/);
});

test('并发运行与进度', async () => {
  const fetcher = model_fetcher((url, options) => new Promise(resolve => {
    setTimeout(() => resolve(json_response({ choices: [{ message: { content: '<div>完成</div>' } }] })), 5);
  }));
  const store = create_store({ fetcher, storage: create_storage() });
  store.save_settings(base_settings({ concurrency: 2, selected_model_ids: ['m1', 'm2'] }));
  await store.fetch_models();
  await store.start_test();
  const state = store.get_state();
  assert.deepEqual(state.progress, { total: 2, done: 2 });
  assert.deepEqual(state.runs.map(run => run.status), ['success', 'success']);
  assert.equal(state.works.length, 2);
  assert.equal(state.busy, false);
});

test('短密钥不替换并给出提示', async () => {
  const store = await ready_store(model_fetcher('<div>sk-abc</div>'));
  store.save_settings(base_settings({ selected_model_ids: ['m1'], api_key: 'sk-abc' }));
  await store.start_test();
  const state = store.get_state();
  assert.equal(state.runs[0].status, 'success');
  assert.equal(state.runs[0].html, '<div>sk-abc</div>');
  assert.equal(state.runs[0].notice, '密钥长度不足 8 位，已跳过内容中的密钥替换');
  assert.equal(state.works[0].html, '<div>sk-abc</div>');
});

test('长密钥在归档前替换', async () => {
  const storage = create_storage();
  const store = await ready_store(model_fetcher('<div>sk-1234567890</div>'), storage);
  store.save_settings(base_settings({ selected_model_ids: ['m1'], api_key: 'sk-1234567890' }));
  await store.start_test();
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
  const fetcher = model_fetcher((url, options) => new Promise(resolve => {
    setTimeout(() => resolve(json_response({ choices: [{ message: { content: '<div>完成</div>' } }] })), 5);
  }));
  const store = await ready_store(fetcher);
  const running = store.start_test();
  assert.throws(() => store.save_settings(base_settings()), /已有操作正在执行/);
  await assert.rejects(store.start_test(), /已有操作正在执行/);
  await assert.rejects(store.fetch_models(), /已有操作正在执行/);
  await running;
  assert.equal(store.get_state().busy, false);
});

test('运行中拒绝清除密钥', async () => {
  const fetcher = model_fetcher((url, options) => new Promise(resolve => {
    setTimeout(() => resolve(json_response({ choices: [{ message: { content: '<div>sk-1234567890</div>' } }] })), 5);
  }));
  const storage = create_storage();
  const store = await ready_store(fetcher, storage);
  store.save_settings(base_settings({ selected_model_ids: ['m1'], api_key: 'sk-1234567890', remember_key: true }));
  let published = 0;
  const unsubscribe = store.subscribe(() => { published += 1; });
  const running = store.start_test();
  assert.equal(store.get_state().busy, true);
  assert.equal(store.clear_key(), false);
  assert.equal(store.get_state().has_key, true);
  assert.equal(JSON.parse(storage.getItem(SETTINGS_KEY)).api_key, 'sk-1234567890');
  await running;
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
  let headers_seen = null;
  const fetcher = model_fetcher((url, options) => {
    headers_seen = options.headers;
    return new Promise(resolve => {
      setTimeout(() => resolve(json_response({ choices: [{ message: { content: '<div>sk-1234567890</div>' } }] })), 5);
    });
  });
  const store = await ready_store(fetcher);
  store.save_settings(base_settings({ selected_model_ids: ['m1'], api_key: 'sk-1234567890' }));
  const running = store.start_test();
  assert.equal(store.clear_key(), false);
  await running;
  assert.equal(headers_seen.Authorization, 'Bearer sk-1234567890');
  const state = store.get_state();
  assert.equal(state.runs[0].html, '<div>[已隐藏]</div>');
  assert.equal(state.works[0].html, '<div>[已隐藏]</div>');
});

test('启动条件校验', async () => {
  const store = create_store({ fetcher: model_fetcher('<div>作品</div>'), storage: create_storage() });
  await assert.rejects(store.start_test(), /请获取并选择模型/);
  store.save_settings(base_settings({ prompt: '   ' }));
  await assert.rejects(store.start_test(), /请获取并选择模型/);
});

test('运行请求体使用共用运行参数', async () => {
  let body = null;
  const fetcher = model_fetcher((url, options) => {
    body = JSON.parse(options.body);
    return json_response({ choices: [{ message: { content: '<div>作品</div>' } }] });
  });
  const store = await ready_store(fetcher);
  store.save_settings(base_settings({
    selected_model_ids: ['m1'],
    run_parameters: { context_window: 524288, max_output_tokens: 32768, reasoning_effort: 'high', stream: false, custom: { temperature: 0.4 } }
  }));
  await store.start_test();
  assert.equal(store.get_state().runs[0].status, 'success');
  assert.deepEqual(body, {
    model: 'm1',
    messages: [{ role: 'user', content: '画一只猫' }],
    stream: false,
    temperature: 0.4,
    max_tokens: 32768,
    reasoning_effort: 'high'
  });
});

test('运行参数非法时启动测试被拒绝', async () => {
  const store = await ready_store(model_fetcher('<div>作品</div>'));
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
  let body = null;
  const fetcher = model_fetcher((url, options) => {
    body = JSON.parse(options.body);
    return stream_response([
      'data: {"choices":[{"delta":{"content":"<div>"}}]}\n',
      ': keep-alive\n',
      'data: {"choices":[{"delta":{"content":"流式"}}]}}\n',
      'data: 坏行\n',
      'data: {"choices":[{"delta":{"content":"</div>"}}]}\n',
      'data: [DONE]\n'
    ]);
  });
  const store = await ready_store(fetcher);
  store.save_settings(base_settings({
    selected_model_ids: ['m1'],
    run_parameters: { ...DEFAULT_RUN_PARAMETERS, stream: true, custom: {} }
  }));
  await store.start_test();
  const state = store.get_state();
  assert.equal(body.stream, true);
  assert.equal(state.runs[0].status, 'success');
  assert.equal(state.runs[0].received, 13);
  assert.equal(state.runs[0].html, '<div>流式</div>');
  assert.equal(state.works[0].html, '<div>流式</div>');
});

test('非流式请求不更新接收字符数', async () => {
  const store = await ready_store(model_fetcher('<div>作品</div>'));
  store.save_settings(base_settings({ selected_model_ids: ['m1'] }));
  await store.start_test();
  assert.equal(store.get_state().runs[0].received, 0);
});

test('运行结束后清空已选模型并记录上一批', async () => {
  const storage = create_storage();
  const store = await ready_store(model_fetcher('<div>作品</div>'), storage);
  store.save_settings(base_settings({ selected_model_ids: ['m1', 'm2'] }));
  await store.start_test();
  const state = store.get_state();
  assert.deepEqual(state.settings.selected_model_ids, []);
  assert.deepEqual(JSON.parse(storage.getItem(SETTINGS_KEY)).selected_model_ids, []);
  assert.deepEqual(state.last_run_model_ids, ['m1', 'm2']);
  await assert.rejects(store.start_test(), /请获取并选择模型/);
  await store.start_test(state.last_run_model_ids);
  const again = store.get_state();
  assert.deepEqual(again.runs.map(run => run.model_id), ['m1', 'm2']);
  assert.deepEqual(again.last_run_model_ids, ['m1', 'm2']);
  assert.deepEqual(again.settings.selected_model_ids, []);
});

test('清空选择落盘失败不阻塞运行结果', async () => {
  const map = new Map();
  const storage = {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: () => { throw new Error('配额已满'); },
    removeItem: key => { map.delete(key); }
  };
  const store = await ready_store(model_fetcher('<div>作品</div>'), storage);
  store.save_settings(base_settings({ selected_model_ids: ['m1'] }));
  await store.start_test();
  const state = store.get_state();
  assert.equal(state.runs[0].status, 'success');
  assert.deepEqual(state.settings.selected_model_ids, []);
  assert.deepEqual(state.last_run_model_ids, ['m1']);
});
