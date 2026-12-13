import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { FlaskConical, RefreshCw, SatelliteDish, WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { use_store } from '@/core/use_store';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/gallery/confirm_dialog';
import { TaskRow } from '@/components/tasks/task_row';
import { is_final } from '@/components/tasks/task_status';
import '@/styles/tasks.css';
import {
  Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious
} from '@/components/ui/pagination';

const PAGE_SIZE = 20;
const REFRESH_INTERVAL_MS = 3000;
const PAGE_WINDOW = 2;

function TasksPage() {
  const { state, load_task_list, delete_task, cancel_task, open_task } = use_store();
  const [page, set_page] = useState(1);
  const [pending_id, set_pending_id] = useState('');
  const [falling_offset, set_falling_offset] = useState(null);
  const [delete_target, set_delete_target] = useState(null);
  const tasks = state.task_list ?? [];
  const total = state.task_total ?? 0;
  const total_pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current_page = Math.min(page, total_pages);
  const offset = (current_page - 1) * PAGE_SIZE;
  const has_active = tasks.some(task => !is_final(task.status));
  const loading = state.task_list_loading || falling_offset !== null;

  const refresh = useCallback(async () => {
    await load_task_list(PAGE_SIZE, offset);
    set_falling_offset(current => (current === offset ? null : current));
  }, [load_task_list, offset]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!has_active) return undefined;
    const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [has_active, refresh]);

  const page_numbers = (() => {
    const start = Math.max(1, current_page - PAGE_WINDOW);
    const end = Math.min(total_pages, current_page + PAGE_WINDOW);
    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  })();

  const go_page = next_page => event => {
    event.preventDefault();
    event.currentTarget.closest('main')?.scrollTo(0, 0);
    set_page(Math.min(total_pages, Math.max(1, next_page)));
  };

  const jump = (id, action) => {
    try {
      open_task(id, action);
      window.location.hash = 'test';
    } catch (error) {
      toast.error(error.message);
    }
  };

  const handle_cancel = async id => {
    set_pending_id(id);
    try {
      if (await cancel_task(id)) toast.success('已取消任务');
      else toast.error('当前没有可取消的任务');
    } catch (error) {
      toast.error(error.message);
    } finally {
      set_pending_id('');
    }
  };

  const confirm_delete = async () => {
    const target = delete_target;
    set_delete_target(null);
    if (!target) return;
    const falling = tasks.length === 1 && current_page > 1;
    set_pending_id(target.id);
    if (falling) set_falling_offset((current_page - 2) * PAGE_SIZE);
    try {
      await delete_task(target.id);
      toast.success('任务已删除');
      if (falling) set_page(current_page - 1);
      else refresh();
    } catch (error) {
      set_falling_offset(null);
      toast.error(error.message);
    } finally {
      set_pending_id('');
    }
  };

  return (
    <div className="task-feed">
      <div className="task-toolbar">
        <div>
          <h2>本次会话 <span>{total}</span></h2>
          {has_active && <small role="status">每 3 秒刷新</small>}
        </div>
        <Button type="button" variant="ghost" size="icon" className="size-11" title="刷新任务" aria-label="刷新任务" disabled={loading} onClick={refresh}>
          <RefreshCw className={cn(loading && 'animate-spin')} />
        </Button>
      </div>

      {state.task_list_error ? (
        <p className="task-feed-error" role="alert"><WifiOff size={18} />{state.task_list_error}</p>
      ) : null}

      {tasks.length === 0 ? (
        loading ? (
          <p role="status" className="text-sm text-muted-foreground">正在获取任务列表</p>
        ) : !state.task_list_error && (
          <div className="task-empty">
            <SatelliteDish aria-hidden="true" size={62} strokeWidth={1.35} />
            <h3>还没有任务</h3>
            <Button type="button" className="h-11 px-6" onClick={() => { window.location.hash = 'test'; }}>
              <FlaskConical />新建实验
            </Button>
          </div>
        )
      ) : (
        <>
          <div className="task-stream">
            {tasks.map(task => (
              <TaskRow
                key={task.id}
                task={task}
                busy={pending_id === task.id || state.busy}
                on_view={id => jump(id, 'view')}
                on_resume={id => jump(id, 'resume')}
                on_rerun={id => jump(id, 'rerun')}
                on_cancel={handle_cancel}
                on_delete={set_delete_target}
              />
            ))}
          </div>
          {total_pages > 1 ? (
            <Pagination className="pt-2">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    href="#tasks"
                    onClick={go_page(current_page - 1)}
                    aria-disabled={current_page === 1}
                    className={cn(current_page === 1 && 'pointer-events-none opacity-50')}
                  />
                </PaginationItem>
                {page_numbers.map(number => (
                  <PaginationItem key={number}>
                    <PaginationLink href="#tasks" is_active={number === current_page} onClick={go_page(number)}>
                      {number}
                    </PaginationLink>
                  </PaginationItem>
                ))}
                <PaginationItem>
                  <PaginationNext
                    href="#tasks"
                    onClick={go_page(current_page + 1)}
                    aria-disabled={current_page === total_pages}
                    className={cn(current_page === total_pages && 'pointer-events-none opacity-50')}
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={Boolean(delete_target)}
        on_open_change={open => { if (!open) set_delete_target(null); }}
        title="删除这个任务？"
        description={delete_target ? `任务 ${delete_target.id} 的运行记录与结果将从服务端移除，且无法恢复；画廊中已归档的作品会保留。` : ''}
        confirm_label="删除"
        on_confirm={confirm_delete}
      />
    </div>
  );
}

export { TasksPage };
