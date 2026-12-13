import * as THREE from 'three';
import { SPAWN, STATIONS } from './harbor.js';

const WALL_RADIUS = 2.58;
const ENTRY_RADIUS = 3.18;
const EXIT_RADIUS = 3.85;

export function create_controls(canvas, camera, pilot, stations, input, select) {
  const keys = new Set();
  const abort = new AbortController();
  const { signal } = abort;
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const direction = new THREE.Vector3();
  const position = pilot.position;
  let yaw = 0;
  let pitch = 0;
  let zoom = 1;
  let velocity = 0;
  let drag = null;
  let near = null;
  let paused = false;

  function home() {
    yaw = pitch = velocity = pilot.rotation.y = 0;
    zoom = 1;
    position.set(0, 0, SPAWN);
  }
  if (input.pose) {
    const pose = input.pose;
    position.set(pose.x, 0, pose.z);
    pilot.rotation.y = pose.turn;
    yaw = pose.yaw;
    pitch = pose.pitch;
    zoom = pose.zoom;
  } else home();

  function clear() {
    keys.clear();
    drag = null;
    input.x = input.z = 0;
    input.jump = false;
  }
  function click(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects(stations)[0];
    if (!hit) return;
    let target = hit.object;
    while (target && !target.userData.station) target = target.parent;
    if (target) select(target.userData.station);
  }
  window.addEventListener('blur', clear, { signal });
  window.addEventListener('keydown', event => {
    if (paused || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input, textarea, select, [contenteditable]')) return;
    if (event.code === 'Space' && event.target.closest('button')) return;
    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    if (event.repeat) return;
    if (event.code === 'KeyE' && near) select(near.key);
    if (event.code === 'Space') input.jump = true;
    keys.add(event.code);
  }, { signal });
  window.addEventListener('keyup', event => keys.delete(event.code), { signal });
  canvas.addEventListener('pointerdown', event => {
    if (paused || drag || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch, moved: false };
  }, { signal });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    yaw = drag.yaw - dx * 0.006;
    pitch = THREE.MathUtils.clamp(drag.pitch + dy * 0.004, -0.2, 0.46);
  }, { signal });
  canvas.addEventListener('pointerup', event => {
    if (event.pointerId !== drag?.id) return;
    if (!drag.moved) click(event);
    drag = null;
  }, { signal });
  canvas.addEventListener('lostpointercapture', () => { drag = null; }, { signal });
  canvas.addEventListener('wheel', event => {
    if (!paused) zoom = THREE.MathUtils.clamp(zoom + event.deltaY * 0.001, 0.6, 1.45);
  }, { signal, passive: true });

  function move(delta) {
    const held = (key, alt) => Number(keys.has(key) || keys.has(alt));
    const x = input.x + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    const z = input.z + held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp');
    const running = held('ShiftLeft', 'ShiftRight') || Math.hypot(input.x, input.z) > 0.9;
    direction.set(x * Math.cos(yaw) + z * Math.sin(yaw), 0, z * Math.cos(yaw) - x * Math.sin(yaw));
    direction.clampLength(0, 1).multiplyScalar(running ? 5.7 : 3.5);
    if (direction.lengthSq()) {
      position.addScaledVector(direction, delta);
      const turn = Math.atan2(-direction.x, -direction.z) - pilot.rotation.y;
      pilot.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-18 * delta));
    }
    const limit = Math.max(1, Math.hypot(position.x, position.z) / 12.1);
    position.x /= limit;
    position.z /= limit;
    near = null;
    let closest = EXIT_RADIUS;
    for (const station of STATIONS) {
      const dx = position.x - station.x;
      const dz = position.z - station.z;
      const distance = Math.hypot(dx, dz);
      if (distance < WALL_RADIUS) {
        position.x = station.x + dx / distance * WALL_RADIUS;
        position.z = station.z + dz / distance * WALL_RADIUS;
      }
      if (input.entered === station.key && distance >= EXIT_RADIUS) input.entered = null;
      if (distance < closest) {
        near = station;
        closest = distance;
      }
    }
    if (!paused && closest <= ENTRY_RADIUS && near.key !== input.entered) {
      input.entered = near.key;
      clear();
      select(near.key);
    }
    if (input.jump && position.y === 0) velocity = 6;
    input.jump = false;
    velocity -= delta * 14;
    position.y = Math.max(0, position.y + delta * velocity);
    if (!position.y) velocity = 0;
    return direction.length() / 5.7;
  }

  function frame(delta) {
    if (input.home) {
      home();
      input.home = false;
    }
    const speed = move(delta);
    const narrow = THREE.MathUtils.clamp((1.3 - camera.aspect) / 0.8, 0, 1);
    const tilt = 0.31 + narrow * 0.19 + pitch - (canvas.clientHeight < 520 ? 0.04 : 0);
    const fov = Math.max(53, THREE.MathUtils.radToDeg(2 * Math.atan(0.55 / camera.aspect)));
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const distance = (10.95 - narrow * 0.35) * zoom;
    const bearing = tilt + 0.255 + narrow * 0.23;
    const radius = Math.cos(bearing) * distance;
    camera.position.set(position.x + Math.sin(yaw) * radius, Math.sin(bearing) * distance + 0.35 + position.y * 0.32, position.z + Math.cos(yaw) * radius);
    camera.rotation.set(-tilt, yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
    return { speed, near, yaw };
  }
  return {
    frame,
    pause(value) { paused = value; clear(); },
    dispose() {
      input.pose = { x: position.x, z: position.z, turn: pilot.rotation.y, yaw, pitch, zoom };
      clear();
      abort.abort();
    }
  };
}
