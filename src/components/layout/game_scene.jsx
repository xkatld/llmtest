import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const ENTRIES = [
  { key: 'test', name: '模型实验室', detail: '配置并运行模型测试', color: 0x55d6be, position: [-4, 1.6, 0] },
  { key: 'tasks', name: '任务控制台', detail: '查看运行中的任务', color: 0x79a9ff, position: [0, 1.6, -1] },
  { key: 'gallery', name: '作品档案馆', detail: '浏览生成作品', color: 0xf2b66d, position: [4, 1.6, 0] }
];

function GameScene({ active, on_select, theme }) {
  const host_ref = useRef(null);
  const select_ref = useRef(on_select);
  const active_ref = useRef(active);

  useEffect(() => { select_ref.current = on_select; }, [on_select]);
  useEffect(() => { active_ref.current = active; }, [active]);

  useEffect(() => {
    const host = host_ref.current;
    if (!host) return undefined;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme === 'dark' ? 0x080f1d : 0xc7dded);
    scene.fog = new THREE.Fog(scene.background, 15, 42);
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    camera.position.set(0, 5.6, 13);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xc8e4ff, 0x26334a, 2.1));
    const sun = new THREE.DirectionalLight(0xffe4b5, 3.4);
    sun.position.set(-5, 10, 7);
    sun.castShadow = true;
    scene.add(sun);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: theme === 'dark' ? 0x111d2d : 0x718b81, roughness: 0.92 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(80, 50, theme === 'dark' ? 0x31506b : 0xd2e2d1, theme === 'dark' ? 0x203449 : 0x91a99d);
    grid.position.y = -0.035;
    scene.add(grid);

    const objects = [];
    const materials = [];
    ENTRIES.forEach((entry, index) => {
      const [x, y, z] = entry.position;
      const color = new THREE.Color(entry.color);
      const base = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.28, roughness: 0.35, metalness: 0.28 });
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 1), base);
      orb.position.set(x, y, z);
      orb.castShadow = true;
      orb.userData.entry = entry;
      scene.add(orb);
      objects.push(orb);
      materials.push(base);

      const ring_material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.03, 0.025, 8, 64), ring_material);
      ring.position.set(x, y, z);
      scene.add(ring);
      objects.push(ring);
      materials.push(ring_material);

      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.9, 0.22, 8), new THREE.MeshStandardMaterial({ color: theme === 'dark' ? 0x24374b : 0xd8e0d4, metalness: 0.35, roughness: 0.5 }));
      pillar.position.set(x, 0.12, z);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      scene.add(pillar);

      const label_canvas = document.createElement('canvas');
      label_canvas.width = 512;
      label_canvas.height = 128;
      const context = label_canvas.getContext('2d');
      context.fillStyle = theme === 'dark' ? 'rgba(8,15,29,0.8)' : 'rgba(255,255,255,0.86)';
      context.roundRect(8, 8, 496, 112, 24);
      context.fill();
      context.fillStyle = theme === 'dark' ? '#f1f6ff' : '#13243a';
      context.font = 'bold 36px sans-serif';
      context.textAlign = 'center';
      context.fillText(entry.name, 256, 54);
      context.fillStyle = theme === 'dark' ? '#a8bfd7' : '#506478';
      context.font = '22px sans-serif';
      context.fillText(entry.detail, 256, 91);
      const texture = new THREE.CanvasTexture(label_canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const label = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
      label.position.set(x, 3.05, z);
      scene.add(label);
      materials.push(label.material);
      if (index === 1) label.position.z -= 0.15;
    });

    const stars_geometry = new THREE.BufferGeometry();
    const star_positions = new Float32Array(750 * 3);
    for (let index = 0; index < 750; index += 1) {
      star_positions[index * 3] = (Math.random() - 0.5) * 70;
      star_positions[index * 3 + 1] = Math.random() * 22 + 2;
      star_positions[index * 3 + 2] = -Math.random() * 45;
    }
    stars_geometry.setAttribute('position', new THREE.BufferAttribute(star_positions, 3));
    const stars = new THREE.Points(stars_geometry, new THREE.PointsMaterial({ color: theme === 'dark' ? 0xa9ceff : 0xffffff, size: 0.055, transparent: true, opacity: 0.8 }));
    scene.add(stars);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const handle_pointer = event => {
      const bounds = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
      pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(objects, false).find(item => item.object.userData.entry);
      if (hit) select_ref.current(hit.object.userData.entry.key);
    };
    renderer.domElement.addEventListener('pointerdown', handle_pointer);

    let dragging = false;
    let previous_x = 0;
    let previous_y = 0;
    const handle_down = event => {
      dragging = true;
      previous_x = event.clientX;
      previous_y = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    };
    const handle_move = event => {
      if (!dragging) return;
      camera.position.x = THREE.MathUtils.clamp(camera.position.x - (event.clientX - previous_x) * 0.012, -6, 6);
      camera.position.y = THREE.MathUtils.clamp(camera.position.y + (event.clientY - previous_y) * 0.008, 3.5, 9);
      previous_x = event.clientX;
      previous_y = event.clientY;
      camera.lookAt(0, 1.5, 0);
    };
    const handle_up = () => { dragging = false; };
    renderer.domElement.addEventListener('pointerdown', handle_down);
    renderer.domElement.addEventListener('pointermove', handle_move);
    renderer.domElement.addEventListener('pointerup', handle_up);
    renderer.domElement.addEventListener('pointercancel', handle_up);

    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.position.z = width < 640 ? 17 : 13;
      camera.lookAt(0, 1.5, 0);
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const time = performance.now() * 0.001;
      objects.forEach((object, index) => {
        if (object.userData.entry) {
          object.rotation.y = time * 0.35;
          object.rotation.x = Math.sin(time + index) * 0.12;
          object.position.y = 1.6 + Math.sin(time * 1.4 + index) * 0.12;
          const material = object.material;
          const selected = object.userData.entry.key === active_ref.current;
          material.emissiveIntensity = selected ? 0.75 : 0.28;
        } else if (object.geometry.type === 'TorusGeometry') {
          object.rotation.z = time * 0.2;
        }
      });
      stars.rotation.y = time * 0.008;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handle_pointer);
      renderer.domElement.removeEventListener('pointerdown', handle_down);
      renderer.domElement.removeEventListener('pointermove', handle_move);
      renderer.domElement.removeEventListener('pointerup', handle_up);
      renderer.domElement.removeEventListener('pointercancel', handle_up);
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

  return (
    <section className="game-scene-shell" aria-label="可交互的三维应用场景">
      <div className="game-scene-heading">
        <div><span className="game-scene-kicker">模型工作站 · 三维导航</span><h1>选择你的目的地</h1></div>
        <span className="game-scene-hint">拖动旋转视角 · 点击场景进入</span>
      </div>
      <div className="game-scene" ref={host_ref} />
      <div className="game-scene-destinations">
        {ENTRIES.map(entry => <button key={entry.key} type="button" onClick={() => on_select(entry.key)} className={active === entry.key ? 'game-destination is-active' : 'game-destination'}><span className="game-destination-dot" style={{ backgroundColor: `#${entry.color.toString(16).padStart(6, '0')}` }} /><span><strong>{entry.name}</strong><small>{entry.detail}</small></span><span className="game-destination-arrow">↗</span></button>)}
      </div>
    </section>
  );
}

export { GameScene };
