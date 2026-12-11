import { sanitize_html } from '../src/core/sanitize.js';

function build_styles(count) {
  const parts = [];
  for (let index = 0; index < count; index += 1) parts.push(`<style>.c${index} { color: red; width: calc(100% - ${index}px) }</style>`);
  return parts.join('');
}

function build_mismatch(count) {
  const parts = [];
  for (let index = 0; index < count; index += 1) parts.push(`<div class="c${index}">内容${index}`);
  for (let index = 0; index < count; index += 1) parts.push('</span>');
  return parts.join('');
}

function measure(name, source, rounds) {
  sanitize_html(source.slice(0, 64));
  const samples = [];
  for (let round = 0; round < rounds; round += 1) {
    const started = process.hrtime.bigint();
    sanitize_html(source);
    samples.push(Number(process.hrtime.bigint() - started) / 1e6);
  }
  samples.sort((a, b) => a - b);
  const median = samples[Math.floor(samples.length / 2)];
  console.log(`${name}\t长度=${source.length}\t中位=${median.toFixed(2)}ms\t最小=${samples[0].toFixed(2)}ms`);
}

if (process.env.SANITIZE_BENCH) {
  measure('4000个style', build_styles(4000), 5);
  measure('20000个style', build_styles(20000), 5);
  measure('20000个错配闭合标签', build_mismatch(20000), 5);
}
