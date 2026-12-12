import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';

export const ROOT = resolve(import.meta.dirname, '..');

export function load_config(container) {
  const path = resolve(ROOT, 'config.yaml');
  const file = existsSync(path) ? path : resolve(ROOT, 'config.yaml.bak');
  const config = parse(readFileSync(file, 'utf8'), { maxAliasCount: 0 });
  const { port, data_dir, global_concurrency = 8 } = config ?? {};
  const host = container ? config?.container_host ?? '0.0.0.0' : config?.host;
  if (typeof host !== 'string' || !host.trim() || !Number.isInteger(port) || port < 1 || port > 65535 ||
      !Number.isSafeInteger(global_concurrency) || global_concurrency < 1 || global_concurrency > 64 ||
      typeof data_dir !== 'string' || !data_dir.trim()) throw new Error('服务配置无效');
  return { host, port, data_dir, global_concurrency };
}
