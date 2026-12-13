import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

function normalize_steps(steps) {
  const list = Array.isArray(steps) ? steps : [];
  return list.map((step, index) => (
    typeof step === 'string' ? { key: step, label: step, index } : { key: step.key, label: step.label, index }
  ));
}

function Stepper({ steps, current, visited = [], onChange, className }) {
  const items = normalize_steps(steps);
  const visited_keys = new Set(visited);
  const current_index = items.findIndex(item => item.key === current);

  return (
    <ol className={cn('lab-steps', className)} aria-label="测试步骤">
      {items.map((item, index) => {
        const active = item.key === current;
        const clickable = visited_keys.has(item.key);
        const done = clickable && index < current_index;
        return (
          <li key={item.key} data-done={done && visited_keys.has(items[index + 1]?.key)}>
            <button
              type="button"
              disabled={!clickable}
              aria-current={active ? 'step' : undefined}
              aria-label={item.label}
              onClick={() => { if (clickable && !active) onChange?.(item.key); }}
            >
              <span>{done ? <Check size={16} /> : index + 1}</span>
              {item.label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export { Stepper };
