import {
  cancelled_error, completion_body, DEFAULT_TIMEOUT_MS, extract_html, is_cancelled, normalize_endpoint, read_models, request,
  request_stream
} from './provider.js';
import {
  clone_run_parameters, drop_settings, MIN_MASK_KEY_LENGTH, read_settings, read_works, validate_run_parameters,
  write_settings, write_works
} from './settings.js';

export function work_title(work) {
  const title = typeof work?.title === 'string' ? work.title.trim() : '';
  return title || work?.model_id || '作品';
}

const PROGRESS_INTERVAL_MS = 200;

function create_id() {
  const values = globalThis.crypto.getRandomValues(new Uint32Array(4));
  return Array.from(values, value => value.toString(16).padStart(8, '0')).join('');
}

export function create_store({ fetcher = globalThis.fetch, storage = () => globalThis.localStorage, timeout_ms = DEFAULT_TIMEOUT_MS } = {}) {
  const restored = read_settings(storage);
  let settings = restored.settings;
  let key = restored.key;
  let models = [];
  let models_status = 'idle';
  let models_error = '';
  let runs = [];
  let works = read_works(storage);
  let busy = false;
  let operation_id = 0;
  let active_controller = null;
  let last_run_model_ids = [];
  const listeners = new Set();

  function publish() {
    for (const listener of listeners) listener();
  }

  function ensure_idle() {
    if (busy) throw new Error('已有操作正在执行');
  }

  function persist_settings() {
    return write_settings(storage, settings, key);
  }

  function persist_works() {
    return write_works(storage, works);
  }

  function begin_operation() {
    if (active_controller) active_controller.abort(cancelled_error());
    operation_id += 1;
    active_controller = new AbortController();
    busy = true;
    return { id: operation_id, signal: active_controller.signal };
  }

  function end_operation(id) {
    if (id !== operation_id) return;
    active_controller = null;
    busy = false;
    publish();
  }

  function cancel() {
    if (!active_controller) return false;
    active_controller.abort(cancelled_error());
    return true;
  }

  function save_settings(next) {
    ensure_idle();
    const run_parameters = next.run_parameters ?? settings.run_parameters;
    if (validate_run_parameters(run_parameters) !== null) return false;
    const endpoint = normalize_endpoint(next.endpoint);
    if (endpoint !== settings.endpoint) {
      key = '';
      models = [];
      models_status = 'idle';
      models_error = '';
      runs = [];
    }
    const next_key = typeof next.api_key === 'string' ? next.api_key.trim() : '';
    if (next_key) key = next_key;
    else if (next.remember_key !== true) key = '';
    settings = {
      endpoint,
      concurrency: Number.isSafeInteger(next.concurrency) && next.concurrency > 0 ? next.concurrency : settings.concurrency,
      prompt: typeof next.prompt === 'string' ? next.prompt : settings.prompt,
      selected_model_ids: [...new Set((next.selected_model_ids ?? []).filter(id => typeof id === 'string'))],
      run_parameters: clone_run_parameters(run_parameters),
      remember_key: next.remember_key === true
    };
    const saved = persist_settings();
    publish();
    return saved;
  }

  async function fetch_models() {
    ensure_idle();
    const operation = begin_operation();
    models_status = 'loading';
    models_error = '';
    const key_snapshot = key;
    publish();
    try {
      const payload = await request(fetcher, settings.endpoint, key_snapshot, 'models', null, { signal: operation.signal, timeout_ms });
      if (operation.id !== operation_id) return;
      models = read_models(payload);
      models_status = 'ready';
    } catch (error) {
      if (operation.id !== operation_id) return;
      if (is_cancelled(error)) {
        models_status = models.length ? 'ready' : 'idle';
      } else {
        models_status = 'failed';
        models_error = error.message;
      }
      throw error;
    } finally {
      end_operation(operation.id);
    }
  }

  function archive(run) {
    const work = {
      id: create_id(),
      model_id: run.model_id, title: '', html: run.html,
      duration_ms: run.duration_ms, created_at: new Date().toISOString()
    };
    works = [work, ...works];
    if (!persist_works()) {
      run.notice = [run.notice, '本地归档写入失败，刷新后可能无法恢复'].filter(Boolean).join('；');
    }
  }

  function progress_reporter(run) {
    let last = Number.NEGATIVE_INFINITY;
    return count => {
      run.received = count;
      const now = performance.now();
      if (now - last < PROGRESS_INTERVAL_MS) return;
      last = now;
      publish();
    };
  }

  async function run_model(model, run, operation) {
    const started_at = performance.now();
    const key_snapshot = key;
    run.status = 'running';
    publish();
    try {
      const body = completion_body(model, settings);
      const options = { signal: operation.signal, timeout_ms };
      const payload = body.stream === true
        ? await request_stream(fetcher, settings.endpoint, key_snapshot, 'chat/completions', body, { ...options, on_progress: progress_reporter(run) })
        : await request(fetcher, settings.endpoint, key_snapshot, 'chat/completions', body, options);
      const html = extract_html(payload);
      if (key_snapshot && key_snapshot.length >= MIN_MASK_KEY_LENGTH) {
        run.html = html.replaceAll(key_snapshot, '[已隐藏]');
      } else {
        run.html = html;
        if (key_snapshot) run.notice = `密钥长度不足 ${MIN_MASK_KEY_LENGTH} 位，已跳过内容中的密钥替换`;
      }
      run.status = 'success';
    } catch (error) {
      run.status = is_cancelled(error) ? 'cancelled' : 'failed';
      run.error = is_cancelled(error) ? '已取消' : error.message;
    } finally {
      run.duration_ms = Math.round(performance.now() - started_at);
      if (run.status === 'success') archive(run);
      publish();
    }
  }

  async function start_test(model_ids) {
    ensure_idle();
    const { concurrency, prompt, selected_model_ids, run_parameters } = settings;
    const requested = Array.isArray(model_ids) ? model_ids : selected_model_ids;
    const ids = [...new Set(requested.filter(id => typeof id === 'string'))];
    const selected = ids.map(id => models.find(model => model.id === id)).filter(Boolean);
    if (!selected.length || !Number.isSafeInteger(concurrency) || concurrency < 1 || !prompt?.trim()) {
      throw new Error('请获取并选择模型，填写正整数并发数和提示词');
    }
    const parameter_error = validate_run_parameters(run_parameters);
    if (parameter_error) throw new Error(parameter_error);
    const operation = begin_operation();
    const current_runs = selected.map(model => ({ model_id: model.id, status: 'queued', received: 0 }));
    runs = current_runs;
    let cursor = 0;
    async function worker() {
      while (cursor < selected.length) {
        const index = cursor++;
        await run_model(selected[index], current_runs[index], operation);
      }
    }
    publish();
    try {
      await Promise.all(Array.from({ length: Math.min(concurrency, selected.length) }, worker));
    } finally {
      for (const run of current_runs) {
        if (run.status === 'queued' || run.status === 'running') {
          run.status = 'cancelled';
          run.error = '已取消';
        }
      }
      last_run_model_ids = selected.map(model => model.id);
      settings = { ...settings, selected_model_ids: [] };
      persist_settings();
      end_operation(operation.id);
    }
  }

  async function retry_run(model_id) {
    ensure_idle();
    const model = models.find(item => item.id === model_id);
    const run = runs.find(item => item.model_id === model_id);
    if (!model || !run) throw new Error('未找到可重试的模型运行记录');
    if (!settings.prompt?.trim()) throw new Error('请先填写提示词');
    const operation = begin_operation();
    run.status = 'queued';
    run.error = '';
    run.notice = '';
    run.html = '';
    run.received = 0;
    publish();
    try {
      await run_model(model, run, operation);
    } finally {
      end_operation(operation.id);
    }
  }

  function remove_work(id) {
    works = works.filter(work => work.id !== id);
    const saved = persist_works();
    publish();
    return saved;
  }

  function remove_works(ids) {
    const targets = new Set(ids ?? []);
    works = works.filter(work => !targets.has(work.id));
    const saved = persist_works();
    publish();
    return saved;
  }

  function rename_work(id, title) {
    const next_title = typeof title === 'string' ? title.trim() : '';
    works = works.map(work => work.id === id ? { ...work, title: next_title } : work);
    const saved = persist_works();
    publish();
    return saved;
  }

  function clear_works() {
    works = [];
    const saved = persist_works();
    publish();
    return saved;
  }

  function clear_key() {
    if (busy) return false;
    key = '';
    settings = { ...settings, remember_key: false };
    let saved = persist_settings();
    if (!saved) saved = drop_settings(storage);
    publish();
    return saved;
  }

  function read_progress() {
    const total = runs.length;
    const done = runs.filter(run => run.status !== 'queued' && run.status !== 'running').length;
    return { total, done };
  }

  return {
    get_state: () => ({
      settings, models, runs, works, busy, models_status, models_error,
      last_run_model_ids: [...last_run_model_ids],
      has_key: Boolean(key), progress: read_progress()
    }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    save_settings, fetch_models, start_test, retry_run, cancel, clear_key,
    remove_work, remove_works, rename_work, clear_works
  };
}
