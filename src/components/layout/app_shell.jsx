import { useEffect, useState } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import { use_theme } from '@/components/layout/use_theme';
import { TestPage } from '@/pages/test_page';
import { TasksPage } from '@/pages/tasks_page';
import { GalleryPage } from '@/pages/gallery_page';
import { GameScene } from '@/components/layout/game_scene';
import { GameHud } from '@/game/game_hud';
import { use_store } from '@/core/use_store';

const PAGES = new Set(['test', 'tasks', 'gallery']);

function read_hash() {
  const hash = window.location.hash.replace(/^#/, '');
  return PAGES.has(hash) ? hash : '';
}

function AppShell() {
  const [active, set_active] = useState(read_hash);
  const [theme, set_theme] = use_theme();
  const [panel_open, set_panel_open] = useState(Boolean(read_hash()));
  const { state } = use_store();

  useEffect(() => {
    const on_hash_change = () => {
      const next = read_hash();
      set_active(next);
      set_panel_open(Boolean(next));
    };
    window.addEventListener('hashchange', on_hash_change);
    return () => window.removeEventListener('hashchange', on_hash_change);
  }, []);

  const select_page = key => {
    window.location.hash = key;
    set_active(key);
    set_panel_open(true);
  };
  const close_panel = () => {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    set_active('');
    set_panel_open(false);
  };
  const panel = active === 'gallery' ? <GalleryPage /> : active === 'tasks' ? <TasksPage /> : <TestPage />;

  return (
    <TooltipProvider>
      <div className="game-app">
        <GameScene active={active} on_select={select_page} theme={theme} />
        <GameHud active={active} state={state} theme={theme} on_select={select_page} on_theme_change={set_theme} panel_open={panel_open} on_close_panel={close_panel} />
        {panel_open ? <section className="game-terminal" aria-label="星港功能终端"><div className="game-terminal-bar"><span><i /> <i /> <i /> TERMINAL // {active.toUpperCase()}</span><button type="button" onClick={close_panel}>返回探索</button></div><div className="game-terminal-content">{panel}</div></section> : null}
        <Toaster theme={theme} />
      </div>
    </TooltipProvider>
  );
}

export { AppShell };
