const entries = [];
const TYPES = new Set(['Error', 'TypeError', 'SyntaxError', 'RangeError', 'ReferenceError', 'NetworkError', 'AbortError']);
let sequence = 0;

export function client_event(message, fields = {}) {
  entries.push({ id: `client-${++sequence}`, time: new Date().toISOString(), scope: 'client', level: 'error', message, ...fields });
  if (entries.length > 100) entries.shift();
}

export function client_entries() {
  return entries.slice();
}

export function watch_browser() {
  const type = error => TYPES.has(error?.name) ? error.name : 'Error';
  window.addEventListener('error', event => {
    if (event.target !== window) {
      if (['SCRIPT', 'LINK', 'IMG'].includes(event.target?.tagName)) client_event('页面资源加载失败', { element: event.target.tagName });
      return;
    }
    client_event('页面运行异常', { error_type: type(event.error), line: event.lineno, column: event.colno });
  }, true);
  window.addEventListener('unhandledrejection', event => {
    client_event('异步操作未处理异常', { error_type: type(event.reason) });
  });
}
