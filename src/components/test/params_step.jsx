import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { StepActions, StepCard } from '@/components/test/step_card';
import {
  CONTEXT_WINDOW_OPTIONS, COUNT_FIELDS, DEFAULT_RUN_PARAMETERS, MAX_OUTPUT_OPTIONS, MAX_RUNS, REASONING_OPTIONS, RESERVED_PARAM_KEYS
} from '@/core/settings.js';

const TYPE_OPTIONS = [
  { label: '字符串', value: 'string' },
  { label: '数字', value: 'number' },
  { label: '布尔', value: 'boolean' }
];

const BOOLEAN_OPTIONS = [
  { label: 'true', value: 'true' },
  { label: 'false', value: 'false' }
];

const NUMBER_PATTERN = /^-?\d+(?:\.\d+)?$/;

function FieldError({ message }) {
  if (!message) return null;
  return <p className="text-xs leading-none text-destructive">{message}</p>;
}

function value_type(value) {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  return 'string';
}

function rows_from(custom) {
  const source = custom && typeof custom === 'object' && !Array.isArray(custom) ? custom : {};
  return Object.entries(source).map(([key, value]) => ({
    key, type: value_type(value), raw: String(value), touched: true
  }));
}

function row_value(row) {
  const text = row.raw.trim();
  if (row.type === 'boolean') return row.raw === 'true';
  if (row.type === 'number') return NUMBER_PATTERN.test(text) ? Number(text) : Number.NaN;
  return row.raw;
}

function build_custom(rows) {
  const custom = {};
  for (const row of rows) custom[row.key.trim()] = row_value(row);
  return custom;
}

function row_message(row, rows) {
  const key = row.key.trim();
  if (!key) return '键名不能为空';
  if (rows.filter(item => item.key.trim() === key).length > 1) return '键名重复';
  if (RESERVED_PARAM_KEYS.includes(key)) return '与内置字段冲突';
  if (row.type === 'number' && !NUMBER_PATTERN.test(row.raw.trim())) return '值须为数字';
  return '';
}

function OptionSelect({ id, label, value, options, on_change }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={String(value)} onValueChange={next => on_change(next)}>
        <SelectTrigger id={id} className="h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(option => (
            <SelectItem key={option.value} value={String(option.value)}>{option.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ParamsStep({
  value, onChange, concurrency, on_concurrency_change, concurrency_error,
  counts, on_counts_change, plan, model_count,
  prompt, on_prompt_change, error, on_back, on_start, start_disabled, start_hint
}) {
  const next_id = useRef(0);
  const [rows, set_rows] = useState(() => rows_from(value?.custom).map(row => ({ ...row, id: next_id.current++ })));
  const [submitted, set_submitted] = useState(false);

  const base = {
    context_window: value?.context_window ?? DEFAULT_RUN_PARAMETERS.context_window,
    max_output_tokens: value?.max_output_tokens ?? DEFAULT_RUN_PARAMETERS.max_output_tokens,
    reasoning_effort: value?.reasoning_effort ?? DEFAULT_RUN_PARAMETERS.reasoning_effort,
    stream: value?.stream === true
  };

  const emit = next_rows => {
    set_rows(next_rows);
    onChange({ ...base, custom: build_custom(next_rows) });
  };

  const change_field = (field, next) => onChange({ ...base, [field]: next, custom: build_custom(rows) });

  const change_row = (id, patch) => emit(rows.map(row => (row.id === id ? { ...row, ...patch, touched: true } : row)));

  const change_type = (id, type) => change_row(id, { type, raw: type === 'boolean' ? 'true' : '' });

  const add_row = () => emit([...rows, { id: next_id.current++, key: '', type: 'string', raw: '', touched: false }]);

  const remove_row = id => emit(rows.filter(row => row.id !== id));

  const handle_start = () => {
    set_submitted(true);
    if (rows.some(row => row_message(row, rows))) return;
    on_start();
  };

  return (
    <StepCard
      title="运行参数"
      description="全部模型共用同一套运行参数"
      actions={
        <StepActions
          on_back={on_back}
          primary_label="开始运行"
          on_primary={handle_start}
          primary_disabled={start_disabled}
          primary_hint={start_hint}
        />
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <OptionSelect
          id="param-context-window"
          label="上下文窗口"
          value={base.context_window}
          options={CONTEXT_WINDOW_OPTIONS}
          on_change={next => change_field('context_window', Number(next))}
        />
        <OptionSelect
          id="param-max-output"
          label="最大输出"
          value={base.max_output_tokens}
          options={MAX_OUTPUT_OPTIONS}
          on_change={next => change_field('max_output_tokens', Number(next))}
        />
        <OptionSelect
          id="param-reasoning"
          label="思考等级"
          value={base.reasoning_effort}
          options={REASONING_OPTIONS}
          on_change={next => change_field('reasoning_effort', next)}
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor="param-concurrency">并发数</Label>
          <Input
            id="param-concurrency"
            type="number"
            min={1}
            max={8}
            step={1}
            inputMode="numeric"
            className="h-9"
            value={concurrency}
            aria-invalid={Boolean(concurrency_error)}
            onChange={event => on_concurrency_change(event.target.value)}
          />
          <FieldError message={concurrency_error} />
          <p className="text-xs leading-none text-muted-foreground">实际同时运行条数不超过并发数与全局上限 8 的较小值</p>
        </div>
        {Object.entries(COUNT_FIELDS).map(([field, label]) => (
          <div key={field} className="flex flex-col gap-2">
            <Label htmlFor={field}>{label}</Label>
            <Input id={field} type="number" min={1} max={MAX_RUNS} step={1} inputMode="numeric" className="h-9"
              value={counts[field]} aria-invalid={plan.field === field}
              onChange={event => on_counts_change({ [field]: event.target.value })} />
            <FieldError message={plan.field === field ? plan.error : ''} />
            {field === 'batch_size' ? (
              <p className="text-xs leading-none text-muted-foreground">仅用于把运行条目分组标记，不影响并行度</p>
            ) : null}
          </div>
        ))}
        <div className="flex flex-col gap-2">
          <div className="flex h-9 items-center gap-2">
            <Switch
              id="param-stream"
              checked={base.stream}
              onCheckedChange={next => change_field('stream', next === true)}
            />
            <Label htmlFor="param-stream">流式输出</Label>
          </div>
          <p className="text-xs leading-none text-muted-foreground">边生成边接收，接口需支持流式</p>
        </div>
        <div className="flex flex-col gap-2 md:col-span-2">
          <div role="status" className="text-sm tabular-nums">
            {plan.error ? <FieldError message={plan.field ? '' : plan.error} /> : (
              <>预计执行总次数：{plan.total} 次 · {model_count} 个模型 × 每个 {plan.repeat_count} 次 · 上限 {MAX_RUNS} 次</>
            )}
          </div>
          <Label>自定义参数</Label>
          {rows.length === 0 ? (
            <p className="text-xs leading-none text-muted-foreground">暂无自定义参数</p>
          ) : (
            <div className="flex flex-col gap-2">
              {rows.map((row, index) => {
                const message = row.touched || submitted ? row_message(row, rows) : '';
                return (
                  <div key={row.id} className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-start gap-2">
                      <Input
                        className="h-9 min-w-0 flex-[1.5] basis-36"
                        value={row.key}
                        placeholder="参数名"
                        aria-label={`自定义参数 ${index + 1} 键名`}
                        aria-invalid={Boolean(message)}
                        onChange={event => change_row(row.id, { key: event.target.value })}
                      />
                      <Select value={row.type} onValueChange={next => change_type(row.id, next)}>
                        <SelectTrigger className="h-9 w-full shrink-0 sm:w-24" aria-label={`自定义参数 ${index + 1} 类型`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TYPE_OPTIONS.map(option => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {row.type === 'boolean' ? (
                        <Select value={row.raw === 'false' ? 'false' : 'true'} onValueChange={next => change_row(row.id, { raw: next })}>
                          <SelectTrigger className="h-9 min-w-0 flex-1 basis-32" aria-label={`自定义参数 ${index + 1} 值`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {BOOLEAN_OPTIONS.map(option => (
                              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          className="h-9 min-w-0 flex-1 basis-32"
                          value={row.raw}
                          placeholder={row.type === 'number' ? '数字' : '字符串'}
                          aria-label={`自定义参数 ${index + 1} 值`}
                          aria-invalid={Boolean(message)}
                          onChange={event => change_row(row.id, { raw: event.target.value })}
                        />
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-9 shrink-0"
                        aria-label={`删除自定义参数 ${index + 1}`}
                        onClick={() => remove_row(row.id)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    <FieldError message={message} />
                  </div>
                );
              })}
            </div>
          )}
          <FieldError message={error} />
          <Button type="button" variant="outline" className="w-full self-start md:w-auto" onClick={add_row}>
            <Plus />
            添加参数
          </Button>
        </div>
        <div className="flex flex-col gap-2 md:col-span-2">
          <Label htmlFor="param-prompt">提示词</Label>
          <Textarea
            id="param-prompt"
            value={prompt}
            placeholder="描述要生成的页面"
            onChange={event => on_prompt_change(event.target.value)}
          />
        </div>
      </div>
    </StepCard>
  );
}

export { ParamsStep };
