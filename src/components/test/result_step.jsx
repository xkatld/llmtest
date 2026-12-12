import { useRef, useState } from 'react';
import { Play, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RunList, format_wait, phase_text, use_now, QUEUE_TEXT } from '@/components/test/run_card';
import { StepActions, StepCard } from '@/components/test/step_card';

const TASK_STATUS = {
  queued: '排队中', running: '运行中', paused: '已暂停', success: '已完成', completed: '已完成',
  partial: '部分成功', partial_success: '部分成功', failed: '失败', cancelled: '已取消'
};

const PHASE_ORDER = ['streaming', 'thinking', 'waiting'];

function ResumeForm({ endpoint, busy, on_resume }) {
  const [api_key, set_api_key] = useState('');
  return (
    <form className="mb-4 flex flex-col gap-2" onSubmit={event => {
      event.preventDefault();
      if (busy || !api_key.trim()) return;
      set_api_key('');
      on_resume(api_key.trim());
    }}>
      <label htmlFor="resume-key" className="break-all text-sm">请重新输入原任务密钥 · {endpoint}</label>
      <div className="flex min-w-0 flex-wrap gap-2">
        <Input id="resume-key" type="password" className="min-w-0 flex-1" autoComplete="off" required
          value={api_key} disabled={busy} onChange={event => set_api_key(event.target.value)} />
        <Button type="submit" disabled={busy || !api_key.trim()}><Play />恢复执行</Button>
      </div>
    </form>
  );
}

function RunSummary({ runs }) {
  const seen_ref = useRef(0);
  const active_runs = runs.filter(run => run.status === 'running' || run.status === 'queued');
  const running = runs.filter(run => run.status === 'running');
  const now = use_now(active_runs.length > 0);
  if (active_runs.length) {
    if (!seen_ref.current) seen_ref.current = Date.now();
  } else {
    seen_ref.current = 0;
  }
  if (!active_runs.length) return null;
  const started = active_runs.map(run => run.started_at).filter(value => typeof value === 'number' && value > 0);
  const start = started.length ? Math.min(...started) : seen_ref.current;
  const phase = PHASE_ORDER.find(value => running.some(run => run.phase === value)) ?? '';
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="size-3 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
      {running.length ? phase_text(phase) : QUEUE_TEXT}
      {start ? <span className="tabular-nums">已等待 {format_wait(Math.max(0, now - start))}</span> : null}
    </span>
  );
}

function ResultStep({ task_id, task_status, task_endpoint, task_error, task_notice, tracking, cancelling, pending_submission, on_resume,
  runs, models, progress, busy, on_retry, on_load, on_cancel, on_back, on_rerun, rerun_disabled }) {
  const status = cancelling ? '正在取消' : busy && !tracking ? '正在请求任务' : TASK_STATUS[task_status];
  const submitting = busy && !tracking;
  return (
    <StepCard
      title="运行结果"
      description={<span className="break-all" role="status">{[task_id && `任务 ${task_id}`, status].filter(Boolean).join(' · ')}</span>}
      actions={
        <StepActions
          on_back={on_back}
          primary_label="重新运行"
          primary_variant="secondary"
          on_primary={on_rerun}
          primary_disabled={rerun_disabled || task_status === 'paused'}
        />
      }
    >
      {task_error ? <p className="mb-3 text-sm text-destructive" role="alert">{task_error}</p> : null}
      {task_notice ? <p className="mb-3 text-sm text-muted-foreground">{task_notice}</p> : null}
      {submitting ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <span className="size-3 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
            正在提交任务
          </span>
          {pending_submission ? (
            <>
              <Button type="button" variant="outline" size="sm" disabled={cancelling} onClick={on_cancel}>
                <X />
                {cancelling ? '正在取消' : '取消提交'}
              </Button>
              <span className="text-xs leading-none text-muted-foreground">本地中止后服务端若已受理，任务仍会执行，可在任务记录中查看</span>
            </>
          ) : null}
        </div>
      ) : null}
      {task_status === 'paused' ? <ResumeForm endpoint={task_endpoint} busy={busy} on_resume={on_resume} /> : null}
      {runs.length ? (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums text-muted-foreground">
          <span>
            成功 {runs.filter(run => run.status === 'success').length} · 失败 {runs.filter(run => run.status === 'failed').length} · 已取消 {runs.filter(run => run.status === 'cancelled').length}
          </span>
          <RunSummary runs={runs} />
        </div>
      ) : null}
      <RunList
        runs={runs}
        models={models}
        progress={progress}
        busy={busy || task_status === 'paused'}
        tracking={tracking}
        cancelling={cancelling}
        on_retry={on_retry}
        on_load={on_load}
        on_cancel={on_cancel}
      />
    </StepCard>
  );
}

export { ResultStep, TASK_STATUS };
