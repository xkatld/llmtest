export function element(tag, classes = '', text = '') {
  const node = document.createElement(tag);
  node.className = classes;
  node.textContent = text;
  return node;
}

const TOAST_TONES = {
  info: 'pointer-events-auto flex items-start gap-3 rounded-2xl border border-sky-200 bg-white px-4 py-3 text-sm text-slate-900 shadow-sm',
  success: 'pointer-events-auto flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 shadow-sm',
  warning: 'pointer-events-auto flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-sm',
  error: 'pointer-events-auto flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 shadow-sm'
};

const BADGE_TONES = {
  neutral: 'inline-flex items-center rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600',
  info: 'inline-flex items-center rounded-full bg-sky-100 px-2 py-1 text-xs font-medium text-sky-900',
  success: 'inline-flex items-center rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-900',
  warning: 'inline-flex items-center rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900',
  error: 'inline-flex items-center rounded-full bg-rose-100 px-2 py-1 text-xs font-medium text-rose-900'
};

const BADGE_ALIASES = { danger: 'error' };

const MODAL_WIDTHS = new Set(['max-w-md', 'max-w-lg', 'max-w-xl', 'max-w-2xl', 'max-w-3xl', 'max-w-4xl', 'max-w-5xl', 'max-w-6xl', 'max-w-full']);

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

function toast_host() {
  const existing = document.querySelector('[data-toast-host]');
  if (existing) return existing;
  const host = element('div', 'pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-96');
  host.setAttribute('data-toast-host', '');
  host.setAttribute('aria-live', 'polite');
  document.body.append(host);
  return host;
}

function create_layer(role, label_id) {
  const trigger = document.activeElement;
  const backdrop = element('div', 'fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4');
  backdrop.setAttribute('role', role);
  backdrop.setAttribute('aria-modal', 'true');
  if (label_id) backdrop.setAttribute('aria-labelledby', label_id);
  const box = element('div', 'flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-lg');
  backdrop.append(box);
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', on_key, true);
    backdrop.remove();
    if (trigger && typeof trigger.focus === 'function' && trigger.isConnected) trigger.focus();
  }
  function on_key(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const targets = Array.from(box.querySelectorAll(FOCUSABLE)).filter(node => node.offsetParent !== null || node === document.activeElement);
    if (!targets.length) return;
    const first = targets[0];
    const last = targets[targets.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
  backdrop.onclick = event => { if (event.target === backdrop) close(); };
  document.addEventListener('keydown', on_key, true);
  document.body.append(backdrop);
  return { backdrop, box, close };
}

export function show_toast(message, type = 'info') {
  const tone = Object.hasOwn(TOAST_TONES, type) ? type : 'info';
  const host = toast_host();
  const node = element('div', TOAST_TONES[tone]);
  node.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  const text = element('p', 'min-w-0 flex-1 leading-relaxed', String(message ?? ''));
  const close_button = element('button', 'shrink-0 cursor-pointer rounded-xl px-2 py-1 font-medium text-slate-500 hover:text-slate-900', '关闭');
  close_button.type = 'button';
  close_button.setAttribute('aria-label', '关闭提示');
  node.append(text, close_button);
  host.append(node);
  let timer = setTimeout(dismiss, 4000);
  function dismiss() {
    clearTimeout(timer);
    node.remove();
    if (!host.childElementCount) host.remove();
  }
  close_button.onclick = dismiss;
  node.onmouseenter = () => clearTimeout(timer);
  node.onmouseleave = () => { timer = setTimeout(dismiss, 2000); };
  return dismiss;
}

export function confirm_dialog({ title = '请确认', text = '', confirm_text = '确认', cancel_text = '取消', destructive = false } = {}) {
  return new Promise(resolve => {
    const heading = element('h2', 'text-lg font-semibold', String(title));
    const heading_id = `dialog-title-${Math.random().toString(36).slice(2, 10)}`;
    heading.id = heading_id;
    const { box, close } = create_layer('alertdialog', heading_id);
    const body = element('div', 'space-y-4 p-6');
    const actions = element('div', 'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end');
    const cancel_button = element('button', 'ui-secondary', String(cancel_text));
    const confirm_button = element('button', 'ui-primary', String(confirm_text));
    cancel_button.type = 'button';
    confirm_button.type = 'button';
    actions.append(cancel_button, confirm_button);
    body.append(heading);
    if (text) body.append(element('p', 'text-sm leading-relaxed text-slate-600', String(text)));
    body.append(actions);
    box.append(body);
    function finish(result) {
      close();
      resolve(result);
    }
    cancel_button.onclick = () => finish(false);
    confirm_button.onclick = () => finish(true);
    (destructive ? cancel_button : confirm_button).focus();
  });
}

export function open_modal({ title = '', content = null, width = 'max-w-3xl' } = {}) {
  const heading = element('h2', 'min-w-0 truncate text-lg font-semibold', String(title));
  const heading_id = `modal-title-${Math.random().toString(36).slice(2, 10)}`;
  heading.id = heading_id;
  const { box, close } = create_layer('dialog', heading_id);
  box.className = 'flex max-h-full w-full flex-col overflow-hidden rounded-3xl bg-white shadow-lg';
  box.classList.add(MODAL_WIDTHS.has(width) ? width : 'max-w-3xl');
  const head = element('div', 'flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-6 py-4');
  const close_button = element('button', 'ui-secondary', '关闭');
  close_button.type = 'button';
  close_button.onclick = close;
  head.append(heading, close_button);
  const body = element('div', 'min-h-0 flex-1 overflow-auto p-6');
  if (content instanceof Node) body.append(content);
  else if (content != null) body.append(element('p', 'text-sm leading-relaxed text-slate-600', String(content)));
  box.append(head, body);
  close_button.focus();
  close.close = close;
  close.node = box;
  return close;
}

export function loading_block(text = '加载中') {
  const box = element('div', 'flex items-center justify-center gap-3 rounded-3xl bg-white p-10 text-sm text-slate-600 shadow-sm');
  box.setAttribute('role', 'status');
  box.setAttribute('aria-live', 'polite');
  box.append(element('span', 'h-3 w-3 shrink-0 animate-pulse rounded-full bg-sky-600'), element('span', '', String(text)));
  return box;
}

export function empty_block(title = '暂无内容', text = '') {
  const box = element('div', 'space-y-3 rounded-3xl bg-white p-10 text-center shadow-sm');
  box.append(element('h2', 'text-lg font-semibold', String(title)));
  if (text) box.append(element('p', 'text-sm leading-relaxed text-slate-600', String(text)));
  return box;
}

export function badge(text, tone = 'neutral') {
  const resolved = Object.hasOwn(BADGE_ALIASES, tone) ? BADGE_ALIASES[tone] : tone;
  const classes = Object.hasOwn(BADGE_TONES, resolved) ? BADGE_TONES[resolved] : BADGE_TONES.neutral;
  return element('span', classes, String(text ?? ''));
}
