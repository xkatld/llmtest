import { useEffect, useState } from 'react';
import { ArrowUpFromLine, Expand, FlaskConical, Focus, Images, Map, Moon, Orbit, SatelliteDish, Shrink, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { STATIONS, SPAWN } from './harbor';

const ICONS = { test: FlaskConical, tasks: SatelliteDish, gallery: Images };

function Stick({ input }) {
  function move(event) {
    const pad = event.currentTarget;
    if (!pad.hasPointerCapture(event.pointerId)) return;
    const rect = pad.getBoundingClientRect();
    const size = rect.width / 2;
    const x = event.clientX - rect.left - size;
    const z = event.clientY - rect.top - size;
    const length = Math.max(size * 0.62, Math.hypot(x, z));
    input.x = x / length;
    input.z = z / length;
    pad.style.setProperty('--dx', `${input.x * size * 0.58}px`);
    pad.style.setProperty('--dz', `${input.z * size * 0.58}px`);
  }
  return <div className="flight-stick" aria-label="移动摇杆" role="group"
    onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); move(event); }} onPointerMove={move}
    onLostPointerCapture={event => { input.x = input.z = 0; event.currentTarget.style.cssText = ''; }}><i /></div>;
}

function GameHud({ state, theme, on_select, on_theme_change, input }) {
  const [map, set_map] = useState(false);
  const [full, set_full] = useState(Boolean(document.fullscreenElement));
  useEffect(() => {
    const change = () => set_full(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { toast.error('浏览器未启用全屏'); }
  }
  useEffect(() => {
    const shortcut = event => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === 'KeyM') set_map(value => !value);
      if (event.code === 'KeyF' && document.fullscreenEnabled) fullscreen();
      if (event.code === 'Escape') set_map(false);
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  return <>
    <header className="game-hud-top">
      <div className="game-brand"><Orbit /><div><strong>星港工作站</strong><small>{state.busy ? `任务运行中 ${state.progress.done} / ${state.progress.total}` : '第 07 航站'}</small></div></div>
      <div className="game-tools">
        <button type="button" title="区域地图" aria-label="区域地图" aria-pressed={map} onClick={() => set_map(!map)}><Map /></button>
        <button type="button" title="回到起点" aria-label="回到起点" onClick={() => { input.home = true; set_map(false); }}><Focus /></button>
        <button type="button" title="切换昼夜" aria-label="切换昼夜" onClick={() => on_theme_change(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun /> : <Moon />}</button>
        {document.fullscreenEnabled && <button type="button" title={full ? '退出全屏' : '全屏'} aria-label={full ? '退出全屏' : '全屏'} onClick={fullscreen}>{full ? <Shrink /> : <Expand />}</button>}
      </div>
    </header>
    <aside className="mini-map" hidden={!map}>
      <svg viewBox="-14 -14 28 28" aria-label="星港区域地图">
        <circle r="12.9" fill="#38776b" stroke="#91f4db" strokeWidth=".25" />
        {STATIONS.map(({ x, z, key, color }) => <g key={key}>
          <path d={`M0 ${SPAWN} L${x} ${z}`} stroke="#c2dee6" strokeWidth=".9" />
          <circle cx={x} cy={z} r="2.05" stroke="#173446" strokeWidth=".4" fill={color} />
        </g>)}
        <g ref={node => { input.marker = node; }}><path d="M0 -1.85 L1.4 1.2 L0 .75 L-1.4 1.2 Z" fill="white" stroke="#092751" strokeWidth=".35" /></g>
      </svg>
    </aside>
    <div className="touch-controls"><Stick input={input} /><button type="button" aria-label="跳跃" title="跳跃" onPointerDown={() => { input.jump = true; }} onClick={event => { if (!event.detail) input.jump = true; }}><ArrowUpFromLine /></button></div>
    <nav className="game-hotbar" aria-label="功能传送">
      {STATIONS.map(({ key, name, color }) => {
        const Icon = ICONS[key];
        return <button key={key} type="button" className="hotbar-button" style={{ '--tint': color }} onClick={() => on_select(key)}><Icon />{name}</button>;
      })}
    </nav>
  </>;
}

export { GameHud };
