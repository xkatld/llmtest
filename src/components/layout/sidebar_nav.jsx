import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/layout/theme_toggle';

function SidebarNav({ items, active, on_select, theme, on_theme_change }) {
  return (
    <aside className="hidden shrink-0 flex-col border-r bg-card md:flex md:w-60">
      <div className="flex h-14 items-center px-4 text-sm font-semibold">模型测试与作品画廊</div>
      <nav className="flex flex-1 flex-col gap-1 p-2">
        {items.map(item => {
          const Icon = item.icon;
          const selected = item.key === active;
          return (
            <button
              key={item.key}
              type="button"
              aria-current={selected ? 'page' : undefined}
              onClick={() => on_select(item.key)}
              className={cn(
                'flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors',
                selected ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
              )}
            >
              <Icon className="size-4" />
              {item.label}
            </button>
          );
        })}
      </nav>
      <div className="flex items-center justify-between border-t p-2">
        <span className="px-2 text-xs text-muted-foreground">外观</span>
        <ThemeToggle theme={theme} on_change={on_theme_change} />
      </div>
    </aside>
  );
}

export { SidebarNav };
