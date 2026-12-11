import { create_gallery, element } from './gallery.js';
import { create_debug } from './debug.js';

export function mount_ui(root, api) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./ui.css', import.meta.url).href;
  const shell = element('main', 'ui-shell min-h-screen bg-sky-50 text-slate-900');
  const layout = element('div', 'mx-auto max-w-6xl px-5 py-8 md:px-10');
  const nav = element('nav', 'mb-10 inline-flex gap-1 rounded-2xl bg-sky-100 p-1 ring-1 ring-sky-200');
  nav.setAttribute('aria-label', '页面导航');
  const gallery_tab = element('button', 'ui-tab', '作品画廊');
  const debug_tab = element('button', 'ui-tab', '模型调试');
  const gallery = create_gallery(() => { show_debug(true); debug_tab.focus(); });
  const debug = create_debug(api);
  function show_debug(active) {
    gallery.panel.hidden = active;
    debug.panel.hidden = !active;
    gallery_tab.setAttribute('aria-pressed', String(!active));
    debug_tab.setAttribute('aria-pressed', String(active));
  }
  gallery_tab.onclick = () => show_debug(false);
  debug_tab.onclick = () => show_debug(true);
  nav.append(gallery_tab, debug_tab);
  layout.append(nav, gallery.panel, debug.panel);
  shell.append(layout);
  root.append(style, shell);
  function update() {
    const state = api.get_state() ?? {};
    gallery.update(state.works ?? state.archive ?? []);
    debug.update(state);
  }
  show_debug(false);
  update();
  const unsubscribe = api.subscribe(update);
  return () => { unsubscribe(); shell.remove(); style.remove(); };
}
