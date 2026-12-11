import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ENDPOINT, DEFAULT_SETTINGS, MIN_MASK_KEY_LENGTH, SETTINGS_KEY, SETTINGS_VERSION, WORKS_KEY,
  drop_settings, read_settings, read_works, write_settings, write_works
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

test('默认设置与常量', () => {
  assert.equal(SETTINGS_KEY, 'llmtest.settings.v1');
  assert.equal(WORKS_KEY, 'llmtest.works.v1');
  assert.equal(SETTINGS_VERSION, 1);
  assert.equal(MIN_MASK_KEY_LENGTH, 8);
  assert.deepEqual(read_settings(create_storage()).settings, DEFAULT_SETTINGS);
  assert.equal(read_settings(create_storage()).key, '');
});

test('设置持久化与读取', () => {
  const storage = create_storage();
  const settings = {
    endpoint: 'https://example.com/v1',
    concurrency: 4,
    prompt: '画一只猫',
    selected_model_ids: ['a', 'b'],
    model_parameters: { a: { max_output_tokens: 512 } },
    remember_key: false
  };
  assert.equal(write_settings(storage, settings, 'sk-1234567890'), true);
  const stored = JSON.parse(storage.getItem(SETTINGS_KEY));
  assert.equal(stored.version, SETTINGS_VERSION);
  assert.equal('api_key' in stored, false);
  assert.deepEqual(read_settings(storage).settings, settings);
  assert.equal(read_settings(storage).key, '');
});

test('版本不符回退默认设置', () => {
  const storage = create_storage({
    [SETTINGS_KEY]: JSON.stringify({ version: 2, endpoint: 'https://old.example.com/v1', concurrency: 9, prompt: '旧提示词' })
  });
  const { settings, key } = read_settings(storage);
  assert.equal(settings.endpoint, DEFAULT_ENDPOINT);
  assert.equal(settings.concurrency, 1);
  assert.equal(settings.prompt, '');
  assert.deepEqual(settings.selected_model_ids, []);
  assert.equal(key, '');
});

test('非法字段回退默认值', () => {
  const storage = create_storage({
    [SETTINGS_KEY]: JSON.stringify({
      version: 1,
      endpoint: 'ftp://example.com',
      concurrency: 0,
      prompt: 42,
      selected_model_ids: ['a', 'a', 7],
      model_parameters: [],
      remember_key: 'yes',
      api_key: 'sk-1234567890'
    })
  });
  const { settings, key } = read_settings(storage);
  assert.equal(settings.endpoint, DEFAULT_ENDPOINT);
  assert.equal(settings.concurrency, 1);
  assert.equal(settings.prompt, '');
  assert.deepEqual(settings.selected_model_ids, ['a']);
  assert.deepEqual(settings.model_parameters, {});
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
    [SETTINGS_KEY]: JSON.stringify({ version: 1, remember_key: true, api_key: 'sk-1234567890' })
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
