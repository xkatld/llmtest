import { useSyncExternalStore } from 'react';
import { create_store } from './store.js';

const store = create_store();
const listeners = new Set();
let snapshot = store.get_state();

store.subscribe(() => {
  snapshot = store.get_state();
  for (const listener of [...listeners]) listener();
});

function subscribe(listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function get_snapshot() {
  return snapshot;
}

export function use_store() {
  const state = useSyncExternalStore(subscribe, get_snapshot, get_snapshot);
  return {
    state,
    save_settings: store.save_settings,
    fetch_models: store.fetch_models,
    start_test: store.start_test,
    retry_run: store.retry_run,
    restore_task: store.restore_task,
    resume_task: store.resume_task,
    retry_archives: store.retry_archives,
    load_history: store.load_history,
    load_result: store.load_result,
    load_task_list: store.load_task_list,
    delete_task: store.delete_task,
    cancel_task: store.cancel_task,
    open_task: store.open_task,
    take_task_jump: store.take_task_jump,
    retry_submission: store.retry_submission,
    reconnect: store.reconnect,
    cancel: store.cancel,
    clear_key: store.clear_key,
    remove_work: store.remove_work,
    remove_works: store.remove_works,
    rename_work: store.rename_work,
    clear_works: store.clear_works
  };
}
