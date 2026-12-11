import { useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { StepActions, StepCard } from '@/components/test/step_card';

function ModelItem({ model, selected, on_toggle }) {
  return (
    <label
      className={cn(
        'flex h-full min-h-14 cursor-pointer items-start gap-2 rounded-md border p-2.5 transition-colors',
        selected && 'border-primary bg-accent/30'
      )}
    >
      <Checkbox
        className="mt-0.5"
        checked={selected}
        onCheckedChange={checked => on_toggle(model.id, checked === true)}
      />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="line-clamp-2 text-sm leading-tight font-medium">{model.name}</span>
        <span className="truncate text-xs leading-none text-muted-foreground">{model.id}</span>
      </span>
    </label>
  );
}

function ModelStep({
  models, models_status, models_error, selected_ids, busy,
  on_toggle, on_select_all, on_clear, on_fetch, on_back, on_next, next_disabled, next_hint
}) {
  const [keyword, set_keyword] = useState('');

  const visible = useMemo(() => {
    const text = keyword.trim().toLowerCase();
    if (!text) return [...models];
    return models.filter(model => model.name.toLowerCase().includes(text) || model.id.toLowerCase().includes(text));
  }, [models, keyword]);

  const loading = models_status === 'loading';
  const failed = models_status === 'failed';
  const empty = !loading && !failed && models.length === 0;

  return (
    <StepCard
      title="选择模型"
      description="勾选需要测试的模型，全部模型共用同一套运行参数"
      actions={
        <StepActions
          on_back={on_back}
          primary_label="下一步"
          on_primary={on_next}
          primary_disabled={next_disabled}
          primary_hint={next_hint}
        />
      }
    >
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <div className="relative md:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-8 pl-8 text-xs"
            value={keyword}
            placeholder="搜索模型名称或标识"
            aria-label="搜索模型"
            onChange={event => set_keyword(event.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="flex-1 md:flex-none"
            disabled={loading || visible.length === 0}
            onClick={() => on_select_all(visible.map(model => model.id))}
          >
            全选
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="flex-1 md:flex-none"
            disabled={selected_ids.length === 0}
            onClick={on_clear}
          >
            清空
          </Button>
          <span className="ml-auto shrink-0 text-sm tabular-nums text-muted-foreground md:ml-2">
            已选 {selected_ids.length} / {models.length}
          </span>
        </div>
      </div>
      {loading ? (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(index => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </div>
      ) : null}
      {failed ? (
        <div className="flex flex-col items-start gap-2 rounded-md border border-destructive/40 p-3 md:flex-row md:items-center md:justify-between">
          <p className="text-sm text-destructive">{models_error || '模型列表获取失败'}</p>
          <Button type="button" variant="outline" size="sm" className="w-full md:w-auto" disabled={busy} onClick={on_fetch}>
            <RefreshCw />
            重试
          </Button>
        </div>
      ) : null}
      {empty ? (
        <div className="rounded-md border border-dashed p-4">
          <p className="text-sm text-muted-foreground">尚未获取模型，请返回上一步填写接口地址与密钥后点击「获取模型」。</p>
        </div>
      ) : null}
      {!loading && !failed && models.length > 0 && visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">没有匹配的模型</p>
      ) : null}
      {!loading && !failed && visible.length > 0 ? (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {visible.map(model => (
            <ModelItem
              key={model.id}
              model={model}
              selected={selected_ids.includes(model.id)}
              on_toggle={on_toggle}
            />
          ))}
        </div>
      ) : null}
    </StepCard>
  );
}

export { ModelStep };
