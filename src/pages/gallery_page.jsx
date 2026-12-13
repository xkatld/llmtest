import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowRight, Image, RotateCcw, SearchX, Sparkle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { use_store } from '@/core/use_store';
import { Button } from '@/components/ui/button';
import { WorkPreviewDialog } from '@/components/common/work_preview';
import { GalleryToolbar } from '@/components/gallery/gallery_toolbar';
import { WorkCard } from '@/components/gallery/work_card';
import { BatchBar } from '@/components/gallery/batch_bar';
import { RenameDialog } from '@/components/gallery/rename_dialog';
import { ConfirmDialog } from '@/components/gallery/confirm_dialog';
import { ALL_MODELS, PAGE_SIZE, SORTERS } from '@/components/gallery/gallery_constants';
import {
  copy_text, download_work, download_works, open_work_window
} from '@/components/gallery/work_actions';
import { work_title } from '@/core/store.js';
import {
  Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious
} from '@/components/ui/pagination';
import '@/styles/archive.css';

function ArchiveEmpty({ filtered, on_action }) {
  const Icon = filtered ? SearchX : Image;
  return (
    <section className="archive-empty">
      <div className="archive-illustration" aria-hidden="true">
        <span><Icon size={42} strokeWidth={1.5} /></span>
        <Sparkle size={17} fill="currentColor" />
        <Sparkle size={11} fill="currentColor" />
      </div>
      <h2>{filtered ? '没有匹配的作品' : '还没有作品'}</h2>
      <p>{filtered ? '试试其他关键词，或选择全部模型。' : '模型测试生成的作品会自动保存在本机。'}</p>
      <Button onClick={on_action} className="h-10 px-5">
        {filtered ? <><RotateCcw />重置筛选</> : <>去测试<ArrowRight /></>}
      </Button>
    </section>
  );
}

function write_action(action, failure_message) {
  try {
    const saved = action();
    if (!saved) toast.error(failure_message);
    return saved;
  } catch (error) {
    toast.error(error?.message || failure_message);
    return false;
  }
}

function GalleryPage() {
  const { state, remove_work, remove_works, rename_work, clear_works } = use_store();
  const works = state?.works ?? [];
  const [query, set_query] = useState('');
  const [model_filter, set_model_filter] = useState(ALL_MODELS);
  const [sort, set_sort] = useState('newest');
  const [page, set_page] = useState(1);
  const [selecting, set_selecting] = useState(false);
  const [selected_ids, set_selected_ids] = useState([]);
  const [preview_work, set_preview_work] = useState(null);
  const [rename_target, set_rename_target] = useState(null);
  const [delete_request, set_delete_request] = useState(null);
  const [clear_open, set_clear_open] = useState(false);

  const model_options = useMemo(
    () => [...new Set(works.map(work => work.model_id).filter(Boolean))],
    [works]
  );

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const list = works.filter(work => {
      if (model_filter !== ALL_MODELS && work.model_id !== model_filter) return false;
      if (!keyword) return true;
      return work_title(work).toLowerCase().includes(keyword)
        || String(work.model_id ?? '').toLowerCase().includes(keyword);
    });
    return [...list].sort(SORTERS[sort] ?? SORTERS.newest);
  }, [works, query, model_filter, sort]);

  const total_pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current_page = Math.min(page, total_pages);
  const page_works = filtered.slice((current_page - 1) * PAGE_SIZE, current_page * PAGE_SIZE);
  const selected_works = works.filter(work => selected_ids.includes(work.id));
  const page_ids = page_works.map(work => work.id);
  const page_selected = page_ids.length > 0 && page_ids.every(id => selected_ids.includes(id));

  const page_numbers = useMemo(() => {
    const start = Math.max(1, current_page - 2);
    const end = Math.min(total_pages, current_page + 2);
    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }, [current_page, total_pages]);

  useEffect(() => {
    set_page(1);
  }, [query, model_filter, sort]);

  useEffect(() => {
    if (!works.length) {
      set_selecting(false);
      set_model_filter(ALL_MODELS);
    }
    set_selected_ids(previous => {
      const next = previous.filter(id => works.some(work => work.id === id));
      return next.length === previous.length ? previous : next;
    });
  }, [works]);

  const go_test = () => {
    window.location.hash = 'test';
  };

  const reset_filters = () => {
    set_query('');
    set_model_filter(ALL_MODELS);
    set_sort('newest');
  };

  const toggle_selecting = () => {
    if (selecting) set_selected_ids([]);
    set_selecting(!selecting);
  };

  const toggle_select = id => {
    set_selected_ids(previous => previous.includes(id)
      ? previous.filter(item => item !== id)
      : [...previous, id]);
  };

  const toggle_page = () => {
    set_selected_ids(previous => page_selected
      ? previous.filter(id => !page_ids.includes(id))
      : [...new Set([...previous, ...page_ids])]);
  };

  const handle_copy = async work => {
    const copied = await copy_text(work.html);
    if (copied) toast.success('已复制 HTML');
    else toast.error('复制失败，请检查浏览器剪贴板权限');
  };

  const handle_download = work => {
    download_work(work);
    toast.success('已开始下载');
  };

  const handle_open_window = work => {
    if (!open_work_window(work)) toast.error('新窗口被浏览器拦截，请允许弹出窗口');
  };

  const handle_rename = (id, title) => {
    const saved = write_action(() => rename_work(id, title), '重命名失败，本地存储写入失败');
    if (saved) toast.success('已重命名');
    return saved;
  };

  const request_delete_single = work => {
    set_delete_request({
      ids: [work.id],
      title: '删除这件作品？',
      description: `「${work_title(work)}」将从本地归档中移除，且无法恢复。`,
      confirm_label: '删除'
    });
  };

  const request_delete_selected = () => {
    if (!selected_ids.length) return;
    set_delete_request({
      ids: [...selected_ids],
      title: `删除所选 ${selected_ids.length} 件作品？`,
      description: '所选作品将从本地归档中移除，且无法恢复。',
      confirm_label: '删除所选'
    });
  };

  const confirm_delete = () => {
    if (!delete_request) return;
    const ids = delete_request.ids;
    const saved = write_action(
      () => (ids.length === 1 ? remove_work(ids[0]) : remove_works(ids)),
      '删除失败，本地存储写入失败'
    );
    if (saved) toast.success(`已删除 ${ids.length} 件作品`);
    set_selected_ids(previous => previous.filter(id => !ids.includes(id)));
    set_delete_request(null);
  };

  const confirm_clear = () => {
    const saved = write_action(() => clear_works(), '清空失败，本地存储写入失败');
    if (saved) toast.success('已清空全部作品');
    set_selected_ids([]);
    set_clear_open(false);
  };

  const export_all = () => {
    if (!works.length) return;
    download_works(works);
    toast.success(`已导出 ${works.length} 件作品`);
  };

  const export_selected = () => {
    if (!selected_works.length) return;
    download_works(selected_works);
    toast.success(`已导出 ${selected_works.length} 件作品`);
  };

  const go_page = next_page => event => {
    event.preventDefault();
    set_page(Math.min(total_pages, Math.max(1, next_page)));
    event.currentTarget.closest('.station-scroll')?.scrollTo({ top: 0 });
  };

  return (
    <div className="archive-page">
      <GalleryToolbar
        total={works.length}
        filtered_total={filtered.length}
        query={query}
        on_query_change={set_query}
        model_filter={model_filter}
        on_model_filter_change={set_model_filter}
        model_options={model_options}
        sort={sort}
        on_sort_change={set_sort}
        selecting={selecting}
        on_toggle_selecting={toggle_selecting}
        on_export_all={export_all}
        on_clear_all={() => set_clear_open(true)}
      />

      {selecting ? (
        <BatchBar
          count={selected_ids.length}
          page_selected={page_selected}
          page_empty={!page_ids.length}
          on_toggle_page={toggle_page}
          on_export={export_selected}
          on_delete={request_delete_selected}
        />
      ) : null}

      {filtered.length === 0 ? (
        <ArchiveEmpty filtered={works.length > 0} on_action={works.length ? reset_filters : go_test} />
      ) : (
        <>
          <div className="archive-grid">
            {page_works.map(work => (
              <WorkCard
                key={work.id}
                work={work}
                selecting={selecting}
                selected={selected_ids.includes(work.id)}
                on_open={set_preview_work}
                on_toggle={toggle_select}
                on_rename={set_rename_target}
                on_copy={handle_copy}
                on_download={handle_download}
                on_open_window={handle_open_window}
                on_delete={request_delete_single}
              />
            ))}
          </div>
          {total_pages > 1 ? (
            <Pagination className="pt-2">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    href="#gallery"
                    onClick={go_page(current_page - 1)}
                    aria-disabled={current_page === 1}
                    className={cn(current_page === 1 && 'pointer-events-none opacity-50')}
                  />
                </PaginationItem>
                {page_numbers.map(number => (
                  <PaginationItem key={number}>
                    <PaginationLink
                      href="#gallery"
                      is_active={number === current_page}
                      onClick={go_page(number)}
                    >
                      {number}
                    </PaginationLink>
                  </PaginationItem>
                ))}
                <PaginationItem>
                  <PaginationNext
                    href="#gallery"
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

      <WorkPreviewDialog
        open={Boolean(preview_work)}
        on_open_change={open => { if (!open) set_preview_work(null); }}
        html={preview_work?.html ?? ''}
        title={preview_work ? work_title(preview_work) : ''}
      />

      <RenameDialog
        open={Boolean(rename_target)}
        on_open_change={open => { if (!open) set_rename_target(null); }}
        work={rename_target}
        on_submit={handle_rename}
      />

      <ConfirmDialog
        open={Boolean(delete_request)}
        on_open_change={open => { if (!open) set_delete_request(null); }}
        title={delete_request?.title ?? ''}
        description={delete_request?.description ?? ''}
        confirm_label={delete_request?.confirm_label ?? '删除'}
        on_confirm={confirm_delete}
      />

      <ConfirmDialog
        open={clear_open}
        on_open_change={set_clear_open}
        title="清空全部作品？"
        description="本地归档的全部作品将被移除，且无法恢复。"
        confirm_label="清空"
        on_confirm={confirm_clear}
      />
    </div>
  );
}

export { GalleryPage };
