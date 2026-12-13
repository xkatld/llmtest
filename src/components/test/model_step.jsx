import { useMemo, useState } from 'react';
import { Boxes, RefreshCw, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { StepActions, StepCard } from '@/components/test/step_card';

function ModelStep({
  models, models_status, models_error, selected_ids, busy,
  on_toggle, on_select_all, on_clear, on_fetch, on_back, on_next, next_disabled, next_hint
}) {
  const [keyword, set_keyword] = useState('');
  const visible = useMemo(() => {
    const text = keyword.trim().toLowerCase();
    if (!text) return models;
    return models.filter(model => model.name.toLowerCase().includes(text) || model.id.toLowerCase().includes(text));
  }, [models, keyword]);
  const selected = new Set(selected_ids);
  const count = models.filter(model => selected.has(model.id)).length;
  const loading = models_status === 'loading';
  const failed = models_status === 'failed';

  return (
    <StepCard
      title="可用模型"
      icon={Boxes}
      status={<span className="text-sm text-primary" role="status">已选 {count} / {models.length}</span>}
      actions={
        <StepActions on_back={on_back} primary_label="下一步" on_primary={on_next}
          primary_disabled={next_disabled} primary_hint={next_hint} />
      }
    >
      <div>
        <div className="lab-input">
          <Search />
          <Input className="pr-11" value={keyword} placeholder="搜索模型名称或标识" aria-label="搜索模型"
            onChange={event => set_keyword(event.target.value)} />
          {keyword && <Button variant="ghost" size="icon" aria-label="清空搜索" onClick={() => set_keyword('')}><X /></Button>}
        </div>
        <div className="flex items-center gap-1 pt-1">
          <span className="mr-auto text-xs text-muted-foreground">{keyword.trim() ? `匹配 ${visible.length} 项` : '可多选'}</span>
          <Button variant="ghost" className="h-10 px-2 text-primary" disabled={loading || !visible.length}
            onClick={() => on_select_all(visible.map(model => model.id))}>全选</Button>
          <Button variant="ghost" className="h-10 px-2" disabled={!selected_ids.length} onClick={on_clear}>清空</Button>
        </div>
        {failed && (
          <div className="flex flex-wrap items-center justify-between gap-2 py-2">
            <p className="text-destructive" role="alert">{models_error || '模型列表获取失败'}</p>
            {models.length > 0 && <p className="text-muted-foreground">当前显示上次获取的模型</p>}
            <Button variant="outline" disabled={busy} onClick={on_fetch}><RefreshCw />重试</Button>
          </div>
        )}
        {loading ? (
          <div className="grid gap-2 sm:grid-cols-2" role="status" aria-label="正在获取模型">
            {[0, 1, 2, 3].map(index => <Skeleton key={index} className="h-14 w-full" />)}
          </div>
        ) : visible.length ? (
          <div className="lab-models">
            {visible.map(model => (
              <label key={model.id} data-selected={selected.has(model.id)}>
                <Checkbox className="size-5" checked={selected.has(model.id)}
                  onCheckedChange={checked => on_toggle(model.id, checked === true)} />
                <span className="min-w-0 font-medium">
                  {model.name}
                  {model.id !== model.name && <span className="block text-xs font-normal text-muted-foreground">{model.id}</span>}
                </span>
              </label>
            ))}
          </div>
        ) : !failed && (
          <p className="py-4 text-center text-muted-foreground">{models.length ? '没有匹配的模型' : '请返回连接设置获取模型'}</p>
        )}
      </div>
    </StepCard>
  );
}

export { ModelStep };
