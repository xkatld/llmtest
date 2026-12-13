import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const WORLD_ENTRIES = [
  { key: 'test', name: '模型实验室', detail: '连接模型并启动实验', color: 0x55d6be, position: [-5.8, 0, -2.8] },
  { key: 'tasks', name: '任务指挥中心', detail: '追踪运行中的任务', color: 0x79a9ff, position: [0, 0, -6.1] },
  { key: 'gallery', name: '作品档案馆', detail: '浏览你的生成作品', color: 0xf2b66d, position: [5.8, 0, -2.8] }
];

function make_label(entry) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 160;
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(7, 17, 32, 0.86)';
  context.roundRect(8, 8, 624, 144, 26);
  context.fill();
  context.strokeStyle = `#${entry.color.toString(16).padStart(6, '0')}`;
  context.lineWidth = 4;
  context.stroke();
  context.textAlign = 'center';
  context.fillStyle = '#f4f8ff';
  context.font = '700 42px sans-serif';
  context.fillText(entry.name, 320, 68);
  context.fillStyle = '#a9bfd8';
  context.font = '24px sans-serif';
  context.fillText(entry.detail, 320, 111);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(3.5, 0.88), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
}

function make_building(entry, selected_ref) {
  const group = new THREE.Group();
  const color = new THREE.Color(entry.color);
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 2.05, 2.9, 8), new THREE.MeshStandardMaterial({ color: 0x1b2b42, metalness: 0.58, roughness: 0.3, emissive: color, emissiveIntensity: 0.08 }));
  shell.position.y = 1.5;
  shell.castShadow = true;
  shell.userData.entry = entry;
  group.add(shell);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.95, 1.35, 8), new THREE.MeshStandardMaterial({ color: 0x2b4760, metalness: 0.48, roughness: 0.28, emissive: color, emissiveIntensity: 0.14 }));
  roof.position.y = 3.6;
  roof.castShadow = true;
  roof.userData.entry = entry;
  group.add(roof);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.56, 4.3, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }));
  core.position.y = 4.4;
  core.userData.entry = entry;
  group.add(core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.055, 8, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 3.65;
  ring.userData.entry = entry;
  group.add(ring);
  const label = make_label(entry);
  label.position.set(0, 5.75, 0.72);
  label.rotation.x = -0.16;
  label.userData.entry = entry;
  group.add(label);
  group.position.set(entry.position[0], 0, entry.position[2]);
  group.userData.entry = entry;
  group.userData.selected_ref = selected_ref;
  return group;
}

function make_player() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.82, 6, 12), new THREE.MeshStandardMaterial({ color: 0xd7e7ff, metalness: 0.35, roughness: 0.25, emissive: 0x2861a0, emissiveIntensity: 0.16 }));
  body.position.y = 1.02;
  body.castShadow = true;
  group.add(body);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.31, 16, 10, 0, Math.PI * 2, 0.2, Math.PI * 0.48), new THREE.MeshStandardMaterial({ color: 0x5eead4, metalness: 0.65, roughness: 0.18, emissive: 0x1c9c96, emissiveIntensity: 0.35 }));
  visor.position.set(0, 1.48, -0.12);
  visor.scale.set(1, 0.68, 0.8);
  visor.castShadow = true;
  group.add(visor);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.58, 0.22), new THREE.MeshStandardMaterial({ color: 0x253c5a, metalness: 0.4, roughness: 0.34 }));
  pack.position.set(0, 1.04, 0.38);
  pack.castShadow = true;
  group.add(pack);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), new THREE.MeshBasicMaterial({ color: 0xf4b860 }));
  glow.position.y = 0.36;
  group.add(glow);
  return group;
}

function add_tree(scene, x, z, scale = 1) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * scale, 0.2 * scale, 1.15 * scale, 7), new THREE.MeshStandardMaterial({ color: 0x694b45, roughness: 0.9 }));
  trunk.position.set(x, 0.55 * scale, z);
  trunk.castShadow = true;
  scene.add(trunk);
  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.72 * scale, 1.65 * scale, 7), new THREE.MeshStandardMaterial({ color: 0x2d8a7b, roughness: 0.8, emissive: 0x12483f, emissiveIntensity: 0.12 }));
  crown.position.set(x, 1.65 * scale, z);
  crown.castShadow = true;
  scene.add(crown);
}

function GameScene({ active, on_select, theme }) {
  const host_ref = useRef(null);
  const select_ref = useRef(on_select);
  const active_ref = useRef(active);
  const theme_ref = useRef(theme);
  useEffect(() => { select_ref.current = on_select; }, [on_select]);
  useEffect(() => { active_ref.current = active; }, [active]);
  useEffect(() => { theme_ref.current = theme; }, [theme]);

  useEffect(() => {
    const host = host_ref.current;
    if (!host) return undefined;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme === 'dark' ? 0x06101f : 0x9ebdd2);
    scene.fog = new THREE.Fog(scene.background, 18, 42);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute('aria-label', '三维浮空岛游戏场景');
    host.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xbee4ff, 0x19233d, 2.2));
    const sun = new THREE.DirectionalLight(theme === 'dark' ? 0x9ac7ff : 0xfff0c3, 3.3);
    sun.position.set(-9, 15, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);
    const island = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 9.8, 1.05, 12), new THREE.MeshStandardMaterial({ color: theme === 'dark' ? 0x101e34 : 0x426c68, roughness: 0.87, metalness: 0.08 }));
    island.position.y = -0.55;
    island.receiveShadow = true;
    scene.add(island);
    const island_edge = new THREE.Mesh(new THREE.TorusGeometry(11.7, 0.18, 6, 64), new THREE.MeshBasicMaterial({ color: 0x4fd1c5, transparent: true, opacity: 0.55 }));
    island_edge.rotation.x = Math.PI / 2;
    island_edge.position.y = 0.01;
    scene.add(island_edge);
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(3.45, 48), new THREE.MeshStandardMaterial({ color: theme === 'dark' ? 0x1b3651 : 0x70958c, roughness: 0.7, metalness: 0.18 }));
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.02;
    plaza.receiveShadow = true;
    scene.add(plaza);
    const road_material = new THREE.MeshStandardMaterial({ color: 0x263d55, roughness: 0.75, metalness: 0.18 });
    [[-2.8, -2.7, 0.28, 7.1], [2.8, -2.7, 0.28, 7.1], [0, -4.5, 5.7, 0.28]].forEach(([x, z, width, depth]) => {
      const road = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, depth), road_material);
      road.position.set(x, 0.06, z);
      road.receiveShadow = true;
      scene.add(road);
    });
    const lane_material = new THREE.MeshBasicMaterial({ color: 0x70ded0, transparent: true, opacity: 0.55 });
    [-2.8, 2.8].forEach(x => {
      const lane = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 6.7), lane_material);
      lane.position.set(x, 0.12, -2.7);
      scene.add(lane);
    });
    add_tree(scene, -9.2, 1.9, 1.1);
    add_tree(scene, -8.4, 4.7, 0.72);
    add_tree(scene, 8.9, 2.7, 0.9);
    add_tree(scene, 8.1, 5.1, 0.65);
    add_tree(scene, -3.2, 5.9, 0.58);
    const beacons = [];
    WORLD_ENTRIES.forEach(entry => {
      const building = make_building(entry, active_ref);
      scene.add(building);
      beacons.push(building);
    });
    const player = make_player();
    player.position.set(0, 0, 2.45);
    scene.add(player);
    const player_shadow = new THREE.Mesh(new THREE.CircleGeometry(0.66, 24), new THREE.MeshBasicMaterial({ color: 0x050b14, transparent: true, opacity: 0.35 }));
    player_shadow.rotation.x = -Math.PI / 2;
    player_shadow.position.y = 0.08;
    scene.add(player_shadow);

    const star_geometry = new THREE.BufferGeometry();
    const star_positions = new Float32Array(500 * 3);
    for (let index = 0; index < 500; index += 1) {
      star_positions[index * 3] = (Math.random() - 0.5) * 65;
      star_positions[index * 3 + 1] = Math.random() * 22 + 4;
      star_positions[index * 3 + 2] = -Math.random() * 55 - 2;
    }
    star_geometry.setAttribute('position', new THREE.BufferAttribute(star_positions, 3));
    const stars = new THREE.Points(star_geometry, new THREE.PointsMaterial({ color: 0xd4eaff, size: 0.05, transparent: true, opacity: 0.78 }));
    scene.add(stars);

    const keys = new Set();
    let yaw = 0;
    let pitch = 0.43;
    let radius = 13;
    let velocity_y = 0;
    let dragging = false;
    let down_x = 0;
    let down_y = 0;
    let moved = false;
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const handle_key_down = event => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName)) return;
      keys.add(event.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
      if (event.code === 'KeyE') {
        const nearest = WORLD_ENTRIES.map(entry => ({ entry, distance: Math.hypot(player.position.x - entry.position[0], player.position.z - entry.position[2]) })).sort((a, b) => a.distance - b.distance)[0];
        if (nearest && nearest.distance < 3.3) select_ref.current(nearest.entry.key);
      }
    };
    const handle_key_up = event => keys.delete(event.code);
    const select_at = event => {
      const bounds = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
      pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(beacons, true).find(item => item.object.userData.entry);
      if (hit) select_ref.current(hit.object.userData.entry.key);
    };
    const handle_pointer_down = event => {
      dragging = true;
      moved = false;
      down_x = event.clientX;
      down_y = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    };
    const handle_pointer_move = event => {
      if (!dragging) return;
      const dx = event.clientX - down_x;
      const dy = event.clientY - down_y;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      yaw -= (event.movementX || 0) * 0.006;
      pitch = THREE.MathUtils.clamp(pitch + (event.movementY || 0) * 0.004, 0.2, 0.85);
    };
    const handle_pointer_up = event => {
      if (!moved) select_at(event);
      dragging = false;
    };
    const handle_wheel = event => {
      radius = THREE.MathUtils.clamp(radius + event.deltaY * 0.01, 8.5, 18);
    };
    const handle_resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    window.addEventListener('keydown', handle_key_down);
    window.addEventListener('keyup', handle_key_up);
    renderer.domElement.addEventListener('pointerdown', handle_pointer_down);
    renderer.domElement.addEventListener('pointermove', handle_pointer_move);
    renderer.domElement.addEventListener('pointerup', handle_pointer_up);
    renderer.domElement.addEventListener('pointercancel', handle_pointer_up);
    renderer.domElement.addEventListener('wheel', handle_wheel, { passive: true });
    const observer = new ResizeObserver(handle_resize);
    observer.observe(host);
    handle_resize();

    let frame = 0;
    let last_time = performance.now();
    const animate = now => {
      frame = requestAnimationFrame(animate);
      const delta = Math.min((now - last_time) / 1000, 0.05);
      last_time = now;
      const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const move = new THREE.Vector3();
      if (keys.has('KeyW') || keys.has('ArrowUp')) move.add(forward);
      if (keys.has('KeyS') || keys.has('ArrowDown')) move.sub(forward);
      if (keys.has('KeyD') || keys.has('ArrowRight')) move.add(right);
      if (keys.has('KeyA') || keys.has('ArrowLeft')) move.sub(right);
      const running = keys.has('ShiftLeft') || keys.has('ShiftRight');
      if (move.lengthSq()) {
        move.normalize().multiplyScalar((running ? 5.2 : 3.1) * delta);
        player.position.add(move);
        player.rotation.y = Math.atan2(move.x, move.z);
      }
      player.position.x = THREE.MathUtils.clamp(player.position.x, -10, 10);
      player.position.z = THREE.MathUtils.clamp(player.position.z, -7.2, 7.3);
      if (keys.has('Space') && player.position.y <= 0.02) velocity_y = 5.2;
      velocity_y -= 13 * delta;
      player.position.y = Math.max(0, player.position.y + velocity_y * delta);
      if (player.position.y === 0) velocity_y = 0;
      player_shadow.position.set(player.position.x, 0.08, player.position.z);
      const target = new THREE.Vector3(player.position.x, 1.25, player.position.z);
      const camera_y = target.y + Math.sin(pitch) * radius;
      camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * radius, camera_y, target.z + Math.cos(yaw) * Math.cos(pitch) * radius);
      camera.lookAt(target);
      beacons.forEach(building => {
        const entry = building.userData.entry;
        const distance = Math.hypot(player.position.x - entry.position[0], player.position.z - entry.position[2]);
        const selected = entry.key === active_ref.current;
        building.children.forEach((part, index) => {
          if (part.material?.emissiveIntensity != null) part.material.emissiveIntensity = selected ? 0.42 : distance < 3.3 ? 0.25 : 0.1;
          if (part.geometry?.type === 'TorusGeometry') part.rotation.z = now * 0.0008 * (selected ? 2 : 1);
          if (part.geometry?.type === 'CylinderGeometry' && index === 2) part.position.y = 4.35 + Math.sin(now * 0.002 + entry.position[0]) * 0.18;
        });
      });
      stars.rotation.y = now * 0.000012;
      island_edge.rotation.z = now * 0.00012;
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('keydown', handle_key_down);
      window.removeEventListener('keyup', handle_key_up);
      renderer.domElement.removeEventListener('pointerdown', handle_pointer_down);
      renderer.domElement.removeEventListener('pointermove', handle_pointer_move);
      renderer.domElement.removeEventListener('pointerup', handle_pointer_up);
      renderer.domElement.removeEventListener('pointercancel', handle_pointer_up);
      renderer.domElement.removeEventListener('wheel', handle_wheel);
      scene.traverse(object => {
        object.geometry?.dispose();
        if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
        else object.material?.dispose();
        object.material?.map?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [theme]);

  return <div className="game-world" ref={host_ref} />;
}

export { GameScene, WORLD_ENTRIES };
