import { element } from './gallery.js';
import { create_preview } from './preview.js';

const DEFAULT_PROMPT = '创建一个 HTML，内容是 SVG 绘制一个鹈鹕骑自行车的 2D 动画';
const STATUS = { queued: '排队中', running: '运行中', success: '成功', failed: '失败', pending: '等待中', completed: '成功', error: '失败' };

function input(type, value) {
  const control = element('input', 'ui-control');
  control.type = type;
  control.value = value ?? '';
  return control;
}

function field(text, control) {
  const label = element('label', 'block space-y-2 text-sm font-medium');
  label.append(element('span', 'block', text), control);
  return label;
}

export function create_debug(api) {
  const panel = element('section', 'space-y-5');
  const form = element('form', 'space-y-5 rounded-3xl bg-white p-6 shadow-sm');
  form.noValidate = true;
  const endpoint = input('url');
  const key = input('password');
  const concurrency = input('number');
  concurrency.min = '1';
  const prompt = element('textarea', 'ui-control');
  prompt.rows = 5;
  const fetch_button = element('button', 'ui-secondary', '获取模型');
  fetch_button.type = 'button';
  const start_button = element('button', 'ui-primary', '启动测试');
  const models = element('fieldset', 'space-y-3');
  const status = element('p', 'text-sm text-slate-600');
  status.setAttribute('role', 'status');
  const list = element('div', 'space-y-3');
  const results = element('div', 'grid gap-5 md:grid-cols-2');
  const result_cards = new Map();
  const settings_row = element('div', 'grid gap-4 md:grid-cols-2');
  settings_row.append(field('接口地址', endpoint), field('接口密钥', key));
  models.append(element('legend', 'font-semibold', '选择模型与参数'), list);
  form.append(settings_row, fetch_button, models, field('并发数', concurrency), field('提示词', prompt), start_button, status);
  panel.append(element('h1', 'text-3xl font-semibold tracking-tight', '模型调试'), form, results);
  let initialized = false;
  let settings = {};
  let busy = false;
  let running = false;
  let model_signature;
  const selected = new Set();
  const drafts = new Map();
  const controls = new Map();

  function parameter_row(draft, description, container) {
    const row = element('div', 'grid gap-2 md:grid-cols-2');
    if (description) row.append(element('span', 'text-sm', `${description.label ?? draft.key}${description.required ? ' · 必填' : ''}`));
    else {
      const name = input('text', draft.key);
      name.oninput = () => { draft.key = name.value; };
      row.append(field('参数名', name));
    }
    const value = input(description?.type === 'number' || description?.type === 'integer' ? 'number' : 'text', draft.value);
    if (value.type === 'number') value.step = 'any';
    value.oninput = () => { draft.value = value.value; };
    const kind = element('select', 'ui-control');
    for (const [type, label] of [['string', '文本'], ['number', '数字'], ['boolean', '布尔值'], ['json', 'JSON']]) {
      const option = element('option', '', label);
      option.value = type;
      kind.append(option);
    }
    kind.value = draft.type;
    kind.onchange = () => { draft.type = kind.value; };
    row.append(field('参数值', value));
    if (!description) {
      const remove = element('button', 'ui-secondary', '移除参数');
      remove.type = 'button';
      remove.onclick = () => { draft.removed = true; row.remove(); };
      row.append(field('值类型', kind), remove);
    }
    container.append(row);
  }

  function build_models(items) {
    list.replaceChildren();
    controls.clear();
    if (!items.length) list.append(element('p', 'text-sm text-slate-600', '请先获取模型'));
    for (const model of items) {
      const id = model.id;
      const descriptors = Array.isArray(model.parameters) ? model.parameters : [];
      const card = element('div', 'space-y-3 rounded-2xl bg-sky-50 p-4');
      const check = element('input');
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
      };
      const entries = drafts.get(id) ?? [];
      drafts.set(id, entries);
      const initial = settings.model_parameters?.[id] ?? {};
      for (const [key_name, value] of Object.entries(initial)) {
        if (entries.some(entry => entry.key === key_name)) continue;
        entries.push({ key: key_name, value: typeof value === 'object' ? JSON.stringify(value) : String(value), type: typeof value === 'object' ? 'json' : typeof value });
      }
      for (const description of descriptors) {
        const key_name = description.key ?? description.name;
        let draft = entries.find(entry => entry.key === key_name && !entry.removed);
        const type = description.type === 'integer' ? 'number' : description.type;
        if (!draft) {
          const raw = description.default;
          draft = { key: key_name, value: raw == null ? '' : typeof raw === 'object' ? JSON.stringify(raw) : String(raw), type: 'string' };
          entries.push(draft);
        }
        if (['string', 'number', 'boolean', 'json'].includes(type)) draft.type = type;
        draft.description = description;
        parameter_row(draft, description, parameters);
      }
      for (const draft of entries.filter(entry => !entry.removed && !entry.description)) parameter_row(draft, null, parameters);
      const add = element('button', 'ui-secondary', '补填参数');
      add.type = 'button';
      const added = element('div', 'space-y-3');
      add.onclick = () => {
        const draft = { key: '', value: '', type: 'string' };
        entries.push(draft);
        parameter_row(draft, null, added);
        added.lastElementChild.querySelector('input').focus();
      };
      parameters.append(added, add);
      const note = element('p', 'text-sm text-slate-600');
      note.setAttribute('aria-live', 'polite');
      card.append(label, note, parameters);
      list.append(card);
      controls.set(id, note);
    }
  }

  function collect_parameters(validate) {
    return Object.fromEntries([...drafts].map(([id, entries]) => {
      const values = new Map();
      for (const entry of entries) {
        if (entry.removed) continue;
        const name = entry.key?.trim();
        const value = entry.value.trim();
        if (!name || !value) {
          if (validate && selected.has(id) && (entry.description?.required || !entry.description)) throw new Error(`请完整填写 ${id} 的参数`);
          continue;
        }
        try {
          if (values.has(name)) throw new Error();
          if (entry.type === 'number') {
            const number = Number(value);
            if (!Number.isFinite(number) || (entry.description?.type === 'integer' && !Number.isInteger(number))) throw new Error();
            values.set(name, number);
          } else if (entry.type === 'boolean') {
            if (!['true', 'false'].includes(value)) throw new Error();
            values.set(name, value === 'true');
          } else if (entry.type === 'json') values.set(name, JSON.parse(value));
          else values.set(name, entry.value);
        } catch {
          if (validate && selected.has(id)) throw new Error(`${id} 的参数 ${name} 无效或重复`);
        }
      }
      return [id, Object.fromEntries(values)];
    }));
  }

  function set_buttons() {
    fetch_button.disabled = busy || running;
    start_button.disabled = busy || running;
  }

  async function run(start) {
    if (busy || running) return;
    busy = true;
    set_buttons();
    status.textContent = '';
    try {
      let url;
      try { url = new URL(endpoint.value.trim()); } catch { throw new Error('请输入有效的接口地址'); }
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error('接口地址须使用 HTTP 或 HTTPS');
      const count = Number(concurrency.value);
      if (start && (!selected.size || !Number.isSafeInteger(count) || count < 1 || !prompt.value.trim())) throw new Error('请选择模型、填写正整数并发数和提示词');
      const next = { ...settings, endpoint: endpoint.value.trim(), selected_model_ids: [...selected], prompt: prompt.value, model_parameters: collect_parameters(start) };
      if (key.value) next.api_key = key.value;
      if (Number.isSafeInteger(count) && count > 0) next.concurrency = count;
      await api.save_settings(next);
      await (start ? api.start_test() : api.fetch_models());
      status.textContent = start ? '测试请求已提交' : '模型列表已更新';
    } catch (error) {
      status.textContent = String(error?.message ?? '操作失败');
    } finally {
      busy = false;
      set_buttons();
    }
  }

  fetch_button.onclick = () => run(false);
  form.onsubmit = event => { event.preventDefault(); run(true); };

  function update(state) {
    settings = state.settings ?? {};
    if (!initialized) {
      initialized = true;
      endpoint.value = settings.endpoint ?? '';
      key.placeholder = '留空保留已保存密钥';
      concurrency.value = settings.concurrency ?? 1;
      prompt.value = settings.prompt ?? DEFAULT_PROMPT;
      for (const id of settings.selected_model_ids ?? []) selected.add(id);
    }
    const items = (state.models ?? []).map(model => typeof model === 'string' ? { id: model } : model);
    const signature = JSON.stringify(items.map(({ id, name, parameters }) => [id, name, parameters]));
    if (signature !== model_signature) {
      model_signature = signature;
      build_models(items);
    }
    const records = state.runs ?? [];
    const runs = Array.isArray(records) ? records : Object.entries(records).map(([model_id, run]) => ({ model_id, ...run }));
    running = runs.some(run => ['queued', 'running', 'pending'].includes(run.status));
    set_buttons();
    const latest = new Map(runs.map(run => [run.model_id, run]));
    for (const [id, note] of controls) {
      const run = latest.get(id);
      note.textContent = run ? [Object.hasOwn(STATUS, run.status) ? STATUS[run.status] : run.status, Number.isFinite(run.duration_ms) ? `${run.duration_ms} 毫秒` : '', run.error].filter(Boolean).join(' · ') : '';
    }
    for (const [id, card] of result_cards) {
      if (!latest.get(id)?.html) { card.node.remove(); result_cards.delete(id); }
    }
    for (const [id, run] of latest) {
      const previous = result_cards.get(id);
      if (!run.html || previous?.html === run.html) continue;
      const node = element('article', 'overflow-hidden rounded-2xl bg-white shadow-sm');
      node.append(element('h2', 'p-4 font-semibold', id), create_preview(run.html, id));
      if (previous) previous.node.replaceWith(node);
      else results.append(node);
      result_cards.set(id, { node, html: run.html });
    }
  }
  return { panel, update };
}
