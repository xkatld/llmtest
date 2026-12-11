import { completion_body, extract_html, normalize_endpoint, read_models, request } from './provider.js';

const ARCHIVE_KEY = 'llmtest.works.v1';

function read_archive(storage) {
  try {
    const value = JSON.parse(storage().getItem(ARCHIVE_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter(work => typeof work?.id === 'string' && typeof work.html === 'string') : [];
  } catch {
    return [];
  }
}

export function create_app({ fetcher = globalThis.fetch, storage = () => globalThis.localStorage } = {}) {
  let settings = { endpoint: 'https://api.openai.com/v1', concurrency: 1, selected_model_ids: [], model_parameters: {} };
  let key = '';
  let models = [];
  let runs = [];
  let works = read_archive(storage);
  let busy = false;
  const listeners = new Set();

  function publish() {
    for (const listener of listeners) listener();
  }

  function ensure_idle() {
    if (busy) throw new Error('已有操作正在执行');
  }

  function save_settings(next) {
    ensure_idle();
    const endpoint = normalize_endpoint(next.endpoint);
    if (endpoint !== settings.endpoint) {
      key = '';
      models = [];
      runs = [];
    }
    if (typeof next.api_key === 'string') key = next.api_key.trim();
    settings = {
      endpoint, concurrency: next.concurrency, prompt: next.prompt,
      selected_model_ids: [...new Set(next.selected_model_ids)],
      model_parameters: next.model_parameters ?? {}
    };
    publish();
  }

  async function fetch_models() {
    ensure_idle();
    busy = true;
    try {
      models = read_models(await request(fetcher, settings.endpoint, key, 'models'));
      publish();
    } finally {
      busy = false;
    }
  }

  function archive(run) {
    const work = {
      id: Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join(''),
      model_id: run.model_id, html: run.html,
      duration_ms: run.duration_ms, created_at: new Date().toISOString()
    };
    works = [work, ...works];
    try {
      storage().setItem(ARCHIVE_KEY, JSON.stringify(works));
    } catch {
      run.error = '本地归档写入失败，刷新后可能无法恢复';
    }
  }

  async function run_model(model, run) {
    const started_at = performance.now();
    run.status = 'running';
    publish();
    try {
      const body = completion_body(model, settings);
      const html = extract_html(await request(fetcher, settings.endpoint, key, 'chat/completions', body));
      run.html = key ? html.replaceAll(key, '[已隐藏]') : html;
      run.status = 'success';
    } catch (error) {
      run.status = 'failed';
      run.error = error.message;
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
    busy = true;
    runs = selected.map(model => ({ model_id: model.id, status: 'queued' }));
    let cursor = 0;
    async function worker() {
      while (cursor < selected.length) {
        const index = cursor++;
        await run_model(selected[index], runs[index]);
      }
    }
    try {
      publish();
      await Promise.all(Array.from({ length: Math.min(concurrency, selected.length) }, worker));
    } finally {
      busy = false;
    }
  }

  return {
    get_state: () => ({ settings, models, runs, works }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    save_settings, fetch_models, start_test
  };
}
