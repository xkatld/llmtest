import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { create_http_server } from '../server/http.js';
import { open_storage } from '../server/storage.js';
import { create_tasks } from '../server/tasks.js';
import { DEFAULT_RUN_PARAMETERS } from '../src/core/provider.js';
import { create_diagnostics } from '../server/diagnostics.js';

const FINAL_STATUSES = ['success', 'failed', 'partial', 'cancelled'];

function fake_storage(total) {
  const finished = [];
  let resolve_done;
  const all_done = new Promise(resolve => { resolve_done = resolve; });
  return {
    recover: () => [],
    resume_info: () => null,
    resume: () => [],
    create: (owner, key, request_hash, task) => ({ id: task.id, status: 'queued', request_hash }),
    list: () => [],
    get: () => null,
    result: () => null,
    snapshot: () => null,
    owned_status: () => null,
    start: () => true,
    progress: () => {},
    finish(id, html, error) {
      finished.push({ id, html, error });
      if (finished.length === total) resolve_done();
    },
    stop: () => {},
    close: () => {},
    finished,
    all_done
  };
}

test('并发跨批次时峰值等于并发数', async () => {
  const total = 6;
  const storage = fake_storage(total);
  let running = 0;
  let peak = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const timer = setTimeout(release, 500);
  const fetcher = async () => {
    running += 1;
    peak = Math.max(peak, running);
    if (running === total) release();
    await gate;
    running -= 1;
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '<div>甲</div>' }, finish_reason: 'stop' }] })
    };
  };
  const tasks = create_tasks(storage, fetcher, 8);
  try {
    tasks.create('owner', 'key-1', {
      endpoint: 'https://example.com/v1',
      api_key: '',
      selected_model_ids: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'],
      prompt: '提示词',
      concurrency: 6,
      repeat_count: 1,
      batch_size: 1,
      run_parameters: DEFAULT_RUN_PARAMETERS
    });
    await storage.all_done;
    clearTimeout(timer);
    assert.equal(storage.finished.length, total);
    assert.equal(storage.finished.filter(run => run.error).length, 0);
    assert.equal(peak, 6);
  } finally {
    tasks.close();
  }
});

function ok_fetcher() {
  return async () => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: '<div>甲</div>' }, finish_reason: 'stop' }] })
  });
}

function blocked_fetcher() {
  return (url, options) => new Promise((_, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
  });
}

async function with_api(fetcher, action) {
  const dir = mkdtempSync(join(tmpdir(), 'llmtest-tasks-'));
  const tasks = create_tasks(open_storage(join(dir, 'tasks.sqlite')), fetcher, 8);
  const server = create_http_server(tasks, dir);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let cookie = '';
  async function call(path, options = {}) {
    const headers = { ...options.headers };
    if (cookie && !options.anonymous) headers.cookie = cookie;
    if (options.body) headers['content-type'] = 'application/json';
    const response = await fetch(`${base}/${path}`, { method: options.method ?? 'GET', headers, body: options.body });
    const issued = response.headers.getSetCookie();
    if (issued.length) cookie = issued[0].split(';')[0];
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  }
  try {
    await call('session');
    return await action(call);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    tasks.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

function submission_body(models) {
  return JSON.stringify({
    endpoint: 'https://example.com/v1',
    api_key: '',
    selected_model_ids: models,
    prompt: '提示词',
    concurrency: 1,
    repeat_count: 1,
    batch_size: 1,
    run_parameters: DEFAULT_RUN_PARAMETERS
  });
}

async function submit(call, key, models) {
  const response = await call('tasks', {
    method: 'POST',
    headers: { 'idempotency-key': key },
    body: submission_body(models)
  });
  assert.equal(response.status, 202);
  return response.body.id;
}

async function wait_final(call, id) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const { body } = await call(`tasks/${id}/progress`);
    if (FINAL_STATUSES.includes(body.status)) return body;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('任务未在限定时间内结束');
}

test('调试日志限制每个会话的容量，匿名请求看不到其它会话', () => {
  const logs = create_diagnostics();
  const { limit } = logs.read('a');
  for (let i = 0; i < limit + 3; i++) logs.record('a', 'info', 'task', String(i));
  assert.equal(logs.read('a').entries.length, limit);
  assert.equal(logs.read('a').entries[0].message, '3');
  assert.deepEqual(logs.read('b').entries, []);
  assert.deepEqual(logs.read(null).entries, []);
});

test('流式错误保留最近八帧摘要并隔离不同会话', async () => {
  const line = delta => `data: ${JSON.stringify({ choices: [{ delta }] })}\n`;
  const data = line({ reasoning_content: 'private-thinking' }) + line({ content: 'private-content' }).repeat(10) + 'data: {"error":{"message":"private-upstream"}}\n';
  await with_api(async () => new Response(data), async call => {
    const body = JSON.parse(submission_body(['private-model']));
    body.api_key = 'private-key';
    body.prompt = 'private-prompt';
    body.endpoint = 'https://example.com/private-path';
    body.run_parameters.stream = true;
    const task = await call('tasks', { method: 'POST', headers: { 'idempotency-key': 'private-idempotency' }, body: JSON.stringify(body) });
    assert.equal(task.status, 202);
    assert.equal((await wait_final(call, task.body.id)).status, 'failed');
    const { entries } = (await call('debug')).body;
    const failure = entries.at(-1);
    assert.equal(failure.level, 'error');
    assert.equal(failure.task_id, task.body.id);
    assert.equal(failure.run_id, task.body.runs[0].id);
    assert.equal(failure.phase, 'streaming');
    assert.equal(failure.stream_done, false);
    assert.equal(failure.frame_count, 12);
    assert.equal(failure.frames.length, 8);
    assert.equal(failure.frames.at(-1).kind, 'error');
    assert.equal(failure.received, 'private-content'.length * 10);
    assert.ok(entries.some(event => event.phase === 'thinking'));
    assert.doesNotMatch(JSON.stringify(entries), /private-/);
    assert.deepEqual((await call('debug', { anonymous: true })).body.entries, []);
    assert.deepEqual((await call('debug')).body.entries, []);
  });
});

test('模型列表失败记录实际上游状态，不含错误正文', async () => {
  await with_api(async () => new Response('private-body', { status: 429 }), async call => {
    const result = await call('models', { method: 'POST', body: submission_body(['test']) });
    assert.equal(result.status, 502);
    const { entries } = (await call('debug')).body;
    assert.equal(entries.length, 1);
    assert.equal(entries[0].scope, 'models');
    assert.equal(entries[0].level, 'error');
    assert.equal(entries[0].status, 429);
    assert.doesNotMatch(JSON.stringify(entries), /private-body/);
  });
});

test('任务列表分页参数与总数', async () => {
  await with_api(ok_fetcher(), async call => {
    const ids = [];
    for (let index = 0; index < 3; index++) {
      const id = await submit(call, `key-${index}`, ['m1', 'm2']);
      await wait_final(call, id);
      await new Promise(resolve => setTimeout(resolve, 5));
      ids.push(id);
    }
    const newest_first = [...ids].reverse();
    const all = await call('tasks');
    assert.equal(all.status, 200);
    assert.equal(all.body.total, 3);
    assert.deepEqual(all.body.tasks.map(task => task.id), newest_first);
    const first = all.body.tasks[0];
    assert.equal(first.status, 'success');
    assert.equal(typeof first.created_at, 'string');
    assert.equal(typeof first.finished_at, 'string');
    assert.equal(first.model_count, 2);
    assert.equal(first.success, 2);
    assert.equal(first.failed, 0);
    assert.equal(first.cancelled, 0);
    assert.deepEqual(first.progress, { total: 2, done: 2, success: 2, failed: 0, cancelled: 0 });
    const page = await call('tasks?limit=2&offset=0');
    assert.equal(page.body.total, 3);
    assert.deepEqual(page.body.tasks.map(task => task.id), newest_first.slice(0, 2));
    const tail = await call('tasks?limit=2&offset=2');
    assert.equal(tail.body.total, 3);
    assert.deepEqual(tail.body.tasks.map(task => task.id), [ids[0]]);
    for (const query of ['limit=abc', 'limit=0', 'limit=101', 'limit=1.5', 'offset=-1', 'offset=abc', 'limit=&offset=']) {
      const fallback = await call(`tasks?${query}`);
      assert.equal(fallback.status, 200);
      assert.equal(fallback.body.total, 3);
      assert.equal(fallback.body.tasks.length, 3);
    }
  });
});

test('非终态任务删除被拒', async () => {
  await with_api(blocked_fetcher(), async call => {
    const id = await submit(call, 'key-blocked', ['m1']);
    const rejected = await call(`tasks/${id}`, { method: 'DELETE' });
    assert.equal(rejected.status, 409);
    const kept = await call(`tasks/${id}`);
    assert.equal(kept.status, 200);
    const other_session = await call(`tasks/${id}`, { method: 'DELETE', anonymous: true });
    assert.equal(other_session.status, 404);
    const missing = await call('tasks/not-a-task', { method: 'DELETE' });
    assert.equal(missing.status, 404);
  });
});

test('删除后列表与运行记录均不存在', async () => {
  await with_api(ok_fetcher(), async call => {
    const id = await submit(call, 'key-delete', ['m1', 'm2']);
    const finished = await wait_final(call, id);
    assert.equal(finished.status, 'success');
    const run_id = finished.runs[0].id;
    const removed = await call(`tasks/${id}`, { method: 'DELETE' });
    assert.equal(removed.status, 204);
    assert.equal(removed.body, null);
    const list = await call('tasks');
    assert.equal(list.body.total, 0);
    assert.deepEqual(list.body.tasks, []);
    assert.equal((await call(`tasks/${id}`)).status, 404);
    assert.equal((await call(`tasks/${id}/progress`)).status, 404);
    assert.equal((await call(`tasks/${id}/runs/${run_id}/result`)).status, 404);
    assert.equal((await call(`tasks/${id}`, { method: 'DELETE' })).status, 404);
  });
});

test('删除后带原幂等键重提返回 409 且模型请求次数不增加', async () => {
  let requests = 0;
  const counting = async (url, options) => {
    requests += 1;
    return ok_fetcher()(url, options);
  };
  await with_api(counting, async call => {
    const id = await submit(call, 'key-replay', ['m1', 'm2']);
    const finished = await wait_final(call, id);
    assert.equal(finished.status, 'success');
    assert.equal(requests, 2);
    const removed = await call(`tasks/${id}`, { method: 'DELETE' });
    assert.equal(removed.status, 204);
    const replay = await call('tasks', {
      method: 'POST',
      headers: { 'idempotency-key': 'key-replay' },
      body: submission_body(['m1', 'm2'])
    });
    assert.equal(replay.status, 409);
    assert.equal(replay.body.error, '该提交对应的任务已被删除，请重新发起测试');
    assert.equal(requests, 2);
    const list = await call('tasks');
    assert.equal(list.body.total, 0);
    assert.deepEqual(list.body.tasks, []);
    const fresh = await submit(call, 'key-fresh', ['m1']);
    await wait_final(call, fresh);
    assert.equal(requests, 3);
  });
});
