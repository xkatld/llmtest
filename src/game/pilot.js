import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const WHITE = 0xfafcff;
const ICE = 0xc6dbee;
const STEEL = 0x6986a1;
const INK = 0x1a3049;
const RUBBER = 0x0e1b30;
const ORANGE = 0xff6412;
const GOLD = 0xffad38;
const HALF_PI = Math.PI / 2;
const SIDES = [-1, 1];

function serial_number() {
  const zero = new THREE.Shape();
  zero.moveTo(0.02, 0);
  zero.lineTo(0.083, 0).lineTo(0.103, 0.02).lineTo(0.103, 0.133);
  zero.lineTo(0.083, 0.153).lineTo(0.02, 0.153).lineTo(0, 0.133).lineTo(0, 0.02);
  const hole = new THREE.Path();
  hole.moveTo(0.035, 0.033);
  hole.lineTo(0.035, 0.12).lineTo(0.068, 0.12).lineTo(0.068, 0.033);
  zero.holes.push(hole);
  const seven = new THREE.Shape();
  seven.moveTo(0.122, 0.153);
  seven.lineTo(0.228, 0.153).lineTo(0.228, 0.123).lineTo(0.174, 0);
  seven.lineTo(0.132, 0).lineTo(0.186, 0.119).lineTo(0.122, 0.119);
  const geometry = new THREE.ShapeGeometry([zero, seven]);
  const points = geometry.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i) - 0.045;
    const y = points.getY(i) + 0.048;
    const z = 0.5 * Math.sqrt(1 - (x / 0.535) ** 2 - (y / 0.49) ** 2);
    points.setXYZ(i, x, y, z + 0.007);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function make_pilot() {
  const suit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.54, metalness: 0.1 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a2345, roughness: 0.15, metalness: 0.48, envMapIntensity: 0.72 });
  const light = new THREE.MeshStandardMaterial({ color: 0x3585a5, emissive: 0x36d5ff, roughness: 0.32 });
  const glint = new THREE.MeshBasicMaterial({ color: 0xd8faff });
  const sphere = new THREE.SphereGeometry(1, 18, 12);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 24);
  const batches = new Map();

  function joint(name, parent, x = 0, y = 0, z = 0) {
    const node = new THREE.Group();
    node.name = name;
    node.position.set(x, y, z);
    parent?.add(node);
    batches.set(node, new Map());
    return node;
  }

  function put(node, tint, source, x, y, z, rx = 0, ry = 0, rz = 0) {
    const geometry = source.index ? source.toNonIndexed() : source;
    geometry.deleteAttribute('uv');
    geometry.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const material = tint.isMaterial ? tint : suit;
    if (material === suit) {
      const color = new THREE.Color(tint);
      const colors = new Float32Array(geometry.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    const parts = batches.get(node);
    if (!parts.has(material)) parts.set(material, []);
    parts.get(material).push(geometry);
  }

  function box(node, tint, x, y, z, w, h, d, r, ...rotation) {
    const geometry = r ? new RoundedBoxGeometry(w, h, d, r > 0.025 ? 2 : 1, r) : new THREE.BoxGeometry(w, h, d);
    put(node, tint, geometry, x, y, z, ...rotation);
  }

  function oval(node, tint, x, y, z, w, h, d, ...rotation) {
    put(node, tint, sphere.clone().scale(w, h, d), x, y, z, ...rotation);
  }

  function disc(node, tint, x, y, z, radius, height, ...rotation) {
    put(node, tint, cylinder.clone().scale(radius, height, radius), x, y, z, ...rotation);
  }

  function ring(node, tint, x, y, z, radius, thickness, ...rotation) {
    put(node, tint, new THREE.TorusGeometry(radius, thickness, 8, 32), x, y, z, ...rotation);
  }

  const group = joint('pilot');
  const body = joint('suit', group, 0, 0.48);
  const head = joint('helmet', body, 0, 0.985, -0.015);
  const eyes = joint('eyes', head, 0, 0.006, -0.594);
  const antenna = joint('antenna', head, 0.53, 0.12, 0.026);
  const jets = joint('exhaust', body, 0, -0.04, 0.347);

  put(head, WHITE, new THREE.SphereGeometry(1, 56, 36).scale(0.535, 0.49, 0.5), 0, 0, 0);
  for (const [start, end] of [[0.115, 0.218], [0.245, 0.271]]) {
    const angle = Math.acos(-start / 0.535);
    const band = new THREE.SphereGeometry(1, 64, 4, 0, Math.PI * 2, angle, Math.acos(-end / 0.535) - angle);
    band.rotateZ(-HALF_PI).scale(0.538, 0.493, 0.503);
    put(head, ORANGE, band, 0, 0, 0);
  }
  put(head, INK, serial_number(), 0, 0, 0);
  const lens = new THREE.SphereGeometry(1, 48, 32);
  put(head, INK, lens.clone().scale(0.498, 0.391, 0.337), 0, -0.002, -0.23);
  put(head, glass, lens.scale(0.467, 0.352, 0.35), 0, -0.003, -0.265);
  for (const s of SIDES) {
    oval(eyes, light, s * 0.135, 0, 0, 0.034, 0.077, 0.02, 0, -s * 0.23);
    oval(head, GOLD, s * 0.221, -0.078, -0.565, 0.041, 0.013, 0.011, -0.19, -s * 0.39);
    for (const [offset, radius, depth, tint] of [
      [0.477, 0.206, 0.105, RUBBER], [0.531, 0.181, 0.074, ORANGE],
      [0.574, 0.146, 0.04, WHITE], [0.596, 0.099, 0.016, INK], [0.605, 0.058, 0.01, STEEL]
    ]) disc(head, tint, s * offset, -0.02, 0, radius, depth, 0, 0, HALF_PI);
    ring(head, light, s * 0.607, -0.02, 0, 0.076, 0.011, 0, HALF_PI);
    box(head, INK, s * 0.49, -0.025, 0.187, 0.106, 0.139, 0.07, 0.025, 0, s * 0.36);
    box(head, light, s * 0.499, -0.024, 0.222, 0.052, 0.077, 0.012, 0.006, 0, s * 0.36);
  }
  oval(head, glint, 0.225, 0.197, -0.503, 0.083, 0.023, 0.012, 0.69, -0.47, -0.36);
  oval(head, glint, 0.317, 0.128, -0.49, 0.022, 0.019, 0.01, 0.43, -0.65);
  box(head, INK, 0, -0.127, 0.446, 0.433, 0.103, 0.095, 0.044, 0.25);
  box(head, light, 0, -0.117, 0.496, 0.244, 0.029, 0.013, 0.006, 0.25);
  for (const s of SIDES) disc(head, STEEL, s * 0.167, -0.117, 0.495, 0.014, 0.013, HALF_PI + 0.25);
  disc(antenna, STEEL, 0, 0.04, 0, 0.039, 0.09);
  disc(antenna, INK, 0, 0.211, 0, 0.014, 0.27);
  disc(antenna, ORANGE, 0, 0.315, 0, 0.029, 0.051);
  oval(antenna, light, 0, 0.365, 0, 0.055, 0.055, 0.055);

  box(body, WHITE, 0, 0.296, 0, 0.59, 0.646, 0.465, 0.19);
  box(body, INK, 0, 0.085, 0, 0.588, 0.103, 0.477, 0.05);
  box(body, ICE, 0, 0.08, -0.242, 0.172, 0.108, 0.051, 0.023);
  box(body, ORANGE, 0, 0.08, -0.273, 0.091, 0.055, 0.014, 0.007);
  disc(body, INK, 0, 0.548, 0, 0.329, 0.093);
  ring(body, ORANGE, 0, 0.571, 0, 0.314, 0.039, HALF_PI);
  box(body, ICE, 0, 0.327, -0.23, 0.335, 0.226, 0.088, 0.04);
  box(body, INK, 0, 0.337, -0.274, 0.279, 0.132, 0.026, 0.012);
  box(body, light, 0.044, 0.348, -0.287, 0.132, 0.048, 0.01, 0.005);
  disc(body, ORANGE, -0.078, 0.338, -0.289, 0.033, 0.018, HALF_PI);

  box(body, INK, 0, 0.285, 0.271, 0.603, 0.522, 0.25, 0.079);
  box(body, ORANGE, 0, 0.284, 0.361, 0.421, 0.49, 0.198, 0.071);
  box(body, WHITE, 0, 0.29, 0.417, 0.357, 0.418, 0.143, 0.058);
  disc(body, STEEL, 0, 0.307, 0.487, 0.154, 0.036, HALF_PI);
  disc(body, RUBBER, 0, 0.307, 0.511, 0.137, 0.023, HALF_PI);
  ring(body, light, 0, 0.307, 0.524, 0.111, 0.015);
  const star = new THREE.Shape();
  star.moveTo(0, 0.083);
  star.lineTo(0.024, 0.024).lineTo(0.072, 0).lineTo(0.024, -0.024).lineTo(0, -0.083);
  star.lineTo(-0.024, -0.024).lineTo(-0.072, 0).lineTo(-0.024, 0.024);
  put(body, glint, new THREE.ShapeGeometry(star), 0, 0.307, 0.527);
  for (let i = -1; i <= 1; i++) box(body, INK, i * 0.055, 0.123, 0.487, 0.035, 0.017, 0.013, 0.005);
  for (const s of SIDES) {
    const x = s * 0.276;
    box(body, ICE, s * 0.198, 0.403, -0.176, 0.082, 0.25, 0.102, 0.036, 0, 0, -s * 0.19);
    disc(body, WHITE, x, 0.258, 0.347, 0.092, 0.329);
    oval(body, ORANGE, x, 0.417, 0.347, 0.093, 0.091, 0.093);
    disc(body, ORANGE, x, 0.131, 0.347, 0.096, 0.066);
    box(body, INK, x, 0.295, 0.435, 0.063, 0.17, 0.021, 0.01);
    box(body, light, x, 0.288, 0.448, 0.029, 0.115, 0.011, 0.005);
    disc(body, STEEL, x, 0.068, 0.347, 0.084, 0.064);
    put(body, INK, new THREE.CylinderGeometry(0.066, 0.104, 0.085, 24), x, 0.009, 0.347);
    disc(body, light, x, -0.037, 0.347, 0.093, 0.024);
    put(jets, light, new THREE.CylinderGeometry(0.075, 0.008, 0.256, 16), x, -0.128, 0);
  }

  const arm = joint('arm');
  oval(arm, WHITE, 0, -0.111, 0, 0.125, 0.218, 0.131);
  disc(arm, ORANGE, 0, -0.078, 0, 0.128, 0.063);
  oval(arm, ICE, 0, -0.221, -0.005, 0.114, 0.116, 0.123);
  disc(arm, INK, 0, -0.282, -0.01, 0.113, 0.074);
  disc(arm, ORANGE, 0, -0.314, -0.01, 0.116, 0.043);
  oval(arm, WHITE, 0, -0.395, -0.023, 0.111, 0.125, 0.12);
  oval(arm, WHITE, -0.056, -0.38, -0.117, 0.055, 0.072, 0.06);
  oval(arm, INK, -0.005, -0.469, -0.044, 0.093, 0.061, 0.097);
  const leg = joint('leg');
  oval(leg, WHITE, 0, -0.099, 0, 0.138, 0.218, 0.145);
  disc(leg, STEEL, 0, -0.19, 0, 0.128, 0.051);
  disc(leg, ORANGE, 0, -0.233, 0, 0.135, 0.067);
  box(leg, ICE, 0, -0.156, -0.114, 0.178, 0.129, 0.072, 0.033);
  const boot = joint('boot');
  box(boot, WHITE, 0, -0.011, -0.045, 0.266, 0.217, 0.367, 0.088);
  box(boot, INK, 0, -0.11, -0.048, 0.28, 0.08, 0.38, 0.035);
  box(boot, ORANGE, 0, -0.06, 0.115, 0.174, 0.053, 0.06, 0.02);
  for (const [node, parts] of batches) {
    for (const [material, geometries] of parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
      mesh.castShadow = material === suit || material === glass;
      mesh.receiveShadow = mesh.castShadow;
      node.add(mesh);
    }
  }
  batches.clear();

  const limbs = SIDES.map(side => {
    const upper = arm.clone();
    const lower = leg.clone();
    const foot = boot.clone();
    upper.scale.x = side;
    upper.position.set(side * 0.345, 0.438, 0);
    lower.position.x = foot.position.x = side * 0.156;
    body.add(upper);
    group.add(lower, foot);
    return { side, upper, lower, foot };
  });

  let phase = 0;
  let last_time = 0;
  let flight = 0;
  function update(time, speed, airborne) {
    const delta = THREE.MathUtils.clamp(time - last_time, 0, 0.1);
    last_time = time;
    phase += delta * (6 + 7 * speed);
    flight = THREE.MathUtils.damp(flight, airborne ? 1 : 0, 18, delta);
    const walk = speed * (1 - flight);
    const stride = Math.sin(phase) * walk;
    const breath = Math.sin(time * 2.8);
    const hip = 0.46 + walk * (0.013 + 0.024 * Math.cos(phase * 2));
    body.position.y = hip + 0.02 + breath * 0.012 * (1 - walk);
    body.rotation.set(-0.115 * walk - 0.085 * flight, 0.104 * stride, 0.042 * stride);
    head.rotation.set(0.072 * walk + 0.022 * breath, -0.064 * stride + 0.047 * Math.sin(time * 1.37), -0.029 * stride);
    antenna.rotation.z = -0.218 - 0.082 * stride + 0.025 * Math.sin(time * 4.2);
    eyes.scale.y = 1 - 0.91 * Math.max(0, 1 - Math.abs(time % 4.8 - 3.6) / 0.105);
    light.emissiveIntensity = 0.88 + 0.095 * breath + 0.33 * flight;
    jets.visible = flight > 0.04;
    jets.scale.y = flight * (1 + 0.12 * Math.sin(time * 39));
    for (const { side, upper, lower, foot } of limbs) {
      const lift = Math.max(0, side * Math.cos(phase)) * walk;
      const reach = 0.195 * side * stride + flight * (0.12 * side - 0.065);
      const ankle = 0.15 + 0.128 * lift + flight * (0.077 + 0.028 * side);
      foot.position.set(side * (0.156 + 0.036 * flight), ankle, -reach);
      foot.rotation.x = -0.27 * lift - flight * (0.34 - 0.23 * side);
      lower.position.y = hip;
      lower.rotation.x = Math.atan2(reach, hip - ankle);
      lower.rotation.z = side * flight * 0.13;
      lower.scale.y = Math.hypot(hip - ankle, reach) / 0.31;
      upper.rotation.x = 0.08 - 0.69 * stride * side - 0.24 * flight + 0.04 * breath;
      upper.rotation.z = side * (0.196 + 0.028 * breath + 0.06 * walk + 0.88 * flight);
    }
  }
  update(0, 0, false);
  return { group, update };
}
