import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { add_sky } from '@/game/sky';
import { add_harbor, STATIONS } from '@/game/harbor';
import { make_station } from '@/game/stations';
import { make_pilot } from '@/game/pilot';
import { create_controls } from '@/game/controls';
import { client_event } from '@/core/client_log';

function release(scene) {
  const resources = new Set([scene.background, scene.environment]);
  scene.traverse(node => {
    if (node.isInstancedMesh) resources.add(node);
    if (node.geometry) resources.add(node.geometry);
    if (node.shadow) resources.add(node.shadow);
    for (const material of [node.material].flat()) {
      if (!material) continue;
      resources.add(material);
      if (material.map) resources.add(material.map);
    }
  });
  resources.forEach(item => item.dispose());
}

function GameScene({ active, on_select, theme, input }) {
  const host_ref = useRef(null);
  const renderer_ref = useRef(null);
  const labels = useRef({});
  const controls_ref = useRef(null);
  const select_ref = useRef(on_select);
  const paused = useRef(Boolean(active));
  const [offline, set_offline] = useState(false);
  useEffect(() => { select_ref.current = on_select; }, [on_select]);
  useEffect(() => {
    paused.current = Boolean(active);
    controls_ref.current?.pause(paused.current);
  }, [active]);

  useEffect(() => {
    const host = host_ref.current;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance', alpha: false });
    if (!context) {
      client_event('三维渲染初始化失败');
      set_offline(true);
      return;
    }
    const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
    renderer_ref.current = renderer;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    canvas.setAttribute('aria-label', '星港浮空岛');
    host.appendChild(canvas);
    return () => {
      renderer.setAnimationLoop(null);
      renderer.dispose();
      renderer_ref.current = null;
      canvas.remove();
    };
  }, []);

  useEffect(() => {
    const renderer = renderer_ref.current;
    if (!renderer) return;
    const canvas = renderer.domElement;
    const host = host_ref.current;
    const night = theme === 'dark';
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(53, 1, 0.12, 105);
    add_sky(scene, night);
    const update_ground = add_harbor(scene, night);
    const buildings = STATIONS.map(entry => {
      const { group, update } = make_station(entry.key, night);
      group.position.set(entry.x, 0.02, entry.z);
      group.rotation.y = -entry.x * 0.064;
      group.userData.station = entry.key;
      scene.add(group);
      return { group, update, entry, label: labels.current[entry.key] };
    });
    const pilot = make_pilot();
    scene.add(pilot.group);
    const controls = create_controls(canvas, camera, pilot.group, buildings.map(item => item.group), input, key => select_ref.current(key));
    controls_ref.current = controls;
    controls.pause(paused.current);
    let dirty = true;
    let width, height;
    function resize() {
      width = host.clientWidth;
      height = host.clientHeight;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2.5, Math.sqrt(2600000 / (width * height))));
      renderer.setSize(width, height, false);
      dirty = true;
    }
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    const point = new THREE.Vector3();
    const location = pilot.group.position;
    let previous_pose = '';
    function project(near, yaw) {
      const pose = `${camera.matrixWorld.elements}:${camera.aspect}:${width}:${near?.key}:${camera.fov}`;
      if (previous_pose === pose && input.marker?.hasAttribute('transform')) return;
      previous_pose = pose;
      const occupied = [];
      const compact = width <= 600 || height < 520;
      for (const { entry, label } of buildings) {
        point.set(entry.x, entry.height, entry.z).project(camera);
        const x = Math.round((point.x + 1) * width / 2);
        const y = Math.round((1 - point.y) * height / 2) - 12;
        const half = compact ? 44 : 60;
        const middle = x > (compact ? 190 : 270) && x < width - (compact ? 242 : 310);
        const top = middle ? (compact ? 34 : 42) : (compact ? 92 : 123);
        const hide = point.z > 1 || x < half || x > width - half || y < top || y > height - 100 || occupied.some(p => Math.abs(x - p.x) < half * 2 && Math.abs(y - p.y) < 47);
        label.hidden = hide;
        if (hide) continue;
        occupied.push({ x, y });
        label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
        label.classList.toggle('nearby', near === entry);
      }
      input.marker?.setAttribute('transform', `translate(${location.x} ${location.z}) rotate(${-yaw * 180 / Math.PI})`);
    }
    const lost = () => {
      client_event('三维渲染上下文丢失');
      set_offline(true);
    };
    const restored = () => { set_offline(false); dirty = true; };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
    let last_time = 0;
    let time = 0;
    renderer.setAnimationLoop(now => {
      if (!width || !height || document.hidden || paused.current && !dirty) return;
      const delta = Math.min((now - last_time) / 1000, 0.065);
      if (!dirty && delta < 0.015) return;
      dirty = false;
      last_time = now;
      time += delta;
      const { speed, near, yaw } = controls.frame(delta);
      project(near, yaw);
      pilot.update(time, speed, location.y > 0);
      update_ground(time, location);
      for (const building of buildings) building.update(time);
      renderer.render(scene, camera);
    });
    return () => {
      renderer.setAnimationLoop(null);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      observer.disconnect();
      controls.dispose();
      controls_ref.current = null;
      release(scene);
    };
  }, [theme, input]);

  return <div className="game-world" inert={Boolean(active)}>
    <div ref={host_ref} className="game-surface" />
    {offline && <div className="game-offline">三维渲染暂不可用，可从底栏进入各站点</div>}
    <div className="game-labels" hidden={offline || Boolean(active)}>
      {STATIONS.map(({ key, name, color }) => <button key={key} type="button" className="station-label" ref={node => { labels.current[key] = node; }} style={{ '--tint': color }} onClick={() => on_select(key)}>{name}</button>)}
    </div>
  </div>;
}

export { GameScene };
