import * as THREE from 'three';

export function seeded_random(seed) {
  return () => {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  };
}

export function surface(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function draw_planet(ctx, night) {
  ctx.save();
  ctx.rotate(-0.34);
  const ring = (start, color, width, radius) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius, radius * 0.18, 0, start, start + Math.PI);
    ctx.stroke();
  };
  const rings = start => {
    ring(start, '#fff7ed80', 7, 148);
    ring(start, '#ffeed998', 2, 157);
    ring(start, '#fffaff6b', 1, 162);
    ring(start, '#ffe1cc50', 4, 135);
  };
  rings(Math.PI);
  ctx.save();
  const fill = ctx.createRadialGradient(38, 52, 32, 32, 40, 141);
  fill.addColorStop(0, night ? '#1a2462' : '#76c7f7');
  fill.addColorStop(0.62, night ? '#5652aa' : '#acddfa');
  fill.addColorStop(0.92, night ? '#ffb8b0' : '#fff1ce');
  fill.addColorStop(1, '#ffffff');
  ctx.beginPath();
  ctx.arc(0, 0, 91, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.shadowColor = '#fff6ed99';
  ctx.shadowBlur = 22;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.clip();
  for (const y of [-50, -42, -36, -17, 8, 30, 45, 51, 55]) {
    ctx.strokeStyle = '#ffffff1a';
    ctx.lineWidth = y === -17 ? 19 : 3;
    ctx.beginPath();
    ctx.ellipse(0, y, 100, 16, 0, 0, Math.PI);
    ctx.stroke();
  }
  ctx.restore();
  rings(0);
  ctx.restore();
}

function atmosphere(night) {
  const random = seeded_random(629);
  const sky = surface(4096, 2048, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    const colors = night ? ['#030626', '#0d174b', '#354995', '#9d83ca', '#536bba', '#152870'] : ['#1759d6', '#187ee6', '#66c6fc', '#ffe8d2', '#90dafa', '#3770c5'];
    [0, 0.32, 0.45, 0.508, 0.61, 1].forEach((v, i) => gradient.addColorStop(v, colors[i]));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < (night ? 5400 : 470); i++) {
      const x = random() * w;
      const y = random() * h / 2;
      const r = random() ** 5 * 1.65 + 0.48;
      ctx.fillStyle = '#ffffffcc';
      ctx.fillRect(x, y, r, r);
      if (r > 2.1) {
        ctx.fillRect(x - 3, y, 8, 1);
        ctx.fillRect(x, y - 3, 1, 8);
      }
    }
    ctx.save();
    ctx.translate(w / 4 - 141, h / 2 - 104);
    ctx.scale(0.57, 0.57);
    draw_planet(ctx, night);
    ctx.restore();
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < 62; i++) {
        const x = random() * w;
        const y = 1010 + layer * 55 + random() * 55;
        const span = random() * 135 + 60;
        const fill = ctx.createLinearGradient(0, y - 68, 0, y + 17);
        fill.addColorStop(0, night ? '#ffd5f289' : '#fffef6');
        fill.addColorStop(0.5, night ? '#ad9ff387' : '#fffefaed');
        fill.addColorStop(1, night ? '#5054a654' : '#bedfff22');
        ctx.fillStyle = fill;
        ctx.beginPath();
        for (let j = -5; j <= 5; j++) {
          const size = (1 - Math.abs(j) / 6) * (0.15 + random() * 0.32) * span;
          const cx = x + j * span / 5;
          ctx.moveTo(cx, y);
          ctx.ellipse(cx, y, size * 1.6, size, 0, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }
  });
  sky.mapping = THREE.EquirectangularReflectionMapping;
  return sky;
}

export function add_sky(scene, night) {
  scene.background = atmosphere(night);
  scene.environment = surface(512, 256, (ctx, w, h) => {
    const fill = ctx.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, '#78bafd');
    fill.addColorStop(0.49, '#ffffff');
    fill.addColorStop(0.51, '#708fab');
    fill.addColorStop(1, '#243856');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    for (const x of [40, 65, 225, 440]) ctx.fillRect(x, 52, 20, 85);
  });
  scene.environment.mapping = THREE.EquirectangularReflectionMapping;
  scene.environmentIntensity = night ? 0.18 : 0.31;
  scene.fog = new THREE.Fog(night ? 0x6668b6 : 0xc4edff, 21, 56);
  scene.add(new THREE.HemisphereLight(night ? 0x9bbaff : 0xfffaff, night ? 0x6073db : 0x9cc7f3, night ? 0.64 : 1.14));
  const sun = new THREE.DirectionalLight(night ? 0xa9cbff : 0xffedd2, night ? 1.05 : 2.08);
  sun.position.set(-13, 17, 9);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 0.5, far: 52 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.016;
  sun.shadow.bias = -0.00017;
  sun.shadow.radius = 3.4;
  const rim = new THREE.DirectionalLight(night ? 0xafaaff : 0xfffcdf, night ? 1.35 : 0.66);
  rim.position.set(5, 5, -10);
  scene.add(sun, rim);
}
