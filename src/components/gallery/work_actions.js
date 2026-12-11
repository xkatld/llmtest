import { preview_document } from '@/core/sanitize.js';
import { work_title } from '@/core/store.js';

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

function trigger_download(content, filename, type) {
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
    opened.document.open();
    opened.document.write(preview_document(work.html, work_title(work)));
    opened.document.close();
  } catch {
    return false;
  }
  return true;
}
