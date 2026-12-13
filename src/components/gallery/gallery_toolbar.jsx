import { useRef } from 'react';
import {
  ArrowDownUp, Check, ChevronDown, Download, Ellipsis, ListFilter, Search, SquareCheck, Trash2, X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuTrigger
} from '@/components/ui/dropdown_menu';
import { ALL_MODELS, SORT_OPTIONS } from '@/components/gallery/gallery_constants';

function FilterMenu({ label, icon: Icon, value, options, on_change, class_name, active }) {
  const current = options.find(option => option.value === value)?.label ?? value;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className={class_name} aria-label={`${label}：${current}`} data-active={active}>
          <Icon /><span className="truncate">{current}</span><ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={12} className="archive-menu">
        <DropdownMenuRadioGroup value={value} onValueChange={on_change} aria-label={label}>
          {options.map(option => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>{option.label}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GalleryToolbar({
  total, filtered_total, query, on_query_change, model_filter, on_model_filter_change, model_options,
  sort, on_sort_change, selecting, on_toggle_selecting, on_export_all, on_clear_all
}) {
  const search_ref = useRef(null);
  const models = [{ value: ALL_MODELS, label: '全部模型' }, ...model_options.map(value => ({ value, label: value }))];

  return (
    <div className="archive-toolbar">
      <div className="archive-filters">
        <div role="search" className="archive-search">
          <Search size={17} />
          <input
            ref={search_ref}
            type="search"
            value={query}
            onChange={event => on_query_change(event.target.value)}
            placeholder="搜索标题或模型"
            aria-label="搜索作品"
          />
          {query && (
            <Button variant="ghost" size="icon" aria-label="清空搜索" onClick={() => {
              on_query_change('');
              search_ref.current?.focus();
            }}>
              <X />
            </Button>
          )}
        </div>
        <FilterMenu
          label="按模型筛选" icon={ListFilter} class_name="archive-model" active={model_filter !== ALL_MODELS}
          value={model_filter} options={models} on_change={on_model_filter_change}
        />
      </div>
      <div className="archive-controls">
        <span className="archive-count" role="status">
          <strong>{filtered_total}</strong>{filtered_total !== total && ` / ${total}`} 件
        </span>
        <FilterMenu
          label="排序方式" icon={ArrowDownUp} class_name="archive-sort" active={sort !== 'newest'}
          value={sort} options={SORT_OPTIONS} on_change={on_sort_change}
        />
        <Button variant="ghost" aria-pressed={selecting} disabled={!total} onClick={on_toggle_selecting}>
          {selecting ? <Check /> : <SquareCheck />}{selecting ? '完成' : '选择'}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="更多操作" title="更多操作" disabled={!total}>
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="archive-menu">
            <DropdownMenuItem onSelect={on_export_all}><Download />导出全部</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={on_clear_all}><Trash2 />清空作品</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export { GalleryToolbar };
