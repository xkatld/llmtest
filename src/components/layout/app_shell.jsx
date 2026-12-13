import { useEffect, useState } from 'react';
import { ArrowLeft, FlaskConical, Images, Moon, SatelliteDish, Sun } from 'lucide-react';
import { STATIONS } from '@/game/harbor';
import { TooltipProvider } from '@/components/ui/tooltip';
import { DebugLog } from '@/components/common/debug_log';
import { Toaster } from '@/components/ui/sonner';
import { use_theme } from '@/components/layout/use_theme';
import { TestPage } from '@/pages/test_page';
import { TasksPage } from '@/pages/tasks_page';
import { GalleryPage } from '@/pages/gallery_page';
import { GameScene } from '@/components/layout/game_scene';
import { GameHud } from '@/game/game_hud';
import { use_store } from '@/core/use_store';
import '@/styles/station.css';

const PAGES = {
  test: { title: '模型实验室', icon: FlaskConical, page: TestPage },
  tasks: { title: '任务中心', icon: SatelliteDish, page: TasksPage },
  gallery: { title: '作品档案馆', icon: Images, page: GalleryPage }
};

function read_hash() {
  const hash = window.location.hash.replace(/^#/, '');
  return Object.hasOwn(PAGES, hash) ? hash : '';
}

function AppShell() {
  const [active, set_active] = useState(read_hash);
  const [theme, set_theme] = use_theme();
  const [input] = useState(() => ({ x: 0, z: 0 }));
  const { state } = use_store();

  useEffect(() => {
    const on_hash_change = () => {
      const next = read_hash();
      set_active(next);
    };
    window.addEventListener('hashchange', on_hash_change);
    return () => window.removeEventListener('hashchange', on_hash_change);
  }, []);

  const select_page = key => {
    if (active === key) return;
    if (active) window.history.replaceState(window.history.state, '', `#${key}`);
    else window.location.hash = key;
    set_active(key);
  };
  const close_panel = () => {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    set_active('');
  };
  useEffect(() => {
    if (!active) return;
    const escape = event => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) close_panel();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [active]);
  const Page = PAGES[active]?.page;

  return (
    <TooltipProvider>
      <div className="game-app">
        <GameScene active={active} on_select={select_page} theme={theme} input={input} />
        {!Page ? <GameHud state={state} theme={theme} on_select={select_page} on_theme_change={set_theme} input={input} /> : (
          <section className="station-app" data-station={active} aria-labelledby="station-title">
            <header className="station-header">
              <div className="station-titlebar">
                <button type="button" title="返回探索" aria-label="返回探索" onClick={close_panel}><ArrowLeft /></button>
                <h1 id="station-title">{PAGES[active].title}</h1>
                <DebugLog />
                <button type="button" title="切换昼夜" aria-label="切换昼夜" onClick={() => set_theme(theme === 'dark' ? 'light' : 'dark')}>
                  {theme === 'dark' ? <Sun /> : <Moon />}
                </button>
              </div>
            </header>
            <main className="station-scroll" key={active}><Page /></main>
            <nav className="station-tabs" aria-label="站点切换">
              {STATIONS.map(({ key, name }) => {
                const Icon = PAGES[key].icon;
                return <button key={key} type="button" aria-current={key === active ? 'page' : undefined} onClick={() => select_page(key)}>
                  <Icon />{name}
                </button>;
              })}
            </nav>
          </section>
        )}
        <Toaster theme={theme} />
      </div>
    </TooltipProvider>
  );
}

export { AppShell };
