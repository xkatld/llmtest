import { useState } from 'react';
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

function format_duration(duration_ms) {
  return typeof duration_ms === 'number' ? `${(duration_ms / 1000).toFixed(1)} 秒` : '—';
}

function format_received(count) {
  return String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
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

function RunRow({ run, name, busy, on_retry, on_preview, on_load }) {
  const [loading, set_loading] = useState(false);
  const status = STATUS[run.status] ?? { label: run.status, variant: 'outline' };
  const notice = [run.status === 'failed' ? run.error : '', run.notice].filter(Boolean).join('；');
  const retryable = run.status === 'failed' || run.status === 'cancelled';
  const has_duration = typeof run.duration_ms === 'number';
  const duration = format_duration(run.duration_ms);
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
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {name}
          {has_duration ? <span className="font-normal tabular-nums text-muted-foreground md:hidden"> · {duration}</span> : null}
        </span>
        <Badge variant={status.variant} className="shrink-0">{loading ? '加载中' : status.label}</Badge>
        {received_text ? (
          <span className="hidden shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground min-[380px]:block">{received_text}</span>
        ) : null}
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
      {notice || received_text ? (
        <p className="truncate text-xs leading-none text-muted-foreground md:whitespace-normal">
          {notice}
          {received_text ? <span className="min-[380px]:hidden">{notice ? '；' : ''}{received_text}</span> : null}
        </p>
      ) : null}
    </div>
  );
}

function RunList({ runs, models, progress, busy, tracking, cancelling, on_retry, on_load, on_cancel }) {
  const [preview, set_preview] = useState(null);
  const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const repeated = new Set(runs.filter(run => run.repeat_index > 1).map(run => run.model_id));
  const name_of = run => {
    const name = models.find(model => model.id === run.model_id)?.name ?? run.model_id;
    return repeated.has(run.model_id) ? `${name} · 第 ${run.repeat_index} 次` : name;
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Progress className="w-24 md:w-40" value={percent} aria-label="运行进度" />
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

export { RunList };
