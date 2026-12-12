import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTEXT_WINDOW_OPTIONS, DEFAULT_ENDPOINT, DEFAULT_RUN_PARAMETERS, DEFAULT_SETTINGS, MAX_OUTPUT_OPTIONS,
  MIN_MASK_KEY_LENGTH, REASONING_OPTIONS, RESERVED_PARAM_KEYS, SETTINGS_KEY, SETTINGS_VERSION, WORKS_KEY,
  drop_settings, read_settings, read_works, validate_run_parameters, write_settings, write_works
} from '../src/core/settings.js';

function create_storage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); },
    map
  };
}

function broken_storage() {
  return {
    getItem: () => { throw new Error('读取失败'); },
    setItem: () => { throw new Error('写入失败'); },
    removeItem: () => { throw new Error('删除失败'); }
  };
}

function run_parameters(extra = {}) {
  return { ...DEFAULT_RUN_PARAMETERS, custom: {}, ...extra };
}

test('默认设置与常量', () => {
  assert.equal(SETTINGS_KEY, 'llmtest.settings.v1');
  assert.equal(WORKS_KEY, 'llmtest.works.v1');
  assert.equal(SETTINGS_VERSION, 2);
  assert.equal(MIN_MASK_KEY_LENGTH, 8);
  assert.equal('model_parameters' in DEFAULT_SETTINGS, false);
  assert.deepEqual(DEFAULT_SETTINGS.run_parameters, {
    context_window: 131072, max_output_tokens: 16384, reasoning_effort: 'off', stream: false, custom: {}
  });
  assert.deepEqual(read_settings(create_storage()).settings, DEFAULT_SETTINGS);
  assert.equal(read_settings(create_storage()).key, '');
});

test('选项常量', () => {
  assert.deepEqual(CONTEXT_WINDOW_OPTIONS, [
    { label: '128K', value: 131072 },
    { label: '256K', value: 262144 },
    { label: '512K', value: 524288 },
    { label: '1M', value: 1048576 }
  ]);
  assert.deepEqual(MAX_OUTPUT_OPTIONS, [
    { label: '16K', value: 16384 },
    { label: '32K', value: 32768 },
    { label: '64K', value: 65536 },
    { label: '128K', value: 131072 }
  ]);
  assert.deepEqual(REASONING_OPTIONS, [
    { label: '关', value: 'off' },
    { label: '低', value: 'low' },
    { label: '中', value: 'medium' },
    { label: '高', value: 'high' },
    { label: '超高', value: 'xhigh' }
  ]);
  assert.deepEqual(RESERVED_PARAM_KEYS, ['model', 'messages', 'stream', 'max_tokens', 'max_completion_tokens', 'reasoning_effort']);
  assert.deepEqual(DEFAULT_RUN_PARAMETERS, {
    context_window: 131072, max_output_tokens: 16384, reasoning_effort: 'off', stream: false, custom: {}
  });
});

test('运行参数校验选项合法性', () => {
  for (const option of CONTEXT_WINDOW_OPTIONS) {
    assert.equal(validate_run_parameters(run_parameters({ context_window: option.value })), null);
  }
  for (const option of MAX_OUTPUT_OPTIONS) {
    assert.equal(validate_run_parameters(run_parameters({ max_output_tokens: option.value })), null);
  }
  for (const option of REASONING_OPTIONS) {
    assert.equal(validate_run_parameters(run_parameters({ reasoning_effort: option.value })), null);
  }
  assert.equal(validate_run_parameters(run_parameters({ context_window: 100000 })), '上下文窗口取值不合法');
  assert.equal(validate_run_parameters(run_parameters({ context_window: '131072' })), '上下文窗口取值不合法');
  assert.equal(validate_run_parameters(run_parameters({ max_output_tokens: 0 })), '最大输出长度取值不合法');
  assert.equal(validate_run_parameters(run_parameters({ reasoning_effort: 'none' })), '思考等级取值不合法');
  assert.equal(validate_run_parameters(run_parameters({ reasoning_effort: undefined })), '思考等级取值不合法');
  assert.equal(validate_run_parameters(run_parameters({ stream: true })), null);
  assert.equal(validate_run_parameters(run_parameters({ stream: false })), null);
  assert.equal(validate_run_parameters(run_parameters({ stream: 'true' })), '流式输出取值不合法');
  assert.equal(validate_run_parameters(run_parameters({ stream: 1 })), '流式输出取值不合法');
  assert.equal(validate_run_parameters(run_parameters({ stream: undefined })), '流式输出取值不合法');
  assert.equal(validate_run_parameters(undefined), '运行参数格式无效');
  assert.equal(validate_run_parameters([]), '运行参数格式无效');
});

test('旧设置缺少流式字段时按关处理', () => {
  const storage = create_storage({
    [SETTINGS_KEY]: JSON.stringify({
      version: 2,
      endpoint: 'https://example.com/v1',
      concurrency: 2,
      prompt: '旧提示词',
      selected_model_ids: ['a'],
      run_parameters: { context_window: 262144, max_output_tokens: 32768, reasoning_effort: 'high', custom: { temperature: 0.5 } },
      remember_key: false
    })
  });
  const { settings } = read_settings(storage);
  assert.deepEqual(settings.run_parameters, {
    context_window: 262144, max_output_tokens: 32768, reasoning_effort: 'high', stream: false, custom: { temperature: 0.5 }
  });
});

test('流式字段非法时回退默认运行参数', () => {
  const storage = create_storage({
    [SETTINGS_KEY]: JSON.stringify({
      version: 2,
      endpoint: 'https://example.com/v1',
      concurrency: 2,
      prompt: '旧提示词',
      run_parameters: { context_window: 262144, max_output_tokens: 32768, reasoning_effort: 'high', stream: 'yes', custom: {} },
      remember_key: false
    })
  });
  assert.deepEqual(read_settings(storage).settings.run_parameters, DEFAULT_RUN_PARAMETERS);
});

test('自定义参数键与类型校验', () => {
  assert.equal(validate_run_parameters(run_parameters({ custom: { temperature: 0.5, top_p: 1, echo: true, stop: 'END' } })), null);
  assert.equal(validate_run_parameters(run_parameters({ custom: [] })), '自定义参数必须是对象');
  assert.equal(validate_run_parameters(run_parameters({ custom: null })), '自定义参数必须是对象');
  assert.equal(validate_run_parameters(run_parameters({ custom: { '   ': 1 } })), '自定义参数键名不能为空');
  assert.equal(validate_run_parameters(run_parameters({ custom: { temperature: 1, ' temperature': 2 } })), '自定义参数键名重复：temperature');
  for (const key of RESERVED_PARAM_KEYS) {
    assert.equal(validate_run_parameters(run_parameters({ custom: { [key]: 1 } })), `自定义参数键名与内置字段冲突：${key}`);
  }
  assert.equal(validate_run_parameters(run_parameters({ custom: { ' max_tokens': 1 } })), '自定义参数键名与内置字段冲突：max_tokens');
  assert.equal(validate_run_parameters(run_parameters({ custom: { temperature: { a: 1 } } })), '自定义参数 temperature 的值仅支持字符串、数字或布尔');
  assert.equal(validate_run_parameters(run_parameters({ custom: { temperature: null } })), '自定义参数 temperature 的值仅支持字符串、数字或布尔');
  assert.equal(validate_run_parameters(run_parameters({ custom: { temperature: [1] } })), '自定义参数 temperature 的值仅支持字符串、数字或布尔');
  assert.equal(validate_run_parameters(run_parameters({ custom: { temperature: Number.NaN } })), '自定义参数 temperature 的值仅支持字符串、数字或布尔');
});

test('设置持久化与读取', () => {
  const storage = create_storage();
  const settings = {
    endpoint: 'https://example.com/v1',
    concurrency: 4,
    single_repeat_count: 1,
    batch_repeat_count: 1,
    batch_size: 1,
    prompt: '画一只猫',
    selected_model_ids: ['a', 'b'],
    run_parameters: run_parameters({ context_window: 262144, max_output_tokens: 32768, reasoning_effort: 'high', custom: { temperature: 0.5 } }),
    remember_key: false
  };
  assert.equal(write_settings(storage, settings, 'sk-1234567890'), true);
  const stored = JSON.parse(storage.getItem(SETTINGS_KEY));
  assert.equal(stored.version, SETTINGS_VERSION);
  assert.equal('api_key' in stored, false);
  assert.equal('model_parameters' in stored, false);
  assert.equal(stored.single_repeat_count, 1);
  assert.equal(stored.batch_repeat_count, 1);
  assert.equal(stored.batch_size, 1);
  assert.deepEqual(read_settings(storage).settings, settings);
  assert.equal(read_settings(storage).key, '');
});

test('版本 1 迁移', () => {
  const storage = create_storage({
    [SETTINGS_KEY]: JSON.stringify({
      version: 1,
      endpoint: 'https://example.com/v1',
      concurrency: 6,
      prompt: '旧提示词',
      selected_model_ids: ['a', 'a', 'b'],
      model_parameters: { a: { max_output_tokens: 512, temperature: 0.3 } },
      remember_key: true,
      api_key: 'sk-1234567890'
    })
  });
  const { settings, key } = read_settings(storage);
  assert.equal(settings.endpoint, 'https://example.com/v1');
  assert.equal(settings.concurrency, 6);
  assert.equal(settings.prompt, '旧提示词');
  assert.deepEqual(settings.selected_model_ids, ['a', 'b']);
  assert.equal(settings.remember_key, true);
  assert.equal(key, 'sk-1234567890');
  assert.equal('model_parameters' in settings, false);
  assert.deepEqual(settings.run_parameters, DEFAULT_RUN_PARAMETERS);
});

test('版本不符回退默认设置', () => {
  const storage = create_storage({
    [SETTINGS_KEY]: JSON.stringify({ version: 3, endpoint: 'https://old.example.com/v1', concurrency: 9, prompt: '旧提示词' })
  });
  const { settings, key } = read_settings(storage);
  assert.equal(settings.endpoint, DEFAULT_ENDPOINT);
  assert.equal(settings.concurrency, 1);
  assert.equal(settings.prompt, '');
  assert.deepEqual(settings.selected_model_ids, []);
  assert.deepEqual(settings.run_parameters, DEFAULT_RUN_PARAMETERS);
  assert.equal(key, '');
});

test('非法字段回退默认值', () => {
  const storage = create_storage({
    [SETTINGS_KEY]: JSON.stringify({
      version: 2,
      endpoint: 'ftp://example.com',
      concurrency: 0,
      prompt: 42,
      selected_model_ids: ['a', 'a', 7],
      run_parameters: { context_window: 1, max_output_tokens: 1, reasoning_effort: 'low', custom: { model: 1 } },
      remember_key: 'yes',
      api_key: 'sk-1234567890'
    })
  });
  const { settings, key } = read_settings(storage);
  assert.equal(settings.endpoint, DEFAULT_ENDPOINT);
  assert.equal(settings.concurrency, 1);
  assert.equal(settings.prompt, '');
  assert.deepEqual(settings.selected_model_ids, ['a']);
  assert.deepEqual(settings.run_parameters, DEFAULT_RUN_PARAMETERS);
  assert.equal(settings.remember_key, false);
  assert.equal(key, '');
});

test('记住密钥时落盘并恢复', () => {
  const storage = create_storage();
  const settings = { ...DEFAULT_SETTINGS, remember_key: true };
  assert.equal(write_settings(storage, settings, 'sk-1234567890'), true);
  assert.equal(JSON.parse(storage.getItem(SETTINGS_KEY)).api_key, 'sk-1234567890');
  assert.equal(read_settings(storage).key, 'sk-1234567890');
  assert.equal(write_settings(storage, settings, ''), true);
  assert.equal('api_key' in JSON.parse(storage.getItem(SETTINGS_KEY)), false);
});

test('写入失败回报 false', () => {
  const storage = broken_storage();
  assert.equal(write_settings(storage, DEFAULT_SETTINGS, ''), false);
  assert.equal(write_works(storage, []), false);
  assert.equal(drop_settings(storage), false);
  assert.deepEqual(read_settings(storage).settings, DEFAULT_SETTINGS);
  assert.deepEqual(read_works(storage), []);
});

test('清除设置后不再残留密钥', () => {
  const storage = create_storage({
    [SETTINGS_KEY]: JSON.stringify({ version: 2, remember_key: true, api_key: 'sk-1234567890' })
  });
  assert.equal(drop_settings(storage), true);
  assert.equal(storage.getItem(SETTINGS_KEY), null);
});

test('旧作品自动补 title', () => {
  const storage = create_storage({
    [WORKS_KEY]: JSON.stringify([
      { id: 'w1', model_id: 'm1', html: '<div>一</div>' },
      { id: 'w2', model_id: 'm2', html: '<div>二</div>', title: '已有标题' },
      { id: 3, html: '<div>三</div>' },
      { id: 'w4', model_id: 'm4' }
    ])
  });
  const works = read_works(storage);
  assert.equal(works.length, 2);
  assert.equal(works[0].title, '');
  assert.equal(works[1].title, '已有标题');
  assert.equal(write_works(storage, works), true);
  assert.equal(JSON.parse(storage.getItem(WORKS_KEY)).length, 2);
});
