const HTML_TAGS = new Set('div span p main section article header footer figure figcaption h1 h2 h3 strong em br'.split(' '));
const SVG_TAGS = new Set('svg g defs path circle ellipse rect line polyline polygon text tspan title desc clipPath mask linearGradient radialGradient stop pattern'.split(' '));
const ATTRS = new Set('id class style viewBox width height x y x1 x2 y1 y2 cx cy r rx ry d points fill fill-opacity stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin opacity transform offset stop-color stop-opacity gradientUnits gradientTransform preserveAspectRatio clip-path mask font-size text-anchor'.split(' '));
const SVG_NS = 'http://www.w3.org/2000/svg';
const CSP = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'";

function safe_css(value) {
  return /[\\@]/.test(value.replace(/@(?:-webkit-)?keyframes\b/gi, '')) || /url\s*\(/i.test(value.replace(/url\(\s*['"]?#[\w-]+['"]?\s*\)/gi, '')) ? '' : value;
}

const CSS_FUNCTIONS = new Set('calc min max clamp rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient matrix matrix3d translate translatex translatey translatez translate3d scale scalex scaley scalez scale3d rotate rotatex rotatey rotatez rotate3d skew skewx skewy perspective cubic-bezier steps linear blur brightness contrast grayscale hue-rotate invert opacity saturate sepia drop-shadow inset circle ellipse polygon path'.split(' '));

function safe_declarations(style) {
  let css = '';
  for (const property of Array.from(style)) {
    if (property.startsWith('--')) continue;
    const value = style.getPropertyValue(property);
    if (!safe_css(value)) continue;
    const functions = value.replace(/url\(\s*['"]?#[\w-]+['"]?\s*\)/gi, '').matchAll(/([\w-]+)\s*\(/g);
    if ([...functions].some((match) => !CSS_FUNCTIONS.has(match[1].toLowerCase()))) continue;
    const priority = style.getPropertyPriority(property) ? ' !important' : '';
    css += `${property}: ${value}${priority};`;
  }
  return css;
}

function safe_style_sheet(value) {
  if (typeof CSSStyleSheet !== 'function' || typeof CSSStyleSheet.prototype.replaceSync !== 'function') return '';
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(value);
  let css = '';
  for (const rule of sheet.cssRules) {
    if (rule.type === CSSRule.STYLE_RULE) {
      const declarations = safe_declarations(rule.style);
      if (declarations) css += `${rule.selectorText} {${declarations}}\n`;
    } else if (rule.type === CSSRule.KEYFRAMES_RULE && !/[{}]/.test(rule.name)) {
      let frames = '';
      for (const frame of rule.cssRules) {
        const declarations = safe_declarations(frame.style);
        if (declarations) frames += `${frame.keyText} {${declarations}}\n`;
      }
      if (frames) css += `${rule.cssText.slice(0, rule.cssText.indexOf('{'))}{${frames}}\n`;
    }
  }
  return css;
}

function escape_text(value) {
  return String(value ?? '').replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
}

function preview_document(html, title) {
  const source = document.createElement('template');
  const output = document.createElement('div');
  source.innerHTML = String(html ?? '');
  function copy_nodes(nodes, parent) {
    for (const node of nodes) {
      if (node.nodeType === 3) {
        parent.append(document.createTextNode(node.textContent));
        continue;
      }
      if (node.nodeType !== 1) continue;
      const tag = node.localName;
      if (tag === 'style') {
        const css = safe_style_sheet(node.textContent);
        if (css && !css.includes('<')) {
          const style = document.createElement('style');
          style.textContent = css;
          parent.append(style);
        }
        continue;
      }
      const svg = node.namespaceURI === SVG_NS;
      if (!(svg ? SVG_TAGS : HTML_TAGS).has(tag)) continue;
      const element = svg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
      for (const attr of node.attributes) {
        if (attr.name === 'style') {
          element.setAttribute('style', safe_declarations(node.style));
        } else if (ATTRS.has(attr.name)) {
          element.setAttribute(attr.name, safe_css(attr.value));
        }
      }
      copy_nodes(node.childNodes, element);
      parent.append(element);
    }
  }
  copy_nodes(source.content.childNodes, output);
  return `<!doctype html><meta charset="utf-8"><title>${escape_text(title)}</title><meta http-equiv="Content-Security-Policy" content="${CSP}">${output.innerHTML}`;
}

export function create_preview(html, title) {
  const frame = document.createElement('iframe');
  frame.title = title;
  frame.className = 'block w-full aspect-video border-0 bg-white';
  frame.setAttribute('sandbox', '');
  frame.referrerPolicy = 'no-referrer';
  frame.loading = 'lazy';
  frame.srcdoc = preview_document(html, title);
  return frame;
}

function open_in_new_window(html, title) {
  const url = URL.createObjectURL(new Blob([preview_document(html, title)], { type: 'text/html;charset=utf-8' }));
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) {
    URL.revokeObjectURL(url);
    return false;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

export function create_preview_block(html, title) {
  const frame = create_preview(html, title);
  const box = document.createElement('div');
  box.className = 'bg-slate-50';
  const stage = document.createElement('div');
  stage.className = 'relative overflow-hidden';
  const placeholder = document.createElement('div');
  placeholder.className = 'pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-50 text-sm text-slate-500';
  placeholder.textContent = '预览加载中';
  placeholder.setAttribute('role', 'status');
  frame.addEventListener('load', () => placeholder.remove());
  stage.append(frame, placeholder);
  const bar = document.createElement('div');
  bar.className = 'flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-2 text-sm text-slate-500';
  const note = document.createElement('span');
  note.className = 'min-w-0 truncate';
  note.textContent = '沙箱预览';
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'ui-secondary shrink-0';
  open.textContent = '新窗口打开';
  open.onclick = () => {
    if (!open_in_new_window(html, title)) note.textContent = '浏览器拦截了新窗口';
  };
  bar.append(note, open);
  box.append(stage, bar);
  return box;
}
