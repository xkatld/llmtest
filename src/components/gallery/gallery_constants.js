export const PAGE_SIZE = 12;
export const ALL_MODELS = '__all__';

export const SORT_OPTIONS = [
  { value: 'newest', label: '最新创建' },
  { value: 'oldest', label: '最早创建' },
  { value: 'duration_asc', label: '耗时最短' },
  { value: 'duration_desc', label: '耗时最长' }
];

function created_value(work) {
  const time = new Date(work?.created_at).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function duration_value(work) {
  return Number.isFinite(work?.duration_ms) ? work.duration_ms : Number.MAX_SAFE_INTEGER;
}

export const SORTERS = {
  newest: (a, b) => created_value(b) - created_value(a),
  oldest: (a, b) => created_value(a) - created_value(b),
  duration_asc: (a, b) => duration_value(a) - duration_value(b),
  duration_desc: (a, b) => duration_value(b) - duration_value(a)
};
