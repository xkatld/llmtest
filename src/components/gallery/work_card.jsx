import { Check, Copy, Download, Ellipsis, ExternalLink, Pencil, Timer, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger
} from '@/components/ui/dropdown_menu';
import { WorkThumbnail } from '@/components/common/work_preview';
import { format_created_at, format_duration } from '@/components/gallery/work_actions';
import { work_title } from '@/core/store.js';

function WorkCard({ work, selecting, selected, on_open, on_toggle, on_rename, on_copy, on_download, on_open_window, on_delete }) {
  const title = work_title(work);
  const model = title === work.model_id ? '' : work.model_id;
  const created = format_created_at(work.created_at);

  return (
    <article className="archive-work" data-selected={selected}>
      <WorkThumbnail html={work.html} title={title} />
      <div className="archive-caption">
        <button
          type="button"
          onClick={() => (selecting ? on_toggle(work.id) : on_open(work))}
          aria-label={selecting ? `选择 ${title}` : `预览 ${title}`}
          aria-pressed={selecting ? selected : undefined}
          className="archive-open"
          title={title}
        >
          <span className="block truncate">{title}</span>
          {selecting && <span className="archive-check">{selected && <Check size={15} strokeWidth={3} />}</span>}
        </button>
        {model && <p className="truncate" title={model}>{model}</p>}
        <div className="archive-meta">
          <span>{created}</span>
          <span className="inline-flex items-center gap-1"><Timer size={12} />{format_duration(work.duration_ms)}</span>
        </div>
      </div>
      {!selecting && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="archive-more" aria-label={`${title} 更多操作`} title="更多操作">
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="archive-menu">
            <DropdownMenuItem onSelect={() => on_rename(work)}><Pencil />重命名</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => on_copy(work)}><Copy />复制 HTML</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => on_download(work)}><Download />下载</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => on_open_window(work)}><ExternalLink />新窗口打开</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => on_delete(work)}><Trash2 />删除</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </article>
  );
}

export { WorkCard };
