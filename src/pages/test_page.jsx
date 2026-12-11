import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { normalize_endpoint } from '@/core/provider.js';
import { clone_run_parameters, DEFAULT_RUN_PARAMETERS, validate_run_parameters } from '@/core/settings.js';
import { use_store } from '@/core/use_store.js';
import { Stepper } from '@/components/ui/stepper';
import { ConnectStep } from '@/components/test/connect_step';
import { ModelStep } from '@/components/test/model_step';
import { ParamsStep } from '@/components/test/params_step';
import { ResultStep } from '@/components/test/result_step';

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
    try { normalize_endpoint(draft.endpoint); } catch (error) { errors.endpoint = error.message; }
  }
  return errors;
}

function build_settings(draft, settings) {
  return {
    endpoint: draft.endpoint.trim(),
    api_key: draft.api_key,
    concurrency: concurrency_number(draft.concurrency) ?? settings.concurrency,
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

function TestPage() {
  const { state, save_settings, fetch_models, start_test, retry_run, cancel, clear_key } = use_store();
  const [draft, set_draft] = useState(() => to_draft(state.settings));
  const [step, set_step] = useState('connect');
  const [visited, set_visited] = useState(['connect']);
  const [param_error, set_param_error] = useState('');
  const errors = useMemo(() => validate(draft), [draft]);

  const update = patch => set_draft(current => ({ ...current, ...patch }));

  const go = key => {
    set_step(key);
    set_visited(current => current.includes(key) ? current : [...current, key]);
  };

  const go_back = () => {
    const index = STEPS.findIndex(item => item.key === step);
    if (index > 0) go(STEPS[index - 1].key);
  };

  function apply_save() {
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
    if (!draft.selected_model_ids.length) {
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
    if (!apply_save()) return;
    const ids = state.last_run_model_ids ?? [];
    if (!ids.length) {
      toast.error('没有可重新运行的模型清单');
      return;
    }
    try {
      await start_test(ids);
      update({ selected_model_ids: [] });
    } catch (error) { toast.error(error.message); }
  };

  const handle_retry = async model_id => {
    try { await retry_run(model_id); } catch (error) { toast.error(error.message); }
  };

  const handle_cancel = () => {
    if (!cancel()) toast.error('当前没有可取消的操作');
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

  const no_models = state.models.length === 0;
  const no_selection = draft.selected_model_ids.length === 0;
  const no_prompt = !draft.prompt.trim();

  return (
    <div className="flex flex-col gap-6">
      <h1>模型测试</h1>
      <Stepper steps={STEPS} current={step} visited={visited} onChange={go} />
      {step === 'connect' ? (
        <ConnectStep
          draft={draft}
          errors={errors}
          busy={state.busy}
          has_key={state.has_key}
          models_status={state.models_status}
          models_error={state.models_error}
          models_count={state.models.length}
          on_change={update}
          on_clear_key={handle_clear_key}
          on_fetch={handle_fetch}
          on_next={handle_next}
          next_disabled={no_models || state.busy}
          next_hint={no_models ? '请先获取模型' : ''}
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
          on_concurrency_change={next => update({ concurrency: next })}
          concurrency_error={concurrency_message(draft.concurrency)}
          prompt={draft.prompt}
          on_prompt_change={next => update({ prompt: next })}
          error={param_error}
          on_back={go_back}
          on_start={handle_start}
          start_disabled={no_prompt || state.busy}
          start_hint={no_prompt ? '提示词为空，请先在运行参数中填写提示词' : ''}
        />
      ) : null}
      {step === 'result' ? (
        <ResultStep
          runs={state.runs}
          models={state.models}
          progress={state.progress}
          busy={state.busy}
          on_retry={handle_retry}
          on_cancel={handle_cancel}
          on_back={go_back}
          on_rerun={handle_rerun}
          rerun_disabled={state.busy}
        />
      ) : null}
    </div>
  );
}

export { TestPage };
