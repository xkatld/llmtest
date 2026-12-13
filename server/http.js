import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { RequestError, log_event } from './tasks.js';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2'
};
const MAX_BODY_BYTES = 1024 * 1024;

function session(request, response) {
  const token = /(?:^|;\s*)llmtest_session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie ?? '')?.[1];
  if (token) return createHash('sha256').update(token).digest('hex');
  const value = randomBytes(32).toString('hex');
  response.setHeader('Set-Cookie', `llmtest_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000`);
  return null;
}

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function read_body(request) {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError('请求须使用 JSON 格式', 415);
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new RequestError('请求内容过大', 413);
    chunks.push(chunk);
  }
  let input;
  try {
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError('请求内容不是有效的 JSON');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new RequestError('请提交对象');
  return input;
}

function page_number(raw, fallback, min, max) {
  if (raw === null) return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) return fallback;
  return value;
}

async function serve_file(response, root, pathname) {
  const filename = resolve(root, pathname === '/' ? 'index.html' : `.${pathname}`);
  const type = CONTENT_TYPES[extname(filename)];
  if (!filename.startsWith(root + sep) || !type) throw new RequestError('资源不存在', 404);
  let content;
  try {
    content = await readFile(filename);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') throw new RequestError('资源不存在', 404);
    throw error;
  }
  response.writeHead(200, { 'Content-Type': type });
  response.end(content);
}

export function create_http_server(tasks, root) {
  return createServer(async (request, response) => {
    const started = performance.now();
    let owner = null;
    let logged_path = '';
    try { logged_path = new URL(request.url, 'http://localhost').pathname; } catch { logged_path = ''; }
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.once('finish', () => log_event('http', '请求完成', {
      method: request.method, path: logged_path, status: response.statusCode,
      duration_ms: Math.round(performance.now() - started)
    }));
    try {
      const { method, headers } = request;
      const { pathname, searchParams: query } = new URL(request.url, 'http://localhost');
      if (!pathname.startsWith('/api/')) {
        if (method !== 'GET' && method !== 'HEAD') throw new RequestError('不支持此请求方式', 405);
        if (pathname === '/' || pathname === '/index.html') session(request, response);
        return await serve_file(response, root, pathname);
      }
      if (headers.origin && ![`http://${headers.host}`, `https://${headers.host}`].includes(headers.origin)) {
        throw new RequestError('不允许跨站请求', 403);
      }
      if (pathname === '/api/health' && method === 'GET') return json(response, 200, { ok: true });
      owner = session(request, response);
      if (pathname === '/api/session' && method === 'GET') return json(response, 200, { ok: true });
      if (pathname === '/api/debug' && method === 'GET') {
        return json(response, 200, tasks.diagnostics.read(owner));
      }
      if (pathname === '/api/models' && method === 'POST') {
        const controller = new AbortController();
        response.once('close', () => controller.abort());
        const models = await tasks.models(await read_body(request), controller.signal, owner);
        return json(response, 200, { models });
      }
      if (pathname === '/api/tasks') {
        if (method === 'POST') {
          if (!owner) throw new RequestError('请先建立会话', 401);
          return json(response, 202, tasks.create(owner, headers['idempotency-key'], await read_body(request)));
        }
        if (method === 'GET') {
          const limit = page_number(query.get('limit'), 20, 1, 100);
          const offset = page_number(query.get('offset'), 0, 0, Number.MAX_SAFE_INTEGER);
          return json(response, 200, owner ? tasks.list(owner, limit, offset) : { tasks: [], total: 0 });
        }
        throw new RequestError('不支持此请求方式', 405);
      }
      const route = /^\/api\/tasks\/([^/]+)(?:\/(cancel|progress|resume)|\/runs\/([^/]+)\/result)?$/.exec(pathname);
      if (!route) throw new RequestError('接口不存在', 404);
      const [, id, action, run_id] = route;
      if (!action && !run_id && method === 'DELETE') {
        if (!owner) throw new RequestError('任务不存在', 404);
        tasks.remove(owner, id);
        response.writeHead(204);
        return response.end();
      }
      const write = action === 'cancel' || action === 'resume';
      if (method !== (write ? 'POST' : 'GET')) throw new RequestError('不支持此请求方式', 405);
      if (!owner) throw new RequestError('任务不存在', 404);
      let data;
      if (run_id) data = tasks.result(owner, id, run_id);
      else if (action === 'resume') data = tasks.resume(owner, id, await read_body(request));
      else if (action === 'cancel') data = tasks.cancel(owner, id);
      else if (action === 'progress') data = tasks.snapshot(owner, id);
      else data = tasks.get(owner, id);
      if (!data) throw new RequestError('任务不存在', 404);
      return json(response, action === 'resume' ? 202 : 200, data);
    } catch (error) {
      if (response.destroyed) return;
      if (owner && !error.diagnosed && logged_path !== '/api/debug') {
        tasks.diagnostics.record(owner, 'error', 'http', '应用接口请求失败', {
          operation: logged_path === '/api/models' ? 'models' : 'tasks',
          status: error instanceof RequestError ? error.status : 500,
          duration_ms: Math.round(performance.now() - started)
        });
      }
      if (error instanceof RequestError) return json(response, error.status, { error: error.message });
      json(response, 500, { error: '服务内部错误' });
    }
  });
}
