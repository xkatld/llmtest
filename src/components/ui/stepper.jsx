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

  return (
    <ol className={cn('flex w-full items-start gap-1 md:gap-2', className)}>
      {items.map((item, index) => {
        const active = item.key === current;
        const clickable = visited_keys.has(item.key);
        const done = clickable && !active;
        const last = index === items.length - 1;
        return (
          <li
            key={item.key}
            className="flex min-w-0 flex-1 flex-col items-center gap-1 md:flex-row md:items-center md:gap-2"
          >
            <button
              type="button"
              disabled={!clickable}
              aria-current={active ? 'step' : undefined}
              aria-label={item.label}
              onClick={() => { if (clickable && !active) onChange?.(item.key); }}
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background md:size-8',
                active && 'border-primary bg-primary text-primary-foreground',
                done && 'border-primary bg-primary/10 text-primary',
                !active && !done && 'border-border bg-muted text-muted-foreground',
                clickable ? 'cursor-pointer hover:border-primary' : 'cursor-not-allowed opacity-60'
              )}
            >
              {done ? <Check className="size-3.5" /> : index + 1}
            </button>
            <span
              className={cn(
                'max-w-full break-words text-center text-xs leading-tight md:text-sm',
                active ? 'font-medium text-foreground' : 'text-muted-foreground'
              )}
            >
              {item.label}
            </span>
            {last ? null : <span className="hidden h-px min-w-0 flex-1 bg-border md:block" />}
          </li>
        );
      })}
    </ol>
  );
}

export { Stepper };
