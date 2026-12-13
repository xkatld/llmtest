import * as THREE from 'three';
import { seeded_random, surface } from './sky.js';

export const STATIONS = [
  { key: 'test', name: '实验室', color: '#52f2c3', x: -5.1, z: -3, height: 4.35 },
  { key: 'tasks', name: '任务中心', color: '#75caff', x: 0, z: -6.9, height: 6.8 },
  { key: 'gallery', name: '档案馆', color: '#ffb461', x: 5.1, z: -3, height: 4.4 }
];
export const SPAWN = 5.2;
const TAU = Math.PI * 2;

function deck_texture(night) {
  return surface(3072, 3072, (ctx, w) => {
    const random = seeded_random(6005);
    ctx.translate(w / 2, w / 2);
    ctx.scale(w / 26, w / 26);
    const plate = night ? '#546891' : '#c3cfdc';
    const border = night ? '#1c3053' : '#566c88';
    const grass = night ? '#20606d' : '#78cb91';
    const line = (a, b, c, d, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.stroke();
    };
    const ring = (r, color, width, start = 0, end = TAU) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, start, end);
      if (width) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.fill();
      }
    };
    ctx.fillStyle = grass;
    ctx.fillRect(-13, -13, 26, 26);
    for (let i = 0; i < 21000; i++) {
      const x = random() * 26 - 13;
      const y = random() * 26 - 13;
      ctx.fillStyle = random() < 0.53 ? '#f1ffb13b' : '#00618418';
      ctx.fillRect(x, y, random() * 0.12, 0.05);
    }
    ring(12.65, border, 0.68);
    ring(12.45, plate, 0.16);
    for (let i = 0; i < 40; i++) ring(12.7, '#91ffff', 0.07, i * TAU / 40, (i + 0.66) * TAU / 40);
    const road = (x1, z1, x2, z2, accent) => {
      const length = Math.hypot(x2 - x1, z2 - z1);
      ctx.save();
      ctx.translate(x1, z1);
      ctx.rotate(Math.atan2(z2 - z1, x2 - x1));
      for (const [width, color] of [[2.56,'#10404446'],[2.38,border],[2.12,plate],[1.89,border],[1.79,plate]]) {
        line(0, 0, length, 0, color, width);
      }
      for (let i = 0; i < length; i += 0.86) {
        line(i, -0.92, i, 0.92, border, 0.016);
        line(i + 0.022, -0.9, i + 0.022, 0.9, '#ffffff66', 0.016);
        for (const y of [-1.12, 1.12]) line(i, y, i + 0.66, y, accent, 0.062);
      }
      for (const x of [length * 0.52, length * 0.52 + 0.25]) {
        for (const side of [-1, 1]) line(x, side * 0.25, x + 0.14, 0, border, 0.074);
      }
      ctx.restore();
    };
    road(0, 12.7, 0, SPAWN, '#fff2be');
    for (const { x, z, color } of STATIONS) road(0, SPAWN, x, z, color);
    for (const { x, z, color } of [...STATIONS, { x: 0, z: SPAWN, color: '#6dfbff' }]) {
      ctx.save();
      ctx.translate(x, z);
      ring(2.86, border);
      ring(2.76, plate);
      ring(2.53, border, 0.26);
      for (let i = 0; i < 16; i++) {
        ring(2.54, i % 4 ? color : '#ff9d3d', 0.086, 0.04, 0.32);
        line(1.75, 0, 2.84, 0, border, 0.021);
        line(2.25, 0.1, 2.35, 0.1, border, 0.035);
        ctx.rotate(TAU / 16);
      }
      ring(1.8, border, 0.05);
      ring(1.68, night ? '#20385a' : '#92aac0');
      ring(1.41, color, 0.036);
      ring(0.97, '#ffffff85', 0.024);
      ctx.restore();
    }
  });
}

function scatter(scene, random) {
  const batches = new Map();
  const transform = new THREE.Object3D();
  const rock = new THREE.DodecahedronGeometry(1, 0);
  const stem = new THREE.CylinderGeometry(0.65, 1, 1, 7);
  const lamp = new THREE.BoxGeometry();
  const cone = new THREE.ConeGeometry(1, 1, 9);
  const add = (geometry, color, x, y, z, w, h, d, angle = 0) => {
    if (!batches.has(geometry)) batches.set(geometry, []);
    transform.position.set(x, y, z);
    transform.scale.set(w, h, d);
    transform.rotation.y = angle;
    transform.updateMatrix();
    batches.get(geometry).push([transform.matrix.clone(), new THREE.Color(color)]);
  };
  const tree = (x, y, z, h) => {
    add(stem, 0x71494a, x, y + h * 0.24, z, h * 0.063, h * 0.52, h * 0.063);
    for (let j = 0; j < 3; j++) {
      const r = h * (0.27 - 0.045 * j);
      add(cone, [0x117562, 0x21a776, 0x6fce81][j], x, y + (0.47 + j * 0.195) * h, z, r, h * 0.45, r, random());
    }
  };
  for (const side of [-1, 1]) {
    for (const [x, z, height] of [[8.35,-3.8,3.6],[9.4,-2.6,2.55],[8.6,-1.55,1.7],[3.65,-8,2.7],[5,-8.7,3.45],[7.25,-6.2,2.25],[9.6,2.9,4.25],[8.1,4.4,2.65],[6.7,7.7,2.4],[5.7,8.4,1.75]]) {
      tree(side * x, 0, z, height * (0.9 + random() * 0.22));
    }
    for (const [x, z] of [[3,3.7],[1.46,-2.9],[4.14,1.46],[1.49,8.34]]) {
      add(stem, 0x213b55, side * x, 0.34, z, 0.13, 0.68, 0.13);
      add(lamp, 0xffe2a3, side * x, 0.7, z, 0.16, 0.26, 0.16);
      add(stem, 0x445575, side * x, 0.85, z, 0.15, 0.06, 0.15);
    }
  }
  for (let i = 0; i < 85; i++) {
    const a = i * 2.4;
    const r = 9 + random() * 3;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    if (Math.abs(x) < 2 || z > 6 && Math.abs(x) < 5) continue;
    const size = 0.26 + random() * 0.56;
    add(rock, i % 4 ? 0x299c77 : 0x7891a4, x, size * 0.35, z, size, size, size, a);
  }
  for (const side of [-1, 1]) {
    for (const [x, z] of [[2.1,-1.3],[2.7,-0.83],[5.2,1.2],[4,3.54],[3.18,5.18],[3.65,6.95],[6.15,4.27],[7.2,0],[2.35,8.95]]) {
      for (let j = 0; j < 12; j++) {
        const dx = (x + random() * 0.94) * side;
        const dz = z + random() * 0.62;
        const size = random() * 0.36 + 0.11;
        add(rock, [0x4ab375,0x93d260,0x21a48e][j % 3], dx, 0.04, dz, size, size, size, j);
        add(rock, [0xffbd53,0xff9067,0xfff6d9][j % 3], dx, size * 0.95, dz, 0.075, 0.07, 0.075);
      }
    }
  }
  for (let i = 0; i < 15; i++) {
    const a = (i + 0.5) * TAU / 15;
    const d = random() * 16 + 23;
    const x = Math.sin(a) * d;
    const z = -Math.cos(a) * d;
    const y = random() * 5.8 + 0.2;
    const size = 1.4 + random() * 2.15;
    add(rock, 0x4a6486, x, y - size * 0.73, z, size, size * 1.17, size);
    add(rock, 0x56b694, x, y, z, size, size * 0.45, size);
    for (let j = -1; j <= 1; j++) tree(x + size * j * 0.37, y + 0.33 * size, z, (0.3 + random() * 0.9) * size);
  }
  for (const [geometry, items] of batches) {
    const material = geometry === lamp ? new THREE.MeshBasicMaterial() : new THREE.MeshStandardMaterial({ roughness: 0.89, flatShading: true });
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = geometry !== lamp;
    scene.add(mesh);
  }
}

export function add_harbor(scene, night) {
  const map = deck_texture(night);
  map.anisotropy = 4;
  const deck = new THREE.Mesh(new THREE.CircleGeometry(13, 112), new THREE.MeshStandardMaterial({ map, roughness: 0.69, metalness: 0.07 }));
  deck.rotation.x = -Math.PI / 2;
  deck.receiveShadow = true;
  scene.add(deck);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(13, 10, 3, 48), new THREE.MeshStandardMaterial({ color: 0x475d79 }));
  base.position.y = -1.51;
  scene.add(base);
  const random = seeded_random(947);
  scatter(scene, random);
  const grad = surface(128, 128, ctx => {
    const fill = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
    fill.addColorStop(0, '#fff');
    fill.addColorStop(0.5, '#ffffff9f');
    fill.addColorStop(1, '#ffffff00');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 128, 128);
  });
  function shade(x, z, size, color, light = false) {
    const material = new THREE.MeshBasicMaterial({ map: grad, color, transparent: true, opacity: 0.75, depthWrite: false, blending: light ? THREE.AdditiveBlending : THREE.NormalBlending });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(x, light ? 0.026 : 0.014, z);
    scene.add(plane);
    return plane;
  }
  for (const { x, z, color } of STATIONS) {
    shade(x, z, 6.5, 0x162042);
    if (night) {
      shade(x * 0.78, z + 2, 4.8, color, true);
      const light = new THREE.PointLight(color, 5, 5);
      light.position.set(x * 0.76, 1.7, z + 2.15);
      scene.add(light);
    }
  }
  const shadow = shade(0, SPAWN, 1.85, 0x0d1a35);
  const dust = new THREE.BufferGeometry();
  dust.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 240 }, () => [(random() - 0.5) * 32, random() * 8 + 0.5, (random() - 0.5) * 24]).flat(), 3));
  const particles = new THREE.Points(dust, new THREE.PointsMaterial({ map: grad, color: 0xfff4b8, size: night ? 0.1 : 0.05, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(particles);
  return (time, position) => {
    shadow.position.set(position.x, 0.015, position.z);
    shadow.material.opacity = 0.83 / (1 + position.y);
    particles.rotation.y = time * 0.034;
    particles.position.y = Math.sin(time * 0.7) * 0.4;
  };
}
