import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI;
const TAU = PI * 2;
const SIDES = [-1, 1];
const UP = new T.Vector3(0, 1, 0);
const TINTS = {
  test: [0x10cba9, 0x63ffe2, 0x006483, 0x84fff0],
  tasks: [0x2469ef, 0x61dfff, 0x102969, 0x54caff],
  gallery: [0xff9024, 0xffd262, 0x952e20, 0xffbd42]
};

function palette(key, night) {
  const [paint, light, low, high] = TINTS[key];
  const finish = (color, roughness, metalness) => new T.MeshStandardMaterial({ color, roughness, metalness });
  const lamp = color => new T.MeshBasicMaterial({ color });
  const glass = finish(0xffffff, 0.16, 0.22);
  glass.vertexColors = true;
  glass.emissive.set(paint);
  glass.emissiveIntensity = night ? 0.33 : 0.055;
  const glow = new T.MeshBasicMaterial({
    color: light, vertexColors: true, blending: T.AdditiveBlending, transparent: true,
    depthWrite: false, opacity: night ? 0.68 : 0.26
  });
  return {
    white: finish(0xf0f6ff, 0.29, 0.09), navy: finish(0x182f50, 0.43, 0.32),
    alloy: finish(0x7392b1, 0.32, 0.54), accent: finish(paint, 0.28, 0.21),
    glass, low: new T.Color(low), high: new T.Color(high), glow, night,
    light: lamp(light), pearl: lamp(0xf2ffff), signal: lamp(0xff5940)
  };
}

function faceted(shape) {
  const geometry = shape.toNonIndexed();
  geometry.computeVertexNormals();
  return geometry;
}

function batch(group, materials) {
  const parts = new Map();
  let frame = new T.Matrix4();

  function local(x, y, z, yaw, build) {
    const previous = frame;
    frame = previous.clone().multiply(new T.Matrix4().makeRotationY(yaw).setPosition(x, y, z));
    build();
    frame = previous;
  }

  function radial(count, radius, build, offset = 0) {
    for (let i = 0; i < count; i++) {
      const angle = i * TAU / count + offset;
      local(Math.sin(angle) * radius, 0, Math.cos(angle) * radius, angle, () => build(i));
    }
  }

  function add(material, geometry, x = 0, y = 0, z = 0) {
    if (material === materials.glass) {
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      const positions = geometry.attributes.position;
      const colors = new T.BufferAttribute(new Float32Array(positions.count * 3), 3);
      const color = new T.Color();
      for (let i = 0; i < positions.count; i++) {
        const t = (positions.getY(i) - min.y) / (max.y - min.y || 1);
        const glint = 0.075 * Math.cos(positions.getX(i) * 5 - t * 3);
        color.lerpColors(materials.low, materials.high, Math.max(0, t * t * 0.93 + glint));
        colors.setXYZ(i, color.r, color.g, color.b);
      }
      geometry.setAttribute('color', colors);
    }
    geometry.deleteAttribute('uv');
    geometry.translate(x, y, z).applyMatrix4(frame);
    if (!geometry.index) geometry.setIndex(Array.from({ length: geometry.attributes.position.count }, (_, i) => i));
    if (!parts.has(material)) parts.set(material, []);
    parts.get(material).push(geometry);
  }

  function box(material, w, h, d, x, y, z, radius = 0, tilt = 0) {
    const shape = radius ? new RoundedBoxGeometry(w, h, d, radius > 0.065 ? 2 : 1, radius) : new T.BoxGeometry(w, h, d);
    add(material, shape.rotateZ(tilt), x, y, z);
  }

  function drum(material, top, bottom, height, y, sides = 64) {
    const shape = new T.CylinderGeometry(top, bottom, height, sides).rotateY(PI / sides);
    add(material, sides <= 16 ? faceted(shape) : shape, 0, y, 0);
  }

  function beam(material, radius, a, b, sides = 8) {
    const start = new T.Vector3(...a);
    const delta = new T.Vector3(...b).sub(start);
    const middle = start.clone().addScaledVector(delta, 0.5);
    const shape = new T.CylinderGeometry(radius, radius, delta.length(), sides);
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, delta.normalize()));
    add(material, shape, middle.x, middle.y, middle.z);
  }

  function ring(material, radius, tube, y, z = 0, tilt = PI / 2, sweep = TAU) {
    const shape = new T.TorusGeometry(radius, tube, 8, Math.ceil(64 * sweep / TAU), sweep);
    add(material, shape.rotateX(tilt), 0, y, z);
  }

  function halo(x, y, z, width, height) {
    const shape = new T.RingGeometry(0, 1, 32, 8);
    const positions = shape.attributes.position;
    const color = new T.BufferAttribute(new Float32Array(positions.count * 3), 3);
    for (let i = 0; i < positions.count; i++) {
      const k = Math.max(0, 1 - Math.hypot(positions.getX(i), positions.getY(i))) ** 3;
      color.setXYZ(i, k, k, k);
    }
    shape.setAttribute('color', color);
    add(materials.glow, shape.scale(width, height, 1), x, y, z);
  }

  function finish() {
    for (const [material, shapes] of parts) {
      const mesh = new T.Mesh(mergeGeometries(shapes), material);
      mesh.castShadow = material.isMeshStandardMaterial === true;
      mesh.receiveShadow = mesh.castShadow;
      group.add(mesh);
    }
    parts.clear();
  }

  return { ...materials, add, box, drum, beam, ring, local, radial, halo, finish };
}

function entrance(b, front) {
  const { white, navy, alloy, glass, accent, pearl, light, box, local, halo } = b;
  local(0, 0, front, 0, () => {
    box(white, 1.42, 1.47, 0.52, 0, 0.91, -0.18, 0.14);
    box(navy, 1.17, 1.34, 0.14, 0, 0.86, 0.066, 0.065);
    for (const s of SIDES) {
      box(alloy, 0.47, 1.09, 0.04, s * 0.244, 0.81, 0.137, 0.018);
      box(glass, 0.417, 0.79, 0.048, s * 0.244, 0.926, 0.149, 0.023);
      box(navy, 0.42, 0.055, 0.034, s * 0.244, 0.577, 0.17);
      box(pearl, 0.032, 0.16, 0.026, s * 0.068, 0.685, 0.19, 0.01);
      box(light, 0.032, 0.88, 0.036, s * 0.54, 0.84, 0.14);
    }
    box(accent, 1.32, 0.115, 0.43, 0, 1.535, 0.108, 0.053);
    box(pearl, 0.62, 0.036, 0.06, 0, 1.528, 0.302, 0.014);
    box(light, 0.3, 0.042, 0.055, 0, 1.419, 0.15, 0.019);
    for (let i = 0; i < 3; i++) {
      const z = 0.154 + i * 0.14;
      const y = 0.27 - i * 0.09;
      box(i === 2 ? alloy : white, 1.36 + i * 0.14, y, 0.31, 0, y / 2, z, 0.032);
      box(navy, 1.18, 0.022, 0.028, 0, y - 0.033, z + 0.15);
      for (const s of SIDES) box(light, 0.15, 0.023, 0.036, s * 0.48, y - 0.033, z + 0.156);
    }
    if (b.night) halo(0, 1.477, 0.35, 0.83, 0.35);
  });
}

function laboratory(b, moving) {
  const { add, box, drum, radial, local, ring, beam, white, alloy, navy, accent, glass, light, pearl } = b;
  drum(navy, 1.85, 1.93, 0.19, 0.095);
  drum(alloy, 1.92, 1.92, 0.085, 0.2);
  drum(white, 1.81, 1.9, 0.32, 0.4);
  drum(accent, 1.8, 1.82, 0.085, 0.59);
  drum(navy, 1.72, 1.77, 1.13, 1.19);
  drum(glass, 1.75, 1.78, 0.63, 1.16, 16);
  ring(light, 1.765, 0.023, 0.805);
  radial(16, 1.73, i => {
    if (i === 0) return;
    box(white, 0.65, 0.32, 0.146, 0, 0.697, 0, 0.04);
    box(white, 0.65, 0.155, 0.15, 0, 1.565, 0, 0.03);
    box(navy, 0.058, 0.68, 0.105, 0.342, 1.16, -0.028);
    box(pearl, 0.38, 0.023, 0.036, 0, 1.413, 0.015);
    if (i % 2) return;
    box(white, 0.21, 1.27, 0.25, 0, 1.07, 0.043, 0.063);
    box(accent, 0.093, 0.66, 0.046, 0, 1.121, 0.161, 0.02);
  });
  drum(white, 1.9, 1.79, 0.19, 1.72);
  drum(navy, 1.91, 1.91, 0.099, 1.852);
  ring(light, 1.911, 0.025, 1.852);
  drum(white, 1.74, 1.93, 0.18, 1.984);
  ring(accent, 1.7, 0.056, 2.081);
  const dome = new T.SphereGeometry(1.66, 64, 28, 0, TAU, 0, PI / 2);
  add(glass, dome.scale(1, 0.925, 1), 0, 2.07, 0);
  radial(8, 0, i => {
    const rib = new T.TorusGeometry(1.665, i % 2 ? 0.04 : 0.024, 8, 24, PI / 2);
    add(i % 2 ? white : alloy, rib.scale(1, 0.925, 1).rotateY(-PI / 2), 0, 2.07, 0);
  }, PI / 8);
  ring(light, 1.569, 0.014, 2.585);
  ring(white, 1.223, 0.026, 3.116);
  for (const s of SIDES) {
    local(s * 1.932, 0, -0.13, 0, () => {
      drum(navy, 0.32, 0.34, 0.26, 0.17, 12);
      drum(white, 0.298, 0.331, 0.48, 0.496);
      drum(glass, 0.238, 0.238, 0.97, 1.16, 32);
      for (const y of [0.77, 1.58]) ring(light, 0.25, 0.03, y);
      drum(white, 0.23, 0.31, 0.171, 1.711);
      drum(accent, 0.177, 0.19, 0.08, 1.831);
      radial(4, 0.232, () => box(alloy, 0.054, 0.89, 0.06, 0, 1.177, 0), PI / 4);
    });
  }
  entrance(b, 1.685);
  drum(navy, 0.354, 0.437, 0.096, 3.59);
  drum(white, 0.233, 0.391, 0.085, 3.67);
  drum(light, 0.167, 0.18, 0.052, 3.732);
  const orbit = new T.Group();
  orbit.position.y = 4.02;
  moving.add(orbit);
  const atom = batch(orbit, b);
  atom.add(pearl, new T.SphereGeometry(0.105, 20, 12));
  atom.radial(3, 0, () => {
    atom.add(light, new T.TorusGeometry(0.353, 0.017, 6, 44).scale(1, 0.51, 1).rotateZ(0.713));
    atom.add(accent, new T.SphereGeometry(0.041, 10, 8), 0.267, 0.231, 0);
  });
  atom.finish();
  b.halo(0, 4.02, 0.15, 0.46, 0.36);
  return time => { orbit.rotation.y = time * 0.74; };
}

function control_tower(b, moving) {
  const { add, box, drum, radial, local, ring, beam, white, alloy, navy, accent, glass, light, pearl, signal } = b;
  drum(navy, 1.98, 2.03, 0.21, 0.105, 12);
  drum(white, 1.69, 1.98, 0.315, 0.3475, 12);
  drum(accent, 1.62, 1.73, 0.12, 0.542, 12);
  drum(navy, 1.27, 1.64, 0.91, 1.032, 12);
  drum(white, 1.036, 1.395, 0.32, 1.545, 12);
  drum(glass, 0.889, 1.026, 1.777, 2.421, 8);
  radial(8, 0, i => {
    const wide = i % 2 === 1;
    const width = wide ? 0.53 : 0.252;
    add(white, new RoundedBoxGeometry(width, 1.89, 0.332, 2, 0.09).rotateX(-0.126), 0, 2.366, 0.969);
    add(wide ? accent : navy, new RoundedBoxGeometry(width * 0.61, 1.41, 0.103, 1, 0.031).rotateX(-0.126), 0, 2.386, 1.112);
    add(light, new T.BoxGeometry(0.041, 1.054, 0.04).rotateX(-0.126), 0, 2.529, 1.152);
    if (!wide) return;
    box(white, 0.72, 1.1, 0.614, 0, 0.985, 1.459, 0.085);
    box(accent, 0.571, 0.752, 0.185, 0, 1.032, 1.716, 0.08);
    for (let j = 0; j < 4; j++) box(navy, 0.354, 0.058, 0.04, 0, 0.836 + j * 0.119, 1.81);
  });
  for (const s of SIDES) {
    local(s * 1.7, 0, -0.22, 0, () => {
      box(navy, 1.04, 0.38, 1.24, 0, 0.19, 0, 0.114);
      box(white, 0.904, 0.92, 1.06, 0, 0.746, 0, 0.138);
      box(glass, 0.75, 0.374, 0.16, 0, 0.735, 0.487, 0.065);
      box(light, 0.54, 0.033, 0.049, 0, 1.015, 0.527);
      box(accent, 0.633, 0.18, 0.886, 0, 1.183, 0, 0.072);
    });
  }
  entrance(b, 1.543);
  drum(navy, 1.214, 0.989, 0.23, 3.163, 12);
  drum(light, 1.32, 1.22, 0.052, 3.288, 12);
  drum(white, 1.833, 1.301, 0.378, 3.495, 12);
  drum(accent, 1.884, 1.84, 0.144, 3.744, 12);
  drum(navy, 1.858, 1.891, 0.09, 3.831, 12);
  drum(glass, 1.791, 1.552, 0.78, 4.223, 12);
  radial(12, 1.66, i => {
    box(light, 0.61, 0.037, 0.038, 0, 3.745, 0.157);
    beam(i % 3 ? navy : white, i % 3 ? 0.036 : 0.073, [0.407, 3.856, -0.158], [0.471, 4.613, 0.072]);
    box(pearl, 0.455, 0.028, 0.041, 0, 4.507, 0.051);
    box(alloy, 0.045, 0.208, 0.039, 0.451, 3.966, 0.101);
    beam(alloy, 0.016, [-0.472, 4.063, 0.102], [0.472, 4.063, 0.102]);
  });
  drum(navy, 1.878, 1.861, 0.118, 4.636, 12);
  drum(white, 1.751, 1.963, 0.226, 4.787, 12);
  drum(accent, 1.387, 1.767, 0.16, 4.963, 12);
  drum(white, 1.263, 1.411, 0.09, 5.055, 12);
  ring(light, 1.181, 0.025, 5.106);
  local(-1.089, 0, -0.211, 0, () => {
    drum(navy, 0.15, 0.217, 0.321, 5.22, 10);
    drum(alloy, 0.042, 0.069, 1.252, 5.941, 12);
    for (let i = 0; i < 3; i++) {
      const y = 5.51 + i * 0.227;
      box(white, 0.543 - i * 0.101, 0.046, 0.06, 0, y, 0, 0.019);
      drum(accent, 0.094, 0.094, 0.089, y, 12);
    }
    add(signal, new T.SphereGeometry(0.085, 16, 12), 0, 6.615, 0);
  });
  local(0.224, 0, 0, 0, () => {
    drum(navy, 0.411, 0.534, 0.166, 5.172, 16);
    drum(alloy, 0.193, 0.281, 0.338, 5.403, 16);
    drum(light, 0.25, 0.268, 0.047, 5.366, 16);
  });
  const pivot = new T.Group();
  pivot.position.set(0.224, 5.512, 0);
  moving.add(pivot);
  const dish = new T.Group();
  dish.rotation.x = 0.823;
  pivot.add(dish);
  const antenna = batch(dish, b);
  const profile = [[0, -0.09], [0.238, -0.072], [0.47, -0.014], [0.674, 0.089], [0.887, 0.249], [0.89, 0.317], [0.681, 0.176], [0.446, 0.075], [0.222, 0.021], [0, 0]];
  antenna.add(white, new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 56));
  antenna.ring(accent, 0.885, 0.044, 0.303);
  antenna.ring(alloy, 0.525, 0.018, 0.111);
  antenna.drum(navy, 0.162, 0.177, 0.075, 0.041, 16);
  antenna.radial(3, 0, () => antenna.beam(alloy, 0.021, [0, 0.215, 0.734], [0, 0.714, 0.033]));
  antenna.drum(accent, 0.083, 0.119, 0.185, 0.718, 16);
  antenna.drum(pearl, 0.06, 0.079, 0.053, 0.842, 16);
  antenna.finish();
  return time => { pivot.rotation.y = 0.68 * Math.sin(time * 0.39) + 0.133; };
}

function arch(b, material, inner, outer, depth, z, bevel = 0.027) {
  const shape = new T.Shape();
  shape.absarc(0, 0, outer, 0, PI, false);
  shape.absarc(0, 0, inner, PI, 0, true);
  shape.closePath();
  const shell = new T.ExtrudeGeometry(shape, {
    depth, curveSegments: 32, bevelEnabled: bevel > 0,
    bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2
  });
  b.add(material, shell, 0, 1.97, z - depth / 2);
}

function gallery(b, moving) {
  const { white, navy, alloy, glass, accent, light, pearl, box, add, local, drum, ring, halo } = b;
  box(navy, 4.49, 0.228, 3.642, 0, 0.114, -0.103, 0.113);
  box(alloy, 4.384, 0.101, 3.618, 0, 0.25, -0.103, 0.048);
  box(white, 4.332, 0.23, 3.537, 0, 0.389, -0.103, 0.098);
  box(navy, 3.723, 1.677, 2.662, 0, 1.152, -0.234, 0.11);
  add(navy, new T.CylinderGeometry(1.837, 1.837, 2.632, 48, 1, false, -PI / 2, PI).rotateX(-PI / 2), 0, 1.97, -0.23);
  arch(b, glass, 1.835, 1.9, 2.835, -0.153, 0);
  for (const z of [-1.565, -0.681, 0.179, 1.374]) {
    const end = Math.abs(z) > 1;
    arch(b, white, end ? 1.678 : 1.859, end ? 2.092 : 1.985, end ? 0.39 : 0.093, z);
    arch(b, accent, end ? 1.84 : 1.975, end ? 2.115 : 2.008, end ? 0.188 : 0.052, z, 0.013);
  }
  arch(b, navy, 1.684, 1.86, 0.072, 1.583, 0.009);
  arch(b, light, 1.732, 1.782, 0.032, 1.631, 0.006);
  for (const s of SIDES) {
    const x = 1.896 * s;
    for (const z of [1.376, -1.561]) {
      box(white, 0.452, 1.564, 0.455, x, 1.2, z, 0.066);
      box(accent, 0.514, 0.163, 0.498, x, 1.917, z, 0.051);
      box(navy, 0.214, 1.47, 0.093, 1.78 * s, 1.207, z + 0.204, 0.038);
      box(light, 0.051, 1.372, 0.032, 1.762 * s, 1.236, z + 0.26);
    }
    local(x, 0, -0.102, s * PI / 2, () => {
      box(glass, 2.69, 1.314, 0.1, 0, 1.316, 0.013);
      for (const y of [0.644, 1.933]) box(white, 2.672, 0.18, 0.262, 0, y, 0.014, 0.045);
      for (let i = -1; i <= 1; i++) {
        const offset = i * 0.86;
        box(navy, 0.663, 0.954, 0.1, offset, 1.28, 0.078, 0.048);
        box(accent, 0.57, 0.064, 0.173, offset, 0.914, 0.123, 0.028);
        box(light, 0.371, 0.033, 0.072, offset, 1.673, 0.148);
        const exhibit = i === 0 ? new T.IcosahedronGeometry(0.219) : new T.OctahedronGeometry(0.219);
        add(i === 0 ? accent : glass, exhibit.scale(0.9, 1.22, 0.81), offset, 1.288, 0.16);
      }
    });
    local(1.173 * s, 0, 1.28, 0, () => {
      box(white, 0.89, 1.656, 0.434, 0, 1.197, 0, 0.119);
      box(navy, 0.754, 1.287, 0.122, 0, 1.202, 0.208, 0.058);
      box(glass, 0.652, 1.118, 0.075, 0, 1.205, 0.254, 0.033);
      box(pearl, 0.417, 0.033, 0.064, 0, 1.686, 0.29);
      box(alloy, 0.562, 0.113, 0.223, 0, 0.803, 0.319, 0.047);
      box(light, 0.345, 0.027, 0.173, 0, 0.872, 0.312);
      const exhibit = s < 0 ? new T.IcosahedronGeometry(0.237) : new T.TorusKnotGeometry(0.143, 0.042, 56, 7);
      add(white, exhibit.rotateZ(s * 0.44), 0, 1.258, 0.38);
    });
  }
  entrance(b, 1.472);
  local(0, 0, 1.329, 0, () => {
    drum(navy, 0.688, 0.536, 0.178, 1.705, 12);
    drum(accent, 0.566, 0.664, 0.105, 1.842, 12);
    drum(light, 0.416, 0.507, 0.057, 1.922, 32);
    ring(pearl, 0.303, 0.018, 1.964);
  });
  ring(accent, 0.858, 0.06, 2.684, 1.112, 0);
  ring(light, 0.767, 0.019, 2.684, 1.133, 0);
  for (let i = 0; i < 9; i++) {
    const a = i * PI / 8;
    box(pearl, 0.058, 0.094, 0.041, 0.858 * Math.cos(a), 2.684 + 0.858 * Math.sin(a), 1.166, 0, a - PI / 2);
  }
  const gem = new T.Group();
  moving.add(gem);
  const crystal = batch(gem, b);
  const facet = new T.CylinderGeometry(0.364, 0.411, 0.272, 6, 1, true);
  crystal.add(glass, faceted(facet));
  crystal.add(accent, faceted(new T.ConeGeometry(0.364, 0.426, 6)), 0, 0.349, 0);
  crystal.add(glass, faceted(new T.ConeGeometry(0.411, 0.426, 6).rotateX(PI)), 0, -0.349, 0);
  crystal.radial(6, 0, () => {
    crystal.beam(light, 0.013, [0, 0.562, 0], [0, 0.136, 0.364], 5);
    crystal.beam(pearl, 0.012, [0, 0.136, 0.364], [0, -0.136, 0.411], 5);
    crystal.beam(light, 0.013, [0, -0.136, 0.411], [0, -0.562, 0], 5);
  });
  crystal.finish();
  halo(0, 2.66, 1.859, 1.164, 1.26);
  return time => {
    gem.position.set(0, 2.682 + Math.sin(time * 1.91) * 0.091, 1.463);
    gem.rotation.y = time * 0.828;
  };
}

const BUILDERS = { test: laboratory, tasks: control_tower, gallery };

export function make_station(key, night = false) {
  if (!Object.hasOwn(BUILDERS, key)) throw new RangeError(`未知星港建筑: ${key}`);
  const group = new T.Group();
  group.name = key;
  const building = batch(group, palette(key, night));
  const update = BUILDERS[key](building, group);
  building.finish();
  update(0);
  return { group, update };
}
