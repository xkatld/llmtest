import { create_preview } from './preview.js';

export function element(tag, classes = '', text = '') {
  const node = document.createElement(tag);
  node.className = classes;
  node.textContent = text;
  return node;
}

export function create_gallery(open_debug) {
  const panel = element('section', 'space-y-5');
  const grid = element('div', 'grid gap-5 md:grid-cols-2');
  const cards = new Map();
  const empty = element('div', 'rounded-3xl bg-white p-10 text-center shadow-sm space-y-4');
  const button = element('button', 'ui-primary', '打开调试');
  button.onclick = open_debug;
  empty.append(element('p', 'text-slate-600', '暂无归档作品'), button);
  panel.append(element('h1', 'text-3xl font-semibold tracking-tight', '作品画廊'), empty, grid);
  function update(works) {
    empty.hidden = works.length > 0;
    const ids = new Set(works.map(work => work.id ?? work));
    for (const [id, card] of cards) {
      if (!ids.has(id)) { card.node.remove(); cards.delete(id); }
    }
    works.forEach((work, index) => {
      const id = work.id ?? work;
      const name = String(work.title ?? work.model_id ?? '作品');
      const note = Number.isFinite(work.duration_ms) ? `${work.duration_ms} 毫秒` : '';
      let card = cards.get(id);
      if (!card || card.html !== work.html) {
        card?.node.remove();
        const node = element('article', 'overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-sky-100');
        const heading = element('h2', 'font-semibold');
        const detail = element('p', 'text-sm text-slate-600');
        const info = element('div', 'p-5');
        const frame = create_preview(work.html, name);
        info.append(heading, detail);
        node.append(info, frame);
        card = { node, heading, detail, frame, html: work.html };
        cards.set(id, card);
      }
      card.heading.textContent = name;
      card.detail.textContent = note;
      card.frame.title = name;
      if (grid.children[index] !== card.node) grid.insertBefore(card.node, grid.children[index] ?? null);
    });
  }
  return { panel, update };
}
