import {
  CONTEXT_WINDOW_OPTIONS, DEFAULT_RUN_PARAMETERS, MAX_OUTPUT_OPTIONS, REASONING_OPTIONS, RESERVED_PARAM_KEYS,
  normalize_endpoint
} from './provider.js';

export {
  CONTEXT_WINDOW_OPTIONS, DEFAULT_RUN_PARAMETERS, MAX_OUTPUT_OPTIONS, REASONING_OPTIONS, RESERVED_PARAM_KEYS
};

export const SETTINGS_KEY = 'llmtest.settings.v1';
export const WORKS_KEY = 'llmtest.works.v1';
export const SETTINGS_VERSION = 2;
export const DEFAULT_ENDPOINT = 'https://api.openai.com/v1';
export const MIN_MASK_KEY_LENGTH = 8;
export const MAX_RUNS = 1000;
export const COUNT_FIELDS = {
  single_repeat_count: '单模型重复次数',
  batch_repeat_count: '批量重复次数',
  batch_size: '批次大小'
};
export const DEFAULT_SETTINGS = {
  endpoint: DEFAULT_ENDPOINT,
  concurrency: 1,
  single_repeat_count: 1,
  batch_repeat_count: 1,
  batch_size: 1,
  prompt: '',
  selected_model_ids: [],
  run_parameters: DEFAULT_RUN_PARAMETERS,
  remember_key: false
};

export function execution_plan(source, model_count) {
  const counts = {};
  for (const [field, label] of Object.entries(COUNT_FIELDS)) {
    const raw = source[field] ?? (field !== 'batch_size' ? source.repeat_count : null) ?? DEFAULT_SETTINGS[field];
    const value = Number(raw);
    if (!/^\d+$/.test(String(raw)) || !Number.isSafeInteger(value) || value < 1 || value > MAX_RUNS) {
      return { error: `${label}须为 1 到 ${MAX_RUNS} 的整数`, field };
    }
    counts[field] = value;
  }
  const repeat_count = model_count === 1 ? counts.single_repeat_count : counts.batch_repeat_count;
  const total = model_count * repeat_count;
  if (!Number.isSafeInteger(total) || total < 0 || total > MAX_RUNS) {
    return { counts, error: `单个任务最多执行 ${MAX_RUNS} 次` };
  }
  return { counts, repeat_count, total };
}

export function resolve_storage(storage) {
  return typeof storage === 'function' ? storage() : storage;
}

export function read_stored(storage, key) {
  try {
    const raw = resolve_storage(storage).getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function write_stored(storage, key, value) {
  try {
    resolve_storage(storage).setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function is_plain_object(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function option_error(value, options, message) {
  return options.some(option => option.value === value) ? null : message;
}

export function clone_run_parameters(value) {
  const source = is_plain_object(value) ? value : DEFAULT_RUN_PARAMETERS;
  return {
    context_window: source.context_window,
    max_output_tokens: source.max_output_tokens,
    reasoning_effort: source.reasoning_effort,
    stream: source.stream === true,
    custom: is_plain_object(source.custom) ? { ...source.custom } : {}
  };
}

export function with_stream(value) {
  if (!is_plain_object(value) || Object.hasOwn(value, 'stream')) return value;
  return { ...value, stream: false };
}

export function validate_run_parameters(next) {
  if (!is_plain_object(next)) return '运行参数格式无效';
  const context_error = option_error(next.context_window, CONTEXT_WINDOW_OPTIONS, '上下文窗口取值不合法');
  if (context_error) return context_error;
  const output_error = option_error(next.max_output_tokens, MAX_OUTPUT_OPTIONS, '最大输出长度取值不合法');
  if (output_error) return output_error;
  const reasoning_error = option_error(next.reasoning_effort, REASONING_OPTIONS, '思考等级取值不合法');
  if (reasoning_error) return reasoning_error;
  if (typeof next.stream !== 'boolean') return '流式输出取值不合法';
  if (!is_plain_object(next.custom)) return '自定义参数必须是对象';
  const seen = new Set();
  for (const [key, value] of Object.entries(next.custom)) {
    const name = typeof key === 'string' ? key.trim() : '';
    if (!name) return '自定义参数键名不能为空';
    if (seen.has(name)) return `自定义参数键名重复：${name}`;
    seen.add(name);
    if (RESERVED_PARAM_KEYS.includes(name)) return `自定义参数键名与内置字段冲突：${name}`;
    const type = typeof value;
    if (type !== 'string' && type !== 'boolean' && !(type === 'number' && Number.isFinite(value))) {
      return `自定义参数 ${name} 的值仅支持字符串、数字或布尔`;
    }
  }
  return null;
}

export function read_settings(storage) {
  const value = read_stored(storage, SETTINGS_KEY);
  const stored = value?.version === SETTINGS_VERSION || value?.version === 1 ? value : null;
  const settings = {
    ...DEFAULT_SETTINGS,
    selected_model_ids: [],
    run_parameters: clone_run_parameters(DEFAULT_RUN_PARAMETERS)
  };
  if (typeof stored?.endpoint === 'string') {
    try { settings.endpoint = normalize_endpoint(stored.endpoint); } catch { settings.endpoint = DEFAULT_ENDPOINT; }
  }
  if (Number.isSafeInteger(stored?.concurrency) && stored.concurrency > 0) settings.concurrency = stored.concurrency;
  for (const field of Object.keys(COUNT_FIELDS)) {
    const count = stored?.[field] ?? (field !== 'batch_size' ? stored?.repeat_count : null);
    if (Number.isSafeInteger(count) && count > 0 && count <= MAX_RUNS) settings[field] = count;
  }
  if (typeof stored?.prompt === 'string') settings.prompt = stored.prompt;
  if (Array.isArray(stored?.selected_model_ids)) {
    settings.selected_model_ids = [...new Set(stored.selected_model_ids.filter(id => typeof id === 'string'))];
  }
  if (validate_run_parameters(with_stream(stored?.run_parameters)) === null) {
    settings.run_parameters = clone_run_parameters(stored.run_parameters);
  }
  settings.remember_key = stored?.remember_key === true;
  const key = settings.remember_key && typeof stored?.api_key === 'string' ? stored.api_key.trim() : '';
  return { settings, key };
}

export function write_settings(storage, settings, key) {
  const payload = {
    version: SETTINGS_VERSION,
    endpoint: settings.endpoint,
    concurrency: settings.concurrency,
    ...execution_plan(settings, settings.selected_model_ids?.length ?? 0).counts,
    prompt: settings.prompt,
    selected_model_ids: settings.selected_model_ids,
    run_parameters: validate_run_parameters(with_stream(settings.run_parameters)) === null
      ? clone_run_parameters(settings.run_parameters)
      : clone_run_parameters(DEFAULT_RUN_PARAMETERS),
    remember_key: settings.remember_key
  };
  if (settings.remember_key && key) payload.api_key = key;
  return write_stored(storage, SETTINGS_KEY, payload);
}

export function drop_settings(storage) {
  try {
    const store = resolve_storage(storage);
    store.removeItem(SETTINGS_KEY);
    const raw = store.getItem(SETTINGS_KEY);
    if (raw === null) return true;
    const stored = JSON.parse(raw);
    return !(typeof stored?.api_key === 'string' && stored.api_key);
  } catch {
    return false;
  }
}

export function read_works(storage) {
  const value = read_stored(storage, WORKS_KEY);
  if (!Array.isArray(value)) return [];
  return value
    .filter(work => typeof work?.id === 'string' && typeof work.html === 'string')
    .map(work => ({ ...work, title: typeof work.title === 'string' ? work.title : '' }));
}

export function write_works(storage, works) {
  return write_stored(storage, WORKS_KEY, works);
}
