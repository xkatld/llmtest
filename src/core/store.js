import { cancelled_error, DEFAULT_TIMEOUT_MS, is_cancelled, normalize_endpoint } from './provider.js';
import { create_task_api, run_phase, run_started_at, task_number, task_summary, TOMBSTONE_MESSAGE } from './task_api.js';
import { complete_html } from './sanitize.js';
import {
  clone_run_parameters, drop_settings, execution_plan, MIN_MASK_KEY_LENGTH, read_settings, read_stored, read_works, validate_run_parameters,
  write_settings, write_stored, write_works
} from './settings.js';

export function work_title(work) {
  const title = typeof work?.title === 'string' ? work.title.trim() : '';
  return title || work?.model_id || '作品';
}

const TASK_KEY = 'llmtest.task.v1';
const SUBMISSION_KEY = 'llmtest.submission.v1';
const ARCHIVE_KEY = 'llmtest.pending_archives.v1';
const ARCHIVE_CONCURRENCY = 3;
const UNKNOWN_SUBMISSION = '任务执行状态未知，原任务可能已计费，请先核对任务历史';
const POLL_INTERVAL_MS = 1000;
const TASK_PAGE_SIZE = 20;
const FINAL_STATUSES = new Set(['success', 'completed', 'partial', 'partial_success', 'failed', 'cancelled']);

function result_error(run, stream, summary = false) {
  if (run.error || run.truncated || run.complete === false || run.content_complete === false) return '运行结果不完整';
  const done = run.stream_done ?? run.done_received ?? run.stream_completed;
  if (done === false || (!summary && stream && done !== true)) return '流式响应缺少结束标志';
  if (((!summary && stream) || run.finish_reason != null) && run.finish_reason !== 'stop') return '响应未正常结束';
  if (!summary && !complete_html(run.html)) return '运行结果中的 HTML 不完整';
  return '';
}

function create_id() {
  const values = globalThis.crypto.getRandomValues(new Uint32Array(4));
  return Array.from(values, value => value.toString(16).padStart(8, '0')).join('');
}

function passthrough_run(run) {
  if (!run || typeof run !== 'object') return run;
  const received = typeof run.received === 'number' && Number.isFinite(run.received) && run.received > 0
    ? Math.floor(run.received) : 0;
  return { ...run, phase: run_phase(run.phase), started_at: run_started_at(run.started_at), received };
}

export function create_store({ fetcher = globalThis.fetch, storage = () => globalThis.localStorage, timeout_ms = DEFAULT_TIMEOUT_MS } = {}) {
  const restored = read_settings(storage);
  const api = create_task_api(fetcher, Math.min(timeout_ms, 30000));
  const saved_task = read_stored(storage, TASK_KEY);
  const saved_submission = read_stored(storage, SUBMISSION_KEY);
  let pending = task_number(saved_submission?.idempotency_key) && Array.isArray(saved_submission?.params?.selected_model_ids)
    ? saved_submission : null;
  let task_id = task_number(saved_task?.task_id);
  let archived = new Set(Array.isArray(saved_task?.archived) ? saved_task.archived : []);
  let task_status = '';
  let task_settings = null;
  let progress = { total: 0, done: 0 };
  let task_error = pending ? UNKNOWN_SUBMISSION : '';
  let task_notice = '';
  let tracking = false;
  let cancelling = false;
  let reconnecting = false;
  let wake_retry = null;
  let cancel_pending = false;
  let history = [];
  let history_loading = false;
  let history_error = '';
  let task_list = [];
  let task_total = 0;
  let task_list_loading = false;
  let task_list_error = '';
  let task_jump = null;
  let list_request_id = 0;
  const result_requests = new Map();
  let settings = restored.settings;
  let key = restored.key;
  let models = [];
  let models_status = 'idle';
  let models_error = '';
  let runs = [];
  let works = read_works(storage);
  const pending_archives = new Map();
  const saved_archives = read_stored(storage, ARCHIVE_KEY);
  for (const entry of Array.isArray(saved_archives) ? saved_archives : []) {
    if (!task_number(entry?.task_id) || typeof entry.run_id !== 'string' || !entry.run_id) continue;
    if (works.some(work => work.task_id === entry.task_id && work.run_id === entry.run_id)) continue;
    pending_archives.set(`${entry.task_id}:${entry.run_id}`, { info: entry });
  }
  let archiving = false;
  let archive_ids_unsaved = false;
  let archive_timer = null;
  let archive_attempts = 0;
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
    tracking = false;
    cancelling = false;
    cancel_pending = false;
    reconnecting = false;
    busy = false;
    publish();
  }

  async function load_history() {
    if (history_loading) return;
    history_loading = true;
    history_error = '';
    publish();
    try {
      history = await api.history();
    } catch (error) {
      history_error = error.message;
    } finally {
      history_loading = false;
      publish();
    }
  }

  async function load_task_list(limit = TASK_PAGE_SIZE, offset = 0) {
    list_request_id += 1;
    const request_id = list_request_id;
    task_list_loading = true;
    task_list_error = '';
    publish();
    try {
      const result = await api.list(limit, offset);
      if (request_id !== list_request_id) return;
      task_list = result.tasks;
      task_total = result.total;
    } catch (error) {
      if (request_id !== list_request_id) return;
      task_list_error = error.message;
    } finally {
      if (request_id === list_request_id) {
        task_list_loading = false;
        publish();
      }
    }
  }

  function clear_pending_submission(notice) {
    pending = null;
    const saved = write_stored(storage, SUBMISSION_KEY, null);
    task_notice = saved ? notice : `${notice}，提交记录清除失败`;
    if (task_error.includes(UNKNOWN_SUBMISSION)) task_error = '';
    return saved;
  }

  async function delete_task(value) {
    const id = task_number(value);
    if (!id) throw new Error('请输入有效的任务编号');
    await api.remove(id);
    task_list = task_list.filter(item => item.id !== id);
    task_total = Math.max(0, task_total - 1);
    history = history.filter(item => item.id !== id);
    if (task_id === id && !busy) reset_task();
    publish();
  }

  async function cancel_task(value) {
    const id = task_number(value);
    if (!id) throw new Error('请输入有效的任务编号');
    if (tracking && task_id === id) return cancel();
    const task = await api.cancel(id);
    const summary = task_summary(task);
    task_list = task_list.map(item => (item.id === id ? summary : item));
    history = history.map(item => (item.id === id ? { ...item, status: task.status } : item));
    publish();
    return true;
  }

  function open_task(value, action = 'view') {
    const id = task_number(value);
    if (!id) throw new Error('请输入有效的任务编号');
    task_jump = { id, action };
    publish();
  }

  function take_task_jump() {
    const jump = task_jump;
    if (!jump) return null;
    task_jump = null;
    publish();
    return jump;
  }

  function wait_for_retry(signal, delay) {
    return new Promise(resolve => {
      const timer = setTimeout(wake, delay);
      function wake() {
        clearTimeout(timer);
        globalThis.removeEventListener?.('online', wake);
        signal.removeEventListener('abort', wake);
        wake_retry = null;
        resolve();
      }
      wake_retry = wake;
      globalThis.addEventListener?.('online', wake, { once: true });
      signal.addEventListener('abort', wake, { once: true });
      if (signal.aborted) wake();
    });
  }

  async function with_reconnect(load, signal) {
    let attempts = 0;
    while (!signal.aborted) {
      try {
        const task = await load(signal);
        reconnecting = false;
        task_error = '';
        return task;
      } catch (error) {
        if (signal.aborted || (!error.retryable && !error.timeout)) throw error;
        reconnecting = true;
        task_error = `${error.message}，正在自动重连`;
        publish();
        await wait_for_retry(signal, Math.min(15000, POLL_INTERVAL_MS * 2 ** attempts++));
      }
    }
    throw cancelled_error();
  }

  async function cancel() {
    if (!active_controller) return false;
    if (models_status === 'loading') {
      active_controller.abort(cancelled_error());
      return true;
    }
    if (!tracking && pending) {
      active_controller.abort(cancelled_error());
      return true;
    }
    if (!tracking || cancelling || !task_id) return false;
    const id = operation_id;
    cancelling = true;
    cancel_pending = false;
    publish();
    try {
      const task = await api.cancel(task_id, active_controller.signal);
      if (id === operation_id && tracking) {
        cancelling = false;
        if (apply_task(task)) active_controller.abort(cancelled_error());
        else wake_retry?.();
      }
      return true;
    } catch (error) {
      if (id === operation_id && tracking) {
        cancelling = false;
        if (error.retryable || error.timeout) {
          cancel_pending = true;
          task_error = '取消请求未送达，恢复连接后将重试';
          publish();
          return true;
        }
        publish();
        throw error;
      }
      return true;
    }
  }

  function save_settings(next) {
    ensure_idle();
    const run_parameters = next.run_parameters ?? settings.run_parameters;
    if (validate_run_parameters(run_parameters) !== null) return false;
    const plan = execution_plan({ ...settings, ...next }, next.selected_model_ids?.length ?? 0);
    if (plan.error) return false;
    const endpoint = normalize_endpoint(next.endpoint);
    if (endpoint !== settings.endpoint) {
      key = '';
      models = [];
      models_status = 'idle';
      models_error = '';
    }
    const next_key = typeof next.api_key === 'string' ? next.api_key.trim() : '';
    if (next_key) key = next_key;
    else if (settings.remember_key && next.remember_key !== true) key = '';
    settings = {
      endpoint,
      ...plan.counts,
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
    publish();
    try {
      const result = await api.models(settings.endpoint, key, operation.signal);
      if (operation.id !== operation_id) return;
      models = result;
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

  function remember_archives() {
    const entries = Array.from(pending_archives.values(), entry => entry.info);
    archive_ids_unsaved = !write_stored(storage, ARCHIVE_KEY, entries);
  }

  function flush_archives() {
    const batch = [];
    for (const entry of pending_archives.values()) {
      if (entry.work) batch.push(entry.work);
    }
    if (!batch.length) return;
    const next = [...batch.reverse(), ...works];
    if (!write_works(storage, next)) return;
    works = next;
    for (const work of batch) {
      pending_archives.delete(`${work.task_id}:${work.run_id}`);
      if (work.task_id === task_id) archived.add(work.run_id);
    }
    remember_archives();
    remember_task();
  }

  async function drain_archives() {
    if (archiving || !pending_archives.size) return;
    archiving = true;
    try {
      while (pending_archives.size) {
        const batch = [];
        for (const entry of pending_archives.values()) {
          if (!entry.work && !entry.deferred) batch.push(entry);
          if (batch.length === ARCHIVE_CONCURRENCY) break;
        }
        if (!batch.length) break;
        await Promise.all(batch.map(async entry => {
          try {
            await fetch_result(entry);
          } catch {
            entry.deferred = true;
          }
        }));
        flush_archives();
        publish();
      }
    } finally {
      archiving = false;
      if (!pending_archives.size) archive_attempts = 0;
      else if (!archive_timer && archive_attempts < 3) {
        archive_timer = setTimeout(() => {
          archive_timer = null;
          retry_archives(false);
        }, POLL_INTERVAL_MS * 2 ** archive_attempts++);
      }
    }
  }

  function retry_archives(manual = true) {
    if (manual) {
      clearTimeout(archive_timer);
      archive_timer = null;
      archive_attempts = 0;
    }
    if (archive_ids_unsaved) remember_archives();
    for (const entry of pending_archives.values()) entry.deferred = false;
    flush_archives();
    publish();
    return drain_archives();
  }

  function archive_info(run) {
    return {
      task_id, run_id: run.id, model_id: run.model_id, duration_ms: run.duration_ms, finished_at: run.finished_at,
      stream: task_settings.run_parameters?.stream === true, stream_done: run.stream_done ?? run.done_received ?? run.stream_completed,
      finish_reason: run.finish_reason
    };
  }

  function stage_work(entry, run) {
    entry.work = {
      id: create_id(), task_id: entry.info.task_id, run_id: run.id,
      model_id: run.model_id, title: '', html: run.html,
      duration_ms: run.duration_ms, created_at: run.finished_at ?? new Date().toISOString()
    };
  }

  function queue_archive(run) {
    const identity = `${task_id}:${run.id}`;
    if (archived.has(run.id)) return;
    if (works.some(work => work.task_id === task_id && work.run_id === run.id)) {
      archived.add(run.id);
      return;
    }
    const entry = pending_archives.get(identity) ?? { info: archive_info(run) };
    if (run.html && !entry.work) stage_work(entry, run);
    pending_archives.set(identity, entry);
  }

  function remember_task() {
    if (!write_stored(storage, TASK_KEY, { task_id, archived: [...archived] })) {
      task_notice = '任务编号保存失败，请记下编号以便恢复';
    }
  }

  function select_task(id) {
    if (task_id === id) return;
    task_id = id;
    task_status = '';
    task_settings = null;
    progress = { total: 0, done: 0 };
    task_error = '';
    task_notice = '';
    runs = [];
    last_run_model_ids = [];
    archived = new Set(works.filter(work => work.task_id === id).map(work => work.run_id));
    remember_task();
  }

  function reset_task() {
    task_id = '';
    task_status = '';
    task_settings = null;
    progress = { total: 0, done: 0 };
    task_error = '';
    task_notice = '';
    runs = [];
    last_run_model_ids = [];
    archived = new Set();
    remember_task();
  }

  function accept_result(run, stream) {
    const error = result_error(run, stream);
    if (error) return { ...run, html: '', status: 'failed', error, invalid_result: true };
    if (key.length >= MIN_MASK_KEY_LENGTH) run.html = run.html.replaceAll(key, '[已隐藏]');
    return run;
  }

  function update_status() {
    if (['success', 'completed', 'partial', 'partial_success'].includes(task_status) && runs.some(run => ['failed', 'cancelled'].includes(run.status))) {
      task_status = runs.some(run => run.status === 'success') ? 'partial' : 'failed';
    }
    history = history.map(item => item.id === task_id ? { ...item, status: task_status, progress } : item);
  }

  function fetch_result(entry) {
    const { task_id: source_id, run_id, stream, ...summary } = entry.info;
    const identity = `${source_id}:${run_id}`;
    if (result_requests.has(identity)) return result_requests.get(identity);
    const request = api.result(source_id, run_id).then(result => {
      const current = source_id === task_id ? runs.find(item => item.id === run_id) : null;
      if (current && current.status !== 'success' && !current.invalid_result) throw new Error('运行状态已变更');
      if (current?.html) return current;
      const next = accept_result(passthrough_run({
        ...summary, ...current, ...result, id: run_id, model_id: summary.model_id ?? result.model_id,
        status: 'success', invalid_result: false,
        error: result.status && result.status !== 'success' ? '运行失败' : result.error
      }), stream);
      if (current) {
        runs = runs.map(item => item.id === run_id ? next : item);
        update_status();
      }
      if (next.status !== 'success') throw new Error(next.error);
      if (pending_archives.get(identity) === entry) stage_work(entry, next);
      return next;
    }).finally(() => result_requests.delete(identity));
    result_requests.set(identity, request);
    return request;
  }

  async function load_result(run_id) {
    const run = runs.find(item => item.id === run_id);
    if (!run || run.status !== 'success') throw new Error('运行结果不可用');
    if (run.html) return run;
    const source_id = task_id;
    const entry = pending_archives.get(`${source_id}:${run_id}`) ?? { info: archive_info(run) };
    try {
      const result = await fetch_result(entry);
      if (source_id !== task_id) throw cancelled_error();
      return result;
    } finally {
      flush_archives();
      publish();
    }
  }

  function apply_task(task) {
    task_status = task.status;
    task_settings ??= task.settings;
    progress = task.progress;
    task_error = '';
    const pending_count = pending_archives.size;
    const previous = new Map(runs.map(run => [run.id, run]));
    runs = task.runs.map(source => {
      const item = passthrough_run(source);
      if (item.status !== 'success') return { ...item, html: '' };
      const error = result_error(item, task_settings.run_parameters?.stream, true);
      if (error) return { ...item, status: 'failed', html: '', error, invalid_result: true };
      const cached = previous.get(item.id);
      if (cached?.invalid_result || cached?.html) return cached;
      const run = item.html ? accept_result({ ...item }, task_settings.run_parameters?.stream) : { ...item };
      if (run.status === 'success') queue_archive(run);
      return run;
    });
    update_status();
    if (pending_archives.size > pending_count) remember_archives();
    flush_archives();
    drain_archives();
    last_run_model_ids = task_settings.selected_model_ids;
    publish();
    return task_status === 'paused' || FINAL_STATUSES.has(task_status);
  }

  async function follow_task(load, submission = null, resuming = false, retrying = false) {
    ensure_idle();
    const operation = begin_operation();
    tracking = !submission && !resuming;
    task_error = '';
    publish();
    try {
      let task = submission || resuming ? await load(operation.signal) : await with_reconnect(load, operation.signal);
      operation.signal.throwIfAborted();
      select_task(task.id);
      tracking = true;
      if (submission) {
        pending = null;
        if (!write_stored(storage, SUBMISSION_KEY, null)) task_notice = '提交状态保存失败';
        history = [{ id: task.id, status: task.status }, ...history.filter(item => item.id !== task.id)];
      }
      if (submission?.reset_selection) {
        settings = { ...settings, selected_model_ids: [] };
        persist_settings();
      }
      while (!operation.signal.aborted && !apply_task(task)) {
        if (cancel_pending) await cancel();
        if (operation.signal.aborted) return;
        await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
        if (operation.signal.aborted) return;
        task = await with_reconnect(signal => api.progress(task_id, signal), operation.signal);
      }
    } catch (error) {
      if (is_cancelled(error)) {
        if (submission && pending === submission) task_error = UNKNOWN_SUBMISSION;
        return;
      }
      if (submission && pending === submission && error.status === 409 &&
        (error.tombstone === true || error.message === TOMBSTONE_MESSAGE)) {
        clear_pending_submission(TOMBSTONE_MESSAGE);
        publish();
        throw error;
      }
      if (submission && pending === submission && error.status >= 400 && error.status < 500 &&
        !retrying && !error.retryable && error.status !== 401 && error.status !== 409) {
        pending = null;
        write_stored(storage, SUBMISSION_KEY, null);
      }
      if (submission && pending === submission) {
        error.message = error.status === 401 ? `会话失效，${UNKNOWN_SUBMISSION}，未自动重发` : `${error.message}，${UNKNOWN_SUBMISSION}`;
      }
      task_error = error.message;
      throw error;
    } finally {
      end_operation(operation.id);
    }
  }

  async function restore_task(value = task_id) {
    ensure_idle();
    const id = task_number(value);
    if (!id) throw new Error('请输入有效的任务编号');
    select_task(id);
    return follow_task(signal => api.query(id, signal));
  }

  async function resume_task(value) {
    ensure_idle();
    if (!task_id || task_status !== 'paused') throw new Error('当前任务未暂停');
    const api_key = typeof value === 'string' ? value.trim() : '';
    if (!api_key || /[\r\n]/.test(api_key)) throw new Error('请重新输入有效密钥');
    return follow_task(async signal => {
      try {
        return await api.resume(task_id, api_key, signal);
      } catch (error) {
        if (!error.retryable && !error.timeout) throw error;
        const task = await api.query(task_id, signal);
        if (task.status === 'paused') throw error;
        return task;
      }
    }, null, true);
  }

  function submit(params, reset_selection) {
    const plan = execution_plan(params, params.selected_model_ids.length);
    if (plan.error) throw new Error(plan.error);
    const reuse = Boolean(pending && JSON.stringify(pending.params) === JSON.stringify(params));
    if (pending || !reset_selection) {
      const warning = pending ? UNKNOWN_SUBMISSION : '原任务可能已计费';
      const action = pending && !reuse ? '继续将替换上次待确认的提交信息。' : '';
      if (!globalThis.confirm?.(`${warning}。${action}再次提交可能重复执行并重复计费，确认继续吗？`)) {
        throw new Error('未确认计费风险，未提交任务');
      }
    }
    const submission = reuse ? pending : { params, reset_selection, idempotency_key: create_id() };
    if (!reuse && !write_stored(storage, SUBMISSION_KEY, submission)) throw new Error('提交标识保存失败，未创建任务');
    pending = submission;
    return follow_task(signal => api.start(params, key, params.selected_model_ids, signal, submission.idempotency_key), submission, false, reuse);
  }

  async function retry_submission() {
    ensure_idle();
    if (!pending) throw new Error('没有待确认的提交');
    if (pending.params.endpoint !== settings.endpoint) throw new Error('请先切换到原任务地址');
    return submit(pending.params, pending.reset_selection);
  }

  function submit_run(source, selected, reset_selection) {
    const { endpoint, prompt, concurrency, run_parameters, batch_size = 1, repeat_count = 1 } = source;
    return submit({ endpoint, prompt, concurrency, run_parameters, batch_size, repeat_count, selected_model_ids: selected }, reset_selection);
  }

  async function start_test() {
    ensure_idle();
    const { concurrency, prompt, selected_model_ids, run_parameters } = settings;
    const selected = selected_model_ids.filter(id => models.some(model => model.id === id));
    if (!selected.length || !Number.isSafeInteger(concurrency) || concurrency < 1 || !prompt?.trim()) {
      throw new Error('请获取并选择模型，填写正整数并发数和提示词');
    }
    const parameter_error = validate_run_parameters(run_parameters);
    if (parameter_error) throw new Error(parameter_error);
    const plan = execution_plan(settings, selected.length);
    if (plan.error) throw new Error(plan.error);
    return submit_run({ ...settings, repeat_count: plan.repeat_count }, selected, true);
  }

  async function rerun_task(run_id) {
    ensure_idle();
    if (!task_settings) throw new Error('未找到原任务参数');
    if (task_status === 'paused') throw new Error('请先恢复暂停的任务');
    if (task_settings.endpoint !== settings.endpoint) throw new Error(`请先在连接接口步骤切换到原任务地址：${task_settings.endpoint}`);
    if (!run_id) return submit_run(task_settings, last_run_model_ids, false);
    const run = runs.find(item => item.id === run_id);
    if (!run || !['failed', 'cancelled'].includes(run.status)) throw new Error('未找到可重试的模型运行记录');
    const single = { ...task_settings, repeat_count: 1, batch_size: 1, concurrency: 1 };
    return submit_run(single, [run.model_id], false);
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

  if (pending_archives.size) drain_archives();

  return {
    get_state: () => ({
      settings, models, runs, works, busy, models_status, models_error,
      task_id, task_status, task_error, tracking, cancelling,
      task_notice: archive_ids_unsaved && pending_archives.size ? '待归档编号保存失败，刷新后可能需要重新打开原任务' : task_notice,
      pending_archives: pending_archives.size, task_endpoint: task_settings?.endpoint,
      history, history_loading, history_error, reconnecting, cancel_pending, pending_submission: Boolean(pending),
      task_list, task_total, task_list_loading, task_list_error,
      last_run_model_ids: [...last_run_model_ids],
      has_key: Boolean(key), progress
    }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    save_settings, fetch_models, start_test, retry_run: rerun_task, restore_task, cancel, clear_key,
    load_history, load_result, retry_submission, resume_task, retry_archives, reconnect: () => wake_retry?.(),
    load_task_list, delete_task, cancel_task, open_task, take_task_jump,
    remove_work, remove_works, rename_work, clear_works
  };
}
