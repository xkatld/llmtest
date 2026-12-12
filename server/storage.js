import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const FINAL_STATUSES = new Set(['success', 'failed', 'partial', 'cancelled']);

export function open_storage(filename) {
  mkdirSync(dirname(filename), { recursive: true });
  const database = new DatabaseSync(filename);
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY, status TEXT NOT NULL, settings TEXT NOT NULL,
      created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT
    );
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id),
      model_id TEXT NOT NULL, repeat_index INTEGER NOT NULL, batch_index INTEGER NOT NULL,
      status TEXT NOT NULL, received INTEGER NOT NULL DEFAULT 0,
      html TEXT, error TEXT, duration_ms INTEGER, started_at TEXT, finished_at TEXT, phase TEXT
    );
    CREATE INDEX IF NOT EXISTS runs_task ON runs(task_id, status);
    CREATE TABLE IF NOT EXISTS tombstones (
      owner TEXT NOT NULL, idempotency_key TEXT NOT NULL, request_hash TEXT, deleted_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS tombstones_submission ON tombstones(owner, idempotency_key);
  `);

  function transaction(action) {
    database.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      database.exec('COMMIT');
      return result;
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }

  transaction(() => {
    const columns = new Set(database.prepare('PRAGMA table_info(tasks)').all().map(column => column.name));
    for (const name of ['owner', 'idempotency_key', 'request_hash']) {
      if (!columns.has(name)) database.exec(`ALTER TABLE tasks ADD COLUMN ${name} TEXT`);
    }
    const run_columns = new Set(database.prepare('PRAGMA table_info(runs)').all().map(column => column.name));
    if (!run_columns.has('stream_done')) database.exec('ALTER TABLE runs ADD COLUMN stream_done INTEGER');
    if (!run_columns.has('finish_reason')) database.exec('ALTER TABLE runs ADD COLUMN finish_reason TEXT');
    if (!run_columns.has('error_type')) database.exec('ALTER TABLE runs ADD COLUMN error_type TEXT');
    if (!run_columns.has('phase')) database.exec('ALTER TABLE runs ADD COLUMN phase TEXT');
    database.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS tasks_submission ON tasks(owner, idempotency_key);
      CREATE INDEX IF NOT EXISTS tasks_history ON tasks(owner);
    `);
  });

  const submission = database.prepare('SELECT id, status, request_hash FROM tasks WHERE owner = ? AND idempotency_key = ?');
  const tombstone = database.prepare('SELECT request_hash FROM tombstones WHERE owner = ? AND idempotency_key = ?');
  const insert_tombstone = database.prepare(`INSERT OR REPLACE INTO tombstones(owner, idempotency_key, request_hash, deleted_at)
    VALUES (?, ?, ?, ?)`);
  const insert_task = database.prepare(`INSERT INTO tasks(id, status, settings, created_at, owner, idempotency_key, request_hash)
    VALUES (?, 'queued', ?, ?, ?, ?, ?)`);
  const insert_run = database.prepare(`INSERT INTO runs(id, task_id, model_id, repeat_index, batch_index, status)
    VALUES (?, ?, ?, ?, ?, 'queued')`);
  const start_task = database.prepare("UPDATE tasks SET status = 'running', started_at = COALESCE(started_at, ?) WHERE id = ? AND status = 'queued'");
  const unstarted = "status = 'queued' AND started_at IS NULL AND finished_at IS NULL AND received = 0";
  const start_run = database.prepare(`UPDATE runs SET status = 'running', started_at = ?, received = 0, phase = 'waiting'
    WHERE task_id = ? AND id = ? AND ${unstarted}`);
  const progress = database.prepare("UPDATE runs SET received = ?, phase = ? WHERE id = ? AND status = 'running'");
  const finish_run = database.prepare(`UPDATE runs SET status = ?, html = ?, error = ?, received = ?,
    duration_ms = ?, finished_at = ?, stream_done = ?, finish_reason = ?, error_type = ?, phase = NULL WHERE id = ? AND status = 'running'`);
  const finish_task = database.prepare(`UPDATE tasks SET status = CASE
      WHEN ? = 'cancelled' THEN 'cancelled'
      WHEN NOT EXISTS (SELECT 1 FROM runs WHERE task_id = tasks.id AND status = 'success') THEN 'failed'
      WHEN EXISTS (SELECT 1 FROM runs WHERE task_id = tasks.id AND status = 'failed') THEN 'partial'
      ELSE 'success' END, finished_at = ?
    WHERE id = ? AND status IN ('queued', 'running', 'paused')
      AND NOT EXISTS (SELECT 1 FROM runs WHERE task_id = tasks.id AND status IN ('queued', 'running'))`);
  const stop_runs = database.prepare(`UPDATE runs SET status = ?, error = ?, finished_at = ?, phase = NULL
    WHERE task_id = ? AND status IN ('queued', 'running')`);
  const summary = `tasks.id, status, created_at, started_at, finished_at,
    (SELECT count(*) FROM runs WHERE task_id = tasks.id) AS total,
    (SELECT count(*) FROM runs WHERE task_id = tasks.id AND status NOT IN ('queued', 'running')) AS done,
    (SELECT count(*) FROM runs WHERE task_id = tasks.id AND status = 'success') AS success,
    (SELECT count(*) FROM runs WHERE task_id = tasks.id AND status = 'failed') AS failed,
    (SELECT count(*) FROM runs WHERE task_id = tasks.id AND status = 'cancelled') AS cancelled,
    (SELECT count(DISTINCT model_id) FROM runs WHERE task_id = tasks.id) AS model_count FROM tasks`;
  const list = database.prepare(`SELECT ${summary} WHERE owner = ?
    ORDER BY tasks.created_at DESC, tasks.rowid DESC LIMIT ? OFFSET ?`);
  const count_tasks = database.prepare('SELECT count(*) AS total FROM tasks WHERE owner = ?');
  const removable = database.prepare('SELECT status, idempotency_key, request_hash FROM tasks WHERE owner = ? AND id = ?');
  const delete_runs = database.prepare('DELETE FROM runs WHERE task_id = ?');
  const delete_task = database.prepare('DELETE FROM tasks WHERE owner = ? AND id = ?');
  const detail = database.prepare(`SELECT settings, ${summary} WHERE owner = ? AND tasks.id = ?`);
  const snapshot = database.prepare(`SELECT ${summary} WHERE owner = ? AND tasks.id = ?`);
  const runs = database.prepare('SELECT * FROM runs WHERE task_id = ? ORDER BY rowid');
  const result = database.prepare(`SELECT runs.* FROM runs JOIN tasks ON tasks.id = runs.task_id
    WHERE tasks.owner = ? AND tasks.id = ? AND runs.id = ?`);
  const run_progress = database.prepare(`SELECT id, model_id, repeat_index, batch_index, status, received, duration_ms,
    started_at, finished_at, stream_done, finish_reason, error_type, phase FROM runs WHERE task_id = ? ORDER BY rowid`);
  const resume_info = database.prepare('SELECT status, settings, request_hash FROM tasks WHERE owner = ? AND id = ?');
  const pending = database.prepare(`SELECT id, model_id, repeat_index, batch_index FROM runs
    WHERE task_id = ? AND ${unstarted} ORDER BY rowid`);
  const resume = database.prepare(`UPDATE tasks SET status = 'queued' WHERE id = ? AND owner = ? AND status = 'paused'
    AND EXISTS (SELECT 1 FROM runs WHERE task_id = tasks.id AND ${unstarted})`);

  function stop(id, status, message) {
    const now = new Date().toISOString();
    transaction(() => {
      stop_runs.run(status, message, now, id);
      finish_task.run(status, now, id);
    });
  }

  function recover() {
    return transaction(() => {
      const now = new Date().toISOString();
      const interrupted = database.prepare(`UPDATE runs SET status = 'failed', error = '服务中断，请求结果未知，未重试',
        finished_at = ?, phase = NULL WHERE task_id = ? AND status IN ('running', 'queued') AND NOT (${unstarted})`);
      const pause = database.prepare("UPDATE tasks SET status = 'paused' WHERE id = ? AND status IN ('queued', 'running')");
      const candidates = database.prepare(`SELECT id, owner, settings, request_hash FROM tasks
        WHERE status IN ('queued', 'running', 'paused') ORDER BY rowid`).all();
      const recoverable = [];
      for (const task of candidates) {
        interrupted.run(now, task.id);
        if (!task.owner) stop_runs.run('failed', '旧任务缺少会话信息', now, task.id);
        if (finish_task.run('failed', now, task.id).changes) continue;
        pause.run(task.id);
        recoverable.push({ ...task, settings: JSON.parse(task.settings) });
      }
      return recoverable;
    });
  }

  function describe({ total, done, success, failed, cancelled, ...task }) {
    return {
      ...task, success, failed, cancelled,
      progress: { total, done, success, failed, cancelled }
    };
  }

  function describe_run(run) {
    if (run.stream_done != null) run.stream_done = Boolean(run.stream_done);
    const started_at = run.started_at ? Date.parse(run.started_at) : null;
    run.started_at = Number.isFinite(started_at) ? started_at : null;
    run.phase = run.phase ?? null;
    return run;
  }

  return {
    recover,
    resume_info(owner, id) {
      const task = resume_info.get(owner, id);
      return task ? { ...task, settings: JSON.parse(task.settings) } : null;
    },
    resume(owner, id) {
      return transaction(() => resume.run(id, owner).changes ? pending.all(id) : []);
    },
    create(owner, key, request_hash, { id, settings, entries }, has_capacity) {
      return transaction(() => {
        const existing = submission.get(owner, key);
        if (existing) return existing;
        const deleted = tombstone.get(owner, key);
        if (deleted) return { deleted: true, request_hash: deleted.request_hash };
        if (!has_capacity) return null;
        insert_task.run(id, JSON.stringify(settings), new Date().toISOString(), owner, key, request_hash);
        for (const entry of entries) {
          insert_run.run(entry.id, id, entry.model_id, entry.repeat_index, entry.batch_index);
        }
        return { id, status: 'queued', request_hash };
      });
    },
    list(owner, limit, offset) {
      return transaction(() => ({
        tasks: list.all(owner, limit, offset).map(describe),
        total: count_tasks.get(owner).total
      }));
    },
    remove(owner, id) {
      return transaction(() => {
        const task = removable.get(owner, id);
        if (!task) return 'missing';
        if (!FINAL_STATUSES.has(task.status)) return 'conflict';
        delete_runs.run(id);
        if (task.idempotency_key) {
          insert_tombstone.run(owner, task.idempotency_key, task.request_hash, new Date().toISOString());
        }
        delete_task.run(owner, id);
        return 'deleted';
      });
    },
    get(owner, id) {
      const task = detail.get(owner, id);
      if (!task) return null;
      return { ...describe(task), settings: JSON.parse(task.settings), runs: runs.all(id).map(describe_run) };
    },
    result(owner, id, run_id) {
      const run = result.get(owner, id, run_id);
      return run ? describe_run(run) : null;
    },
    snapshot(owner, id) {
      const task = snapshot.get(owner, id);
      return task ? { ...describe(task), runs: run_progress.all(id).map(describe_run) } : null;
    },
    owned_status: (owner, id) => snapshot.get(owner, id)?.status,
    start(task_id, run_id) {
      const now = new Date().toISOString();
      return transaction(() => {
        if (!start_run.run(now, task_id, run_id).changes) return false;
        start_task.run(now, task_id);
        return true;
      });
    },
    progress: (id, received, phase) => progress.run(received, phase ?? null, id),
    finish(id, html, error, received, duration_ms, task_id, stream_done = null, finish_reason = null, error_type = null) {
      const now = new Date().toISOString();
      if (stream_done != null && (!stream_done || finish_reason !== 'stop' || !html || error)) {
        error_type ??= finish_reason === 'length' ? 'truncated' : stream_done ? 'invalid_response' : 'interrupted';
      }
      if (error_type) error ||= '流式响应异常结束';
      transaction(() => {
        finish_run.run(error ? 'failed' : 'success', error ? null : html, error, received, duration_ms, now,
          stream_done == null ? null : Number(stream_done), finish_reason, error_type, id);
        finish_task.run('completed', now, task_id);
      });
    },
    stop,
    close: () => database.close()
  };
}
