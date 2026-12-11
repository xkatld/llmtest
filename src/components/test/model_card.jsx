import { useMemo, useState } from 'react';
import { Plus, RefreshCw, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

const SORT_OPTIONS = [
  { value: 'default', label: '默认排序' },
  { value: 'name', label: '按名称' },
  { value: 'context_window', label: '按上下文窗口' },
  { value: 'max_output_tokens', label: '按最大输出长度' }
];

const RESERVED_KEYS = ['model', 'messages', 'stream'];

function field_id(model_id, key) {
  return `param-${model_id}-${key}`.replace(/[^\w-]/g, '_');
}

function compare_number(left, right) {
  if (left === right) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  return left - right;
}

function ModelItem({ model, selected, on_toggle }) {
  return (
    <label
      className={cn(
        'flex h-full cursor-pointer items-start gap-2 rounded-md border p-2.5 transition-colors',
        selected && 'border-primary bg-accent/30'
      )}
    >
      <Checkbox
        className="mt-0.5"
        checked={selected}
        onCheckedChange={checked => on_toggle(model.id, checked === true)}
      />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="break-words text-sm leading-tight font-medium md:truncate md:leading-none">{model.name}</span>
        <span className="truncate text-xs leading-none text-muted-foreground">{model.id}</span>
      </span>
    </label>
  );
}

function ParamField({ id, label, value, error, placeholder, on_change, on_remove }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex h-6 items-center gap-1">
        <Label htmlFor={id} className="min-w-0 truncate text-xs leading-none text-muted-foreground">{label}</Label>
        {on_remove ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ml-auto size-6"
            aria-label={`删除参数 ${label}`}
            onClick={on_remove}
          >
            <X />
          </Button>
        ) : null}
      </div>
      <Input
        id={id}
        className="h-8"
        value={value}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        onChange={event => on_change(event.target.value)}
      />
      {error ? <p className="text-xs leading-none text-destructive">{error}</p> : null}
    </div>
  );
}

function ParamRow({ model, values, errors, on_param_change, on_add_param, on_remove_param, on_toggle }) {
  const [new_key, set_new_key] = useState('');
  const [new_value, set_new_value] = useState('');
  const [add_error, set_add_error] = useState('');

  const known = new Set(model.parameters.map(param => param.key));
  const custom_keys = Object.keys(values).filter(key => !known.has(key));

  function add() {
    const key = new_key.trim();
    const value = new_value.trim();
    if (!key) {
      set_add_error('请填写参数名');
      return;
    }
    if (known.has(key) || custom_keys.includes(key)) {
      set_add_error('参数名重复');
      return;
    }
    if (RESERVED_KEYS.includes(key)) {
      set_add_error('参数名不可用');
      return;
    }
    if (!value) {
      set_add_error('请填写参数值');
      return;
    }
    set_add_error('');
    set_new_key('');
    set_new_value('');
    on_add_param(model.id, key, value);
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 truncate text-sm font-medium">{model.name}</span>
        <span className="hidden min-w-0 truncate text-xs text-muted-foreground sm:inline">{model.id}</span>
        <Button type="button" variant="ghost" size="sm" className="ml-auto shrink-0" onClick={() => on_toggle(model.id, false)}>
          移除
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {model.parameters.map(param => (
          <ParamField
            key={param.key}
            id={field_id(model.id, param.key)}
            label={param.label}
            value={values[param.key] ?? ''}
            placeholder={param.default == null ? '未设置' : String(param.default)}
            error={errors[`${model.id}.${param.key}`]}
            on_change={value => on_param_change(model.id, param.key, value)}
          />
        ))}
        {custom_keys.map(key => (
          <ParamField
            key={key}
            id={field_id(model.id, key)}
            label={key}
            value={values[key] ?? ''}
            placeholder="参数值"
            error={errors[`${model.id}.${key}`]}
            on_change={value => on_param_change(model.id, key, value)}
            on_remove={() => on_remove_param(model.id, key)}
          />
        ))}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          className="h-8 sm:w-44"
          value={new_key}
          placeholder="自定义参数名"
          aria-label={`${model.name} 自定义参数名`}
          onChange={event => set_new_key(event.target.value)}
        />
        <Input
          className="h-8 sm:w-44"
          value={new_value}
          placeholder="参数值"
          aria-label={`${model.name} 自定义参数值`}
          onChange={event => set_new_value(event.target.value)}
        />
        <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" onClick={add}>
          <Plus />
          添加参数
        </Button>
        {add_error ? <p className="text-xs leading-none text-destructive">{add_error}</p> : null}
      </div>
    </div>
  );
}

function SelectedParams({ models, selected_ids, parameters, param_errors, on_param_change, on_add_param, on_remove_param, on_toggle }) {
  const selected = models.filter(model => selected_ids.includes(model.id));
  if (!selected.length) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">已选模型参数</span>
        <span className="text-xs tabular-nums text-muted-foreground">{selected.length} 个模型</span>
      </div>
      {selected.map(model => (
        <ParamRow
          key={model.id}
          model={model}
          values={parameters[model.id] ?? {}}
          errors={param_errors}
          on_param_change={on_param_change}
          on_add_param={on_add_param}
          on_remove_param={on_remove_param}
          on_toggle={on_toggle}
        />
      ))}
    </div>
  );
}

function ModelCard({ models, models_status, models_error, selected_ids, parameters, param_errors, busy, on_toggle, on_param_change, on_add_param, on_remove_param, on_select_all, on_clear, on_fetch }) {
  const [keyword, set_keyword] = useState('');
  const [sort, set_sort] = useState('default');

  const visible = useMemo(() => {
    const text = keyword.trim().toLowerCase();
    const filtered = text
      ? models.filter(model => model.name.toLowerCase().includes(text) || model.id.toLowerCase().includes(text))
      : [...models];
    if (sort === 'name') return filtered.sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'));
    if (sort === 'context_window' || sort === 'max_output_tokens') {
      return filtered.sort((left, right) => compare_number(left[sort], right[sort]));
    }
    return filtered;
  }, [models, keyword, sort]);

  const loading = models_status === 'loading';
  const failed = models_status === 'failed';
  const empty = !loading && !failed && models.length === 0;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-4">
        <CardTitle>模型选择</CardTitle>
        <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
          已选 {selected_ids.length} / {models.length}
        </span>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <div className="relative md:flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-8 pl-8 text-xs"
              value={keyword}
              placeholder="搜索模型名称或标识"
              onChange={event => set_keyword(event.target.value)}
            />
          </div>
          <Select value={sort} onValueChange={set_sort}>
            <SelectTrigger size="sm" className="w-full md:w-40" aria-label="排序方式">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map(option => (
                <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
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
            <p className="text-sm text-muted-foreground">尚未获取模型，填写接口地址与密钥后点击上方设置卡片中的「获取模型」。</p>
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
        {!loading && !failed ? (
          <SelectedParams
            models={models}
            selected_ids={selected_ids}
            parameters={parameters}
            param_errors={param_errors}
            on_param_change={on_param_change}
            on_add_param={on_add_param}
            on_remove_param={on_remove_param}
            on_toggle={on_toggle}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

export { ModelCard };
