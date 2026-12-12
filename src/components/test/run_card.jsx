import { useEffect, useRef, useState } from 'react';
import { Copy, Maximize2, RotateCcw, X } from 'lucide-react';
import { toast } from 'sonner';
import { WorkPreviewDialog } from '@/components/common/work_preview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const STATUS = {
  queued: { label: '排队中', variant: 'secondary' },
  paused: { label: '已暂停', variant: 'secondary' },
  running: { label: '运行中', variant: 'default' },
  success: { label: '成功', variant: 'outline' },
  failed: { label: '失败', variant: 'destructive' },
  cancelled: { label: '已取消', variant: 'outline' }
};

const PHASE_TEXT = {
  waiting: '等待首段内容',
  thinking: '正在思考',
  streaming: '正在输出'
};

const WAIT_TEXT = '正在等待模型响应';
const QUEUE_TEXT = '排队中，等待执行';

function use_now(active) {
  const [now, set_now] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    set_now(Date.now());
    const timer = setInterval(() => set_now(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

function format_duration(duration_ms) {
  return typeof duration_ms === 'number' ? `${(duration_ms / 1000).toFixed(1)} 秒` : '—';
}

function format_wait(elapsed_ms) {
  const seconds = Math.max(0, Math.floor(elapsed_ms / 1000));
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分 ${seconds % 60} 秒`;
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
}

function phase_text(phase) {
  return PHASE_TEXT[phase] ?? WAIT_TEXT;
}

function format_received(count) {
  return String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function Spinner() {
  return <span className="size-3 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />;
}

function IconAction({ label, disabled, on_click, children }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={label} disabled={disabled} onClick={on_click}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function RunRow({ run, name, now, busy, on_retry, on_preview, on_load }) {
  const [loading, set_loading] = useState(false);
  const seen_ref = useRef(0);
  const status = STATUS[run.status] ?? { label: run.status, variant: 'outline' };
  const notice = [run.status === 'failed' ? run.error : '', run.notice].filter(Boolean).join('；');
  const retryable = run.status === 'failed' || run.status === 'cancelled';
  const has_duration = typeof run.duration_ms === 'number';
  const duration = format_duration(run.duration_ms);
  const active = run.status === 'running' || run.status === 'queued';
  if (active) {
    if (!seen_ref.current) seen_ref.current = Date.now();
  } else {
    seen_ref.current = 0;
  }
  const start = typeof run.started_at === 'number' && run.started_at > 0 ? run.started_at : seen_ref.current;
  const wait_text = active && start ? `已等待 ${format_wait(Math.max(0, now - start))}` : '';
  const hint = run.status === 'queued' ? QUEUE_TEXT : run.status === 'running' ? phase_text(run.phase) : '';
  const received_text = run.status === 'running' && typeof run.received === 'number'
    ? `已接收 ${format_received(run.received)} 字符`
    : '';

  async function open_result(copy) {
    set_loading(true);
    try {
      const result = await on_load(run.id);
      if (!copy) return on_preview(result);
      if (!navigator.clipboard) throw new Error('当前环境不支持剪贴板');
      await navigator.clipboard.writeText(result.html);
      toast.success('已复制 HTML');
    } catch (error) {
      if (!error.cancelled) toast.error(error.message || '加载结果失败');
    } finally {
      set_loading(false);
    }
  }

  return (
    <div className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 flex-1 basis-40 break-words text-sm font-medium">
          {name}
          {has_duration ? <span className="font-normal tabular-nums text-muted-foreground md:hidden"> · {duration}</span> : null}
        </span>
        <Badge variant={status.variant} className="shrink-0">{loading ? '加载中' : status.label}</Badge>
        <span className="hidden w-16 shrink-0 text-right text-sm tabular-nums text-muted-foreground md:block">
          {duration}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {retryable ? (
            <IconAction label="重试" disabled={busy} on_click={() => on_retry(run.id)}>
              <RotateCcw />
            </IconAction>
          ) : null}
          {run.status === 'success' ? (
            <>
              <IconAction label="复制 HTML" disabled={loading} on_click={() => open_result(true)}>
                <Copy />
              </IconAction>
              <IconAction label="查看大图" disabled={loading} on_click={() => open_result(false)}>
                <Maximize2 />
              </IconAction>
            </>
          ) : null}
        </div>
      </div>
      {hint || wait_text ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-none text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Spinner />
            {hint}
          </span>
          {wait_text ? <span className="tabular-nums">{wait_text}</span> : null}
          {received_text ? <span className="tabular-nums">{received_text}</span> : null}
        </p>
      ) : null}
      {notice ? (
        <p className="break-words text-xs leading-none text-muted-foreground">{notice}</p>
      ) : null}
    </div>
  );
}

function RunList({ runs, models, progress, busy, tracking, cancelling, on_retry, on_load, on_cancel }) {
  const [preview, set_preview] = useState(null);
  const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const repeated = new Set(runs.filter(run => run.repeat_index > 1).map(run => run.model_id));
  const active = runs.some(run => run.status === 'running' || run.status === 'queued');
  const now = use_now(active);
  const name_of = run => {
    const name = models.find(model => model.id === run.model_id)?.name ?? run.model_id;
    return repeated.has(run.model_id) ? `${name} · 第 ${run.repeat_index} 次` : name;
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <Progress className="w-24 min-w-0 md:w-40" value={percent} aria-label="运行进度" />
        <span className="text-sm tabular-nums text-muted-foreground">{progress.done} / {progress.total}</span>
        {tracking ? (
          <Button type="button" variant="destructive" size="sm" className="ml-auto" disabled={cancelling} onClick={on_cancel}>
            <X />
            {cancelling ? '正在取消' : '取消'}
          </Button>
        ) : null}
      </div>
      {runs.length === 0 ? (
        <p className="text-sm text-muted-foreground">{busy ? '正在获取运行记录' : '暂无运行记录'}</p>
      ) : (
        <div className="flex flex-col divide-y">
          {runs.map(run => (
            <RunRow
              key={run.id}
              run={run}
              name={name_of(run)}
              now={now}
              busy={busy}
              on_retry={on_retry}
              on_load={on_load}
              on_preview={set_preview}
            />
          ))}
        </div>
      )}
      <WorkPreviewDialog
        open={preview !== null}
        on_open_change={open => { if (!open) set_preview(null); }}
        html={preview?.html ?? ''}
        title={preview ? name_of(preview) : ''}
      />
    </div>
  );
}

export { RunList, use_now, format_wait, phase_text, QUEUE_TEXT, WAIT_TEXT };
