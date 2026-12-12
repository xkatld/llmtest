import { Eye, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { format_elapsed, format_time, short_id } from '@/components/tasks/task_format';
import { is_active, is_final, task_state } from '@/components/tasks/task_status';

function TaskRow({ task, busy, on_view, on_resume, on_rerun, on_cancel, on_delete }) {
  const state = task_state(task.status);
  const percent = task.total ? Math.round((task.done / task.total) * 100) : 0;
  const elapsed = format_elapsed(task.created_at, task.finished_at);

  return (
    <div className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 md:flex-row md:items-center md:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-mono text-sm font-medium" title={task.id}>{short_id(task.id)}</span>
          <Badge variant={state.variant} className="shrink-0">{state.label}</Badge>
          <span className="min-w-0 break-words text-xs text-muted-foreground">
            {task.model_count} 个模型 · 成功 {task.success} · 失败 {task.failed} · 已取消 {task.cancelled}
          </span>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="tabular-nums">创建时间 {format_time(task.created_at)}</span>
          <span className="tabular-nums" title={task.finished_at ? `结束时间 ${format_time(task.finished_at)}` : '任务尚未结束'}>
            结束耗时 {elapsed}
          </span>
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-2 md:w-40 md:shrink-0">
        <Progress className="w-24 min-w-0 md:w-28" value={percent} aria-label="任务进度" />
        <span className="text-sm tabular-nums text-muted-foreground">{task.done} / {task.total}</span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-1 md:shrink-0">
        {is_active(task.status) ? (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => on_cancel(task.id)}>
            <X />取消
          </Button>
        ) : null}
        {task.status === 'paused' ? (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => on_resume(task.id)}>
            <Play />恢复
          </Button>
        ) : null}
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => on_view(task.id)}>
          <Eye />查看结果
        </Button>
        {is_final(task.status) ? (
          <>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => on_rerun(task.id)}>
              <RotateCcw />重跑
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => on_delete(task)}>
              <Trash2 />删除
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

export { TaskRow };
