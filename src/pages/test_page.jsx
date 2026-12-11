import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { normalize_endpoint } from '@/core/provider.js';
import { use_store } from '@/core/use_store.js';
import { ModelCard } from '@/components/test/model_card';
import { PromptCard } from '@/components/test/prompt_card';
import { RunCard } from '@/components/test/run_card';
import { SettingsCard } from '@/components/test/settings_card';

function to_draft(settings) {
  return {
    endpoint: settings.endpoint,
    api_key: '',
    concurrency: String(settings.concurrency),
    remember_key: settings.remember_key,
    prompt: settings.prompt,
    selected_model_ids: [...settings.selected_model_ids],
    model_parameters: { ...settings.model_parameters }
  };
}

function is_positive_integer(raw) {
  const text = String(raw ?? '').trim();
  if (!/^\d+$/.test(text)) return false;
  const number = Number(text);
  return Number.isSafeInteger(number) && number > 0;
}

function validate(draft, models) {
  const errors = { endpoint: '', concurrency: '', params: {} };
  if (!draft.endpoint.trim()) {
    errors.endpoint = '请填写接口地址';
  } else {
    try { normalize_endpoint(draft.endpoint); } catch (error) { errors.endpoint = error.message; }
  }
  if (!is_positive_integer(draft.concurrency)) errors.concurrency = '并发数须为正整数';
  for (const model of models) {
    if (!draft.selected_model_ids.includes(model.id)) continue;
    const entry = draft.model_parameters[model.id] ?? {};
    const known = new Set(model.parameters.map(param => param.key));
    for (const [key, raw_value] of Object.entries(entry)) {
      const raw = String(raw_value ?? '').trim();
      if (known.has(key)) {
        if (raw && !is_positive_integer(raw)) errors.params[`${model.id}.${key}`] = '须为正整数';
      } else if (!raw) {
        errors.params[`${model.id}.${key}`] = '请填写参数值';
      }
    }
  }
  return { errors, valid: !errors.endpoint && !errors.concurrency && Object.keys(errors.params).length === 0 };
}

function build_settings(draft, models) {
  const model_parameters = {};
  for (const [model_id, entry] of Object.entries(draft.model_parameters)) {
    const model = models.find(item => item.id === model_id);
    const known = new Set((model?.parameters ?? []).map(param => param.key));
    const next = { ...entry };
    for (const [key, raw_value] of Object.entries(next)) {
      const raw = String(raw_value ?? '').trim();
      if (!raw) {
        delete next[key];
        continue;
      }
      if (known.has(key)) next[key] = Number(raw);
      else next[key] = /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw;
    }
    if (Object.keys(next).length) model_parameters[model_id] = next;
  }
  return {
    endpoint: draft.endpoint.trim(),
    api_key: draft.api_key,
    concurrency: Number(String(draft.concurrency).trim()),
    prompt: draft.prompt,
    selected_model_ids: [...draft.selected_model_ids],
    model_parameters,
    remember_key: draft.remember_key
  };
}

function TestPage() {
  const { state, save_settings, fetch_models, start_test, retry_run, cancel, clear_key } = use_store();
  const [draft, set_draft] = useState(() => to_draft(state.settings));
  const { errors, valid } = useMemo(() => validate(draft, state.models), [draft, state.models]);

  const update = patch => set_draft(current => ({ ...current, ...patch }));

  function apply_save() {
    if (!valid) {
      toast.error('请先修正表单中的错误');
      return false;
    }
    const next = build_settings(draft, state.models);
    try {
      next.endpoint = normalize_endpoint(next.endpoint);
      const endpoint_changed = next.endpoint !== state.settings.endpoint;
      if (endpoint_changed) {
        next.selected_model_ids = [];
        next.model_parameters = {};
      }
      if (!save_settings(next)) {
        toast.error('设置保存失败');
        return false;
      }
      set_draft(current => ({
        ...current,
        endpoint: next.endpoint,
        api_key: '',
        concurrency: String(next.concurrency),
        selected_model_ids: next.selected_model_ids,
        model_parameters: next.model_parameters
      }));
      return true;
    } catch (error) {
      toast.error(error.message);
      return false;
    }
  }

  const handle_save = () => {
    if (apply_save()) toast.success('设置已保存');
  };

  const handle_fetch = async () => {
    if (!apply_save()) return;
    try { await fetch_models(); } catch { return; }
  };

  const handle_start = async () => {
    if (!apply_save()) return;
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
    try { await start_test(); } catch (error) { toast.error(error.message); }
  };

  const handle_retry = async model_id => {
    if (!apply_save()) return;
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

  const change_param = (model_id, key, value) => {
    set_draft(current => ({
      ...current,
      model_parameters: {
        ...current.model_parameters,
        [model_id]: { ...(current.model_parameters[model_id] ?? {}), [key]: value }
      }
    }));
  };

  const add_param = (model_id, key, value) => change_param(model_id, key, value);

  const remove_param = (model_id, key) => {
    set_draft(current => {
      const entry = { ...(current.model_parameters[model_id] ?? {}) };
      delete entry[key];
      return {
        ...current,
        model_parameters: { ...current.model_parameters, [model_id]: entry }
      };
    });
  };

  const select_all = ids => {
    set_draft(current => ({ ...current, selected_model_ids: [...new Set([...current.selected_model_ids, ...ids])] }));
  };

  const clear_selection = () => update({ selected_model_ids: [] });

  return (
    <div className="flex flex-col gap-6">
      <h1>模型测试</h1>
      <SettingsCard
        draft={draft}
        errors={errors}
        busy={state.busy}
        has_key={state.has_key}
        on_change={update}
        on_clear_key={handle_clear_key}
        on_fetch={handle_fetch}
        on_save={handle_save}
        on_start={handle_start}
        on_cancel={handle_cancel}
      />
      <ModelCard
        models={state.models}
        models_status={state.models_status}
        models_error={state.models_error}
        selected_ids={draft.selected_model_ids}
        parameters={draft.model_parameters}
        param_errors={errors.params}
        busy={state.busy}
        on_toggle={toggle_model}
        on_param_change={change_param}
        on_add_param={add_param}
        on_remove_param={remove_param}
        on_select_all={select_all}
        on_clear={clear_selection}
        on_fetch={handle_fetch}
      />
      <PromptCard value={draft.prompt} on_change={value => update({ prompt: value })} />
      <RunCard runs={state.runs} models={state.models} progress={state.progress} busy={state.busy} on_retry={handle_retry} />
    </div>
  );
}

export { TestPage };
