import { ArrowRight, CircleCheck, CirclePause, CircleX, Clock3, MoreHorizontal, Play, RotateCcw, SquareActivity, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown_menu';
import { format_elapsed, format_time, short_id } from '@/components/tasks/task_format';
import { is_active, is_final, task_state } from '@/components/tasks/task_status';

function TaskRow({ task, busy, on_view, on_resume, on_rerun, on_cancel, on_delete }) {
  const state = task_state(task.status);
  const finished = is_final(task.status);
  const paused = task.status === 'paused';
  const Icon = paused ? CirclePause : !finished ? SquareActivity : task.failed || task.status === 'failed' || task.status === 'cancelled' ? CircleX : CircleCheck;
  const elapsed = format_elapsed(task.created_at, task.finished_at);

  return (
    <article className="task-item" data-status={task.status}>
      <header>
        <strong><Icon size={18} />{state.label}</strong>
        <code title={task.id}>{short_id(task.id)}</code>
        {finished && <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-10" aria-label="更多操作" title="更多操作" disabled={busy}><MoreHorizontal /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem className="min-h-11" onSelect={() => on_rerun(task.id)}><RotateCcw />重跑</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => on_delete(task)}><Trash2 />删除</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
      </header>
      <div className="task-counts">
        <span>{task.model_count} 个模型</span>
        <span>成功 {task.success}</span>
        <span>失败 {task.failed}</span>
        {task.cancelled > 0 && <span>已取消 {task.cancelled}</span>}
      </div>
      <div className="task-meter">
        <progress max={task.total || 1} value={task.done} aria-label="任务进度" />
        <span>{task.done} / {task.total}</span>
      </div>
      <footer>
        <div className="task-time">
          <span><Clock3 size={13} />{format_time(task.created_at)}</span>
          {task.finished_at && <span title={`结束时间 ${format_time(task.finished_at)}`}>耗时 {elapsed}</span>}
        </div>
        {is_active(task.status) && <Button variant="ghost" disabled={busy} onClick={() => on_cancel(task.id)}><X />取消</Button>}
        {paused && <Button variant="ghost" disabled={busy} onClick={() => on_resume(task.id)}><Play />恢复</Button>}
        <Button variant="ghost" className="text-primary" disabled={busy} onClick={() => on_view(task.id)}>查看结果<ArrowRight /></Button>
      </footer>
    </article>
  );
}

export { TaskRow };
