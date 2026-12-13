import { useEffect, useState } from 'react';
import { Bug, Download, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { trigger_download } from '@/components/gallery/work_actions';
import { client_entries } from '@/core/client_log';
import { request } from '@/core/provider';

const SCOPES = { stream: '流式响应', run: '模型运行', task: '任务', models: '模型列表', http: '应用接口', client: '浏览器' };
const LEVELS = { info: '信息', warn: '警告', error: '错误' };
const CLOCK = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

function download(entries, errors_only) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const name = errors_only ? 'errors' : 'debug';
  const text = entries.map(entry => JSON.stringify(entry)).join('\n') + '\n';
  try {
    trigger_download(text, `llmtest_${name}_${stamp}.jsonl`, 'application/x-ndjson;charset=utf-8');
  } catch {
    toast.error('日志导出失败');
  }
}

function EventRow({ entry }) {
  const color = entry.level === 'error' ? 'text-destructive' : entry.level === 'warn' ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground';
  return (
    <details className="border-b py-3 last:border-0">
      <summary className="cursor-pointer list-none">
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <time dateTime={entry.time} className="font-mono">{CLOCK.format(new Date(entry.time))}</time>
          <strong className={color}>{LEVELS[entry.level]}</strong>
          {SCOPES[entry.scope]}
          {entry.task_id && <code className="ml-auto">{entry.task_id.slice(0, 8)}</code>}
        </span>
        <span className="mt-1 block text-sm break-words">{entry.message}</span>
      </summary>
      <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-muted p-3 text-xs break-all whitespace-pre-wrap select-text">{JSON.stringify(entry, null, 2)}</pre>
    </details>
  );
}

function LogPanel() {
  const [events, set_events] = useState(client_entries);
  const [failed, set_failed] = useState(false);
  const [loading, set_loading] = useState(true);
  const [revision, set_revision] = useState(0);
  const [errors_only, set_errors_only] = useState(false);
  const [query, set_query] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer;
    async function load() {
      try {
        const data = await request(fetch, '/api', '', 'debug', null, { signal, timeout_ms: 8000 });
        if (signal.aborted) return;
        if (!Array.isArray(data?.entries)) throw new Error('日志格式异常');
        set_events([...data.entries, ...client_entries()].sort((a, b) => a.time.localeCompare(b.time)));
        set_failed(false);
      } catch {
        if (signal.aborted) return;
        set_failed(true);
        set_events(client_entries());
      }
      set_loading(false);
      timer = setTimeout(load, 3000);
    }
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [revision]);

  const keyword = query.trim().toLowerCase();
  const matching = events.filter(item => !keyword || [item.message, item.task_id, item.run_id, item.error_type, SCOPES[item.scope], item.status].join(' ').toLowerCase().includes(keyword));
  const errors = matching.filter(item => item.level === 'error');
  const visible = errors_only ? errors : matching;
  return (
    <>
      <div className="flex min-w-0 gap-2">
        <input type="search" value={query} onChange={event => set_query(event.target.value)} aria-label="搜索日志" placeholder="搜索任务编号、错误或状态码" className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3 text-base placeholder:text-sm" />
        <Button variant="outline" size="icon" title="刷新日志" aria-label="刷新日志" className="size-10" disabled={loading} onClick={() => { set_loading(true); set_revision(value => value + 1); }}><RefreshCw className={loading ? 'animate-spin' : ''} /></Button>
      </div>
      <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1" role="group" aria-label="日志级别">
        {[false, true].map(only => <button key={String(only)} type="button" aria-pressed={only === errors_only} className="h-9 cursor-pointer rounded-sm font-medium text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm" onClick={() => set_errors_only(only)}>
          {only ? `错误 ${errors.length}` : `全部 ${matching.length}`}
        </button>)}
      </div>
      {failed && <p className="text-sm text-destructive" role="alert">服务端日志读取失败，当前仅显示浏览器日志</p>}
      <div className="min-h-24 min-w-0 flex-1 overflow-y-auto overscroll-contain" key={`${errors_only}:${keyword}`}>
        {visible.length ? [...visible].reverse().map(entry => <EventRow key={entry.id} entry={entry} />) : (
          <p role="status" className="py-9 text-center text-sm text-muted-foreground">{loading ? '正在读取日志' : keyword ? '没有匹配的记录' : errors_only ? '暂无错误' : '暂无调试日志'}</p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t pt-3">
        <Button variant="outline" className="h-11 px-1" disabled={!matching.length} onClick={() => download(matching, false)}><Download />{keyword ? '导出匹配项' : '导出全部'}</Button>
        <Button className="h-11 px-1" disabled={!errors.length} onClick={() => download(errors, true)}><Download />导出错误流</Button>
      </div>
    </>
  );
}

export function DebugLog() {
  return (
    <Dialog>
      <DialogTrigger asChild><button type="button" title="调试日志" aria-label="调试日志"><Bug /></button></DialogTrigger>
      <DialogContent className="flex h-[min(740px,90dvh)] max-w-2xl flex-col gap-3 p-4 sm:p-5" onOpenAutoFocus={event => {
        event.preventDefault();
        event.currentTarget.focus();
      }}>
        <div className="pr-7">
          <DialogTitle className="tracking-normal">调试日志</DialogTitle>
          <DialogDescription className="mt-2 text-xs">本会话最近 500 条服务日志 · 本页最近 100 条浏览器异常</DialogDescription>
        </div>
        <LogPanel />
      </DialogContent>
    </Dialog>
  );
}
