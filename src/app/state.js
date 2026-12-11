import { completion_body, extract_html, is_cancelled, normalize_endpoint, read_models, request } from './provider.js';

const ARCHIVE_KEY = 'llmtest.works.v1';
const SETTINGS_KEY = 'llmtest.settings.v1';
const SETTINGS_VERSION = 1;
const DEFAULT_ENDPOINT = 'https://api.openai.com/v1';
const DEFAULT_TIMEOUT_MS = 120_000;
const MIN_MASK_KEY_LENGTH = 8;
const DEFAULT_SETTINGS = {
  endpoint: DEFAULT_ENDPOINT,
  concurrency: 1,
  prompt: '',
  selected_model_ids: [],
  model_parameters: {},
  remember_key: false
};

function read_stored(storage, key) {
  try {
    const raw = storage().getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function read_works(storage) {
  const value = read_stored(storage, ARCHIVE_KEY);
  if (!Array.isArray(value)) return [];
  return value
    .filter(work => typeof work?.id === 'string' && typeof work.html === 'string')
    .map(work => ({ ...work, title: typeof work.title === 'string' ? work.title : '' }));
}

function read_settings(storage) {
  const value = read_stored(storage, SETTINGS_KEY);
  const stored = value?.version === SETTINGS_VERSION ? value : null;
  const settings = { ...DEFAULT_SETTINGS };
  if (typeof stored?.endpoint === 'string') {
    try { settings.endpoint = normalize_endpoint(stored.endpoint); } catch { settings.endpoint = DEFAULT_ENDPOINT; }
  }
  if (Number.isSafeInteger(stored?.concurrency) && stored.concurrency > 0) settings.concurrency = stored.concurrency;
  if (typeof stored?.prompt === 'string') settings.prompt = stored.prompt;
  if (Array.isArray(stored?.selected_model_ids)) {
    settings.selected_model_ids = [...new Set(stored.selected_model_ids.filter(id => typeof id === 'string'))];
  }
  if (stored?.model_parameters && typeof stored.model_parameters === 'object' && !Array.isArray(stored.model_parameters)) {
    settings.model_parameters = stored.model_parameters;
  }
  settings.remember_key = stored?.remember_key === true;
  const key = settings.remember_key && typeof stored?.api_key === 'string' ? stored.api_key.trim() : '';
  return { settings, key };
}

export function work_title(work) {
  const title = typeof work?.title === 'string' ? work.title.trim() : '';
  return title || work?.model_id || '作品';
}

export function create_app({ fetcher = globalThis.fetch, storage = () => globalThis.localStorage, timeout_ms = DEFAULT_TIMEOUT_MS } = {}) {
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
  const listeners = new Set();

  function publish() {
    for (const listener of listeners) listener();
  }

  function ensure_idle() {
    if (busy) throw new Error('已有操作正在执行');
  }

  function persist_settings() {
    try {
      const payload = {
        version: SETTINGS_VERSION,
        endpoint: settings.endpoint,
        concurrency: settings.concurrency,
        prompt: settings.prompt,
        selected_model_ids: settings.selected_model_ids,
        model_parameters: settings.model_parameters,
        remember_key: settings.remember_key
      };
      if (settings.remember_key && key) payload.api_key = key;
      storage().setItem(SETTINGS_KEY, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  function drop_stored_settings() {
    try {
      const store = storage();
      store.removeItem(SETTINGS_KEY);
      const raw = store.getItem(SETTINGS_KEY);
      if (raw === null) return true;
      const stored = JSON.parse(raw);
      return !(typeof stored?.api_key === 'string' && stored.api_key);
    } catch {
      return false;
    }
  }

  function persist_works() {
    try {
      storage().setItem(ARCHIVE_KEY, JSON.stringify(works));
      return true;
    } catch {
      return false;
    }
  }

  function begin_operation() {
    if (active_controller) active_controller.abort(new DOMException('请求已取消', 'AbortError'));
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
    active_controller.abort(new DOMException('请求已取消', 'AbortError'));
    return true;
  }

  function save_settings(next) {
    ensure_idle();
    const endpoint = normalize_endpoint(next.endpoint);
    if (endpoint !== settings.endpoint) {
      key = '';
      models = [];
      models_status = 'idle';
      models_error = '';
      runs = [];
    }
    if (typeof next.api_key === 'string' && next.api_key.trim()) key = next.api_key.trim();
    settings = {
      endpoint,
      concurrency: Number.isSafeInteger(next.concurrency) && next.concurrency > 0 ? next.concurrency : settings.concurrency,
      prompt: typeof next.prompt === 'string' ? next.prompt : settings.prompt,
      selected_model_ids: [...new Set((next.selected_model_ids ?? []).filter(id => typeof id === 'string'))],
      model_parameters: next.model_parameters ?? settings.model_parameters,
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
    publish();
    try {
      const payload = await request(fetcher, settings.endpoint, key, 'models', null, { signal: operation.signal, timeout_ms });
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
      id: Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join(''),
      model_id: run.model_id, title: '', html: run.html,
      duration_ms: run.duration_ms, created_at: new Date().toISOString()
    };
    works = [work, ...works];
    if (!persist_works()) {
      run.notice = [run.notice, '本地归档写入失败，刷新后可能无法恢复'].filter(Boolean).join('；');
    }
  }

  async function run_model(model, run, operation) {
    const started_at = performance.now();
    run.status = 'running';
    publish();
    try {
      const body = completion_body(model, settings);
      const html = extract_html(await request(fetcher, settings.endpoint, key, 'chat/completions', body, { signal: operation.signal, timeout_ms }));
      if (key && key.length >= MIN_MASK_KEY_LENGTH) {
        run.html = html.replaceAll(key, '[已隐藏]');
      } else {
        run.html = html;
        if (key) run.notice = `密钥长度不足 ${MIN_MASK_KEY_LENGTH} 位，已跳过内容中的密钥替换`;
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

  async function start_test() {
    ensure_idle();
    const { concurrency, prompt, selected_model_ids } = settings;
    const selected = selected_model_ids.map(id => models.find(model => model.id === id)).filter(Boolean);
    if (!selected.length || !Number.isSafeInteger(concurrency) || concurrency < 1 || !prompt?.trim()) {
      throw new Error('请获取并选择模型，填写正整数并发数和提示词');
    }
    const operation = begin_operation();
    const current_runs = selected.map(model => ({ model_id: model.id, status: 'queued' }));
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
    key = '';
    settings = { ...settings, remember_key: false };
    let saved = persist_settings();
    if (!saved) saved = drop_stored_settings();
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
