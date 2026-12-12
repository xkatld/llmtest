const SHORT_ID_LENGTH = 8;

function pad(value) {
  return String(value).padStart(2, '0');
}

function time_value(value) {
  const time = new Date(value ?? '').getTime();
  return Number.isFinite(time) ? time : null;
}

function format_time(value) {
  const time = time_value(value);
  if (time === null) return '—';
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function format_elapsed(created_at, finished_at) {
  const start = time_value(created_at);
  const end = time_value(finished_at);
  if (start === null || end === null || end < start) return '—';
  const seconds = Math.round((end - start) / 1000);
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分 ${seconds % 60} 秒`;
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
}

function short_id(id) {
  const text = typeof id === 'string' ? id : '';
  return text.length > SHORT_ID_LENGTH ? text.slice(0, SHORT_ID_LENGTH) : text;
}

export { format_elapsed, format_time, short_id };
