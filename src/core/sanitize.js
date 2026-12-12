const HTML_TAGS = new Set('div span p main section article header footer figure figcaption h1 h2 h3 strong em br button nav aside'.split(' '));
const SVG_TAGS = new Set('svg g defs path circle ellipse rect line polyline polygon text tspan title desc clipPath mask linearGradient radialGradient stop pattern animate animateTransform animateMotion set use symbol marker filter feGaussianBlur feDropShadow feOffset feBlend feColorMatrix feTurbulence feMerge feMergeNode feImage'.split(' '));
const ATTRS = new Set('id class style viewBox width height x y x1 x2 y1 y2 cx cy r rx ry d points fill fill-opacity stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin opacity transform offset stop-color stop-opacity gradientUnits gradientTransform preserveAspectRatio clip-path mask font-size text-anchor href xlink:href begin dur repeatCount values keyTimes keySplines from to additive accumulate calcMode path rotate markerWidth markerHeight refX refY orient filter flood-color flood-opacity stdDeviation in in2 result mode type tableValues baseFrequency numOctaves xmlns xmlns:xlink vector-effect paint-order dominant-baseline alignment-baseline stroke-dasharray stroke-miterlimit fill-rule clip-rule attributeName dx dy'.split(' '));
const CSS_FUNCTIONS = new Set('calc min max clamp rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient matrix matrix3d translate translatex translatey translatez translate3d scale scalex scaley scalez scale3d rotate rotatex rotatey rotatez rotate3d skew skewx skewy perspective cubic-bezier steps linear blur brightness contrast grayscale hue-rotate invert opacity saturate sepia drop-shadow inset circle ellipse polygon path var env minmax fit-content repeat'.split(' '));
const FRAGMENT_ATTRS = new Set(['href', 'xlink:href']);
const NAMESPACE_ATTRS = new Set(['xmlns', 'xmlns:xlink']);
const DANGEROUS_PROPERTIES = new Set(['behavior', '-moz-binding', '-ms-behavior', '-o-link', '-o-link-source']);
const RAW_TEXT_TAGS = new Set('script style textarea title xmp iframe noembed noframes noscript plaintext'.split(' '));
const VOID_TAGS = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const BREAKOUT_TAGS = new Set('b big blockquote body br center code dd div dl dt em embed h1 h2 h3 h4 h5 h6 head hr i img li listing menu meta nobr ol p pre ruby s small span strong strike sub sup table tt u ul var'.split(' '));
const TRANSPARENT_TAGS = new Set('html body'.split(' '));
const UNWRAP_TAGS = new Set('a b i u s small big sub sup mark del ins abbr cite q code kbd samp var ruby rt rp bdi bdo time data dl dt dd ul ol li menu dir table caption thead tbody tfoot tr td th colgroup pre blockquote address hgroup center nobr tt strike listing details summary fieldset legend label'.split(' '));
const DANGEROUS_TAGS = new Set('script iframe object embed template form noscript math link meta base textarea title xmp noembed noframes plaintext'.split(' '));
const HEAD_EXIT_TAGS = new Set('head html body'.split(' '));
const FLOW_TAGS = new Set([...HTML_TAGS, 'svg']);
const SVG_CANON = new Map([...SVG_TAGS].map(tag => [tag.toLowerCase(), tag]));
const ATTR_CANON = new Map([...ATTRS].map(name => [name.toLowerCase(), name]));
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const TAG_NAME = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)/y;
const ATTR_NAME = /[^\s=/>]+/y;
const UNQUOTED_VALUE = /[^\s>]*/y;
const COMMENT = /\/\*[\s\S]*?(?:\*\/|$)/g;
const KEYFRAMES_AT = /@(?:-webkit-)?keyframes\b/gi;
const URL_TOKEN = /url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
const URL_CALL = /url\s*\(/i;
const DATA_URL = /^data:[^\s"'<>]*$/i;
const FRAGMENT_REF = /^#[^\s"'<>]*$/;
const FUNC_NAME = /([\w-]+)\s*\(/g;
const PROPERTY_NAME = /^(?:--[\w-]+|[a-z-]+)$/;
const ATTR_SCHEME = /[a-z][a-z0-9+.-]*\s*:/i;
const EVENT_ATTR_PREFIX = /^on/i;
const NESTED_AT = /^@(media|supports)\b([\s\S]*)$/i;
const FONT_FACE_AT = /^@font-face$/i;
const AT_UNSAFE = /[\\<>{}@;]/;
const BACKSLASH_OR_AT = /[\\@]/;
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const SCRIPT_TAG = /<script\b/i;
const META_REFRESH = /<meta\b[^>]*http-equiv\s*=\s*["']?\s*refresh\b[^>]*>/gi;
const BASE_TAG = /<base\b[^>]*>(?:\s*<\/base\s*>)?/gi;
const HEAD_OPEN = /<head\b[^>]*>/i;
const DOCTYPE = /^\s*<!doctype\b[^>]*>/i;

export const PREVIEW_CSP = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'";
export const PREVIEW_ANIMATED_CSP = "default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src data: blob: https:; font-src data: https:; media-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
const STORAGE_SHIM_SOURCE = "(function(){function make_storage(){var data={};function keys(){return Object.keys(data);}var target={getItem:function(key){var name=String(key);return Object.prototype.hasOwnProperty.call(data,name)?data[name]:null;},setItem:function(key,value){data[String(key)]=String(value);},removeItem:function(key){delete data[String(key)];},clear:function(){for(var name in data){delete data[name];}},key:function(index){var list=keys();var position=Number(index);return Number.isInteger(position)&&position>=0&&position<list.length?list[position]:null;},get length(){return keys().length;}};return new Proxy(target,{get:function(store,prop){if(typeof prop==='symbol'||prop in store)return store[prop];return Object.prototype.hasOwnProperty.call(data,prop)?data[prop]:undefined;},set:function(store,prop,value){if(typeof prop==='symbol'||prop in store)return true;data[String(prop)]=String(value);return true;},has:function(store,prop){return typeof prop==='symbol'?prop in store:prop in store||Object.prototype.hasOwnProperty.call(data,prop);},deleteProperty:function(store,prop){delete data[prop];return true;},ownKeys:function(){return keys();},getOwnPropertyDescriptor:function(store,prop){if(typeof prop!=='symbol'&&Object.prototype.hasOwnProperty.call(data,prop))return {value:data[prop],writable:true,enumerable:true,configurable:true};return undefined;}});}function guard(name){var native;try{native=window[name];}catch(error){var shim=make_storage();try{Object.defineProperty(window,name,{value:shim,configurable:true,writable:true});}catch(define_error){try{window[name]=shim;}catch(assign_error){}}}}guard('localStorage');guard('sessionStorage');})();";
export const STORAGE_SHIM = `<script>${STORAGE_SHIM_SOURCE}</script>`;

function strip_comments(value) {
  const text = String(value ?? '');
  return text.includes('/*') ? text.replace(COMMENT, ' ') : text;
}

function scan_urls(text, allow_fragment) {
  let unsafe = false;
  const scanned = text.replace(URL_TOKEN, (match, double_quoted, single_quoted, bare) => {
    const target = (double_quoted ?? single_quoted ?? bare ?? '').trim();
    if (allow_fragment && FRAGMENT_REF.test(target)) return '';
    if (DATA_URL.test(target)) return '';
    unsafe = true;
    return '';
  });
  if (unsafe || URL_CALL.test(scanned)) return null;
  return scanned;
}

function safe_css(value, allow_fragment = true) {
  const text = strip_comments(value);
  const at_free = text.includes('@') ? text.replace(KEYFRAMES_AT, '') : text;
  if (BACKSLASH_OR_AT.test(at_free)) return '';
  if (URL_CALL.test(text) && scan_urls(text, allow_fragment) === null) return '';
  return text;
}

function split_declarations(value) {
  const parts = [];
  let start = 0;
  let depth = 0;
  let quote = '';
  for (let cursor = 0; cursor < value.length; cursor += 1) {
    const char = value[cursor];
    if (quote) {
      if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(') depth += 1;
    else if (char === ')') depth = Math.max(0, depth - 1);
    else if (char === ';' && depth === 0) { parts.push(value.slice(start, cursor)); start = cursor + 1; }
  }
  const tail = value.slice(start);
  if (tail.trim()) parts.push(tail);
  return parts;
}

function safe_declarations(value, allow_fragment = true) {
  let css = '';
  for (const declaration of split_declarations(String(value ?? ''))) {
    const colon = declaration.indexOf(':');
    if (colon === -1) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const raw = declaration.slice(colon + 1).trim();
    if (!property || !PROPERTY_NAME.test(property) || DANGEROUS_PROPERTIES.has(property) || !raw) continue;
    if (!safe_css(raw, allow_fragment)) continue;
    const scanned = URL_CALL.test(raw) ? scan_urls(raw, allow_fragment) : raw;
    if (scanned === null) continue;
    FUNC_NAME.lastIndex = 0;
    let unsafe = false;
    let match = FUNC_NAME.exec(scanned);
    while (match !== null) {
      if (!CSS_FUNCTIONS.has(match[1]) && !CSS_FUNCTIONS.has(match[1].toLowerCase())) { unsafe = true; break; }
      match = FUNC_NAME.exec(scanned);
    }
    if (unsafe) continue;
    css += `${property}: ${raw};`;
  }
  return css;
}

function read_blocks(source) {
  const blocks = [];
  let start = 0;
  let body_start = -1;
  let depth = 0;
  let quote = '';
  for (let cursor = 0; cursor < source.length; cursor += 1) {
    const char = source[cursor];
    if (quote) {
      if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '{') {
      if (depth === 0) body_start = cursor + 1;
      depth += 1;
      continue;
    }
    if (char === '}') {
      depth -= 1;
      if (depth <= 0) {
        blocks.push({
          prelude: source.slice(start, body_start === -1 ? cursor : body_start - 1).trim(),
          body: body_start === -1 ? '' : source.slice(body_start, cursor),
        });
        start = cursor + 1;
        body_start = -1;
        depth = 0;
      }
    }
  }
  return blocks;
}

function safe_style_sheet(value) {
  const source = strip_comments(value);
  let css = '';
  for (const rule of read_blocks(source)) {
    const prelude = rule.prelude.trim();
    const keyframes = /^@(?:-webkit-)?keyframes\s+([\w-]+|"[^"<>{}]*"|'[^'<>{}]*')$/i.exec(prelude);
    if (keyframes) {
      let frames = '';
      for (const frame of read_blocks(rule.body)) {
        const selector = frame.prelude.trim();
        if (!selector || !/^[a-z0-9%.,\s-]+$/i.test(selector)) continue;
        const declarations = safe_declarations(frame.body);
        if (declarations) frames += `${selector} {${declarations}}\n`;
      }
      if (frames) css += `@keyframes ${keyframes[1]} {${frames}}\n`;
      continue;
    }
    if (FONT_FACE_AT.test(prelude)) {
      const declarations = safe_declarations(rule.body, false);
      if (declarations) css += `@font-face {${declarations}}\n`;
      continue;
    }
    const nested = NESTED_AT.exec(prelude);
    if (nested) {
      if (AT_UNSAFE.test(nested[2]) || URL_CALL.test(nested[2])) continue;
      const inner = safe_style_sheet(rule.body);
      if (inner) css += `${prelude} {${inner}}\n`;
      continue;
    }
    if (!prelude || prelude.startsWith('@') || /[\\<>{}@]/.test(prelude)) continue;
    const declarations = safe_declarations(rule.body);
    if (declarations) css += `${prelude} {${declarations}}\n`;
  }
  return css;
}

function escape_text(value) {
  return String(value ?? '').replace(/[&<>"]/g, char => ESCAPES[char]);
}

function decode_entities(value) {
  return String(value ?? '').replace(/&(#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]*);/gi, (match, body) => {
    if (body[0] === '#') {
      const code = body[1].toLowerCase() === 'x' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff) return match;
      return String.fromCodePoint(code);
    }
    const name = body.toLowerCase();
    return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : match;
  });
}

const CDATA_OPEN = '<![CDATA[';

function skip_comment(source, index) {
  const end = source.indexOf('-->', index + 2);
  return end === -1 ? source.length : end + 3;
}

function skip_cdata(source, index) {
  const end = source.indexOf(']]>', index + CDATA_OPEN.length);
  return end === -1 ? source.length : end + 3;
}

function skip_declaration(source, index) {
  const end = source.indexOf('>', index + 2);
  return end === -1 ? source.length : end + 1;
}

function skip_special(source, index) {
  if (source.startsWith('<!--', index)) return skip_comment(source, index);
  if (!source.startsWith('<!', index) && !source.startsWith('<?', index)) return -1;
  if (source.slice(index, index + CDATA_OPEN.length).toUpperCase() === CDATA_OPEN) return skip_cdata(source, index);
  return skip_declaration(source, index);
}

function read_tag(source, index) {
  TAG_NAME.lastIndex = index;
  const match = TAG_NAME.exec(source);
  if (!match) return null;
  const closing = match[1] === '/';
  const name = match[2];
  let cursor = TAG_NAME.lastIndex;
  const attributes = [];
  let self_closing = false;
  while (cursor < source.length) {
    const char = source[cursor];
    if (char === '>') { cursor += 1; break; }
    if (char === '/') {
      if (source[cursor + 1] === '>') { self_closing = true; cursor += 2; break; }
      cursor += 1;
      continue;
    }
    if (/\s/.test(char)) { cursor += 1; continue; }
    ATTR_NAME.lastIndex = cursor;
    const attr_match = ATTR_NAME.exec(source);
    if (!attr_match) { cursor += 1; continue; }
    const attr_name = attr_match[0];
    cursor = ATTR_NAME.lastIndex;
    let value = '';
    let peek = cursor;
    while (peek < source.length && /\s/.test(source[peek])) peek += 1;
    if (source[peek] === '=') {
      peek += 1;
      while (peek < source.length && /\s/.test(source[peek])) peek += 1;
      const quote = source[peek];
      if (quote === '"' || quote === "'") {
        const end = source.indexOf(quote, peek + 1);
        if (end === -1) { value = source.slice(peek + 1); cursor = source.length; }
        else { value = source.slice(peek + 1, end); cursor = end + 1; }
      } else {
        UNQUOTED_VALUE.lastIndex = peek;
        const unquoted = UNQUOTED_VALUE.exec(source);
        value = unquoted ? unquoted[0] : '';
        cursor = UNQUOTED_VALUE.lastIndex;
      }
    } else {
      cursor = peek;
    }
    attributes.push({ name: attr_name, value });
  }
  return { closing, name, attributes, self_closing, end: cursor };
}

function read_raw_text(source, index, name, lower_source) {
  const target = `</${name}`;
  let cursor = index;
  while (cursor < source.length) {
    const found = lower_source.indexOf(target, cursor);
    if (found === -1) return { text: source.slice(index), end: source.length };
    const after = source[found + target.length];
    if (after === undefined || after === '>' || after === '/' || /\s/.test(after)) {
      const close = source.indexOf('>', found);
      return { text: source.slice(index, found), end: close === -1 ? source.length : close + 1 };
    }
    cursor = found + target.length;
  }
  return { text: source.slice(index), end: source.length };
}

export function complete_html(source) {
  if (typeof source !== 'string' || !source.trim().endsWith('>')) return false;
  const stack = [];
  let found = false;
  let cursor = 0;
  while (cursor < source.length) {
    const start = source.indexOf('<', cursor);
    if (start < 0) break;
    const special = skip_special(source, start);
    if (special !== -1) {
      if (source.startsWith('<!--', start) && !source.slice(start, special).endsWith('-->')) return false;
      cursor = special;
      continue;
    }
    const tag = read_tag(source, start);
    if (!tag) {
      cursor = start + 1;
      continue;
    }
    cursor = tag.end;
    if (source[cursor - 1] !== '>') return false;
    const name = tag.name.toLowerCase();
    if (tag.closing) {
      if (stack.pop() !== name) return false;
      continue;
    }
    found = true;
    if (VOID_TAGS.has(name)) continue;
    if (tag.self_closing) {
      if (!SVG_CANON.has(name) && !name.includes('-')) return false;
      continue;
    }
    if (RAW_TEXT_TAGS.has(name)) {
      const closing = new RegExp(`</${name}\\s*>`, 'ig');
      closing.lastIndex = cursor;
      if (!closing.exec(source)) return false;
      cursor = closing.lastIndex;
    } else stack.push(name);
  }
  return found && stack.length === 0 && (!/^\s*<!doctype\s+html\b/i.test(source) || /<\/html\s*>\s*$/i.test(source));
}

function skip_element(source, index, name, lower_source) {
  let depth = 1;
  let cursor = index;
  while (cursor < source.length) {
    const next = source.indexOf('<', cursor);
    if (next === -1) return source.length;
    const special_end = skip_special(source, next);
    if (special_end !== -1) { cursor = special_end; continue; }
    const tag = read_tag(source, next);
    if (!tag || tag.end <= next) { cursor = next + 1; continue; }
    cursor = tag.end;
    const lower = tag.name.toLowerCase();
    if (tag.closing) {
      if (lower === name) {
        depth -= 1;
        if (depth === 0) return cursor;
      }
      continue;
    }
    if (RAW_TEXT_TAGS.has(lower)) { cursor = read_raw_text(source, cursor, lower, lower_source).end; continue; }
    if (lower === name && !tag.self_closing && !VOID_TAGS.has(lower)) depth += 1;
  }
  return source.length;
}

function safe_attribute_value(name, raw) {
  const value = raw.trim();
  if (name === 'attributename' && EVENT_ATTR_PREFIX.test(value)) return null;
  if (FRAGMENT_ATTRS.has(name)) return FRAGMENT_REF.test(value) ? value : null;
  if (NAMESPACE_ATTRS.has(name)) return value;
  if (ATTR_SCHEME.test(value)) return null;
  return value;
}

function build_attributes(attributes) {
  let result = '';
  const seen = new Set();
  for (const attribute of attributes) {
    const lower_name = attribute.name.toLowerCase();
    if (seen.has(lower_name)) continue;
    seen.add(lower_name);
    if (lower_name === 'style') {
      const css = safe_declarations(decode_entities(attribute.value));
      if (css) result += ` style="${escape_text(css)}"`;
      continue;
    }
    const canonical = ATTR_CANON.get(lower_name);
    if (!canonical) continue;
    const raw = decode_entities(attribute.value);
    const value = safe_css(raw);
    if (!value && raw) continue;
    const safe_value = safe_attribute_value(lower_name, value);
    if (safe_value === null) continue;
    result += ` ${canonical}="${escape_text(safe_value)}"`;
  }
  return result;
}

export function sanitize_html(html) {
  const source = String(html ?? '');
  const stack = [];
  const open_tags = new Map();
  let lower_source = null;
  let svg_depth = 0;
  let in_head = false;
  let head_flow = false;
  let output = '';
  let index = 0;

  function lower_copy() {
    if (lower_source === null) lower_source = source.toLowerCase();
    return lower_source;
  }

  function has_head_end(from) {
    const lower = lower_copy();
    let cursor = from;
    while (cursor < lower.length) {
      const next = lower.indexOf('<', cursor);
      if (next === -1) return false;
      const special_end = skip_special(source, next);
      if (special_end !== -1) { cursor = special_end; continue; }
      const name_end = lower.startsWith('<body', next) ? next + 5 : lower.startsWith('</head', next) ? next + 6 : -1;
      if (name_end !== -1) {
        const after = lower[name_end];
        if (after === undefined || after === '>' || after === '/' || /\s/.test(after)) return true;
      }
      cursor = next + 1;
    }
    return false;
  }

  function push_entry(entry) {
    stack.push(entry);
    let positions = open_tags.get(entry.tag);
    if (!positions) { positions = []; open_tags.set(entry.tag, positions); }
    positions.push(stack.length - 1);
  }

  function close_top() {
    const entry = stack.pop();
    const positions = open_tags.get(entry.tag);
    if (positions) {
      positions.pop();
      if (!positions.length) open_tags.delete(entry.tag);
    }
    if (entry.svg) svg_depth -= 1;
    if (entry.tag === 'head') in_head = false;
    if (entry.name) output += `</${entry.name}>`;
  }

  function close_head() {
    while (stack.length && stack[stack.length - 1].tag === 'head') close_top();
    in_head = false;
    head_flow = false;
  }

  while (index < source.length) {
    const next = source.indexOf('<', index);
    if (next === -1) {
      if (!in_head) output += escape_text(decode_entities(source.slice(index)));
      break;
    }
    if (next > index && !in_head) output += escape_text(decode_entities(source.slice(index, next)));
    const special_end = skip_special(source, next);
    if (special_end !== -1) {
      index = special_end;
      continue;
    }
    const tag = read_tag(source, next);
    if (!tag || tag.end <= next) {
      if (!in_head) output += '&lt;';
      index = next + 1;
      continue;
    }
    index = tag.end;
    const lower = tag.name.toLowerCase();
    if (tag.closing) {
      if (in_head && HEAD_EXIT_TAGS.has(lower)) close_head();
      const positions = open_tags.get(lower);
      if (!positions || !positions.length) continue;
      const position = positions[positions.length - 1];
      while (stack.length > position) close_top();
      continue;
    }
    const in_svg = svg_depth > 0;
    const raw_text = RAW_TEXT_TAGS.has(lower) && !(in_svg && lower === 'title');
    if (lower === 'style') {
      if (tag.self_closing && in_svg) continue;
      const raw = read_raw_text(source, index, lower, lower_copy());
      index = raw.end;
      const css = safe_style_sheet(decode_entities(raw.text));
      if (css && !css.includes('<')) output += `<style>${css}</style>`;
      continue;
    }
    if (in_head && !in_svg && (HEAD_EXIT_TAGS.has(lower) || (head_flow && FLOW_TAGS.has(lower)))) close_head();
    if (in_head && !in_svg) {
      if (raw_text) { index = read_raw_text(source, index, lower, lower_copy()).end; continue; }
      if (tag.self_closing || VOID_TAGS.has(lower)) continue;
      index = skip_element(source, index, lower, lower_copy());
      continue;
    }
    let name = null;
    let context_svg = in_svg;
    if (in_svg) {
      if (SVG_CANON.has(lower)) {
        name = SVG_CANON.get(lower);
      } else if (BREAKOUT_TAGS.has(lower) && HTML_TAGS.has(lower)) {
        while (stack.length && stack[stack.length - 1].svg) close_top();
        context_svg = false;
        name = lower;
      }
    } else if (lower === 'svg') {
      name = 'svg';
      context_svg = true;
    } else if (HTML_TAGS.has(lower)) {
      name = lower;
    }
    if (!name) {
      if (!in_svg && !in_head && lower === 'head') {
        if (!tag.self_closing) {
          push_entry({ tag: 'head', name: '', svg: false });
          in_head = true;
          head_flow = !has_head_end(index);
        }
        continue;
      }
      if (!in_svg && !in_head && TRANSPARENT_TAGS.has(lower)) {
        if (!tag.self_closing && !VOID_TAGS.has(lower)) push_entry({ tag: lower, name: '', svg: false });
        continue;
      }
      if (!in_svg && !in_head && !DANGEROUS_TAGS.has(lower) && UNWRAP_TAGS.has(lower)) {
        if (!tag.self_closing && !VOID_TAGS.has(lower)) push_entry({ tag: lower, name: '', svg: false });
        continue;
      }
      if (raw_text) { index = read_raw_text(source, index, lower, lower_copy()).end; continue; }
      if (tag.self_closing || VOID_TAGS.has(lower)) continue;
      index = skip_element(source, index, lower, lower_copy());
      continue;
    }
    const self_closed = tag.self_closing && context_svg;
    output += `<${name}${build_attributes(tag.attributes)}${self_closed ? ' />' : '>'}`;
    if ((!context_svg && VOID_TAGS.has(lower)) || self_closed) continue;
    push_entry({ tag: lower, name, svg: context_svg });
    if (context_svg) svg_depth += 1;
  }
  while (stack.length) close_top();
  return output;
}

export function has_script(html) {
  return SCRIPT_TAG.test(String(html ?? ''));
}

function animated_document(html) {
  const source = String(html ?? '').replace(META_REFRESH, '').replace(BASE_TAG, '');
  const meta = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_ANIMATED_CSP}">${STORAGE_SHIM}`;
  const head = HEAD_OPEN.exec(source);
  if (head) {
    const at = head.index + head[0].length;
    return `${source.slice(0, at)}${meta}${source.slice(at)}`;
  }
  const doctype = DOCTYPE.exec(source);
  if (doctype) {
    const at = doctype.index + doctype[0].length;
    return `${source.slice(0, at)}<head>${meta}</head>${source.slice(at)}`;
  }
  return `<!doctype html><head>${meta}</head>${source}`;
}

export function preview_document(html, title, mode) {
  if (mode === 'animated') return animated_document(html);
  return `<!doctype html><meta charset="utf-8"><title>${escape_text(title)}</title><meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">${sanitize_html(html)}`;
}
