import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/layout/theme_toggle';

function MobileNav({ items, active, on_select, theme, on_theme_change }) {
  return (
    <>
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur md:hidden">
        <span className="text-sm font-semibold">模型测试与作品画廊</span>
        <ThemeToggle theme={theme} on_change={on_theme_change} />
      </header>
      <nav className="fixed inset-x-0 bottom-0 z-40 flex h-14 items-center justify-around border-t bg-background md:hidden">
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
                'flex flex-1 flex-col items-center gap-1 py-2 text-xs transition-colors',
                selected ? 'font-medium text-primary' : 'text-muted-foreground'
              )}
            >
              <Icon className="size-4" />
              {item.label}
            </button>
          );
        })}
      </nav>
    </>
  );
}

export { MobileNav };
