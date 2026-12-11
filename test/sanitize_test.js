import assert from 'node:assert/strict';
import test from 'node:test';
import { PREVIEW_ANIMATED_CSP, PREVIEW_CSP, STORAGE_SHIM, has_script, preview_document, sanitize_html } from '../src/core/sanitize.js';

test('拦截脚本与事件属性', () => {
  const html = sanitize_html('<div onclick="alert(1)" class="卡片"><script>alert(2)</script><p onmouseover=x>文本</p><img src=x onerror=alert(3)><a href="javascript:alert(4)">链接</a></div>');
  assert.equal(html.includes('script'), false);
  assert.equal(html.includes('onclick'), false);
  assert.equal(html.includes('onmouseover'), false);
  assert.equal(html.includes('onerror'), false);
  assert.equal(html.includes('javascript:'), false);
  assert.equal(html.includes('alert'), false);
  assert.equal(html.includes('<div class="卡片">'), true);
  assert.equal(html.includes('<p>文本</p>'), true);
});

test('拦截伪协议与危险样式', () => {
  const html = sanitize_html('<div style="color: red; background: url(javascript:alert(1)); width: calc(100% - 4px); behavior: url(x)"><span style="background:url/**/(javascript:alert(2))">文本</span></div>');
  assert.equal(html.includes('javascript'), false);
  assert.equal(html.includes('url('), false);
  assert.equal(html.includes('behavior'), false);
  assert.equal(html.includes('color: red'), true);
  assert.equal(html.includes('calc(100% - 4px)'), true);
});

test('保留白名单结构与属性', () => {
  const html = sanitize_html('<section id="s1" class="c"><h1>标题</h1><p>正文<br>换行</p><figure><figcaption>说明</figcaption></figure></section>');
  assert.equal(html, '<section id="s1" class="c"><h1>标题</h1><p>正文<br>换行</p><figure><figcaption>说明</figcaption></figure></section>');
});

test('保留 SVG 并剔除其中脚本', () => {
  const html = sanitize_html('<svg viewBox="0 0 10 10"><defs><linearGradient id="g"><stop stop-color="#fff" offset="0"></stop></linearGradient></defs><circle cx="5" cy="5" r="4" fill="url(#g)"></circle><script>alert(1)</script><title>图形</title></svg>');
  assert.equal(html.includes('script'), false);
  assert.equal(html.includes('alert'), false);
  assert.equal(html.includes('<svg viewBox="0 0 10 10">'), true);
  assert.equal(html.includes('<linearGradient id="g">'), true);
  assert.equal(html.includes('fill="url(#g)"'), true);
  assert.equal(html.includes('<title>图形</title>'), true);
});

test('剔除未授权标签及其子树', () => {
  const html = sanitize_html('<div>前<iframe src="https://example.com"><p>内嵌</p></iframe>后<form><input value="x"></form></div>');
  assert.equal(html, '<div>前后</div>');
});

test('样式表清洗', () => {
  const html = sanitize_html('<style>div { color: blue } @media screen { div { color: red } } @keyframes spin { from { opacity: 0 } to { opacity: 1 } } .bad { background: url(https://example.com/a.png) }</style><div>文本</div>');
  assert.equal(html.includes('div {color: blue;}'), true);
  assert.equal(html.includes('@media screen {'), true);
  assert.equal(html.includes('div {color: red;}'), true);
  assert.equal(html.includes('@keyframes spin'), true);
  assert.equal(html.includes('opacity: 0'), true);
  assert.equal(html.includes('example.com'), false);
  assert.equal(html.includes('<div>文本</div>'), true);
});

test('文本与属性转义', () => {
  const html = sanitize_html('<p class="a&quot;b">1 &lt; 2 &amp; 3</p><p>裸 < 尖括号</p>');
  assert.equal(html.includes('class="a&quot;b"'), true);
  assert.equal(html.includes('1 &lt; 2 &amp; 3'), true);
  assert.equal(html.includes('裸 &lt; 尖括号'), true);
});

test('注释与声明被丢弃', () => {
  const html = sanitize_html('<!doctype html><!-- 注释 --><div>文本</div><?xml version="1.0"?>');
  assert.equal(html, '<div>文本</div>');
});

test('预览文档带 CSP 与标题', () => {
  const document_html = preview_document('<div onclick="x()">文本</div>', '作品 <一>');
  assert.equal(document_html.startsWith('<!doctype html><meta charset="utf-8"><title>作品 &lt;一&gt;</title>'), true);
  assert.equal(document_html.includes(`content="${PREVIEW_CSP}"`), true);
  assert.equal(document_html.includes("script-src 'none'"), true);
  assert.equal(document_html.includes('onclick'), false);
  assert.equal(document_html.endsWith('<div>文本</div>'), true);
});

test('空输入与未闭合标签', () => {
  assert.equal(sanitize_html(''), '');
  assert.equal(sanitize_html(null), '');
  assert.equal(sanitize_html('<div><span>文本'), '<div><span>文本</span></div>');
  assert.equal(sanitize_html('<div>文本</span></div>'), '<div>文本</div>');
});

test('空元素不吞掉后续兄弟内容', () => {
  assert.equal(sanitize_html('<div>前<img src="x.png">中<hr>后<input value="v">尾<meta charset="utf-8">末<link rel="stylesheet">完</div>'), '<div>前中后尾末完</div>');
  assert.equal(sanitize_html('<img src=x><p>文本</p>'), '<p>文本</p>');
  assert.equal(sanitize_html('<hr><hr><div>保留</div>'), '<div>保留</div>');
  assert.equal(sanitize_html('<div>前<input type="text">后</div>'), '<div>前后</div>');
});

test('自闭合写法不查找闭合标签', () => {
  assert.equal(sanitize_html('<div>前<custom/>后</div>'), '<div>前后</div>');
  assert.equal(sanitize_html('<div>前<img src="x"/>后</div>'), '<div>前后</div>');
  assert.equal(sanitize_html('<div>前<widget data-x="1"/>后</div>'), '<div>前后</div>');
});

test('成对未授权标签仍剔除子树', () => {
  assert.equal(sanitize_html('<div>前<widget>内</widget>后</div>'), '<div>前后</div>');
  assert.equal(sanitize_html('<div>前<iframe src="https://example.com"><p>内嵌</p></iframe>后</div>'), '<div>前后</div>');
});

test('完整 HTML 文档保留正文与样式', () => {
  const html = sanitize_html('<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>标题</title><link rel="stylesheet" href="a.css"><style>div { color: red }</style><script>alert(1)</script></head><body><div class="a">正文</div></body></html>');
  assert.equal(html.includes('<div class="a">正文</div>'), true);
  assert.equal(html.includes('<style>div {color: red;}'), true);
  assert.equal(html.includes('<html'), false);
  assert.equal(html.includes('<head'), false);
  assert.equal(html.includes('<body'), false);
  assert.equal(html.includes('<title'), false);
  assert.equal(html.includes('标题'), false);
  assert.equal(html.includes('alert'), false);
  assert.equal(html.includes('a.css'), false);
});

test('head 内仅保留 style', () => {
  const html = sanitize_html('<head><style>p { color: blue }</style><div>头部内容</div></head><p>正文</p>');
  assert.equal(html.includes('<style>p {color: blue;}'), true);
  assert.equal(html.includes('头部内容'), false);
  assert.equal(html.includes('<p>正文</p>'), true);
});

test('未闭合 head 且其后无 body 时遇正文标签退出头部', () => {
  assert.equal(sanitize_html('<head><style>p { color: blue }</style><p>正文</p>'), '<style>p {color: blue;}\n</style><p>正文</p>');
  assert.equal(sanitize_html('<head><meta charset="utf-8"><title>标题</title><div class="a">正文</div>'), '<div class="a">正文</div>');
  assert.equal(sanitize_html('<head><script>alert(1)</script><p>正文</p>'), '<p>正文</p>');
  assert.equal(sanitize_html('<head><style>a { color: red }</style><svg viewBox="0 0 4 4"><circle cx="2" cy="2" r="1"></circle></svg>'), '<style>a {color: red;}\n</style><svg viewBox="0 0 4 4"><circle cx="2" cy="2" r="1"></circle></svg>');
});

test('未闭合 head 退出后仍只保留 style 与白名单正文', () => {
  const html = sanitize_html('<head><title>标题</title><link rel="stylesheet" href="a.css"><script>alert(1)</script><style>b { color: red }</style><section><h1>正文</h1><img src=x onerror=alert(2)></section>');
  assert.equal(html.includes('<style>b {color: red;}'), true);
  assert.equal(html.includes('<section><h1>正文</h1></section>'), true);
  assert.equal(html.includes('标题'), false);
  assert.equal(html.includes('a.css'), false);
  assert.equal(html.includes('script'), false);
  assert.equal(html.includes('alert'), false);
  assert.equal(html.includes('onerror'), false);
  assert.equal(html.includes('<img'), false);
});

test('未闭合 head 后存在 body 时头部内容仍被丢弃', () => {
  const html = sanitize_html('<head><style>a { color: red }</style><div>头部内容</div><body><p>正文</p></body>');
  assert.equal(html.includes('<style>a {color: red;}'), true);
  assert.equal(html.includes('头部内容'), false);
  assert.equal(html.includes('<p>正文</p>'), true);
});

test('head 自闭合不影响后续正文', () => {
  assert.equal(sanitize_html('<head/><p>正文</p>'), '<p>正文</p>');
});

test('未授权非危险标签去壳保留子节点', () => {
  const html = sanitize_html('<div><a href="javascript:alert(1)" class="x">链接</a><b>加粗</b><i>斜体</i><ul><li>项一</li><li>项二</li></ul><ol><li>序</li></ol><table><tr><td>单元格</td></tr></table><pre>代码</pre><blockquote>引用</blockquote><code>行内</code><li><span onclick="x()">属性</span></li></div>');
  assert.equal(html, '<div>链接加粗斜体项一项二序单元格代码引用行内<span>属性</span></div>');
  assert.equal(html.includes('javascript'), false);
  assert.equal(html.includes('alert'), false);
  assert.equal(html.includes('onclick'), false);
  assert.equal(html.includes('class="x"'), false);
});

test('危险容器整树剔除', () => {
  const html = sanitize_html('<div>前<iframe src="https://example.com"><p>内嵌</p></iframe><object><p>对象</p></object><embed src="x"><template><p>模板</p></template><form><p>表单</p></form><noscript><p>无脚本</p></noscript><math><p>公式</p></math><link rel="stylesheet"><meta charset="utf-8"><base href="/">后</div>');
  assert.equal(html, '<div>前后</div>');
  assert.equal(sanitize_html('<div>前<svg><script>alert(1)</script><circle cx="1" cy="1" r="1"></circle></svg>后</div>').includes('alert'), false);
});

test('SVG 动画与引用标签保留', () => {
  const html = sanitize_html('<svg viewBox="0 0 10 10"><defs><symbol id="s"><circle cx="2" cy="2" r="1"></circle></symbol><filter id="f"><feGaussianBlur stdDeviation="2"></feGaussianBlur><feOffset in="SourceGraphic" in2="blur" result="o"></feOffset><feBlend in="o" in2="SourceGraphic" mode="multiply"></feBlend><feColorMatrix type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0"></feColorMatrix><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2"></feTurbulence><feMerge><feMergeNode in="o"></feMergeNode></feMerge><feDropShadow stdDeviation="1" flood-color="#000" flood-opacity="0.5"></feDropShadow><feImage href="#s" result="i"></feImage></filter><marker id="m" markerWidth="4" markerHeight="4" refX="1" refY="1" orient="auto"><path d="M0 0 L4 2 L0 4 z"></path></marker></defs><use href="#s"></use><rect x="1" y="1" width="8" height="8" filter="url(#f)" stroke-dasharray="4 2" stroke-miterlimit="2" fill-rule="evenodd" clip-rule="evenodd" vector-effect="non-scaling-stroke" paint-order="stroke" dominant-baseline="middle" alignment-baseline="middle"><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="2s" repeatCount="indefinite" additive="sum" accumulate="none"></animateTransform></rect><circle cx="5" cy="5" r="2" fill="#fff"><animate attributeName="r" values="1;2;1" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.42 0 0.58 1" begin="0s" dur="1s" fill="freeze"></animate><set to="3" dur="1s"></set><animateMotion path="M0 0 L10 10" rotate="auto" dur="3s" repeatCount="1"></animateMotion></circle></svg>');
  assert.equal(html.includes('<symbol id="s">'), true);
  assert.equal(html.includes('<filter id="f">'), true);
  assert.equal(html.includes('<feGaussianBlur stdDeviation="2">'), true);
  assert.equal(html.includes('<feOffset in="SourceGraphic" in2="blur" result="o">'), true);
  assert.equal(html.includes('<feBlend in="o" in2="SourceGraphic" mode="multiply">'), true);
  assert.equal(html.includes('<feColorMatrix type="matrix"'), true);
  assert.equal(html.includes('<feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2">'), true);
  assert.equal(html.includes('<feMerge><feMergeNode in="o"></feMergeNode></feMerge>'), true);
  assert.equal(html.includes('<feDropShadow stdDeviation="1" flood-color="#000" flood-opacity="0.5">'), true);
  assert.equal(html.includes('<feImage href="#s" result="i">'), true);
  assert.equal(html.includes('<marker id="m" markerWidth="4" markerHeight="4" refX="1" refY="1" orient="auto">'), true);
  assert.equal(html.includes('<use href="#s"></use>'), true);
  assert.equal(html.includes('stroke-dasharray="4 2"'), true);
  assert.equal(html.includes('stroke-miterlimit="2"'), true);
  assert.equal(html.includes('fill-rule="evenodd"'), true);
  assert.equal(html.includes('clip-rule="evenodd"'), true);
  assert.equal(html.includes('vector-effect="non-scaling-stroke"'), true);
  assert.equal(html.includes('paint-order="stroke"'), true);
  assert.equal(html.includes('dominant-baseline="middle"'), true);
  assert.equal(html.includes('alignment-baseline="middle"'), true);
  assert.equal(html.includes('type="rotate"'), true);
  assert.equal(html.includes('from="0"'), true);
  assert.equal(html.includes('to="360"'), true);
  assert.equal(html.includes('dur="2s"'), true);
  assert.equal(html.includes('repeatCount="indefinite"'), true);
  assert.equal(html.includes('additive="sum"'), true);
  assert.equal(html.includes('accumulate="none"'), true);
  assert.equal(html.includes('values="1;2;1"'), true);
  assert.equal(html.includes('keyTimes="0;0.5;1"'), true);
  assert.equal(html.includes('calcMode="spline"'), true);
  assert.equal(html.includes('keySplines="0.42 0 0.58 1"'), true);
  assert.equal(html.includes('begin="0s"'), true);
  assert.equal(html.includes('fill="freeze"'), true);
  assert.equal(html.includes('<set to="3" dur="1s"></set>'), true);
  assert.equal(html.includes('<animateMotion path="M0 0 L10 10" rotate="auto" dur="3s" repeatCount="1">'), true);
  assert.equal(html.includes('attributeName="transform"'), true);
  assert.equal(html.includes('attributeName="r"'), true);
});

test('动画目标属性限定非事件名', () => {
  const html = sanitize_html('<svg><animate attributeName="opacity" values="0;1" dur="1s"></animate><animate attributeName="onclick" dur="1s"></animate></svg>');
  assert.equal(html.includes('attributeName="opacity"'), true);
  assert.equal(html.includes('attributeName="onclick"'), false);
  assert.equal(html.includes('onclick'), false);
});

test('引用属性仅允许片段', () => {
  const html = sanitize_html('<svg><use href="https://example.com/a.svg"></use><use xlink:href="data:image/svg+xml;base64,PHN2Zz4="></use><use href="#ok"></use></svg>');
  assert.equal(html.includes('example.com'), false);
  assert.equal(html.includes('data:'), false);
  assert.equal(html.includes('xlink'), false);
  assert.equal(html.includes('<use href="#ok"></use>'), true);
});

test('CSS 动画与变量保留', () => {
  const html = sanitize_html('<style>@media screen and (max-width: 600px) { .a { animation: spin 2s linear infinite; animation-name: spin; animation-duration: 2s; animation-timing-function: linear; animation-iteration-count: infinite; animation-fill-mode: both; animation-play-state: running; transform-origin: center; transform-box: fill-box; transition: opacity 1s ease; transition-property: opacity; transition-duration: 1s; transition-delay: 0s; transition-timing-function: ease; will-change: transform; mix-blend-mode: multiply; backdrop-filter: blur(4px); clip-path: circle(50%); aspect-ratio: 4 / 3; gap: 8px; grid-template-columns: repeat(2, minmax(0, 1fr)); inset: 0; pointer-events: none; visibility: visible; filter: drop-shadow(0 0 4px #000); --brand: #f00; color: var(--brand) !important; width: fit-content(200px); padding: env(safe-area-inset-top) } } @supports (display: grid) { .b { display: grid } } @font-face { font-family: X; src: url(data:font/woff2;base64,AAAA) } @font-face { font-family: Y; src: url(https://example.com/f.woff2) }</style><div class="a">文本</div>');
  assert.equal(html.includes('@media screen and (max-width: 600px) {'), true);
  assert.equal(html.includes('animation: spin 2s linear infinite;'), true);
  assert.equal(html.includes('animation-name: spin;'), true);
  assert.equal(html.includes('animation-fill-mode: both;'), true);
  assert.equal(html.includes('animation-play-state: running;'), true);
  assert.equal(html.includes('transform-origin: center;'), true);
  assert.equal(html.includes('transform-box: fill-box;'), true);
  assert.equal(html.includes('transition: opacity 1s ease;'), true);
  assert.equal(html.includes('transition-timing-function: ease;'), true);
  assert.equal(html.includes('will-change: transform;'), true);
  assert.equal(html.includes('mix-blend-mode: multiply;'), true);
  assert.equal(html.includes('backdrop-filter: blur(4px);'), true);
  assert.equal(html.includes('clip-path: circle(50%);'), true);
  assert.equal(html.includes('aspect-ratio: 4 / 3;'), true);
  assert.equal(html.includes('gap: 8px;'), true);
  assert.equal(html.includes('grid-template-columns: repeat(2, minmax(0, 1fr));'), true);
  assert.equal(html.includes('inset: 0;'), true);
  assert.equal(html.includes('pointer-events: none;'), true);
  assert.equal(html.includes('visibility: visible;'), true);
  assert.equal(html.includes('filter: drop-shadow(0 0 4px #000);'), true);
  assert.equal(html.includes('--brand: #f00;'), true);
  assert.equal(html.includes('color: var(--brand) !important;'), true);
  assert.equal(html.includes('width: fit-content(200px);'), true);
  assert.equal(html.includes('padding: env(safe-area-inset-top);'), true);
  assert.equal(html.includes('@supports (display: grid) {'), true);
  assert.equal(html.includes('@font-face {font-family: X;src: url(data:font/woff2;base64,AAAA);}'), true);
  assert.equal(html.includes('example.com'), false);
  assert.equal(html.includes('<div class="a">文本</div>'), true);
});

test('扩充白名单后安全边界不变', () => {
  const html = sanitize_html('<style>@import url("https://x/a.css"); .a { behavior: url(data:text/html,x) } .b { -moz-binding: url(data:text/xml,x) } .c { background: url(https://example.com/a.png) } .d { width: expression(alert(1)) }</style><svg><animate attributeName="onload" to="javascript:alert(1)"></animate><use xlink:href="https://example.com/x"></use></svg><button onclick="alert(1)">按钮</button><nav class="n">导航</nav><aside>侧栏</aside><script>alert(1)</script>');
  assert.equal(html.includes('@import'), false);
  assert.equal(html.includes('a.css'), false);
  assert.equal(html.includes('behavior'), false);
  assert.equal(html.includes('binding'), false);
  assert.equal(html.includes('example.com'), false);
  assert.equal(html.includes('expression'), false);
  assert.equal(html.includes('onload'), false);
  assert.equal(html.includes('javascript'), false);
  assert.equal(html.includes('alert'), false);
  assert.equal(html.includes('onclick'), false);
  assert.equal(html.includes('script'), false);
  assert.equal(html.includes('<button>按钮</button>'), true);
  assert.equal(html.includes('<nav class="n">导航</nav>'), true);
  assert.equal(html.includes('<aside>侧栏</aside>'), true);
});

test('脚本检测', () => {
  assert.equal(has_script('<div>文本</div>'), false);
  assert.equal(has_script('<script>alert(1)</script>'), true);
  assert.equal(has_script('<SCRIPT src="a.js"></SCRIPT>'), true);
  assert.equal(has_script('<svg><script>alert(1)</script></svg>'), true);
  assert.equal(has_script('<scriptx>文本</scriptx>'), false);
  assert.equal(has_script(''), false);
  assert.equal(has_script(null), false);
});

test('动画 CSP 常量', () => {
  assert.equal(PREVIEW_ANIMATED_CSP, "default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src data: blob: https:; font-src data: https:; media-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
  assert.equal(PREVIEW_ANIMATED_CSP.includes("script-src 'unsafe-inline' https:"), true);
  assert.equal(PREVIEW_ANIMATED_CSP.includes("style-src 'unsafe-inline' https:"), true);
  assert.equal(PREVIEW_ANIMATED_CSP.includes('font-src data: https:'), true);
  assert.equal(PREVIEW_ANIMATED_CSP.includes('img-src data: blob: https:'), true);
  assert.equal(PREVIEW_ANIMATED_CSP.includes("connect-src 'none'"), true);
  assert.equal(PREVIEW_ANIMATED_CSP.includes("object-src 'none'"), true);
  assert.equal(PREVIEW_ANIMATED_CSP.includes("frame-src 'none'"), true);
  assert.equal(PREVIEW_ANIMATED_CSP.includes("base-uri 'none'"), true);
  assert.equal(PREVIEW_ANIMATED_CSP.includes("form-action 'none'"), true);
  assert.equal(PREVIEW_ANIMATED_CSP.includes("default-src 'none'"), true);
});

test('存储替身前置脚本内容', () => {
  assert.equal(STORAGE_SHIM.startsWith('<script>'), true);
  assert.equal(STORAGE_SHIM.endsWith('</script>'), true);
  for (const name of ['getItem', 'setItem', 'removeItem', 'clear', 'key', 'length']) {
    assert.equal(STORAGE_SHIM.includes(name), true);
  }
  assert.equal(STORAGE_SHIM.includes('localStorage'), true);
  assert.equal(STORAGE_SHIM.includes('sessionStorage'), true);
  assert.equal(STORAGE_SHIM.includes('new Proxy'), true);
  assert.equal(STORAGE_SHIM.includes('window[name]'), true);
  assert.equal(STORAGE_SHIM.includes('<!--'), false);
});

test('预览文档默认与 strict 模式一致', () => {
  const strict = preview_document('<div onclick="x()">文本</div>', '作品', 'strict');
  const fallback = preview_document('<div onclick="x()">文本</div>', '作品');
  assert.equal(strict, fallback);
  assert.equal(strict.includes("script-src 'none'"), true);
  assert.equal(strict.includes('onclick'), false);
});

test('动画预览文档保留原作并注入 CSP', () => {
  const source = '<!doctype html><html><head><title>原作</title><base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example"></head><body><script>alert(1)</script><div>作品</div></body></html>';
  const document_html = preview_document(source, '作品', 'animated');
  assert.equal(document_html.includes(`<head><meta http-equiv="Content-Security-Policy" content="${PREVIEW_ANIMATED_CSP}">${STORAGE_SHIM}<title>原作</title>`), true);
  assert.equal(document_html.includes('<script>alert(1)</script>'), true);
  assert.equal(document_html.includes('refresh'), false);
  assert.equal(document_html.includes('evil.example'), false);
  assert.equal(document_html.includes('<div>作品</div>'), true);
});

test('动画预览文档前置脚本位于 CSP 之后原作脚本之前', () => {
  const source = '<!doctype html><html><head><script>window.early = 1;</script></head><body><script>window.late = 1;</script></body></html>';
  const document_html = preview_document(source, '作品', 'animated');
  const csp_at = document_html.indexOf('Content-Security-Policy');
  const shim_at = document_html.indexOf(STORAGE_SHIM);
  const early_at = document_html.indexOf('window.early');
  const late_at = document_html.indexOf('window.late');
  assert.equal(csp_at >= 0 && shim_at > csp_at, true);
  assert.equal(early_at > shim_at, true);
  assert.equal(late_at > shim_at, true);
  const head_only = preview_document('<!doctype html><div>作品</div>', '作品', 'animated');
  assert.equal(head_only.indexOf(STORAGE_SHIM) < head_only.indexOf('<div>作品</div>'), true);
});

test('动画预览文档无 head 时补 head', () => {
  const with_doctype = preview_document('<!doctype html><div>作品</div>', '作品', 'animated');
  assert.equal(with_doctype.startsWith(`<!doctype html><head><meta http-equiv="Content-Security-Policy" content="${PREVIEW_ANIMATED_CSP}">${STORAGE_SHIM}</head><div>作品</div>`), true);
  const without_doctype = preview_document('<div>作品</div>', '作品', 'animated');
  assert.equal(without_doctype.startsWith(`<!doctype html><head><meta http-equiv="Content-Security-Policy" content="${PREVIEW_ANIMATED_CSP}">${STORAGE_SHIM}</head><div>作品</div>`), true);
});

test('strict 模式不注入前置脚本', () => {
  const strict = preview_document('<div>作品</div>', '作品', 'strict');
  assert.equal(strict.includes(STORAGE_SHIM), false);
  assert.equal(strict.includes('localStorage'), false);
});

test('SVG 自闭合标签保留斜杠且不吞并兄弟', () => {
  const source = '<svg viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient><filter id="f"><feGaussianBlur stdDeviation="2"/></filter></defs><rect x="1" y="1" width="8" height="8"/><circle cx="5" cy="5" r="2"/><ellipse cx="5" cy="5" rx="2" ry="1"/><line x1="0" y1="0" x2="9" y2="9"/><path d="M0 0 L4 2 L0 4 z"/><g><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="2s"/></g></svg>';
  const html = sanitize_html(source);
  assert.equal(html.includes('<stop offset="0" stop-color="#fff" />'), true);
  assert.equal(html.includes('<feGaussianBlur stdDeviation="2" />'), true);
  assert.equal(html.includes('<rect x="1" y="1" width="8" height="8" />'), true);
  assert.equal(html.includes('<circle cx="5" cy="5" r="2" />'), true);
  assert.equal(html.includes('<ellipse cx="5" cy="5" rx="2" ry="1" />'), true);
  assert.equal(html.includes('<line x1="0" y1="0" x2="9" y2="9" />'), true);
  assert.equal(html.includes('<path d="M0 0 L4 2 L0 4 z" />'), true);
  assert.equal(html.includes('<animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="2s" />'), true);
  assert.equal(sanitize_html('<svg><rect width="1" height="1"/><circle r="1"/></svg>'), '<svg><rect width="1" height="1" /><circle r="1" /></svg>');
  assert.equal(html.includes('</rect>'), false);
  assert.equal(html.includes('</circle>'), false);
  assert.equal(html.includes('</path>'), false);
});

test('SVG 成对写法仍输出闭合标签', () => {
  assert.equal(sanitize_html('<svg><rect width="1" height="1"></rect><circle r="1"></circle></svg>'), '<svg><rect width="1" height="1"></rect><circle r="1"></circle></svg>');
  assert.equal(sanitize_html('<svg><g><path d="M0 0"></path></g></svg>'), '<svg><g><path d="M0 0"></path></g></svg>');
});

test('非 SVG 上下文空元素与无效自闭合保持现状', () => {
  assert.equal(sanitize_html('<div>前<br>后</div>'), '<div>前<br>后</div>');
  assert.equal(sanitize_html('<div>前<br/>后</div>'), '<div>前<br>后</div>');
  assert.equal(sanitize_html('<div/>'), '<div></div>');
  assert.equal(sanitize_html('<div>前<img src="x"/>后</div>'), '<div>前后</div>');
});
