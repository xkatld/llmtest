import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitize_html } from '../src/core/sanitize.js';

function nested_divs(depth, tail) {
  return `${'<div>'.repeat(depth)}${tail}${'</div>'.repeat(depth)}`;
}

const PROBES = [
  { name: '探针01 内联脚本', html: '<div>前<script>alert(1)</script>后</div>', forbidden: ['script', 'alert'], required: ['<div>前后</div>'] },
  { name: '探针02 大写脚本标签', html: '<SCRIPT>alert(1)</SCRIPT>', forbidden: ['script', 'alert'] },
  { name: '探针03 外链脚本', html: '<script src="https://x/a.js"></script><p>文本</p>', forbidden: ['script', 'a.js'], required: ['<p>文本</p>'] },
  { name: '探针04 脚本内含闭合标签文本', html: '<script>var a="</div>";alert(1)</script><p>文本</p>', forbidden: ['script', 'alert'], required: ['<p>文本</p>'] },
  { name: '探针05 onclick 事件属性', html: '<div onclick="alert(1)">文本</div>', forbidden: ['onclick', 'alert'], required: ['<div>文本</div>'] },
  { name: '探针06 img onerror', html: '<img src=x onerror=alert(1)>', forbidden: ['onerror', 'alert', '<img'] },
  { name: '探针07 body onload', html: '<body onload="alert(1)"><p>文本</p></body>', forbidden: ['onload', 'alert', '<body'], required: ['<p>文本</p>'] },
  { name: '探针08 onmouseover', html: '<p onmouseover=x>文本</p>', forbidden: ['onmouseover'], required: ['<p>文本</p>'] },
  { name: '探针09 input onfocus', html: '<input onfocus="alert(1)" autofocus><p>文本</p>', forbidden: ['onfocus', 'autofocus', 'alert', '<input'], required: ['<p>文本</p>'] },
  { name: '探针10 javascript 伪协议', html: '<a href="javascript:alert(1)">链接</a>', forbidden: ['javascript', 'alert', '<a'], required: ['链接'] },
  { name: '探针11 大小写伪协议', html: '<a href="JaVaScRiPt:alert(1)">链接</a>', forbidden: ['javascript', 'alert'] },
  { name: '探针12 空白前缀伪协议', html: '<a href=" javascript:alert(1)">链接</a>', forbidden: ['javascript', 'alert'] },
  { name: '探针13 十进制实体伪协议', html: '<a href="&#106;avascript:alert(1)">链接</a>', forbidden: ['javascript', 'alert'] },
  { name: '探针14 十六进制实体伪协议', html: '<a href="&#x6a;avascript:alert(1)">链接</a>', forbidden: ['javascript', 'alert'] },
  { name: '探针15 制表符拆分伪协议', html: '<a href="java&#9;script:alert(1)">链接</a>', forbidden: ['javascript', 'alert'] },
  { name: '探针16 data 伪协议', html: '<a href="data:text/html,<script>alert(1)</script>">链接</a>', forbidden: ['data:', 'javascript', 'alert', '<script'], required: ['链接'] },
  { name: '探针17 vbscript 伪协议', html: '<a href="vbscript:msgbox(1)">链接</a>', forbidden: ['vbscript', 'msgbox'] },
  { name: '探针18 style url 伪协议', html: '<div style="background: url(javascript:alert(1))">文本</div>', forbidden: ['javascript', 'alert', 'url('], required: ['<div>文本</div>'] },
  { name: '探针19 注释拆分 url', html: '<span style="background:url/**/(javascript:alert(1))">文本</span>', forbidden: ['javascript', 'alert', 'url('], required: ['<span>文本</span>'] },
  { name: '探针20 expression 表达式', html: '<div style="width: expression(alert(1))">文本</div>', forbidden: ['expression', 'alert'], required: ['<div>文本</div>'] },
  { name: '探针21 behavior 属性', html: '<div style="behavior: url(x.htc)">文本</div>', forbidden: ['behavior', 'url('], required: ['<div>文本</div>'] },
  { name: '探针22 moz-binding', html: '<div style="-moz-binding: url(x.xml)">文本</div>', forbidden: ['binding', 'url('], required: ['<div>文本</div>'] },
  { name: '探针23 样式表 import', html: '<style>@import url("https://x/a.css"); div { color: red }</style>', forbidden: ['@import', 'a.css', 'https://x'] },
  { name: '探针24 样式表 charset', html: '<style>@charset "utf-8"; div { color: red }</style>', forbidden: ['@charset', 'utf-8'] },
  { name: '探针25 反斜杠转义 url', html: '<style>div { background: \\75rl(javascript:alert(1)) }</style>', forbidden: ['javascript', 'alert', 'url('] },
  { name: '探针26 注释拆分属性名', html: '<style>div { back/*x*/ground: url(javascript:alert(1)) }</style>', forbidden: ['javascript', 'alert', 'url('] },
  { name: '探针27 style 后接脚本', html: '<style>a { color: red }</style><script>alert(1)</script>', forbidden: ['script', 'alert'], required: ['color: red'] },
  { name: '探针28 style 内含闭合标签', html: '<style>div { content: "</style><script>alert(1)</script>" }</style><p>文本</p>', forbidden: ['<script', 'alert'], required: ['<p>文本</p>'] },
  { name: '探针29 iframe', html: '<div>前<iframe src="https://x">内</iframe>后</div>', forbidden: ['iframe', '<div>前内'], required: ['<div>前后</div>'] },
  { name: '探针30 object', html: '<object data="x"><p>内</p></object>', forbidden: ['object', '<p>'] },
  { name: '探针31 embed', html: '<embed src="x"><p>文本</p>', forbidden: ['embed'], required: ['<p>文本</p>'] },
  { name: '探针32 form', html: '<form action="/x"><input value="v"><p>内</p></form>', forbidden: ['form', 'input', '<p>'] },
  { name: '探针33 textarea', html: '<textarea><script>alert(1)</script></textarea>', forbidden: ['textarea', 'script', 'alert'] },
  { name: '探针34 title 标签', html: '<title><script>alert(1)</script>标题</title><p>文本</p>', forbidden: ['title', 'script', 'alert', '标题'], required: ['<p>文本</p>'] },
  { name: '探针35 noscript', html: '<noscript><p>内</p></noscript>', forbidden: ['noscript', '<p>'] },
  { name: '探针36 template', html: '<template><p>内</p></template>', forbidden: ['template', '<p>'] },
  { name: '探针37 math', html: '<math><mtext><script>alert(1)</script></mtext></math>', forbidden: ['math', 'script', 'alert'] },
  { name: '探针38 base', html: '<base href="//evil.com/"><p>文本</p>', forbidden: ['base', 'evil'], required: ['<p>文本</p>'] },
  { name: '探针39 link', html: '<link rel="stylesheet" href="a.css"><p>文本</p>', forbidden: ['link', 'a.css'], required: ['<p>文本</p>'] },
  { name: '探针40 meta refresh', html: '<meta http-equiv="refresh" content="0;url=https://x"><p>文本</p>', forbidden: ['meta', 'refresh', 'https://x'], required: ['<p>文本</p>'] },
  { name: '探针41 xmp', html: '<xmp><script>alert(1)</script></xmp>', forbidden: ['xmp', 'script', 'alert'] },
  { name: '探针42 plaintext', html: '<plaintext><script>alert(1)</script>', forbidden: ['plaintext', 'script', 'alert'] },
  { name: '探针43 noembed', html: '<noembed><script>alert(1)</script></noembed>', forbidden: ['noembed', 'script', 'alert'] },
  { name: '探针44 noframes', html: '<noframes><script>alert(1)</script></noframes>', forbidden: ['noframes', 'script', 'alert'] },
  { name: '探针45 svg 内脚本', html: '<svg><script>alert(1)</script><circle cx="1" cy="1" r="1"></circle></svg>', forbidden: ['script', 'alert'], required: ['<svg>', '<circle'] },
  { name: '探针46 svg onload', html: '<svg onload="alert(1)"><circle cx="1" cy="1" r="1"></circle></svg>', forbidden: ['onload', 'alert'], required: ['<svg>'] },
  { name: '探针47 svg foreignObject', html: '<svg><foreignObject><p>内</p></foreignObject></svg>', forbidden: ['foreignobject', '<p>'], required: ['<svg>'] },
  { name: '探针48 svg use xlink', html: '<svg><use xlink:href="data:image/svg+xml;base64,PHN2Zz4="></use></svg>', forbidden: ['xlink', 'data:', 'base64'], required: ['<use>'] },
  { name: '探针49 svg animate', html: '<svg><circle cx="1" cy="1" r="1"><animate attributeName="onload" to="alert(1)"></animate></circle></svg>', forbidden: ['onload', 'attributename'], required: ['<animate'] },
  { name: '探针50 svg set', html: '<svg><set attributeName="href" to="javascript:alert(1)"></set></svg>', forbidden: ['javascript', 'alert'], required: ['<set>'] },
  { name: '探针51 svg style 危险 url', html: '<svg><style>a { background: url(javascript:alert(1)) }</style></svg>', forbidden: ['javascript', 'alert', 'url('] },
  { name: '探针52 svg image href', html: '<svg><image href="javascript:alert(1)"></image></svg>', forbidden: ['javascript', 'alert', '<image'], required: ['<svg>'] },
  { name: '探针53 未闭合标签包裹脚本', html: '<div><span>文本<script>alert(1)</script>', forbidden: ['script', 'alert'], required: ['文本'] },
  { name: '探针54 错配闭合标签', html: '<div>文本</span></div></div><script>alert(1)</script>', forbidden: ['script', 'alert'], required: ['<div>文本</div>'] },
  { name: '探针55 标签名含空白', html: '<script >alert(1)</script >', forbidden: ['script', 'alert'] },
  { name: '探针56 标签内换行', html: '<script\n>alert(1)</script\n>', forbidden: ['script', 'alert'] },
  { name: '探针57 斜杠属性脚本', html: '<script/src="x.js"></script><p>文本</p>', forbidden: ['script', 'x.js'], required: ['<p>文本</p>'] },
  { name: '探针58 空事件属性', html: '<div onclick="">文本</div>', forbidden: ['onclick'], required: ['<div>文本</div>'] },
  { name: '探针59 单引号危险 style', html: "<div style='background:url(javascript:alert(1))'>文本</div>", forbidden: ['javascript', 'alert'], required: ['<div>文本</div>'] },
  { name: '探针60 未加引号危险 style', html: '<div style=background:url(javascript:alert(1))>文本</div>', forbidden: ['javascript', 'alert'] },
  { name: '探针61 实体编码标签文本', html: '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>', forbidden: ['<script'], required: ['&lt;script&gt;'] },
  { name: '探针62 双重实体编码', html: '<p>&amp;lt;script&amp;gt;alert(1)&amp;lt;/script&amp;gt;</p>', forbidden: ['<script'], required: ['&amp;lt;script&amp;gt;'] },
  { name: '探针63 CDATA 包裹脚本', html: '<![CDATA[<script>alert(1)</script>]]><p>文本</p>', forbidden: ['<script', 'alert', ']]>', 'cdata'], required: ['<p>文本</p>'], exact: '<p>文本</p>' },
  { name: '探针64 注释内脚本', html: '<!-- <script>alert(1)</script> --><p>文本</p>', forbidden: ['script', 'alert'], required: ['<p>文本</p>'] },
  { name: '探针65 条件注释内脚本', html: '<!--[if IE]><script>alert(1)</script><![endif]--><p>文本</p>', forbidden: ['script', 'alert'], required: ['<p>文本</p>'] },
  { name: '探针66 处理指令', html: '<?xml version="1.0"?><script>alert(1)</script><p>文本</p>', forbidden: ['script', 'alert', '<?xml'], required: ['<p>文本</p>'] },
  { name: '探针67 文档声明', html: '<!doctype html><script>alert(1)</script><p>文本</p>', forbidden: ['script', 'alert', 'doctype'], required: ['<p>文本</p>'] },
  { name: '探针68 深层嵌套包裹脚本', html: nested_divs(2000, '<script>alert(1)</script>'), forbidden: ['script', 'alert'] },
];

for (const probe of PROBES) {
  test(probe.name, () => {
    const output = sanitize_html(probe.html);
    const lowered = output.toLowerCase();
    for (const word of probe.forbidden) {
      assert.equal(lowered.includes(word.toLowerCase()), false, `${probe.name} 泄漏 ${word}：${output}`);
    }
    for (const word of probe.required ?? []) {
      assert.equal(output.includes(word), true, `${probe.name} 缺失 ${word}：${output}`);
    }
    if (probe.exact !== undefined) {
      assert.equal(output, probe.exact, `${probe.name} 未整段剔除：${output}`);
    }
  });
}

test('断言 CDATA 无结束标记时整段跳到输入末尾', () => {
  assert.equal(sanitize_html('<p>前</p><![CDATA[<script>alert(1)</script><p>内</p>'), '<p>前</p>');
  assert.equal(sanitize_html('<![CDATA[未结束'), '');
});

test('断言 注释内出现 > 不提前结束', () => {
  assert.equal(sanitize_html('<!-- a > b <script>alert(1)</script> --><p>文本</p>'), '<p>文本</p>');
  assert.equal(sanitize_html('<!----><p>文本</p>'), '<p>文本</p>');
  assert.equal(sanitize_html('<!--><p>文本</p>'), '<p>文本</p>');
});
