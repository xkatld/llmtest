import { create_preview_block } from './preview.js';
import { badge, confirm_dialog, element, empty_block, loading_block, open_modal, show_toast } from './widgets.js';
import { work_title } from '../app/state.js';

const SORTS = [
  ['time_desc', '时间最新'],
  ['time_asc', '时间最早'],
  ['duration_desc', '耗时最长'],
  ['duration_asc', '耗时最短']
];

function time_of(work) {
  const value = Date.parse(work.created_at ?? '');
  return Number.isFinite(value) ? value : 0;
}

function duration_of(work) {
  return Number.isFinite(work.duration_ms) ? work.duration_ms : 0;
}

function title_of(work) {
  return String(work_title(work));
}

function model_of(work) {
  return String(work.model_id ?? '未知模型');
}

function id_of(work) {
  return String(work.id ?? work.model_id ?? '');
}

function format_time(work) {
  const value = time_of(work);
  if (!value) return '时间未知';
  const date = new Date(value);
  const pad = number => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function format_duration(work) {
  return Number.isFinite(work.duration_ms) ? `${work.duration_ms} 毫秒` : '耗时未知';
}

function file_name(title, extension) {
  const base = String(title).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || '作品';
  return `${base}.${extension}`;
}

function comparator(sort) {
  if (sort === 'time_asc') return (a, b) => time_of(a) - time_of(b);
  if (sort === 'duration_desc') return (a, b) => duration_of(b) - duration_of(a);
  if (sort === 'duration_asc') return (a, b) => duration_of(a) - duration_of(b);
  return (a, b) => time_of(b) - time_of(a);
}

function legacy_copy(text) {
  const area = element('textarea', 'fixed left-0 top-0 h-0 w-0 opacity-0');
  area.value = text;
  document.body.append(area);
  area.select();
  let copied = false;
  try { copied = document.execCommand('copy'); } catch { copied = false; }
  area.remove();
  return copied;
}

function download_file(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = element('a', 'hidden');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function create_gallery(api = {}, open_debug = () => {}) {
  const panel = element('section', 'space-y-5');
  const head = element('div', 'flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between');
  const stats = element('p', 'text-sm text-slate-600');
  stats.setAttribute('role', 'status');
  head.append(element('h1', 'text-3xl font-semibold tracking-tight', '作品画廊'), stats);

  const search = element('input', 'ui-control');
  search.type = 'search';
  search.placeholder = '搜索标题或模型';
  search.setAttribute('aria-label', '搜索作品');
  const model_filter = element('select', 'ui-control');
  model_filter.setAttribute('aria-label', '按模型筛选');
  const sort = element('select', 'ui-control');
  sort.setAttribute('aria-label', '排序方式');
  for (const [value, label] of SORTS) {
    const option = element('option', '', label);
    option.value = value;
    sort.append(option);
  }
  const toolbar = element('div', 'grid gap-3 rounded-3xl bg-white p-5 shadow-sm md:grid-cols-3');
  toolbar.append(search, model_filter, sort);

  const batch_count = element('span', 'text-sm text-slate-600');
  const select_all = element('button', 'ui-secondary', '全选当前结果');
  const clear_selection = element('button', 'ui-secondary', '取消选择');
  const remove_selected = element('button', 'ui-secondary', '批量删除');
  const batch = element('div', 'flex flex-wrap items-center gap-2 rounded-3xl bg-sky-100 p-4');
  batch.append(batch_count, select_all, clear_selection, remove_selected);

  const export_button = element('button', 'ui-secondary', '导出全部 JSON');
  const clear_button = element('button', 'ui-secondary', '清空作品');
  const actions = element('div', 'flex flex-wrap gap-2');
  actions.append(export_button, clear_button);

  const body = element('div', 'space-y-5');
  const grid = element('div', 'grid gap-5 md:grid-cols-2');
  const empty_slot = element('div');
  body.append(loading_block('正在读取作品'));
  panel.append(head, toolbar, batch, actions, body);

  const cards = new Map();
  const selected = new Set();
  let all_works = [];
  let visible_ids = [];
  let model_signature = '';
  let ready = false;

  for (const button of [select_all, clear_selection, remove_selected, export_button, clear_button]) button.type = 'button';

  function call(name, ...args) {
    const action = api?.[name];
    if (typeof action !== 'function') throw new Error(`状态层未提供 ${name}`);
    return action(...args);
  }

  function report(result, message) {
    if (result === false) {
      show_toast('本地存储写入失败，刷新后可能无法恢复', 'error');
      return;
    }
    show_toast(message, 'success');
  }

  function apply(action, message) {
    try {
      const result = action();
      if (result && typeof result.then === 'function') {
        result.then(value => report(value, message), error => show_toast(String(error?.message ?? '操作失败'), 'error'));
        return;
      }
      report(result, message);
    } catch (error) {
      show_toast(String(error?.message ?? '操作失败'), 'error');
    }
  }

  async function copy_html(work) {
    const text = String(work.html ?? '');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('剪贴板不可用');
      await navigator.clipboard.writeText(text);
      show_toast('已复制 HTML', 'success');
    } catch {
      if (legacy_copy(text)) show_toast('已复制 HTML', 'success');
      else show_toast('复制失败，请手动复制', 'error');
    }
  }

  function open_large(card) {
    const content = element('div', 'space-y-4');
    const meta = element('div', 'flex flex-wrap items-center gap-2 text-sm text-slate-600');
    meta.append(badge(model_of(card.work), 'info'), element('span', '', format_time(card.work)), element('span', '', format_duration(card.work)));
    content.append(meta, create_preview_block(card.work.html, title_of(card.work)));
    open_modal({ title: title_of(card.work), content, width: 'max-w-5xl' });
  }

  function start_edit(card) {
    const input = element('input', 'ui-control');
    input.type = 'text';
    input.value = title_of(card.work);
    input.setAttribute('aria-label', '编辑标题');
    let finished = false;
    function finish(commit) {
      if (finished) return;
      finished = true;
      const value = input.value.trim();
      input.replaceWith(card.heading);
      if (!commit || !value || value === title_of(card.work)) return;
      apply(() => call('rename_work', card.id, value), '标题已更新');
    }
    input.onblur = () => finish(true);
    input.onkeydown = event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        finish(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
      }
    };
    card.heading.replaceWith(input);
    input.focus();
    input.select();
  }

  function build_card(work) {
    const node = element('article', 'flex flex-col overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-sky-100');
    const top = element('div', 'flex items-start gap-3 p-5');
    const check = element('input', 'mt-1 h-4 w-4 shrink-0');
    check.type = 'checkbox';
    const title_box = element('div', 'min-w-0 flex-1 space-y-2');
    const heading = element('button', 'block w-full cursor-pointer truncate text-left font-semibold hover:text-sky-700');
    heading.type = 'button';
    const meta = element('div', 'flex flex-wrap items-center gap-2 text-sm text-slate-600');
    title_box.append(heading, meta);
    top.append(check, title_box);
    const block = create_preview_block(work.html, title_of(work));
    const frame = block.querySelector('iframe');
    const buttons = element('div', 'flex flex-wrap gap-2 border-t border-slate-100 p-4');
    const preview_button = element('button', 'ui-secondary', '查看大图');
    const copy_button = element('button', 'ui-secondary', '复制 HTML');
    const download_button = element('button', 'ui-secondary', '下载 HTML');
    const remove_button = element('button', 'ui-secondary', '删除');
    for (const button of [preview_button, copy_button, download_button, remove_button]) button.type = 'button';
    buttons.append(preview_button, copy_button, download_button, remove_button);
    node.append(top, block, buttons);
    const card = { node, check, heading, meta, frame, html: work.html, id: id_of(work), work };
    check.onchange = () => {
      if (check.checked) selected.add(card.id);
      else selected.delete(card.id);
      sync_batch();
    };
    heading.onclick = () => start_edit(card);
    preview_button.onclick = () => open_large(card);
    copy_button.onclick = () => copy_html(card.work);
    download_button.onclick = () => {
      download_file(file_name(title_of(card.work), 'html'), String(card.work.html ?? ''), 'text/html;charset=utf-8');
      show_toast('已开始下载', 'success');
    };
    remove_button.onclick = async () => {
      const confirmed = await confirm_dialog({
        title: '删除作品',
        text: `将删除《${title_of(card.work)}》，操作不可恢复`,
        confirm_text: '确认删除',
        destructive: true
      });
      if (!confirmed) return;
      apply(() => call('remove_work', card.id), '已删除作品');
    };
    node.onclick = event => {
      if (event.target.closest('button, input, select, textarea, a, label')) return;
      open_large(card);
    };
    return card;
  }

  function visible_works() {
    const keyword = search.value.trim().toLowerCase();
    const model = model_filter.value;
    const list = all_works.filter(work => {
      if (model && model_of(work) !== model) return false;
      if (!keyword) return true;
      return `${title_of(work)} ${model_of(work)}`.toLowerCase().includes(keyword);
    });
    return list.sort(comparator(sort.value));
  }

  function sync_models() {
    const models = [...new Set(all_works.map(model_of))];
    const signature = JSON.stringify(models);
    if (signature === model_signature) return;
    model_signature = signature;
    const previous = model_filter.value;
    const all_option = element('option', '', '全部模型');
    all_option.value = '';
    model_filter.replaceChildren(all_option);
    for (const model of models) {
      const option = element('option', '', model);
      option.value = model;
      model_filter.append(option);
    }
    model_filter.value = models.includes(previous) ? previous : '';
  }

  function sync_batch() {
    batch.hidden = selected.size === 0;
    batch_count.textContent = `已选择 ${selected.size} 件`;
  }

  function reset_filters() {
    search.value = '';
    model_filter.value = '';
    sort.value = 'time_desc';
    render();
  }

  function render() {
    const list = visible_works();
    visible_ids = list.map(id_of);
    stats.textContent = `共 ${all_works.length} 件作品，当前显示 ${list.length} 件`;
    const ids = new Set(visible_ids);
    for (const [id, card] of cards) {
      if (!ids.has(id)) {
        card.node.remove();
        cards.delete(id);
      }
    }
    list.forEach((work, index) => {
      const id = id_of(work);
      let card = cards.get(id);
      if (!card || card.html !== work.html) {
        card?.node.remove();
        card = build_card(work);
        cards.set(id, card);
      }
      card.work = work;
      card.heading.textContent = title_of(work);
      card.heading.title = '点击修改标题';
      card.meta.replaceChildren(badge(model_of(work), 'info'), element('span', '', format_time(work)), element('span', '', format_duration(work)));
      card.check.checked = selected.has(id);
      card.check.setAttribute('aria-label', `选择 ${title_of(work)}`);
      card.frame.title = title_of(work);
      if (grid.children[index] !== card.node) grid.insertBefore(card.node, grid.children[index] ?? null);
    });
    empty_slot.replaceChildren();
    if (!list.length) {
      grid.hidden = true;
      const filtered = all_works.length > 0;
      const box = filtered
        ? empty_block('没有匹配的作品', '请调整搜索词或筛选条件')
        : empty_block('暂无归档作品', '在测试页运行模型后，成功的作品会自动归档到这里');
      const action = element('button', 'ui-primary', filtered ? '重置筛选' : '打开调试');
      action.type = 'button';
      action.onclick = filtered ? reset_filters : open_debug;
      box.append(action);
      empty_slot.append(box);
    } else {
      grid.hidden = false;
    }
    export_button.disabled = all_works.length === 0;
    clear_button.disabled = all_works.length === 0;
    sync_batch();
  }

  function update(works) {
    all_works = Array.isArray(works) ? works.filter(work => work && typeof work === 'object') : [];
    if (!ready) {
      ready = true;
      body.replaceChildren(grid, empty_slot);
    }
    sync_models();
    const present = new Set(all_works.map(id_of));
    for (const id of selected) {
      if (!present.has(id)) selected.delete(id);
    }
    render();
  }

  search.oninput = render;
  model_filter.onchange = render;
  sort.onchange = render;
  select_all.onclick = () => {
    for (const id of visible_ids) selected.add(id);
    render();
  };
  clear_selection.onclick = () => {
    selected.clear();
    render();
  };
  remove_selected.onclick = async () => {
    const count = selected.size;
    if (!count) return;
    const confirmed = await confirm_dialog({
      title: '批量删除',
      text: `将删除已选择的 ${count} 件作品，操作不可恢复`,
      confirm_text: '确认删除',
      destructive: true
    });
    if (!confirmed) return;
    apply(() => call('remove_works', [...selected]), `已删除 ${count} 件作品`);
  };
  export_button.onclick = () => {
    download_file('作品导出.json', JSON.stringify(all_works, null, 2), 'application/json;charset=utf-8');
    show_toast(`已导出 ${all_works.length} 件作品`, 'success');
  };
  clear_button.onclick = async () => {
    const confirmed = await confirm_dialog({
      title: '清空作品',
      text: `将删除全部 ${all_works.length} 件作品，操作不可恢复`,
      confirm_text: '确认清空',
      destructive: true
    });
    if (!confirmed) return;
    apply(() => call('clear_works'), '已清空全部作品');
  };

  batch.hidden = true;
  return { panel, update };
}
