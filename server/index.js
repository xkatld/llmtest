import { resolve } from 'node:path';
import { load_config, ROOT } from './config.js';
import { create_http_server } from './http.js';
import { open_storage } from './storage.js';
import { create_tasks } from './tasks.js';

const { host, port, data_dir, global_concurrency } = load_config(process.argv.includes('--container'));
const tasks = create_tasks(open_storage(resolve(ROOT, data_dir, 'tasks.sqlite')), globalThis.fetch, global_concurrency);
const server = create_http_server(tasks, resolve(ROOT, 'dist'));
server.listen(port, host);

function shutdown() {
  server.close(() => tasks.close());
  server.closeAllConnections();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
