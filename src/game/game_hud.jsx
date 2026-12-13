import { useEffect, useState } from 'react';
import { Activity, Clock3, Compass, Expand, FlaskConical, Images, ListChecks, Map, Moon, Sun, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { key: 'test', label: '实验室', icon: FlaskConical },
  { key: 'tasks', label: '任务中心', icon: ListChecks },
  { key: 'gallery', label: '档案馆', icon: Images }
];

function format_time() {
  return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(new Date());
}

function GameHud({ active, state, theme, on_select, on_theme_change, panel_open, on_close_panel }) {
  const [time, set_time] = useState(format_time);
  useEffect(() => {
    const timer = setInterval(() => set_time(format_time()), 30000);
    return () => clearInterval(timer);
  }, []);
  const total = state.progress?.total ?? 0;
  const done = state.progress?.done ?? 0;
  const ratio = total ? Math.min(100, Math.round(done / total * 100)) : 0;
  const active_tasks = (state.task_list ?? []).filter(item => !['success', 'completed', 'failed', 'cancelled'].includes(item.status)).length;
  return (
    <>
      <header className="game-hud-top">
        <div className="game-brand">
          <span className="game-brand-mark"><Activity /></span>
          <span><strong>星港工作站</strong><small>MODEL FRONTIER · SECTOR 07</small></span>
        </div>
        <div className="game-status-strip">
          <span><Clock3 />{time}</span>
          <span><span className="status-dot" />系统在线</span>
          <button type="button" className="hud-icon-button" title="切换昼夜" aria-label="切换昼夜" onClick={() => on_theme_change(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun /> : <Moon />}</button>
          <button type="button" className="hud-icon-button" title="全屏" aria-label="全屏" onClick={() => document.documentElement.requestFullscreen?.()}><Expand /></button>
        </div>
      </header>
      <aside className="game-hud-left">
        <div className="pilot-card">
          <div className="pilot-avatar">YG</div>
          <div><strong>探索者</strong><small>第 07 航站 · 在线</small></div>
          <span className="pilot-level">LV.03</span>
        </div>
        <div className="mission-card">
          <div className="mission-card-head"><span>当前任务</span><span className="mission-live"><span className="status-dot" />LIVE</span></div>
          <strong>{state.busy ? '模型实验正在运行' : active_tasks ? `${active_tasks} 个任务等待处理` : '准备开始新的实验'}</strong>
          <div className="mission-progress"><span style={{ width: `${state.busy ? ratio : 0}%` }} /></div>
          <small>{state.busy ? `${done} / ${total || '...'} 个运行单元` : '前往模型实验室开始'}</small>
        </div>
      </aside>
      <aside className="game-hud-right">
        <div className="mini-map">
          <div className="mini-map-grid"><span className="map-player" /><span className="map-node map-node-left" /><span className="map-node map-node-center" /><span className="map-node map-node-right" /></div>
          <div className="mini-map-label"><Map />星港区域地图</div>
        </div>
        <div className="coordinates"><Compass /> X {Math.round(state.progress?.done ?? 0).toString().padStart(2, '0')} · SECTOR 07</div>
      </aside>
      <nav className="game-hotbar" aria-label="功能传送">
        {NAV_ITEMS.map(item => {
          const Icon = item.icon;
          return <button key={item.key} type="button" className={cn('hotbar-button', active === item.key && 'is-active')} onClick={() => on_select(item.key)}><Icon /><span>{item.label}</span></button>;
        })}
        {panel_open ? <button type="button" className="hotbar-button hotbar-close" onClick={on_close_panel}><X /><span>返回世界</span></button> : null}
      </nav>
    </>
  );
}

export { GameHud };
