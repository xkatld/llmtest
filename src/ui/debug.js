import { create_preview } from './preview.js';
import { badge, confirm_dialog, element, empty_block, loading_block, open_modal, show_toast } from './widgets.js';

const DEFAULT_PROMPT = '创建一个 HTML，内容是 SVG 绘制一个鹈鹕骑自行车的 2D 动画';
const STATUS_TEXT = { queued: '排队中', running: '运行中', success: '成功', failed: '失败', cancelled: '已取消' };
const STATUS_TONE = { queued: 'neutral', running: 'info', success: 'success', failed: 'error', cancelled: 'warning' };
const TYPE_OPTIONS = [['string', '文本'], ['number', '数字'], ['boolean', '布尔值'], ['json', 'JSON']];

function control(type, value = '', placeholder = '') {
  const node = element('input', 'ui-control');
  node.type = type;
  node.value = value ?? '';
  node.placeholder = placeholder;
  return node;
}

function field(text, node) {
  const label = element('label', 'block space-y-2 text-sm font-medium');
  label.append(element('span', 'block', text), node);
  return label;
}

function button(classes, text) {
  const node = element('button', classes, text);
  node.type = 'button';
  return node;
}

export function create_debug(api) {
  const panel = element('section', 'space-y-5');
  const form = element('form', 'space-y-5 rounded-3xl bg-white p-6 shadow-sm');
  form.noValidate = true;

  const endpoint = control('url', '', 'https://api.openai.com/v1');
  const key = control('password', '', '留空沿用已保存密钥');
  const remember_key = element('input', 'size-4 accent-sky-700');
  remember_key.type = 'checkbox';
  const concurrency = control('number', '1');
  concurrency.min = '1';
  const prompt = element('textarea', 'ui-control');
  prompt.rows = 5;

  const fetch_button = button('ui-secondary', '获取模型');
  const save_button = button('ui-secondary', '保存设置');
  const start_button = button('ui-primary', '启动测试');
  const cancel_button = button('ui-secondary', '取消当前操作');

  const clear_key_button = button('ui-secondary', '清除密钥');

  const selection_count = element('span', 'text-sm text-slate-600');
  const search = control('search', '', '搜索模型名称或标识');
  search.classList.add('md:max-w-xs');
  const sort_button = button('ui-secondary', '按名称排序');
  const select_all = button('ui-secondary', '全选');
  const clear_all = button('ui-secondary', '清空');
  const models_body = element('div', 'space-y-3');

  const progress_text = element('p', 'text-sm text-slate-600');
  const run_list = element('div', 'space-y-2');
  const results = element('div', 'grid gap-5 md:grid-cols-2');

  const remember_field = element('label', 'flex items-center gap-2 self-end pb-2 text-sm font-medium');
  remember_field.append(remember_key, element('span', '', '记住密钥'));
  const key_box = element('div', 'flex items-end gap-3');
  key_box.append(key, clear_key_button);
  const settings_row = element('div', 'grid gap-4 md:grid-cols-2');
  settings_row.append(field('接口地址', endpoint), field('接口密钥', key_box), field('并发数', concurrency), remember_field);
  const action_row = element('div', 'flex flex-wrap items-center gap-3');
  action_row.append(fetch_button, save_button, start_button, cancel_button);
  const models_head = element('div', 'flex flex-wrap items-center gap-3');
  models_head.append(element('h2', 'text-lg font-semibold', '选择模型与参数'), selection_count, search, sort_button, select_all, clear_all);
  const models_block = element('div', 'space-y-3');
  models_block.append(models_head, models_body);
  form.append(settings_row, action_row, models_block, field('提示词', prompt));

  const run_head = element('div', 'flex flex-wrap items-center justify-between gap-3');
  run_head.append(element('h2', 'text-lg font-semibold', '运行进度'), progress_text);
  const run_block = element('section', 'space-y-4 rounded-3xl bg-white p-6 shadow-sm');
  run_block.append(run_head, run_list, results);
  panel.append(element('h1', 'text-3xl font-semibold tracking-tight', '模型调试'), form, run_block);

  let initialized = false;
  let settings = {};
  let local_busy = false;
  let state_busy = false;
  let running = false;
  let sort_enabled = true;
  let models_status = 'idle';
  let models_error = '';
  let models_all = [];
  let model_signature = '';
  const selected = new Set();
  const drafts = new Map();
  const card_views = new Map();
  const run_rows = new Map();
  const result_cards = new Map();

  function visible_models(items) {
    const keyword = search.value.trim().toLowerCase();
    const visible = keyword
      ? items.filter(model => `${model.name ?? ''} ${model.id}`.toLowerCase().includes(keyword))
      : [...items];
    if (sort_enabled) {
      visible.sort((left, right) => String(left.name ?? left.id).localeCompare(String(right.name ?? right.id), 'zh-Hans-CN'));
    }
    return visible;
  }

  function selected_total() {
    return [...selected].filter(id => models_all.some(model => model.id === id)).length;
  }

  function refresh_selection_count() {
    selection_count.textContent = `已选 ${selected_total()} / ${models_all.length}`;
  }

  function name_counts(id) {
    const counts = new Map();
    for (const entry of drafts.get(id) ?? []) {
      if (entry.removed) continue;
      const name = entry.key?.trim();
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return counts;
  }

  function validate_entry(entry, counts) {
    const name = entry.key?.trim() ?? '';
    const value = entry.value.trim();
    if (!entry.description && !name) return '请填写参数名';
    if (name && (counts.get(name) ?? 0) > 1) return '参数名重复';
    if (!value) return entry.description?.required || !entry.description ? '请填写参数值' : '';
    const type = entry.description?.type === 'integer' ? 'integer' : entry.type;
    if (type === 'number' || type === 'integer') {
      const number = Number(value);
      if (!Number.isFinite(number)) return '请输入数字';
      if (type === 'integer' && !Number.isInteger(number)) return '请输入整数';
      if (type === 'integer' && number <= 0) return '请输入正整数';
    }
    if (type === 'boolean' && !['true', 'false'].includes(value)) return '请输入 true 或 false';
    if (type === 'json') {
      try { JSON.parse(value); } catch { return 'JSON 格式无效'; }
    }
    return '';
  }

  function render_error(entry, message) {
    const view = entry.view;
    if (!view) return;
    view.error.textContent = message;
    view.error.hidden = !message;
    view.value_input.setAttribute('aria-invalid', message ? 'true' : 'false');
    view.name_input?.setAttribute('aria-invalid', message && !entry.description ? 'true' : 'false');
  }

  function refresh_entry_errors(id) {
    const counts = name_counts(id);
    for (const entry of drafts.get(id) ?? []) {
      if (entry.removed || !entry.view) continue;
      render_error(entry, entry.touched ? validate_entry(entry, counts) : '');
    }
  }

  function parameter_row(entry, container) {
    const row = element('div', 'grid gap-3 md:grid-cols-2');
    const error = element('p', 'text-sm text-rose-600');
    error.hidden = true;
    let name_input = null;
    if (entry.description) {
      const text = `${entry.description.label ?? entry.key}${entry.description.required ? ' · 必填' : ''}`;
      const box = element('div', 'space-y-2 text-sm font-medium');
      box.append(element('span', 'block', text));
      row.append(box);
    } else {
      name_input = control('text', entry.key, '参数名');
      name_input.oninput = () => {
        entry.key = name_input.value;
        entry.touched = true;
        refresh_entry_errors(entry.model_id);
      };
      row.append(field('参数名', name_input));
    }
    const numeric = entry.description?.type === 'number' || entry.description?.type === 'integer';
    const value_input = control(numeric ? 'number' : 'text', entry.value, '参数值');
    if (numeric) value_input.step = 'any';
    value_input.oninput = () => {
      entry.value = value_input.value;
      entry.touched = true;
      refresh_entry_errors(entry.model_id);
    };
    const value_box = element('div', 'space-y-1');
    value_box.append(field('参数值', value_input), error);
    row.append(value_box);
    if (!entry.description) {
      const kind = element('select', 'ui-control');
      for (const [type, text] of TYPE_OPTIONS) {
        const option = element('option', '', text);
        option.value = type;
        kind.append(option);
      }
      kind.value = entry.type;
      kind.onchange = () => {
        entry.type = kind.value;
        entry.touched = true;
        refresh_entry_errors(entry.model_id);
      };
      const remove = button('ui-secondary', '移除参数');
      remove.onclick = () => {
        entry.removed = true;
        row.remove();
        refresh_entry_errors(entry.model_id);
      };
      const extra = element('div', 'flex items-end gap-3');
      extra.append(field('值类型', kind), remove);
      row.append(extra);
    }
    entry.view = { name_input, value_input, error };
    container.append(row);
  }

  function sync_entries(model) {
    const id = model.id;
    const descriptors = Array.isArray(model.parameters) ? model.parameters : [];
    const entries = drafts.get(id) ?? [];
    drafts.set(id, entries);
    for (const entry of entries) entry.model_id = id;
    for (const [name, value] of Object.entries(settings.model_parameters?.[id] ?? {})) {
      if (entries.some(entry => entry.key === name)) continue;
      const is_object = typeof value === 'object' && value !== null;
      entries.push({
        key: name,
        value: is_object ? JSON.stringify(value) : String(value),
        type: is_object ? 'json' : typeof value,
        touched: false,
        model_id: id
      });
    }
    for (const description of descriptors) {
      const name = description.key ?? description.name;
      let entry = entries.find(item => item.key === name && !item.removed);
      if (!entry) {
        const raw = description.default;
        const is_object = typeof raw === 'object' && raw !== null;
        entry = {
          key: name,
          value: raw == null ? '' : is_object ? JSON.stringify(raw) : String(raw),
          type: 'string',
          touched: false,
          model_id: id
        };
        entries.push(entry);
      }
      entry.description = description;
      if (['string', 'number', 'boolean', 'json'].includes(description.type)) {
        entry.type = description.type === 'integer' ? 'number' : description.type;
      }
    }
    return entries;
  }

  function build_model_card(model) {
    const id = model.id;
    const entries = sync_entries(model);
    const card = element('div', 'space-y-3 rounded-2xl bg-sky-50 p-4');
    const check = element('input', 'size-4 accent-sky-700');
    check.type = 'checkbox';
    check.checked = selected.has(id);
    const label = element('label', 'flex items-center gap-2 font-medium');
    label.append(check, element('span', '', model.name ?? id));
    const parameters = element('div', 'space-y-3');
    parameters.hidden = !check.checked;
    check.onchange = () => {
      if (check.checked) selected.add(id);
      else selected.delete(id);
      parameters.hidden = !check.checked;
      refresh_selection_count();
    };
    const custom = element('div', 'space-y-3');
    for (const entry of entries.filter(item => !item.removed && item.description)) parameter_row(entry, parameters);
    for (const entry of entries.filter(item => !item.removed && !item.description)) parameter_row(entry, custom);
    const add = button('ui-secondary', '补填参数');
    add.onclick = () => {
      const entry = { key: '', value: '', type: 'string', touched: true, model_id: id };
      entries.push(entry);
      parameter_row(entry, custom);
      entry.view.name_input?.focus();
      refresh_entry_errors(id);
    };
    parameters.append(custom, add);
    card.append(label, parameters);
    card_views.set(id, { check, parameters });
    return card;
  }

  function render_models(items) {
    const visible = visible_models(items);
    const signature = JSON.stringify([
      models_status, models_error, search.value.trim(), sort_enabled,
      visible.map(model => [model.id, model.name, model.parameters])
    ]);
    if (signature === model_signature) return;
    model_signature = signature;
    models_body.replaceChildren();
    card_views.clear();
    if (models_status === 'loading') {
      models_body.append(loading_block('正在获取模型列表'));
    } else if (models_status === 'failed') {
      const wrap = element('div', 'space-y-3');
      const retry = button('ui-secondary', '重试获取');
      retry.onclick = () => submit('fetch');
      wrap.append(empty_block('模型获取失败', models_error || '请检查接口地址与密钥后重试'), retry);
      models_body.append(wrap);
    } else if (!items.length) {
      models_body.append(empty_block('暂无模型', '点击获取模型加载可用模型列表'));
    } else if (!visible.length) {
      models_body.append(empty_block('没有匹配的模型', '请更换搜索关键词'));
    } else {
      for (const model of visible) models_body.append(build_model_card(model));
    }
    refresh_selection_count();
  }

  function sync_checks() {
    for (const [id, view] of card_views) {
      view.check.checked = selected.has(id);
      view.parameters.hidden = !view.check.checked;
    }
    refresh_selection_count();
  }

  function parse_value(entry, value) {
    if (entry.type === 'number') return Number(value);
    if (entry.type === 'boolean') return value === 'true';
    if (entry.type === 'json') return JSON.parse(value);
    return entry.value;
  }

  function collect_parameters(validate) {
    const model_parameters = {};
    const errors = [];
    for (const [id, entries] of drafts) {
      const counts = name_counts(id);
      const values = new Map();
      for (const entry of entries) {
        if (entry.removed) continue;
        const message = validate ? validate_entry(entry, counts) : '';
        if (validate) {
          entry.touched = true;
          render_error(entry, message);
        }
        if (message) {
          if (selected.has(id)) errors.push(entry);
          continue;
        }
        const name = entry.key?.trim() ?? '';
        const value = entry.value.trim();
        if (!name || !value) continue;
        values.set(name, parse_value(entry, value));
      }
      model_parameters[id] = Object.fromEntries(values);
    }
    return { model_parameters, errors };
  }

  function build_settings(model_parameters) {
    const count = Number(concurrency.value);
    const next = {
      endpoint: endpoint.value.trim(),
      concurrency: Number.isSafeInteger(count) && count > 0 ? count : settings.concurrency ?? 1,
      prompt: prompt.value,
      selected_model_ids: [...selected],
      model_parameters,
      remember_key: remember_key.checked
    };
    if (key.value.trim()) next.api_key = key.value.trim();
    return next;
  }

  function refresh_buttons() {
    const locked = local_busy || state_busy || running;
    fetch_button.disabled = locked;
    save_button.disabled = locked;
    start_button.disabled = locked;
    clear_key_button.disabled = locked;
    for (const node of run_list.querySelectorAll('[data-retry]')) node.disabled = locked;
    cancel_button.hidden = !(state_busy || running || models_status === 'loading');
    cancel_button.disabled = !state_busy && !running;
  }

  function report(error) {
    if (error?.cancelled) show_toast('操作已取消', 'info');
    else show_toast(String(error?.message ?? '操作失败'), 'error');
  }

  async function submit(action) {
    if (local_busy) return;
    local_busy = true;
    refresh_buttons();
    try {
      if (action === 'start') {
        if (!selected_total()) throw new Error('请先选择模型');
        const count = Number(concurrency.value);
        if (!Number.isSafeInteger(count) || count < 1) throw new Error('并发数须为正整数');
        if (!prompt.value.trim()) throw new Error('请填写提示词');
      }
      const { model_parameters, errors } = collect_parameters(action === 'start');
      if (errors.length) {
        errors[0].view?.value_input?.focus();
        throw new Error('参数填写有误，请检查标红项');
      }
      const saved = await api.save_settings(build_settings(model_parameters));
      if (saved === false) throw new Error('设置写入本地存储失败，请检查浏览器存储权限或剩余空间');
      if (action === 'fetch') {
        await api.fetch_models();
        show_toast('模型列表已更新', 'success');
      } else if (action === 'start') {
        await api.start_test();
        const runs = api.get_state()?.runs ?? [];
        if (runs.some(run => run.status === 'cancelled')) show_toast('测试已取消', 'info');
        else show_toast('测试已完成', 'success');
      } else {
        show_toast('设置已保存', 'success');
      }
    } catch (error) {
      report(error);
    } finally {
      local_busy = false;
      refresh_buttons();
    }
  }

  async function retry_run(model_id) {
    if (local_busy) return;
    local_busy = true;
    refresh_buttons();
    try {
      const { model_parameters, errors } = collect_parameters(true);
      if (errors.length) {
        errors[0].view?.value_input?.focus();
        throw new Error('参数填写有误，请检查标红项');
      }
      const saved = await api.save_settings(build_settings(model_parameters));
      if (saved === false) throw new Error('设置写入本地存储失败，请检查浏览器存储权限或剩余空间');
      await api.retry_run(model_id);
      const run = (api.get_state()?.runs ?? []).find(item => item.model_id === model_id);
      if (run?.status === 'success') show_toast(`${model_id} 重试成功`, 'success');
      else show_toast(`${model_id} 重试未成功`, 'error');
    } catch (error) {
      report(error);
    } finally {
      local_busy = false;
      refresh_buttons();
    }
  }

  async function copy_html(run) {
    try {
      await navigator.clipboard.writeText(run.html);
      show_toast('已复制 HTML', 'success');
    } catch {
      show_toast('复制失败，请检查浏览器剪贴板权限', 'error');
    }
  }

  function open_zoom(run) {
    open_modal({
      title: `${run.model_id} 大图预览`,
      content: create_preview(run.html, run.model_id),
      width: 'max-w-5xl'
    });
  }

  async function clear_key() {
    if (local_busy) return;
    local_busy = true;
    refresh_buttons();
    try {
      const { model_parameters } = collect_parameters(false);
      key.value = '';
      remember_key.checked = false;
      const next = build_settings(model_parameters);
      next.remember_key = false;
      if (api.clear_key && await api.clear_key() === false) {
        throw new Error('密钥清除失败，本地存储可能仍残留已保存密钥');
      }
      if (await api.save_settings(next) === false) {
        throw new Error('密钥已清空但设置写入失败，本地存储可能仍残留已保存密钥');
      }
      show_toast('密钥已清除', 'success');
    } catch (error) {
      report(error);
    } finally {
      local_busy = false;
      refresh_buttons();
    }
  }

  async function cancel_all() {
    const confirmed = await confirm_dialog({
      title: '取消当前操作',
      text: '正在进行的请求将被中止，已完成的结果保留。',
      confirm_text: '确认取消'
    });
    if (!confirmed) return;
    if (api.cancel?.()) show_toast('已发送取消指令', 'info');
    else show_toast('当前没有进行中的请求', 'info');
  }

  function build_run_row(run) {
    const row = element('div', 'flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3');
    const info = element('div', 'flex flex-wrap items-center gap-2');
    info.append(element('span', 'font-medium', run.model_id), badge(STATUS_TEXT[run.status] ?? run.status, STATUS_TONE[run.status] ?? 'neutral'));
    if (Number.isFinite(run.duration_ms)) info.append(element('span', 'text-sm text-slate-600', `${run.duration_ms} 毫秒`));
    if (run.error) info.append(element('span', 'text-sm text-rose-600', run.error));
    if (run.notice) info.append(element('span', 'text-sm text-slate-600', run.notice));
    const actions = element('div', 'flex flex-wrap items-center gap-2');
    if (run.status === 'failed' || run.status === 'cancelled') {
      const retry = button('ui-secondary', '重试');
      retry.dataset.retry = '1';
      retry.onclick = () => retry_run(run.model_id);
      actions.append(retry);
    }
    if (run.status === 'success' && run.html) {
      const copy = button('ui-secondary', '复制 HTML');
      copy.onclick = () => copy_html(run);
      const zoom = button('ui-secondary', '查看大图');
      zoom.onclick = () => open_zoom(run);
      actions.append(copy, zoom);
    }
    row.append(info, actions);
    return row;
  }

  function render_runs(records, progress) {
    const total = progress?.total ?? records.length;
    const done = progress?.done ?? records.filter(run => run.status !== 'queued' && run.status !== 'running').length;
    progress_text.textContent = `已完成 ${done} / ${total}`;
    const latest = new Map(records.map(run => [run.model_id, run]));
    for (const [id, row] of run_rows) {
      if (!latest.has(id)) {
        row.node.remove();
        run_rows.delete(id);
      }
    }
    for (const [id, run] of latest) {
      const previous = run_rows.get(id);
      if (previous && previous.status === run.status && previous.error === run.error
        && previous.notice === run.notice && previous.duration === run.duration_ms && previous.html === run.html) continue;
      const node = build_run_row(run);
      if (previous) previous.node.replaceWith(node);
      else run_list.append(node);
      run_rows.set(id, { node, status: run.status, error: run.error, notice: run.notice, duration: run.duration_ms, html: run.html });
    }
    for (const [id, card] of result_cards) {
      if (!latest.get(id)?.html) {
        card.node.remove();
        result_cards.delete(id);
      }
    }
    for (const [id, run] of latest) {
      const previous = result_cards.get(id);
      if (!run.html || previous?.html === run.html) continue;
      const node = element('article', 'overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200');
      node.append(element('h3', 'px-4 pt-4 font-semibold', id), create_preview(run.html, id));
      if (previous) previous.node.replaceWith(node);
      else results.append(node);
      result_cards.set(id, { node, html: run.html });
    }
  }

  function update(state) {
    settings = state.settings ?? {};
    if (!initialized) {
      initialized = true;
      endpoint.value = settings.endpoint ?? '';
      concurrency.value = settings.concurrency ?? 1;
      prompt.value = settings.prompt || DEFAULT_PROMPT;
      remember_key.checked = settings.remember_key === true;
      for (const id of settings.selected_model_ids ?? []) selected.add(id);
    }
    models_all = (state.models ?? []).map(model => typeof model === 'string' ? { id: model } : model);
    models_status = state.models_status ?? 'idle';
    models_error = state.models_error ?? '';
    state_busy = state.busy === true;
    render_models(models_all);
    const records = Array.isArray(state.runs)
      ? state.runs
      : Object.entries(state.runs ?? {}).map(([model_id, run]) => ({ model_id, ...run }));
    running = records.some(run => run.status === 'queued' || run.status === 'running');
    render_runs(records, state.progress);
    refresh_buttons();
  }

  search.oninput = () => render_models(models_all);
  sort_button.onclick = () => {
    sort_enabled = !sort_enabled;
    sort_button.setAttribute('aria-pressed', String(sort_enabled));
    sort_button.classList.toggle('ring-2', sort_enabled);
    sort_button.classList.toggle('ring-sky-600', sort_enabled);
    render_models(models_all);
  };
  sort_button.setAttribute('aria-pressed', String(sort_enabled));
  sort_button.classList.add('ring-2', 'ring-sky-600');
  select_all.onclick = () => {
    for (const model of visible_models(models_all)) selected.add(model.id);
    sync_checks();
  };
  clear_all.onclick = () => {
    selected.clear();
    sync_checks();
  };
  fetch_button.onclick = () => submit('fetch');
  save_button.onclick = () => submit('save');
  clear_key_button.onclick = () => clear_key();
  start_button.onclick = () => submit('start');
  cancel_button.onclick = () => cancel_all();
  form.onsubmit = event => {
    event.preventDefault();
    submit('start');
  };

  const abort_on_leave = () => { api.cancel?.(); };
  window.addEventListener('pagehide', abort_on_leave);
  window.addEventListener('beforeunload', abort_on_leave);

  return {
    panel,
    update,
    destroy() {
      window.removeEventListener('pagehide', abort_on_leave);
      window.removeEventListener('beforeunload', abort_on_leave);
      api.cancel?.();
    }
  };
}
