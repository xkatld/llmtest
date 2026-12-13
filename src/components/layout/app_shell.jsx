import { useEffect, useState } from 'react';
import { FlaskConical, Images, ListChecks } from 'lucide-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import { SidebarNav } from '@/components/layout/sidebar_nav';
import { MobileNav } from '@/components/layout/mobile_nav';
import { use_theme } from '@/components/layout/use_theme';
import { TestPage } from '@/pages/test_page';
import { TasksPage } from '@/pages/tasks_page';
import { GalleryPage } from '@/pages/gallery_page';
import { GameScene } from '@/components/layout/game_scene';

const NAV_ITEMS = [
  { key: 'test', label: '测试', icon: FlaskConical },
  { key: 'tasks', label: '任务', icon: ListChecks },
  { key: 'gallery', label: '画廊', icon: Images }
];

const PAGES = new Set(['test', 'tasks', 'gallery']);

function read_hash() {
  const hash = window.location.hash.replace(/^#/, '');
  return PAGES.has(hash) ? hash : 'test';
}

function AppShell() {
  const [active, set_active] = useState(read_hash);
  const [theme, set_theme] = use_theme();

  useEffect(() => {
    const on_hash_change = () => set_active(read_hash());
    window.addEventListener('hashchange', on_hash_change);
    return () => window.removeEventListener('hashchange', on_hash_change);
  }, []);

  const select_page = key => {
    window.location.hash = key;
    set_active(key);
  };

  return (
    <TooltipProvider>
      <div className="flex min-h-screen flex-col md:flex-row">
        <SidebarNav items={NAV_ITEMS} active={active} on_select={select_page} theme={theme} on_theme_change={set_theme} />
        <div className="flex min-w-0 flex-1 flex-col">
          <MobileNav items={NAV_ITEMS} active={active} on_select={select_page} theme={theme} on_theme_change={set_theme} />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-20 md:px-8 md:py-8">
            <GameScene active={active} on_select={select_page} theme={theme} />
            <div className="mt-8">{active === 'gallery' ? <GalleryPage /> : active === 'tasks' ? <TasksPage /> : <TestPage />}</div>
          </main>
        </div>
        <Toaster theme={theme} />
      </div>
    </TooltipProvider>
  );
}

export { AppShell };
