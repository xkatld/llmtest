import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, History, RefreshCw, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { normalize_endpoint } from '@/core/provider.js';
import { clone_run_parameters, COUNT_FIELDS, DEFAULT_RUN_PARAMETERS, execution_plan, validate_run_parameters } from '@/core/settings.js';
import { use_store } from '@/core/use_store.js';
import { Stepper } from '@/components/ui/stepper';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConnectStep } from '@/components/test/connect_step';
import { ModelStep } from '@/components/test/model_step';
import { ParamsStep } from '@/components/test/params_step';
import { ResultStep, TASK_STATUS } from '@/components/test/result_step';
import '@/styles/lab.css';

const STEPS = [
  { key: 'connect', label: '连接接口' },
  { key: 'models', label: '选择模型' },
  { key: 'params', label: '运行参数' },
  { key: 'result', label: '运行结果' }
];

const MIN_CONCURRENCY = 1;
const MAX_CONCURRENCY = 8;

function to_run_parameters(settings) {
  const source = settings?.run_parameters;
  return validate_run_parameters(source) === null
    ? clone_run_parameters(source)
    : clone_run_parameters(DEFAULT_RUN_PARAMETERS);
}

function to_draft(settings) {
  return {
    endpoint: settings.endpoint ?? '',
    api_key: '',
    concurrency: String(settings.concurrency ?? 1),
    ...Object.fromEntries(Object.keys(COUNT_FIELDS).map(field => [field, String(settings[field] ?? 1)])),
    remember_key: settings.remember_key === true,
    prompt: settings.prompt ?? '',
    selected_model_ids: [...(settings.selected_model_ids ?? [])],
    run_parameters: to_run_parameters(settings)
  };
}

function concurrency_number(raw) {
  const text = String(raw ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < MIN_CONCURRENCY || number > MAX_CONCURRENCY) return null;
  return number;
}

function concurrency_message(raw) {
  return concurrency_number(raw) === null ? `并发数须为 ${MIN_CONCURRENCY} 到 ${MAX_CONCURRENCY} 的整数` : '';
}

function validate(draft) {
  const errors = { endpoint: '' };
  if (!draft.endpoint.trim()) {
    errors.endpoint = '请填写接口地址';
  } else {
    try { errors.normalized = normalize_endpoint(draft.endpoint); } catch (error) { errors.endpoint = error.message; }
  }
  return errors;
}

function build_settings(draft, settings) {
  return {
    endpoint: draft.endpoint.trim(),
    api_key: draft.api_key,
    concurrency: concurrency_number(draft.concurrency) ?? settings.concurrency,
    ...execution_plan(draft, draft.selected_model_ids.length).counts,
    prompt: draft.prompt,
    selected_model_ids: [...draft.selected_model_ids],
    run_parameters: draft.run_parameters,
    remember_key: draft.remember_key
  };
}

function next_key(key) {
  const index = STEPS.findIndex(item => item.key === key);
  return STEPS[index + 1]?.key ?? null;
}

function TaskLookup({ task_id, busy, on_restore }) {
  const [value, set_value] = useState(task_id);
  return (
    <form className="flex min-w-0 items-center gap-2" onSubmit={event => {
      event.preventDefault();
      if (!busy && value.trim()) on_restore(value.trim());
    }}>
      <Input aria-label="任务编号" placeholder="输入任务编号" value={value} disabled={busy}
        spellCheck={false} autoComplete="off" onChange={event => set_value(event.target.value)} />
      <Button type="submit" className="h-11 px-3" disabled={busy || !value.trim()}>
        <RotateCcw />恢复任务
      </Button>
    </form>
  );
}

function TaskHistory({ state, on_load, on_restore }) {
  const history_ref = useRef(null);
  const restore = id => {
    history_ref.current.open = false;
    on_restore(id);
  };
  return (
    <details className="lab-history" ref={history_ref}>
      <summary>
        <History size={19} />任务历史与恢复
        <span className={state.history_error ? 'text-destructive' : ''}>
          {state.history_loading ? '加载中' : state.history_error ? '加载失败' : `${state.history.length} 条`}
        </span>
        <ChevronDown size={16} />
      </summary>
      <div className="lab-history-fields">
        <div className="flex min-w-0 items-center gap-2">
          <select className="min-w-0 flex-1 px-2"
            aria-label="当前会话任务历史" value="" disabled={state.busy || !state.history.length}
            onChange={event => { if (event.target.value) restore(event.target.value); }}>
            <option value="">{state.history_loading ? '正在获取任务历史' : state.history.length ? '选择本次会话的任务' : '本次会话暂无任务'}</option>
            {state.history.map(task => (
              <option key={task.id} value={task.id}>
                {task.id} · {TASK_STATUS[task.status] ?? task.status}
                {task.progress ? ` · ${task.progress.done} / ${task.progress.total}` : ''}
              </option>
            ))}
          </select>
          <Button type="button" variant="outline" size="icon" aria-label="刷新任务历史" title="刷新任务历史"
            className="size-11" disabled={state.history_loading} onClick={on_load}>
            <RefreshCw className={state.history_loading ? 'animate-spin' : ''} />
          </Button>
        </div>
        <TaskLookup key={state.task_id} task_id={state.task_id} busy={state.busy} on_restore={restore} />
        {state.history_error ? <p className="col-span-full text-sm text-destructive" role="alert">任务历史：{state.history_error}</p> : null}
      </div>
    </details>
  );
}

function TestPage() {
  const { state, save_settings, fetch_models, start_test, retry_run, restore_task, cancel, clear_key,
    load_history, load_result, retry_submission, resume_task, retry_archives, reconnect, take_task_jump } = use_store();
  const [draft, set_draft] = useState(() => to_draft(state.settings));
  const [step, set_step] = useState(state.task_id ? 'result' : 'connect');
  const page_ref = useRef(null);
  const [visited, set_visited] = useState(state.task_id ? ['connect', 'result'] : ['connect']);
  const initial_task = useRef(state.busy || state.pending_submission ? '' : state.task_id);
  const [param_error, set_param_error] = useState('');
  const errors = useMemo(() => validate(draft), [draft]);
  const model_count = state.models.filter(model => draft.selected_model_ids.includes(model.id)).length;
  const plan = execution_plan(draft, model_count);

  useEffect(() => {
    load_history();
    window.addEventListener('online', load_history);
    return () => window.removeEventListener('online', load_history);
  }, [load_history]);

  useEffect(() => {
    const jump = take_task_jump();
    const id = jump?.id || initial_task.current;
    initial_task.current = '';
    if (!id) return;
    go('result');
    (async () => {
      try {
        await restore_task(id);
        if (jump?.action === 'rerun') await retry_run();
      } catch (error) {
        toast.error(error.message);
      }
    })();
  }, [restore_task, retry_run, take_task_jump]);

  const update = patch => set_draft(current => ({ ...current, ...patch }));

  const go = key => {
    page_ref.current?.closest('.station-scroll')?.scrollTo({ top: 0 });
    set_step(key);
    set_visited(current => current.includes(key) ? current : [...current, key]);
  };

  const go_back = () => {
    if (step === 'result' && (!state.models.length || endpoint_changed)) return go('connect');
    const index = STEPS.findIndex(item => item.key === step);
    if (index > 0) go(STEPS[index - 1].key);
  };

  function apply_save() {
    if (plan.error) {
      toast.error(plan.error);
      return false;
    }
    if (errors.endpoint) {
      toast.error(errors.endpoint);
      return false;
    }
    const parameter_error = validate_run_parameters(draft.run_parameters);
    if (parameter_error) {
      set_param_error(parameter_error);
      toast.error(parameter_error);
      return false;
    }
    const next = build_settings(draft, state.settings);
    try {
      next.endpoint = normalize_endpoint(next.endpoint);
      if (next.endpoint !== state.settings.endpoint) next.selected_model_ids = [];
      if (!save_settings(next)) {
        toast.error('设置保存失败');
        return false;
      }
      set_draft(current => ({
        ...current,
        endpoint: next.endpoint,
        api_key: '',
        selected_model_ids: next.selected_model_ids
      }));
      return true;
    } catch (error) {
      toast.error(error.message);
      return false;
    }
  }

  const handle_next = () => {
    if (step === 'models' && plan.error) return go('params');
    if (!apply_save()) return;
    const target = next_key(step);
    if (target) go(target);
  };

  const handle_fetch = async () => {
    if (!apply_save()) return;
    try { await fetch_models(); } catch { return; }
  };

  const handle_start = async () => {
    if (!state.models.length) {
      toast.error('请先获取模型');
      return;
    }
    if (!model_count) {
      toast.error('请至少选择一个模型');
      return;
    }
    if (!draft.prompt.trim()) {
      toast.error('请填写提示词');
      return;
    }
    const parameter_error = validate_run_parameters(draft.run_parameters);
    if (parameter_error) {
      set_param_error(parameter_error);
      toast.error(parameter_error);
      return;
    }
    const limit_error = concurrency_message(draft.concurrency);
    if (limit_error) {
      set_param_error(limit_error);
      toast.error(limit_error);
      return;
    }
    set_param_error('');
    if (!apply_save()) return;
    go('result');
    try {
      await start_test();
      update({ selected_model_ids: [] });
    } catch (error) { toast.error(error.message); }
  };

  const handle_rerun = async () => {
    try { await retry_run(); } catch (error) { toast.error(error.message); }
  };

  const handle_resubmit = async () => {
    go('result');
    try { await retry_submission(); } catch (error) { toast.error(error.message); }
  };

  const handle_restore = async id => {
    go('result');
    try { await restore_task(id); } catch (error) { toast.error(error.message); }
  };

  const handle_resume = async api_key => {
    try { await resume_task(api_key); } catch (error) { toast.error(error.message); }
  };

  const handle_retry = async run_id => {
    try { await retry_run(run_id); } catch (error) { toast.error(error.message); }
  };

  const handle_cancel = async () => {
    try {
      if (!await cancel()) toast.error('当前没有可取消的操作');
    } catch (error) { toast.error(error.message); }
  };

  const handle_clear_key = () => {
    if (state.busy) {
      toast.error('运行中不可清除密钥');
      return;
    }
    try {
      if (!clear_key()) {
        toast.error('密钥清除失败');
        return;
      }
      update({ api_key: '', remember_key: false });
      toast.success('密钥已清除');
    } catch (error) {
      toast.error(error.message);
    }
  };

  const toggle_model = (model_id, checked) => {
    set_draft(current => ({
      ...current,
      selected_model_ids: checked
        ? [...new Set([...current.selected_model_ids, model_id])]
        : current.selected_model_ids.filter(id => id !== model_id)
    }));
  };

  const select_all = ids => {
    set_draft(current => ({ ...current, selected_model_ids: [...new Set([...current.selected_model_ids, ...ids])] }));
  };

  const clear_selection = () => update({ selected_model_ids: [] });

  const endpoint_changed = errors.normalized !== state.settings.endpoint;
  const available_steps = endpoint_changed ? visited.filter(key => key === 'connect' || key === 'result') : visited;
  const no_selection = model_count === 0;
  const no_prompt = !draft.prompt.trim();

  return (
    <div className="lab-page" ref={page_ref}>
      <Stepper steps={STEPS} current={step} visited={available_steps} onChange={go} />
      {state.pending_archives > 0 ? (
        <div className="lab-notice" role="alert">
          {state.pending_archives} 条结果尚未写入本地，请在刷新前重试
          <Button type="button" variant="outline" size="sm" onClick={retry_archives}><RotateCcw />重试归档</Button>
        </div>
      ) : null}
      {state.pending_submission && !state.busy ? (
        <div className="lab-notice" role="status">
          上次提交结果未知
          <Button type="button" variant="outline" size="sm" onClick={handle_resubmit}><RotateCcw />重试原提交</Button>
        </div>
      ) : null}
      {state.reconnecting ? (
        <div className="lab-notice" role="status">
          {state.cancel_pending ? '取消请求待重试，正在自动重连' : state.task_error}
          <Button type="button" size="sm" variant="outline" onClick={reconnect}><RefreshCw />立即重连</Button>
          {state.tracking ? (
            <Button type="button" size="sm" variant="outline" onClick={() => go('result')}>查看任务</Button>
          ) : <Button type="button" size="sm" variant="outline" onClick={handle_cancel}>停止重试</Button>}
        </div>
      ) : null}
      {step === 'connect' ? (
        <ConnectStep
          draft={draft}
          endpoint_error={errors.endpoint}
          busy={state.busy}
          has_key={state.has_key && !endpoint_changed}
          models_status={endpoint_changed ? 'idle' : state.models_status}
          models_error={state.models_error}
          models_count={endpoint_changed ? 0 : state.models.length}
          on_change={update}
          on_clear_key={handle_clear_key}
          on_fetch={handle_fetch}
          on_cancel={handle_cancel}
          on_next={handle_next}
        />
      ) : null}
      {step === 'models' ? (
        <ModelStep
          models={state.models}
          models_status={state.models_status}
          models_error={state.models_error}
          selected_ids={draft.selected_model_ids}
          busy={state.busy}
          on_toggle={toggle_model}
          on_select_all={select_all}
          on_clear={clear_selection}
          on_fetch={handle_fetch}
          on_back={go_back}
          on_next={handle_next}
          next_disabled={no_selection || state.busy}
          next_hint={no_selection ? '请至少选择一个模型' : ''}
        />
      ) : null}
      {step === 'params' ? (
        <ParamsStep
          value={draft.run_parameters}
          onChange={next => { set_param_error(''); update({ run_parameters: next }); }}
          concurrency={draft.concurrency}
          counts={draft}
          plan={plan}
          model_count={model_count}
          on_counts_change={update}
          on_concurrency_change={next => update({ concurrency: next })}
          concurrency_error={concurrency_message(draft.concurrency)}
          prompt={draft.prompt}
          on_prompt_change={next => update({ prompt: next })}
          error={param_error}
          on_back={go_back}
          on_start={handle_start}
          start_disabled={no_prompt || state.busy || no_selection || Boolean(plan.error)}
          start_hint={plan.error || (no_selection ? '请至少选择一个模型' : no_prompt ? '提示词为空，请先在运行参数中填写提示词' : '')}
        />
      ) : null}
      {step === 'result' ? (
        <ResultStep
          key={state.task_id}
          task_id={state.task_id}
          task_status={state.task_status}
          task_endpoint={state.task_endpoint}
          on_resume={handle_resume}
          task_error={state.reconnecting ? '' : state.task_error}
          task_notice={state.task_notice}
          tracking={state.tracking}
          cancelling={state.cancelling}
          pending_submission={state.pending_submission}
          runs={state.runs}
          models={state.models}
          progress={state.progress}
          busy={state.busy}
          on_retry={handle_retry}
          on_load={load_result}
          on_cancel={handle_cancel}
          on_back={go_back}
          on_rerun={handle_rerun}
          rerun_disabled={state.busy || !state.last_run_model_ids.length}
        />
      ) : null}
      <TaskHistory state={state} on_load={load_history} on_restore={handle_restore} />
    </div>
  );
}

export { TestPage };
