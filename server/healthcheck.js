import { load_config } from './config.js';

const { host, port } = load_config(true);
const address = host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '::1' : host;
const hostname = address.includes(':') ? `[${address}]` : address;
const response = await fetch(`http://${hostname}:${port}/api/health`, {
  signal: AbortSignal.timeout(4000), redirect: 'error'
});
if (!response.ok || (await response.json()).ok !== true) process.exitCode = 1;
