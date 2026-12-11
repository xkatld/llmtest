import { create_gallery } from './gallery.js';
import { element } from './widgets.js';
import { create_debug } from './debug.js';

const APP_NAME = '模型测试与作品画廊';
const VIEWS = [['test', '测试'], ['gallery', '画廊']];

export function mount_ui(root, api) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./ui.css', import.meta.url).href;
  let active = 'test';

  const shell = element('div', 'ui-shell flex min-h-screen flex-col bg-sky-50 text-slate-900');
  const header = element('header', 'sticky top-0 z-30 border-b border-sky-100 bg-white/90 backdrop-blur');
  const header_inner = element('div', 'mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-10');
  const brand = element('div', 'flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1');
  const current = element('span', 'text-sm text-slate-600');
  current.setAttribute('aria-live', 'polite');
  brand.append(element('h1', 'truncate text-lg font-semibold tracking-tight', APP_NAME), current);

  const nav = element('nav', 'flex shrink-0 gap-1 overflow-x-auto rounded-2xl bg-sky-100 p-1 ring-1 ring-sky-200');
  nav.setAttribute('aria-label', '页面导航');
  nav.setAttribute('role', 'tablist');

  const gallery = create_gallery(api, () => show_view('test', true));
  const debug = create_debug(api);
  const panels = { test: debug.panel, gallery: gallery.panel };
  const tabs = {};

  for (const [key, label] of VIEWS) {
    const tab = element('button', 'ui-tab shrink-0', label);
    tab.type = 'button';
    tab.id = `tab-${key}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `panel-${key}`);
    tab.onclick = () => show_view(key);
    tabs[key] = tab;
    nav.append(tab);
    const panel = panels[key];
    panel.id = `panel-${key}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.tabIndex = 0;
  }

  nav.onkeydown = event => {
    const order = VIEWS.map(([key]) => key);
    const index = order.indexOf(active);
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % order.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + order.length) % order.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = order.length - 1;
    else return;
    event.preventDefault();
    show_view(order[next], true);
  };

  const main = element('main', 'mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-10 md:py-8');
  main.append(gallery.panel, debug.panel);
  header_inner.append(brand, nav);
  header.append(header_inner);
  shell.append(header, main);
  root.append(style, shell);

  function show_view(key, focus = false) {
    active = key;
    const label = VIEWS.find(([view]) => view === key)[1];
    for (const [view] of VIEWS) {
      const on = view === key;
      panels[view].hidden = !on;
      tabs[view].setAttribute('aria-selected', String(on));
      tabs[view].tabIndex = on ? 0 : -1;
    }
    current.textContent = `当前页签：${label}`;
    document.title = `${label} · ${APP_NAME}`;
    if (focus) tabs[key].focus();
  }

  function update() {
    const state = api.get_state() ?? {};
    gallery.update(state.works ?? state.archive ?? []);
    debug.update(state);
  }

  show_view('test');
  update();
  const unsubscribe = api.subscribe(update);
  return () => {
    unsubscribe();
    shell.remove();
    style.remove();
  };
}
