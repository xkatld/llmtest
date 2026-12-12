import assert from 'node:assert/strict';
import test from 'node:test';
import {
  completion_body, DEFAULT_RUN_PARAMETERS, DEFAULT_TIMEOUT_MS, extract_html, is_cancelled, normalize_endpoint, read_models, request, request_stream,
  STREAM_IDLE_TIMEOUT_MS, STREAM_MAX_DURATION_MS, stream_line_content
} from '../src/core/provider.js';

function json_response(payload, ok = true, status = 200) {
  return { ok, status, json: async () => payload };
}

function stream_response(chunks, ok = true, status = 200) {
  const encoder = new TextEncoder();
  let index = 0;
  return {
    ok,
    status,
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

function hanging_fetcher(url, options) {
  return new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
  });
}

function paced_stream_fetcher(chunks, gap_ms, hang_after = false) {
  const encoder = new TextEncoder();
  return (url, options) => {
    let index = 0;
    return {
      ok: true,
      status: 200,
      body: {
        getReader() {
          return {
            read: () => new Promise((resolve, reject) => {
              if (hang_after && index >= chunks.length) {
                options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
                return;
              }
              const timer = setTimeout(() => {
                if (index >= chunks.length) resolve({ done: true, value: undefined });
                else resolve({ done: false, value: encoder.encode(chunks[index++]) });
              }, gap_ms);
              options.signal.addEventListener('abort', () => {
                clearTimeout(timer);
                reject(options.signal.reason);
              }, { once: true });
            }),
            cancel: async () => {}
          };
        }
      }
    };
  };
}

function run_parameters(extra = {}) {
  return { ...DEFAULT_RUN_PARAMETERS, custom: {}, ...extra };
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

test('模型列表解析仅保留元信息', () => {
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
  assert.equal(models[0].max_output_tokens, 4096);
  assert.equal('parameters' in models[0], false);
  assert.equal(models[1].context_window, null);
  assert.equal(models[1].max_output_tokens, 2048);
  assert.throws(() => read_models({}), /接口未返回模型列表/);
});

test('补全请求体使用共用运行参数', () => {
  const model = { id: 'm1', context_window: 8000, max_output_tokens: 1000 };
  const body = completion_body(model, { prompt: '你好', run_parameters: run_parameters({ max_output_tokens: 32768 }) });
  assert.deepEqual(body, { model: 'm1', messages: [{ role: 'user', content: '你好' }], stream: false, max_tokens: 32768 });
  assert.equal('context_window' in body, false);
  assert.equal('reasoning_effort' in body, false);
  const custom = completion_body(model, { prompt: '你好', run_parameters: run_parameters({ custom: { temperature: 0.5, top_p: 0.9 } }) });
  assert.equal(custom.max_tokens, 16384);
  assert.equal(custom.temperature, 0.5);
  assert.equal(custom.top_p, 0.9);
  const missing = completion_body(model, { prompt: '你好' });
  assert.equal(missing.max_tokens, 16384);
  assert.throws(() => completion_body(model, { prompt: '你好', run_parameters: run_parameters({ max_output_tokens: 0 }) }), /正整数/);
});

test('思考等级字段有无', () => {
  const model = { id: 'm1' };
  const off = completion_body(model, { prompt: '你好', run_parameters: run_parameters({ reasoning_effort: 'off' }) });
  assert.equal('reasoning_effort' in off, false);
  for (const effort of ['low', 'medium', 'high', 'xhigh']) {
    const body = completion_body(model, { prompt: '你好', run_parameters: run_parameters({ reasoning_effort: effort }) });
    assert.equal(body.reasoning_effort, effort);
  }
});

test('保留键不可覆盖', () => {
  const model = { id: 'm1' };
  const body = completion_body(model, {
    prompt: '你好',
    run_parameters: run_parameters({
      reasoning_effort: 'high',
      custom: { model: 'other', messages: [], stream: true, reasoning_effort: 'low', max_tokens: 64, temperature: 0.2 }
    })
  });
  assert.equal(body.model, 'm1');
  assert.deepEqual(body.messages, [{ role: 'user', content: '你好' }]);
  assert.equal(body.stream, false);
  assert.equal(body.reasoning_effort, 'high');
  assert.equal(body.max_tokens, 64);
  assert.equal(body.temperature, 0.2);
  const completion = completion_body(model, {
    prompt: '你好',
    run_parameters: run_parameters({ custom: { max_completion_tokens: 128 } })
  });
  assert.equal('max_tokens' in completion, false);
  assert.equal(completion.max_completion_tokens, 128);
});

test('提取 HTML', () => {
  assert.equal(extract_html({ choices: [{ message: { content: '```html\n<div>一</div>\n```' } }] }), '<div>一</div>');
  assert.equal(extract_html({ choices: [{ message: { content: '前言 <html><body>二</body></html> 后语' } }] }), '<html><body>二</body></html>');
  assert.equal(extract_html({ choices: [{ message: { content: [{ text: '<p>三</p>' }] } }] }), '<p>三</p>');
  assert.throws(() => extract_html({ choices: [{ message: { content: '只有文字' } }] }), /未找到 HTML/);
});

test('脚本字符串含结束标签时截断位置正确', () => {
  const content = '<html><body><script>const t = "</html>";</script></body></html> 后语';
  assert.equal(extract_html({ choices: [{ message: { content } }] }), '<html><body><script>const t = "</html>";</script></body></html>');
  const single = '<html><body><p>甲</p></body></html>';
  assert.equal(extract_html({ choices: [{ message: { content: single } }] }), single);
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

test('超时常量', () => {
  assert.equal(DEFAULT_TIMEOUT_MS, 300_000);
  assert.equal(STREAM_IDLE_TIMEOUT_MS, 60_000);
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

test('流式开关写入请求体', () => {
  const model = { id: 'm1' };
  const off = completion_body(model, { prompt: '你好', run_parameters: run_parameters() });
  assert.equal(off.stream, false);
  const on = completion_body(model, { prompt: '你好', run_parameters: run_parameters({ stream: true }) });
  assert.equal(on.stream, true);
  const forced = completion_body(model, {
    prompt: '你好',
    run_parameters: run_parameters({ stream: true, custom: { stream: false } })
  });
  assert.equal(forced.stream, true);
});

test('流式行解析', () => {
  assert.deepEqual(stream_line_content('data: {"choices":[{"delta":{"content":"甲"}}]}'), { done: false, content: '甲' });
  assert.deepEqual(stream_line_content('data:{"choices":[{"delta":{"content":[{"text":"甲"},{"text":"乙"}]}}]}'), { done: false, content: '甲乙' });
  assert.deepEqual(stream_line_content('data: {"choices":[{"delta":{}}]}'), { done: false, content: '' });
  assert.deepEqual(stream_line_content('data: [DONE]'), { done: true, content: '' });
  assert.equal(stream_line_content(': keep-alive'), null);
  assert.equal(stream_line_content('event: message'), null);
  assert.equal(stream_line_content('data: 不是 JSON'), null);
  assert.equal(stream_line_content(''), null);
  assert.equal(stream_line_content(undefined), null);
});

test('流式请求按行累计并回调字符数', async () => {
  const progress = [];
  const fetcher = async () => stream_response([
    'data: {"choices":[{"delta":{"content":"<div>"}}]}\n',
    ': keep-alive\n',
    'data: 坏行\n',
    'data: {"choices":[{"delta":{"content":[{"text":"一"},{"text":"二"}]}}]}\n',
    'data: [DONE]\n',
    'data: {"choices":[{"delta":{"content":"忽略"}}]}\n'
  ]);
  const payload = await request_stream(fetcher, 'https://example.com/v1', '', 'chat/completions', { stream: true }, {
    on_progress: count => progress.push(count)
  });
  assert.deepEqual(payload, { choices: [{ message: { content: '<div>一二' } }] });
  assert.deepEqual(progress, [5, 7]);
  assert.equal(extract_html(payload), '<div>一二');
});

test('流式请求兼容文本响应与跨块分行', async () => {
  const text_only = await request_stream(
    async () => ({ ok: true, status: 200, text: async () => 'data: {"choices":[{"delta":{"content":"<p>甲</p>"}}]}\n\ndata: [DONE]\n' }),
    'https://example.com/v1', '', 'chat/completions', { stream: true }
  );
  assert.deepEqual(text_only, { choices: [{ message: { content: '<p>甲</p>' } }] });
  const split = await request_stream(
    async () => stream_response(['data: {"choices":[{"delta":{"content":"<p>', '乙</p>"}}]}\ndata: [DONE]']),
    'https://example.com/v1', '', 'chat/completions', { stream: true }
  );
  assert.deepEqual(split, { choices: [{ message: { content: '<p>乙</p>' } }] });
});

test('流式请求失败映射与空闲超时', async () => {
  await assert.rejects(
    request_stream(async () => json_response({}, false, 500), 'https://example.com/v1', '', 'chat/completions', { stream: true }),
    /HTTP 500/
  );
  await assert.rejects(
    request_stream(async () => { throw new Error('断网'); }, 'https://example.com/v1', '', 'chat/completions', { stream: true }),
    /接口连接失败/
  );
  await assert.rejects(
    request_stream(hanging_fetcher, 'https://example.com/v1', '', 'chat/completions', { stream: true }, { idle_timeout_ms: 5 }),
    error => error.message === '流式响应中断，已 60 秒无数据' && error.idle === true && is_cancelled(error) === false
  );
  await assert.rejects(
    request_stream(
      paced_stream_fetcher(['data: {"choices":[{"delta":{"content":"甲"}}]}\n'], 5, true),
      'https://example.com/v1', '', 'chat/completions', { stream: true }, { idle_timeout_ms: 20 }
    ),
    /流式响应中断，已 60 秒无数据/
  );
  const controller = new AbortController();
  const cancelled = request_stream(hanging_fetcher, 'https://example.com/v1', '', 'chat/completions', { stream: true }, { signal: controller.signal });
  controller.abort();
  await assert.rejects(cancelled, error => is_cancelled(error));
});

test('流式空闲超时按收到数据续期且不受总时长限制', async () => {
  const chunks = [
    'data: {"choices":[{"delta":{"content":"<div>"}}]}\n',
    'data: {"choices":[{"delta":{"content":"甲"}}]}\n',
    'data: {"choices":[{"delta":{"content":"</div>"}}]}\n',
    'data: [DONE]\n'
  ];
  const payload = await request_stream(
    paced_stream_fetcher(chunks, 15),
    'https://example.com/v1', '', 'chat/completions', { stream: true },
    { idle_timeout_ms: 40, timeout_ms: 20 }
  );
  assert.deepEqual(payload, { choices: [{ message: { content: '<div>甲</div>' } }] });
  const with_keep_alive = await request_stream(
    paced_stream_fetcher([': keep-alive\n', 'data: {"choices":[{"delta":{"content":"乙"}}]}\n', 'data: [DONE]\n'], 15),
    'https://example.com/v1', '', 'chat/completions', { stream: true },
    { idle_timeout_ms: 40, timeout_ms: 20 }
  );
  assert.deepEqual(with_keep_alive, { choices: [{ message: { content: '乙' } }] });
});

test('流式仅思考片段续期空闲计时且不计入正文', async () => {
  const progress = [];
  const chunks = [
    'data: {"choices":[{"delta":{"reasoning_content":"思"}}]}\n',
    'data: {"choices":[{"delta":{"reasoning":"考"}}]}\n',
    'data: {"choices":[{"delta":{"reasoning_content":"中"}}]}\n'
  ];
  await assert.rejects(
    request_stream(
      paced_stream_fetcher(chunks, 15),
      'https://example.com/v1', '', 'chat/completions', { stream: true },
      { idle_timeout_ms: 25, timeout_ms: 20, on_progress: (count, phase) => progress.push([count, phase]) }
    ),
    error => error.message === '流式响应缺少结束标志' && error.idle !== true
  );
  assert.deepEqual(progress, [[0, 'thinking'], [0, 'thinking'], [0, 'thinking']]);
});

test('流式保活注释续期空闲计时且不产生进度', async () => {
  const progress = [];
  const payload = await request_stream(
    paced_stream_fetcher([': keep-alive\n', ': keep-alive\n', 'data: {"choices":[{"delta":{"content":"<p>甲</p>"}}]}\n', 'data: [DONE]\n'], 15),
    'https://example.com/v1', '', 'chat/completions', { stream: true },
    { idle_timeout_ms: 25, timeout_ms: 20, on_progress: (count, phase) => progress.push([count, phase]) }
  );
  assert.deepEqual(payload, { choices: [{ message: { content: '<p>甲</p>' } }] });
  assert.deepEqual(progress, [[8, 'streaming']]);
});

test('流式缺少结束标志被拒绝', async () => {
  await assert.rejects(
    request_stream(
      async () => stream_response(['data: {"choices":[{"delta":{"content":"<div>甲</div>"}}]}\n']),
      'https://example.com/v1', '', 'chat/completions', { stream: true }
    ),
    error => error.message === '流式响应缺少结束标志' && error.stream_done === false && error.error_type === 'interrupted'
  );
});

test('流式正常结束返回正文并按阶段回调', async () => {
  const progress = [];
  const payload = await request_stream(
    async () => stream_response([
      'data: {"choices":[{"delta":{"reasoning_content":"想"}}]}\n',
      'data: {"choices":[{"delta":{"content":"<div>"}}]}\n',
      'data: {"choices":[{"delta":{"content":"甲</div>"},"finish_reason":"stop"}]}\n',
      'data: [DONE]\n'
    ]),
    'https://example.com/v1', '', 'chat/completions', { stream: true },
    { on_progress: (count, phase) => progress.push([count, phase]) }
  );
  assert.deepEqual(payload, { choices: [{ message: { content: '<div>甲</div>' } }] });
  assert.deepEqual(progress, [[0, 'thinking'], [5, 'streaming'], [12, 'streaming']]);
});

test('流式硬上限触发后按超时类型报错且计时器清理完毕', async () => {
  const live = new Set();
  const real_set = globalThis.setTimeout;
  const real_clear = globalThis.clearTimeout;
  globalThis.setTimeout = (callback, delay, ...rest) => {
    const handle = real_set(() => { live.delete(handle); callback(); }, delay === STREAM_MAX_DURATION_MS ? 20 : delay, ...rest);
    live.add(handle);
    return handle;
  };
  globalThis.clearTimeout = handle => { live.delete(handle); real_clear(handle); };
  try {
    await assert.rejects(
      request_stream(
        paced_stream_fetcher(['data: {"choices":[{"delta":{"content":"<div>甲"}}]}\n'], 5, true),
        'https://example.com/v1', '', 'chat/completions', { stream: true },
        { idle_timeout_ms: 10_000, timeout_ms: 300_000 }
      ),
      error => error.message === '接口请求超时' && error.timeout === true && error.idle !== true &&
        error.error_type === 'timeout' && error.stream_done === false && is_cancelled(error) === false
    );
  } finally {
    globalThis.setTimeout = real_set;
    globalThis.clearTimeout = real_clear;
  }
  assert.equal(live.size, 0);
});

test('流式只有结束标记没有结束原因时记为正常结束', async () => {
  const payload = await request_stream(
    async () => stream_response([
      'data: {"choices":[{"delta":{"content":"<div>"}}]}\n',
      'data: {"choices":[{"delta":{"content":"甲</div>"}}]}\n',
      'data: [DONE]\n'
    ]),
    'https://example.com/v1', '', 'chat/completions', { stream: true }
  );
  assert.deepEqual(payload, { choices: [{ message: { content: '<div>甲</div>' } }] });
  assert.equal(extract_html(payload), '<div>甲</div>');
});
