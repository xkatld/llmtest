import { useState } from 'react';
import { MoreHorizontal, Search, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger
} from '@/components/ui/dropdown_menu';
import { ALL_MODELS, SORT_OPTIONS } from '@/components/gallery/gallery_constants';

function ModelSelect({ value, on_value_change, model_options, class_name }) {
  return (
    <Select value={value} onValueChange={on_value_change}>
      <SelectTrigger className={class_name} aria-label="按模型筛选">
        <SelectValue placeholder="全部模型" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_MODELS}>全部模型</SelectItem>
        {model_options.map(model => (
          <SelectItem key={model} value={model}>{model}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function SortSelect({ value, on_value_change, class_name }) {
  return (
    <Select value={value} onValueChange={on_value_change}>
      <SelectTrigger className={class_name} aria-label="排序方式">
        <SelectValue placeholder="排序" />
      </SelectTrigger>
      <SelectContent>
        {SORT_OPTIONS.map(option => (
          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function GalleryToolbar({
  total, filtered_total, query, on_query_change, model_filter, on_model_filter_change, model_options,
  sort, on_sort_change, selecting, on_toggle_selecting, on_export_all, on_clear_all
}) {
  const [filter_open, set_filter_open] = useState(false);
  const has_works = total > 0;

  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex shrink-0 items-baseline gap-2">
        <h1 className="text-xl font-semibold tracking-tight">作品画廊</h1>
        <span className="text-sm text-muted-foreground">共 {total} 件</span>
        {filtered_total !== total ? (
          <span className="text-sm text-muted-foreground">筛选出 {filtered_total} 件</span>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-2 md:flex-row md:items-center md:justify-end">
        <div className="relative w-full md:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={event => on_query_change(event.target.value)}
            placeholder="搜索标题或模型"
            aria-label="搜索作品"
            className="pl-9"
          />
        </div>
        <div className="grid grid-cols-3 items-center gap-2 md:flex md:items-center">
          <ModelSelect
            value={model_filter}
            on_value_change={on_model_filter_change}
            model_options={model_options}
            class_name="hidden md:flex md:w-44"
          />
          <SortSelect value={sort} on_value_change={on_sort_change} class_name="hidden md:flex md:w-36" />
          <Button variant="outline" className="w-full md:hidden" onClick={() => set_filter_open(true)}>
            <SlidersHorizontal />
            筛选
          </Button>
          <Button
            variant={selecting ? 'secondary' : 'outline'}
            aria-pressed={selecting}
            className="w-full md:w-auto"
            onClick={on_toggle_selecting}
          >
            选择
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                aria-label="更多操作"
                className="h-9 w-full px-3 md:h-8 md:w-8 md:px-0"
              >
                <MoreHorizontal />
                <span className="md:hidden">更多</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem disabled={!has_works} onSelect={on_export_all}>导出全部</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" disabled={!has_works} onSelect={on_clear_all}>清空作品</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <Sheet open={filter_open} onOpenChange={set_filter_open}>
        <SheetContent side="right" className="w-4/5 sm:max-w-sm">
          <SheetHeader>
            <SheetTitle>筛选与排序</SheetTitle>
            <SheetDescription>选择模型与排序方式，列表即时更新</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-4 px-4">
            <div className="flex flex-col gap-2">
              <Label>模型</Label>
              <ModelSelect
                value={model_filter}
                on_value_change={on_model_filter_change}
                model_options={model_options}
                class_name="w-full"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>排序</Label>
              <SortSelect value={sort} on_value_change={on_sort_change} class_name="w-full" />
            </div>
          </div>
          <SheetFooter>
            <SheetClose asChild>
              <Button className="w-full">完成</Button>
            </SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export { GalleryToolbar };
