import assert from 'node:assert/strict';
import test from 'node:test';
import {
  completion_body, extract_html, is_cancelled, normalize_endpoint, read_models, request
} from '../src/core/provider.js';

function json_response(payload, ok = true, status = 200) {
  return { ok, status, json: async () => payload };
}

test('接口地址校验', () => {
  assert.equal(normalize_endpoint('https://api.example.com/v1/'), 'https://api.example.com/v1');
  assert.equal(normalize_endpoint('http://127.0.0.1:11434/v1'), 'http://127.0.0.1:11434/v1');
  assert.throws(() => normalize_endpoint('不是地址'), /接口地址无效/);
  assert.throws(() => normalize_endpoint('ftp://example.com'), /HTTP 或 HTTPS/);
  assert.throws(() => normalize_endpoint('https://user:pass@example.com/v1'), /HTTP 或 HTTPS/);
  assert.throws(() => normalize_endpoint('https://example.com/v1?x=1'), /HTTP 或 HTTPS/);
  assert.throws(() => normalize_endpoint('https://example.com/v1#a'), /HTTP 或 HTTPS/);
});

test('模型列表解析', () => {
  const models = read_models({
    data: [
      { id: 'm1', name: '模型一', context_window: 128000, max_output_tokens: 4096 },
      { id: 'm1', name: '重复' },
      { id: '  ', name: '空' },
      { id: 7 },
      { id: 'm2', top_provider: { max_completion_tokens: 2048 } }
    ]
  });
  assert.deepEqual(models.map(model => model.id), ['m1', 'm2']);
  assert.equal(models[0].name, '模型一');
  assert.equal(models[0].context_window, 128000);
  assert.equal(models[0].parameters[1].default, 4096);
  assert.equal(models[1].max_output_tokens, 2048);
  assert.equal(models[1].parameters[0].label, '上下文窗口 · 未知，可补填');
  assert.throws(() => read_models({}), /接口未返回模型列表/);
});

test('补全请求体', () => {
  const model = { id: 'm1', context_window: 8000, max_output_tokens: 1000 };
  const body = completion_body(model, { prompt: '你好', model_parameters: {} });
  assert.deepEqual(body, { model: 'm1', messages: [{ role: 'user', content: '你好' }], stream: false, max_tokens: 1000 });
  const custom = completion_body(model, { prompt: '你好', model_parameters: { m1: { max_output_tokens: 64, temperature: 0.5 } } });
  assert.equal(custom.max_tokens, 64);
  assert.equal(custom.temperature, 0.5);
  assert.throws(() => completion_body(model, { prompt: '你好', model_parameters: { m1: { max_output_tokens: 0 } } }), /正整数/);
});

test('提取 HTML', () => {
  assert.equal(extract_html({ choices: [{ message: { content: '```html\n<div>一</div>\n```' } }] }), '<div>一</div>');
  assert.equal(extract_html({ choices: [{ message: { content: '前言 <html><body>二</body></html> 后语' } }] }), '<html><body>二</body></html>');
  assert.equal(extract_html({ choices: [{ message: { content: [{ text: '<p>三</p>' }] } }] }), '<p>三</p>');
  assert.throws(() => extract_html({ choices: [{ message: { content: '只有文字' } }] }), /未找到 HTML/);
});

test('请求成功与失败映射', async () => {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    return json_response({ ok: true });
  };
  const payload = await request(fetcher, 'https://example.com/v1', 'sk-key', 'models', null);
  assert.deepEqual(payload, { ok: true });
  assert.equal(calls[0].url, 'https://example.com/v1/models');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer sk-key');
  await assert.rejects(request(async () => json_response({}, false, 500), 'https://example.com/v1', '', 'models', null), /HTTP 500/);
  await assert.rejects(request(async () => ({ ok: true, status: 200, json: async () => { throw new Error('坏 JSON'); } }), 'https://example.com/v1', '', 'models', null), /有效 JSON/);
  await assert.rejects(request(async () => { throw new Error('断网'); }, 'https://example.com/v1', '', 'models', null), /接口连接失败/);
});

test('取消与超时', async () => {
  const controller = new AbortController();
  const hanging = (url, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
  });
  const cancelled = request(hanging, 'https://example.com/v1', '', 'models', null, { signal: controller.signal });
  controller.abort();
  await assert.rejects(cancelled, error => is_cancelled(error) && error.message === '请求已取消');
  await assert.rejects(request(hanging, 'https://example.com/v1', '', 'models', null, { timeout_ms: 5 }), /接口请求超时/);
  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(request(hanging, 'https://example.com/v1', '', 'models', null, { signal: aborted.signal }), error => is_cancelled(error));
});
