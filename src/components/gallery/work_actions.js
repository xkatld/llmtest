import { has_script, preview_document } from '@/core/sanitize.js';
import { work_title } from '@/core/store.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

function escape_attribute(value) {
  return String(value ?? '').replace(/[&<>"]/g, char => ESCAPES[char]);
}

function wrapper_document(doc, title) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escape_attribute(title)}</title><meta name="referrer" content="no-referrer"><style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:#fff}iframe{display:block;border:0;width:100vw;height:100vh}</style></head><body><iframe sandbox="allow-scripts" scrolling="no" srcdoc="${escape_attribute(doc)}"></iframe></body></html>`;
}

export function work_file_stem(work) {
  return work_title(work).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || 'work';
}

export function format_duration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '耗时未知';
  if (ms < 1000) return `${Math.round(ms)} 毫秒`;
  return `${(ms / 1000).toFixed(1)} 秒`;
}

export function format_created_at(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = number => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function trigger_download(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stamp() {
  const date = new Date();
  const pad = number => String(number).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function download_work(work) {
  trigger_download(work.html ?? '', `${work_file_stem(work)}.html`, 'text/html;charset=utf-8');
  return true;
}

export function download_works(works) {
  const payload = JSON.stringify({ exported_at: new Date().toISOString(), works }, null, 2);
  trigger_download(payload, `llmtest_works_${stamp()}.json`, 'application/json;charset=utf-8');
  return true;
}

export async function copy_text(text) {
  try {
    await navigator.clipboard.writeText(text ?? '');
    return true;
  } catch {
    return false;
  }
}

export function open_work_window(work) {
  const opened = window.open('', '_blank');
  if (!opened) return false;
  try {
    opened.opener = null;
    const html = work.html ?? '';
    const title = work_title(work);
    const doc = preview_document(html, title, has_script(html) ? 'animated' : 'strict');
    opened.document.open();
    opened.document.write(wrapper_document(doc, title));
    opened.document.close();
  } catch {
    return false;
  }
  return true;
}
