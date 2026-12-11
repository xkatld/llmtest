import { MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger
} from '@/components/ui/dropdown_menu';
import { WorkThumbnail } from '@/components/common/work_preview';
import { format_created_at, format_duration } from '@/components/gallery/work_actions';
import { work_title } from '@/core/store.js';

function WorkCard({ work, selecting, selected, on_open, on_toggle, on_rename, on_copy, on_download, on_open_window, on_delete }) {
  const title = work_title(work);
  const model = work.model_id || '';
  const meta = [
    title === model ? '' : model,
    format_duration(work.duration_ms),
    format_created_at(work.created_at)
  ].filter(Boolean).join(' · ');

  return (
    <Card className={cn('group relative gap-0 overflow-hidden p-0', selected && 'ring-2 ring-primary')}>
      <div className="relative">
        <button
          type="button"
          onClick={() => (selecting ? on_toggle(work.id) : on_open(work))}
          aria-label={selecting ? `选择 ${title}` : `预览 ${title}`}
          className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <WorkThumbnail html={work.html} title={title} />
        </button>
        {selecting ? (
          <div className="absolute top-2 left-2 z-10 flex size-7 items-center justify-center rounded-md bg-background/90 shadow-sm">
            <Checkbox
              checked={selected}
              onCheckedChange={() => on_toggle(work.id)}
              aria-label={`选择 ${title}`}
            />
          </div>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="secondary"
              size="icon"
              className="absolute top-2 right-2 z-10 size-7 bg-background/90 shadow-sm"
              aria-label={`${title} 更多操作`}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onSelect={() => on_rename(work)}>重命名</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => on_copy(work)}>复制 HTML</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => on_download(work)}>下载</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => on_open_window(work)}>新窗口打开</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => on_delete(work)}>删除</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="flex min-w-0 flex-col gap-1 p-3">
        <p className="truncate text-sm font-medium" title={title}>{title}</p>
        <p className="truncate text-xs text-muted-foreground">{meta}</p>
      </div>
    </Card>
  );
}

export { WorkCard };
