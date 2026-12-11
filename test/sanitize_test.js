import assert from 'node:assert/strict';
import test from 'node:test';
import { PREVIEW_CSP, preview_document, sanitize_html } from '../src/core/sanitize.js';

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
  assert.equal(html.includes('@media'), false);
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
