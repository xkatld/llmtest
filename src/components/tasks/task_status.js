const TASK_STATE = {
  queued: { label: '排队中', variant: 'secondary' },
  running: { label: '运行中', variant: 'default' },
  paused: { label: '已暂停', variant: 'secondary' },
  success: { label: '已完成', variant: 'outline' },
  completed: { label: '已完成', variant: 'outline' },
  partial: { label: '部分成功', variant: 'outline' },
  partial_success: { label: '部分成功', variant: 'outline' },
  failed: { label: '失败', variant: 'destructive' },
  cancelled: { label: '已取消', variant: 'outline' }
};

const FINAL_TASK_STATUSES = new Set(['success', 'completed', 'partial', 'partial_success', 'failed', 'cancelled']);
const ACTIVE_TASK_STATUSES = new Set(['running', 'queued']);

function task_state(status) {
  return TASK_STATE[status] ?? { label: status || '未知状态', variant: 'outline' };
}

function is_final(status) {
  return FINAL_TASK_STATUSES.has(status);
}

function is_active(status) {
  return ACTIVE_TASK_STATUSES.has(status);
}

export { TASK_STATE, task_state, is_final, is_active };
