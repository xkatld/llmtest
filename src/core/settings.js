import { normalize_endpoint } from './provider.js';

export const SETTINGS_KEY = 'llmtest.settings.v1';
export const WORKS_KEY = 'llmtest.works.v1';
export const SETTINGS_VERSION = 1;
export const DEFAULT_ENDPOINT = 'https://api.openai.com/v1';
export const MIN_MASK_KEY_LENGTH = 8;
export const DEFAULT_SETTINGS = {
  endpoint: DEFAULT_ENDPOINT,
  concurrency: 1,
  prompt: '',
  selected_model_ids: [],
  model_parameters: {},
  remember_key: false
};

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

export function read_settings(storage) {
  const value = read_stored(storage, SETTINGS_KEY);
  const stored = value?.version === SETTINGS_VERSION ? value : null;
  const settings = { ...DEFAULT_SETTINGS, selected_model_ids: [], model_parameters: {} };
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

export function write_settings(storage, settings, key) {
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
