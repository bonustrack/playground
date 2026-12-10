import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import type { InteriorKind } from './catalog';
import { createDraft, exitSpot, light, panelLight, pendant, plant, shadow, shell, sofa, solid, spot, stool, type RoomDraft } from './draft';

function gunStore(draft: RoomDraft): void {
  const { kit, W, D, H } = draft;
  const half = W / 2;
  draft.ambient = { sky: '#f2f4f7', ground: '#5a5652', intensity: 0.78 };
  light(draft, -half / 2, H - 0.5, D * 0.45, '#f4f7ff', 34, 11);
  light(draft, half / 2, H - 0.5, D * 0.45, '#f4f7ff', 34, 11);
  light(draft, 0, H - 0.6, D - 1.4, '#ffd9a8', 34, 8);
  light(draft, 0, H - 0.5, 1.8, '#f4f7ff', 20, 8);
  shell(draft, {
    floor: 'concrete',
    floorUv: 3.2,
    floorTint: '#b3aea8',
    floorSurface: 'concrete',
    walls: 'paint',
    wallTint: '#6a6d72',
    ceilingTint: '#4a4c50',
  });
  for (const x of [-half / 2, half / 2]) {
    kit.geometry('metal', new CylinderGeometry(0.2, 0.2, D - 0.6, 18, 1, true).rotateX(Math.PI / 2).translate(x * 1.25, H - 0.32, D / 2), {
      color: '#a3a9b0',
    });
    for (let z = 1.4; z < D - 1; z += 2.6) {
      kit.cylinder('metal', x, z, H - 0.55, H, 0.008, { color: '#222222', segments: 4 });
      kit.box('metal', x - 0.09, x + 0.09, H - 0.62, H - 0.55, z - 0.62, z + 0.62, { color: '#2a2c2f' });
      kit.box('light', x - 0.07, x + 0.07, H - 0.635, H - 0.62, z - 0.58, z + 0.58, { color: '#f5f9ff' });
    }
  }
  const panelWidth = Math.min(4.4, (W - 1.4) / 2);
  const panelHeight = panelWidth / 1.5;
  kit.box('satin', -panelWidth - 0.12, panelWidth + 0.12, 0.85, 0.95 + panelHeight + 0.1, D - 0.06, D, { color: '#1c1d1f' });
  for (const sign of [-1, 1]) {
    kit.plane('gunwall', (sign * panelWidth) / 2, 0.95 + panelHeight / 2, D - 0.065, panelWidth, panelHeight, '-z', { color: '#f2f2f2' });
  }
  for (let x = -panelWidth + 0.6; x < panelWidth; x += 1.4) {
    kit.cylinder('metal', x, D - 0.35, H - 0.32, H, 0.02, { color: '#1a1a1a', segments: 6 });
    kit.cylinder('metal', x, D - 0.35, H - 0.5, H - 0.32, 0.09, { top: 0.06, color: '#1a1a1a', segments: 12 });
    kit.cylinder('light', x, D - 0.35, H - 0.505, H - 0.495, 0.075, { color: '#ffe2b8', segments: 12 });
  }
  const counterZ0 = D - 3.0;
  const counterZ1 = D - 2.2;
  const counterX = half - 1.1;
  kit.box('satin', -counterX, counterX, 0, 0.36, counterZ0, counterZ1, { color: '#2a2320', ao: true });
  kit.box('fabric', -counterX + 0.05, counterX - 0.05, 0.36, 0.4, counterZ0 + 0.05, counterZ1 - 0.05, { color: '#5b1c22' });
  kit.box('glass', -counterX, counterX, 0.36, 1.02, counterZ0, counterZ1, { color: '#dcebf2' });
  kit.box('metal', -counterX, counterX, 1.02, 1.05, counterZ0, counterZ1, { color: '#2c2e31' });
  for (let x = -counterX + 0.5; x < counterX - 0.3; x += 0.62) {
    const z = (counterZ0 + counterZ1) / 2;
    kit.box('metal', x - 0.16, x + 0.12, 0.42, 0.455, z - 0.03, z + 0.03, { color: '#18191b' });
    kit.box('metal', x - 0.16, x - 0.07, 0.4, 0.445, z + 0.03, z + 0.12, { color: '#18191b' });
  }
  for (let x = -counterX + 0.4; x < counterX; x += 2.6)
    kit.box('light', x, x + 1.4, 0.95, 0.965, counterZ0 + 0.1, counterZ0 + 0.14, { color: '#fff1dc' });
  solid(draft, -half, half, 0, 1.05, counterZ0, counterZ1);
  solid(draft, -half, -counterX, 0, 1.05, counterZ0, D);
  solid(draft, counterX, half, 0, 1.05, counterZ0, D);
  kit.box('satin', -half, -counterX, 0, 1.0, counterZ0, counterZ1, { color: '#2a2320', ao: true });
  kit.box('satin', counterX, half, 0, 1.0, counterZ0, counterZ1, { color: '#2a2320', ao: true });
  shadow(draft, -half, half, counterZ0, counterZ1, 1, 0.3);
  kit.box('plastic', 1.25, 1.65, 1.05, 1.32, counterZ0 + 0.25, counterZ0 + 0.55, { color: '#1b1c1e' });
  kit.box('screen', 1.27, 1.63, 1.08, 1.3, counterZ0 + 0.245, counterZ0 + 0.25, { color: '#5aa7ff' });
  draft.anchors.push({ id: 'clerk', x: 0, z: D - 1.25 }, { id: 'clerk-look', x: 0, z: 0 });
  spot(draft, {
    id: 'counter',
    action: 'shop:guns',
    x0: -counterX,
    x1: counterX,
    z0: counterZ0 - 1.6,
    z1: counterZ0,
    label: 'Buy guns and ammo',
    touchLabel: 'Shop',
  });
  const shelfZ0 = 1.8;
  const shelfZ1 = Math.min(counterZ0 - 0.6, shelfZ0 + 5);
  if (shelfZ1 - shelfZ0 > 1.5) {
    const x0 = -half;
    const x1 = -half + 0.55;
    kit.box('metal', x0, x1, 0, 0.12, shelfZ0, shelfZ1, { color: '#2e3135', ao: true });
    kit.box('metal', x0, x0 + 0.05, 0, 2.3, shelfZ0, shelfZ1, { color: '#3a3d42' });
    const boxColors = ['#4b5320', '#7a1f1f', '#1f3a5f', '#b7923b', '#3d3d3d', '#6b4f2a'];
    let roll = 0;
    for (const y of [0.45, 0.95, 1.45, 1.95]) {
      kit.box('metal', x0, x1, y - 0.03, y, shelfZ0, shelfZ1, { color: '#55595f' });
      for (let z = shelfZ0 + 0.08; z < shelfZ1 - 0.2; z += 0.24) {
        roll = (roll * 7 + 3) % boxColors.length;
        const height = 0.14 + (roll % 3) * 0.05;
        kit.box('plastic', x0 + 0.1, x1 - 0.06, y, y + height, z, z + 0.2, { color: boxColors[roll] ?? '#4b5320' });
      }
    }
    for (const z of [shelfZ0, shelfZ1 - 0.04]) kit.box('metal', x0, x1, 0, 2.3, z, z + 0.04, { color: '#3a3d42' });
    solid(draft, x0, x1, 0, 2.3, shelfZ0, shelfZ1);
    shadow(draft, x0, x1, shelfZ0, shelfZ1);
  }
  const standX = half - 1.0;
  const standZ = Math.min(counterZ0 - 1.4, 3.2);
  kit.cylinder('metal', standX, standZ, 0, 0.04, 0.3, { color: '#1d1d1d' });
  kit.cylinder('metal', standX, standZ, 0.04, 1.0, 0.03, { color: '#1d1d1d', segments: 8 });
  kit.box('fabric', standX - 0.24, standX + 0.24, 1.0, 1.62, standZ - 0.13, standZ + 0.13, { color: '#2b3324' });
  kit.box('fabric', standX - 0.26, standX + 0.26, 1.05, 1.5, standZ - 0.15, standZ + 0.15, { color: '#3a4a2f' });
  kit.sphere('plastic', standX, 1.75, standZ, 0.13, { color: '#cfc9c2', segments: 12 });
  solid(draft, standX - 0.3, standX + 0.3, 0, 1.8, standZ - 0.3, standZ + 0.3);
  shadow(draft, standX - 0.3, standX + 0.3, standZ - 0.3, standZ + 0.3, 0.8, 0.2);
  for (let index = 0; index < 3; index++) {
    const z = 1.6 + index * 1.25;
    if (z > counterZ0 - 0.8) break;
    kit.box('paint', half - 0.02, half, 1.3, 2.3, z - 0.42, z + 0.42, { color: '#f4efe4' });
    kit.box('plastic', half - 0.03, half - 0.02, 1.45, 2.15, z - 0.2, z + 0.2, { color: '#1b1b1b' });
    kit.sphere('plastic', half - 0.025, 2.2, z, 0.11, { color: '#1b1b1b', segments: 10 });
    kit.box('neon', half - 0.035, half - 0.03, 1.62, 1.66, z - 0.12, z + 0.12, { color: '#ff3b30' });
  }
  draft.spawn = { x: 0, z: 2.5 };
  exitSpot(draft);
}

function market(draft: RoomDraft): void {
  const { kit, W, D, H } = draft;
  const half = W / 2;
  draft.ambient = { sky: '#ffffff', ground: '#8d8a84', intensity: 0.56 };
  light(draft, -half / 2, H - 0.5, D * 0.35, '#f7fbff', 12, 10);
  light(draft, half / 2, H - 0.5, D * 0.35, '#f7fbff', 12, 10);
  light(draft, -half / 2, H - 0.5, D * 0.75, '#f7fbff', 12, 10);
  light(draft, half / 2, H - 0.5, D * 0.75, '#f7fbff', 12, 10);
  shell(draft, {
    floor: 'vinyl',
    floorUv: 2.4,
    floorSurface: 'tile',
    walls: 'paint',
    wallTint: '#dedbd4',
    ceilingTint: '#e4e2dd',
    base: '#3c3c3c',
  });
  for (const [x0, x1, z0, z1] of [
    [-half, half, D - 0.02, D],
    [-half, -half + 0.02, 0, D],
    [half - 0.02, half, 0, D],
  ] as const) {
    kit.box('paint', x0, x1, 2.5, 2.78, z0, z1, { color: '#1f8a4c' });
  }
  for (let x = -half + 1.6; x < half - 1; x += 2.4) {
    for (let z = 1.6; z < D - 0.8; z += 2.4) panelLight(draft, x, z, 1.2, 0.6);
  }
  const fridgeCount = Math.max(2, Math.min(4, Math.floor((W - 3.6) / 2.4)));
  const fridgeWidth = fridgeCount * 2.4;
  const fridgeX0 = -half + 0.4;
  kit.box('plastic', fridgeX0, fridgeX0 + fridgeWidth, 0, 2.45, D - 0.85, D, { color: '#17181a', ao: true });
  for (let index = 0; index < fridgeCount; index++) {
    kit.plane('fridge', fridgeX0 + 1.2 + index * 2.4, 1.16, D - 0.86, 2.36, 1.92, '-z', { color: '#ffffff' });
  }
  kit.box('light', fridgeX0, fridgeX0 + fridgeWidth, 2.28, 2.4, D - 0.87, D - 0.86, { color: '#eef6ff' });
  light(draft, fridgeX0 + fridgeWidth / 2, 1.4, D - 1.6, '#dff0ff', 12, 6);
  solid(draft, fridgeX0, fridgeX0 + fridgeWidth, 0, 2.45, D - 0.85, D);
  shadow(draft, fridgeX0, fridgeX0 + fridgeWidth, D - 0.85, D, 1, 0.4);
  const staffX = half - 1.1;
  kit.box('satin', staffX - 0.5, staffX + 0.5, 0, 2.15, D - 0.05, D - 0.01, { color: '#6c737c' });
  kit.box('glass', staffX - 0.18, staffX + 0.18, 1.3, 1.8, D - 0.06, D - 0.05, { color: '#bcd0db' });
  kit.box('chrome', staffX - 0.42, staffX - 0.36, 0.95, 1.05, D - 0.12, D - 0.05, { color: '#dddddd' });
  kit.box('paint', staffX - 0.3, staffX + 0.3, 1.95, 2.08, D - 0.065, D - 0.06, { color: '#ffd400' });
  spot(draft, {
    id: 'staff',
    action: 'job',
    x0: staffX - 0.9,
    x1: half,
    z0: D - 1.9,
    z1: D,
    label: 'Take a delivery job',
    touchLabel: 'Job',
  });
  const aisles = W >= 13 ? 3 : 2;
  const aisleZ0 = 3.3;
  const aisleZ1 = D - 2.1;
  const length = aisleZ1 - aisleZ0;
  const firstX = -half + 4.2;
  const lastX = half - 2.4;
  for (let index = 0; index < aisles; index++) {
    const x = firstX + ((lastX - firstX) * index) / (aisles - 1);
    const x0 = x - 0.45;
    const x1 = x + 0.45;
    kit.box('paint', x0, x1, 0, 0.12, aisleZ0, aisleZ1, { color: '#2d2d2d', ao: true });
    kit.box('paint', x0 + 0.02, x1 - 0.02, 0.12, 1.55, aisleZ0, aisleZ1, { color: '#e8e8e6' });
    kit.box('paint', x0 - 0.02, x1 + 0.02, 1.55, 1.6, aisleZ0 - 0.02, aisleZ1 + 0.02, { color: '#f7f7f5' });
    const panels = Math.max(1, Math.round(length / 2.1));
    const panelLength = length / panels;
    for (let slot = 0; slot < panels; slot++) {
      const z = aisleZ0 + panelLength * (slot + 0.5);
      kit.plane('snacks', x0 - 0.001, 0.84, z, panelLength - 0.04, 1.42, '-x', { color: '#ffffff' });
      kit.plane('snacks', x1 + 0.001, 0.84, z, panelLength - 0.04, 1.42, '+x', { color: '#f4f4f4' });
    }
    kit.box('paint', x0, x1, 0, 1.25, aisleZ0 - 0.5, aisleZ0, { color: index % 2 === 0 ? '#c9262d' : '#1f8a4c', ao: true });
    kit.plane('snacks', x, 0.68, aisleZ0 - 0.505, x1 - x0 - 0.08, 1.05, '-z', { color: '#ffffff' });
    kit.box('paint', x0 + 0.1, x1 - 0.1, 1.25, 1.55, aisleZ0 - 0.27, aisleZ0 - 0.23, { color: '#ffd400' });
    kit.box('paint', x0 + 0.14, x1 - 0.14, 1.29, 1.51, aisleZ0 - 0.281, aisleZ0 - 0.27, { color: index % 2 === 0 ? '#c9262d' : '#1f8a4c' });
    solid(draft, x0, x1, 0, 1.6, aisleZ0 - 0.5, aisleZ1);
    shadow(draft, x0, x1, aisleZ0 - 0.5, aisleZ1, 1, 0.3);
  }
  const counterX0 = -half + 1.0;
  const counterX1 = -half + 1.8;
  const counterZ0 = 1.1;
  const counterZ1 = 3.9;
  kit.box('paint', counterX0, counterX1, 0, 0.98, counterZ0, counterZ1, { color: '#1f8a4c', ao: true });
  kit.box('satin', counterX0 - 0.05, counterX1 + 0.05, 0.98, 1.03, counterZ0 - 0.05, counterZ1 + 0.05, { color: '#d9d4cb' });
  kit.box('plastic', counterX0 + 0.15, counterX0 + 0.55, 1.03, 1.3, counterZ0 + 0.5, counterZ0 + 0.9, { color: '#202124' });
  kit.box('screen', counterX0 + 0.555, counterX0 + 0.56, 1.06, 1.27, counterZ0 + 0.53, counterZ0 + 0.87, { color: '#7fd0ff' });
  kit.box('plastic', counterX0 + 0.2, counterX0 + 0.6, 1.03, 1.06, counterZ0 + 1.4, counterZ0 + 2.0, { color: '#2a2a2a' });
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 7; column++) {
      const hue = ['#c62828', '#f9a825', '#1565c0', '#2e7d32', '#ffffff', '#6a1b9a', '#ef6c00'][(row * 3 + column) % 7] ?? '#c62828';
      kit.box('plastic', -half + 0.02, -half + 0.2, 1.25 + row * 0.24, 1.43 + row * 0.24, 1.2 + column * 0.38, 1.5 + column * 0.38, {
        color: hue,
      });
    }
  }
  kit.box('satin', -half, -half + 0.25, 1.2, 1.23, 1.1, 3.9, { color: '#2b2b2b' });
  solid(draft, -half, counterX1, 0, 1.1, counterZ0, counterZ1);
  shadow(draft, counterX0, counterX1, counterZ0, counterZ1, 1, 0.3);
  draft.anchors.push(
    { id: 'clerk', x: -half + 0.5, z: (counterZ0 + counterZ1) / 2 },
    { id: 'clerk-look', x: counterX1 + 2, z: (counterZ0 + counterZ1) / 2 },
  );
  spot(draft, {
    id: 'register',
    action: 'shop:market',
    x0: counterX1,
    x1: counterX1 + 1.7,
    z0: counterZ0 - 0.2,
    z1: counterZ1 + 0.2,
    label: 'Buy food and drinks',
    touchLabel: 'Shop',
  });
  const atmZ0 = 1.3;
  const atmZ1 = 2.2;
  kit.box('metal', half - 0.7, half, 0, 1.78, atmZ0, atmZ1, { color: '#a9adb2', ao: true });
  kit.plane('atm', half - 0.701, 1.02, (atmZ0 + atmZ1) / 2, 0.86, 1.29, '-x', { color: '#ffffff' });
  solid(draft, half - 0.7, half, 0, 1.78, atmZ0, atmZ1);
  shadow(draft, half - 0.7, half, atmZ0, atmZ1, 1, 0.25);
  spot(draft, {
    id: 'atm',
    action: 'atm',
    x0: half - 2.0,
    x1: half - 0.7,
    z0: atmZ0 - 0.2,
    z1: atmZ1 + 0.2,
    label: 'Use the ATM',
    touchLabel: 'ATM',
  });
  const hotZ0 = 2.8;
  const hotZ1 = Math.min(5.4, aisleZ0 + 1.4);
  kit.box('satin', half - 0.75, half, 0, 0.92, hotZ0, hotZ1, { color: '#3b3b3b', ao: true });
  kit.box('satin', half - 0.8, half, 0.92, 0.96, hotZ0, hotZ1, { color: '#cfc8bd' });
  kit.box('metal', half - 0.6, half - 0.1, 0.96, 1.5, hotZ0 + 0.15, hotZ0 + 0.65, { color: '#2b2b2b' });
  kit.box('light', half - 0.61, half - 0.6, 1.2, 1.38, hotZ0 + 0.25, hotZ0 + 0.55, { color: '#ff9e3d' });
  for (let index = 0; index < 6; index++) {
    kit.cylinder('plastic', half - 0.35, hotZ0 + 1.0 + index * 0.1, 0.99, 1.02, 0.035, { color: '#a8522b', segments: 8 });
  }
  solid(draft, half - 0.8, half, 0, 1.5, hotZ0, hotZ1);
  shadow(draft, half - 0.8, half, hotZ0, hotZ1, 1, 0.25);
  spot(draft, {
    id: 'coffee',
    action: 'shop:market',
    x0: half - 2.0,
    x1: half - 0.8,
    z0: hotZ0,
    z1: hotZ1,
    label: 'Buy food and drinks',
    touchLabel: 'Shop',
  });
  kit.sphere('chrome', half - 0.4, H - 0.45, D - 0.4, 0.32, { color: '#ffffff', segments: 18 });
  draft.spawn = { x: 0, z: 2.5 };
  exitSpot(draft);
}

function club(draft: RoomDraft): void {
  const { kit, W, D, H } = draft;
  const half = W / 2;
  draft.ambient = { sky: '#6d4a8a', ground: '#1b1020', intensity: 0.5 };
  draft.exposure = 1.1;
  const danceX = 1.0;
  const danceZ = D * 0.48;
  light(draft, danceX - 2, H - 1, danceZ, '#ff2f92', 40, 12);
  light(draft, danceX + 2, H - 1, danceZ, '#2fd6ff', 40, 12);
  light(draft, -half + 1.5, 2.6, D / 2, '#ffb35c', 24, 9);
  light(draft, danceX, H - 1, D - 2.2, '#a64dff', 30, 10);
  shell(draft, {
    floor: 'wood',
    floorUv: 2.2,
    floorTint: '#8a7b70',
    floorSurface: 'wood',
    walls: 'brick',
    wallsUv: 2.2,
    wallTint: '#77655f',
    ceilingTint: '#121116',
    base: '#121212',
  });
  for (const z of [danceZ - 3.2, danceZ + 3.2])
    kit.box('metal', -half + 3, half - 1, H - 0.75, H - 0.55, z - 0.1, z + 0.1, { color: '#2d2f33' });
  for (const x of [danceX - 3.8, danceX + 3.8])
    kit.box('metal', x - 0.1, x + 0.1, H - 0.75, H - 0.55, danceZ - 3.2, danceZ + 3.2, { color: '#2d2f33' });
  const stageZ0 = D - 3.2;
  kit.box('wood', -4, 4, 0, 0.45, stageZ0, D, { color: '#4a3c35', uv: 2.2 });
  kit.box('neon', -4, 4, 0.36, 0.4, stageZ0 - 0.01, stageZ0, { color: '#ff2f92' });
  draft.floors.push({ x0: -4, x1: 4, z0: stageZ0, z1: D, y: 0.45, surface: 'wood' });
  kit.box('satin', -1.6, 1.6, 0.45, 1.5, stageZ0 + 0.7, stageZ0 + 1.4, { color: '#121214' });
  kit.box('neon', -1.55, 1.55, 0.7, 0.74, stageZ0 + 0.69, stageZ0 + 0.7, { color: '#2fd6ff' });
  kit.box('neon', -1.55, 1.55, 1.1, 1.14, stageZ0 + 0.69, stageZ0 + 0.7, { color: '#ff2f92' });
  for (const x of [-0.8, 0.8]) {
    kit.cylinder('plastic', x, stageZ0 + 1.05, 1.5, 1.54, 0.2, { color: '#1c1c1c', segments: 20 });
    kit.cylinder('screen', x, stageZ0 + 1.05, 1.54, 1.545, 0.16, { color: '#9be7ff', segments: 20 });
  }
  solid(draft, -1.6, 1.6, 0, 1.5, stageZ0 + 0.7, stageZ0 + 1.4);
  for (const sign of [-1, 1]) {
    const x = sign * 4.6;
    kit.box('satin', x - 0.6, x + 0.6, 0, 2.8, D - 1.4, D - 0.2, { color: '#0f0f10', ao: true });
    for (const [y, radius] of [
      [0.62, 0.42],
      [1.6, 0.3],
      [2.3, 0.14],
    ] as const) {
      kit.geometry('rubber', new CylinderGeometry(radius, radius * 0.8, 0.05, 24).rotateX(Math.PI / 2).translate(x, y, D - 1.42), {
        color: '#1d1d1f',
      });
      kit.geometry('chrome', new CylinderGeometry(radius * 0.25, radius * 0.25, 0.06, 16).rotateX(Math.PI / 2).translate(x, y, D - 1.45), {
        color: '#9a9a9a',
      });
    }
    solid(draft, x - 0.6, x + 0.6, 0, 2.8, D - 1.4, D - 0.2);
    shadow(draft, x - 0.6, x + 0.6, D - 1.4, D - 0.2);
  }
  const barX0 = -half + 2.0;
  const barX1 = -half + 2.8;
  const barZ0 = 2.6;
  const barZ1 = D - 3.6;
  kit.box('panel', barX0, barX1, 0, 1.05, barZ0, barZ1, { color: '#7c5a48', uv: 1.05, ao: true });
  kit.box('gloss', barX0 - 0.12, barX1 + 0.08, 1.05, 1.12, barZ0 - 0.1, barZ1 + 0.1, { color: '#141214' });
  kit.box('neon', barX1 + 0.07, barX1 + 0.08, 0.95, 0.99, barZ0, barZ1, { color: '#ff3d9a' });
  kit.box('satin', -half, -half + 0.6, 0, 0.95, barZ0 - 0.3, barZ1 + 0.3, { color: '#1e1816', ao: true });
  const barLength = barZ1 - barZ0 + 0.6;
  const shelves = Math.max(1, Math.round(barLength / 3.6));
  const shelfLength = barLength / shelves;
  for (let slot = 0; slot < shelves; slot++) {
    kit.plane(
      'backbar',
      -half + 0.03,
      2.1,
      barZ0 - 0.3 + shelfLength * (slot + 0.5),
      shelfLength - 0.05,
      Math.min(2.4, shelfLength / 1.5),
      '+x',
      { color: '#ffffff' },
    );
  }
  solid(draft, -half, barX1, 0, 1.12, barZ0 - 0.3, barZ1 + 0.3);
  shadow(draft, barX0, barX1, barZ0, barZ1, 1, 0.3);
  for (let z = barZ0 + 0.4; z < barZ1; z += 0.85) stool(draft, barX1 + 0.55, z, '#3a1626');
  draft.anchors.push({ id: 'clerk', x: -half + 1.35, z: (barZ0 + barZ1) / 2 }, { id: 'clerk-look', x: barX1 + 2, z: (barZ0 + barZ1) / 2 });
  spot(draft, {
    id: 'bar',
    action: 'shop:bar',
    x0: barX1,
    x1: barX1 + 1.6,
    z0: barZ0,
    z1: barZ1,
    label: 'Order a drink',
    touchLabel: 'Bar',
  });
  const boothCount = Math.max(1, Math.min(3, Math.floor((D - 5) / 3)));
  for (let index = 0; index < boothCount; index++) {
    const z0 = 2.2 + index * 3.1;
    const z1 = z0 + 2.4;
    sofa(draft, half - 0.75, half, z0, z1, '+x', '#5b1a3a');
    sofa(draft, half - 2.4, half - 0.75, z0, z0 + 0.7, '-z', '#5b1a3a');
    sofa(draft, half - 2.4, half - 0.75, z1 - 0.7, z1, '+z', '#5b1a3a');
    const tableX = half - 1.55;
    const tableZ = (z0 + z1) / 2;
    kit.cylinder('chrome', tableX, tableZ, 0, 0.62, 0.05, { color: '#cfcfcf', segments: 10 });
    kit.cylinder('gloss', tableX, tableZ, 0.62, 0.66, 0.42, { color: '#151313', segments: 24 });
    kit.cylinder('light', tableX, tableZ, 0.66, 0.72, 0.03, { color: '#ffb35c', segments: 10 });
    solid(draft, tableX - 0.42, tableX + 0.42, 0, 0.66, tableZ - 0.42, tableZ + 0.42);
  }
  kit.box('neon', -half + 0.04, -half + 0.06, 3.7, 3.76, barZ0, barZ1, { color: '#ff3d9a' });
  draft.anchors.push({ id: 'dance', x: danceX, z: danceZ });
  draft.anchors.push({ id: 'sign', x: 0, z: D - 0.05 });
  draft.extras.push((materials, owned) => {
    const group = new Group();
    const columns = Math.max(5, Math.min(8, Math.floor(W / 2.2)));
    const rows = Math.max(4, Math.min(6, Math.floor(D / 2.6)));
    const tile = 0.92;
    const tileGeometry = new BoxGeometry(tile - 0.04, 0.05, tile - 0.04);
    const tileMaterial = new MeshBasicMaterial({ color: new Color('#ffffff').multiplyScalar(1.6) });
    owned.geometries.push(tileGeometry);
    owned.materials.push(tileMaterial);
    const tiles = new InstancedMesh(tileGeometry, tileMaterial, columns * rows);
    const matrix = new Matrix4();
    const color = new Color();
    for (let column = 0; column < columns; column++) {
      for (let row = 0; row < rows; row++) {
        const index = column * rows + row;
        matrix.makeTranslation(danceX + (column - (columns - 1) / 2) * tile, 0.025, danceZ + (row - (rows - 1) / 2) * tile);
        tiles.setMatrixAt(index, matrix);
        tiles.setColorAt(index, color.set('#ff2f92'));
      }
    }
    group.add(tiles);
    const beamCanvas = document.createElement('canvas');
    beamCanvas.width = 4;
    beamCanvas.height = 128;
    const beamContext = beamCanvas.getContext('2d');
    if (beamContext) {
      const gradient = beamContext.createLinearGradient(0, 0, 0, 128);
      gradient.addColorStop(0, 'rgba(255,255,255,0.75)');
      gradient.addColorStop(0.35, 'rgba(255,255,255,0.28)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      beamContext.fillStyle = gradient;
      beamContext.fillRect(0, 0, 4, 128);
    }
    const beamTexture = materials.softTexture().clone();
    beamTexture.image = beamCanvas;
    beamTexture.needsUpdate = true;
    owned.textures.push(beamTexture);
    const coneGeometry = new ConeGeometry(0.9, H - 0.9, 24, 1, true).translate(0, -(H - 0.9) / 2, 0);
    owned.geometries.push(coneGeometry);
    const beamColors = ['#ff2f92', '#2fd6ff', '#a64dff', '#ffffff', '#2fd6ff', '#ff2f92'];
    const beams = beamColors.map((hue, index) => {
      const material = new MeshBasicMaterial({
        color: hue,
        map: beamTexture,
        transparent: true,
        opacity: 0.38,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      });
      owned.materials.push(material);
      const pivot = new Group();
      pivot.position.set(danceX + ((index % 3) - 1) * 3, H - 0.8, danceZ + (index < 3 ? -3.2 : 3.2));
      const beam = new Mesh(coneGeometry, material);
      pivot.add(beam);
      group.add(pivot);
      return { pivot, material };
    });
    const ballGeometry = new IcosahedronGeometry(0.45, 2);
    const ballMaterial = new MeshStandardMaterial({
      color: '#f4f4f4',
      metalness: 1,
      roughness: 0.06,
      flatShading: true,
      envMap: materials.envMap(),
    });
    owned.geometries.push(ballGeometry);
    owned.materials.push(ballMaterial);
    const ball = new Mesh(ballGeometry, ballMaterial);
    ball.position.set(danceX, H - 1.4, danceZ);
    group.add(ball);
    const signGeometry = new PlaneGeometry(6.4, 1.6);
    owned.geometries.push(signGeometry);
    const sign = new Mesh(signGeometry, materials.sign('club'));
    sign.position.set(0, 3.7, D - 0.06);
    sign.rotation.y = Math.PI;
    group.add(sign);
    const palette = [new Color('#ff2f92'), new Color('#2fd6ff'), new Color('#a64dff'), new Color('#ffb35c')];
    const danceLights = draft.lights.slice(0, 2);
    const backLight = draft.lights[3];
    let tileClock = 0;
    return {
      object: group,
      animate: (time, dt) => {
        const beat = time * (124 / 60);
        tileClock -= dt;
        if (tileClock <= 0) {
          tileClock = 0.12;
          for (let column = 0; column < columns; column++) {
            for (let row = 0; row < rows; row++) {
              const wave = Math.sin(column * 0.9 + row * 0.7 - beat * 1.6) + Math.sin(beat * 0.5 + row);
              const pick = palette[Math.abs(Math.floor(wave * 1.3 + beat * 0.25 + column)) % palette.length] ?? palette[0];
              const pulse = 0.06 + 0.94 * Math.pow(Math.max(0, Math.sin(beat * Math.PI + column * 0.4 + row * 0.6)), 2);
              if (pick) tiles.setColorAt(column * rows + row, color.copy(pick).multiplyScalar(pulse));
            }
          }
          if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
        }
        for (const [index, item] of beams.entries()) {
          item.pivot.rotation.x = Math.sin(time * 0.7 + index * 1.3) * 0.55;
          item.pivot.rotation.z = Math.cos(time * 0.55 + index * 0.9) * 0.6;
          item.material.opacity = 0.22 + 0.2 * Math.max(0, Math.sin(beat * Math.PI * 0.5 + index));
        }
        ball.rotation.y = time * 0.5;
        for (const [index, item] of danceLights.entries()) {
          const pick = palette[(Math.floor(beat / 2) + index * 2) % palette.length];
          if (pick) item.color.copy(pick);
          item.x = danceX + Math.sin(time * 0.8 + index * Math.PI) * 2.6;
          item.z = danceZ + Math.cos(time * 0.6 + index * Math.PI) * 2.2;
          item.intensity = 28 + 22 * Math.max(0, Math.sin(beat * Math.PI));
        }
        if (backLight) backLight.color.copy(palette[(Math.floor(beat / 4) + 2) % palette.length] ?? palette[2] ?? backLight.color);
      },
    };
  });
  draft.spawn = { x: 0, z: 2.5 };
  exitSpot(draft);
}

function lobby(draft: RoomDraft): void {
  const { kit, W, D, H } = draft;
  const half = W / 2;
  draft.ambient = { sky: '#fff1dd', ground: '#6b5a4c', intensity: 0.66 };
  light(draft, 0, H - 1.6, D / 2, '#ffd9a6', 34, 12);
  light(draft, 0, H - 0.6, D - 1.2, '#ffe2bd', 22, 8);
  light(draft, -half + 1.8, H - 0.6, D * 0.45, '#ffd9a6', 16, 8);
  light(draft, half - 2, H - 0.6, 3.2, '#ffd9a6', 18, 8);
  shell(draft, {
    floor: 'marble',
    floorUv: 1.7,
    floorSurface: 'tile',
    walls: 'paint',
    wallTint: '#efe5d6',
    ceilingTint: '#f6efe4',
    base: '#3b2a20',
  });
  kit.plane('panel', 0, H / 2, D - 0.02, W, H, '-z', { uv: 2.2, color: '#d9c2b0' });
  for (const sign of [-1, 1]) {
    kit.box('satin', -half, half, H - 0.25, H, sign < 0 ? 0 : D - 0.12, sign < 0 ? 0.12 : D, { color: '#f7f1e8' });
  }
  kit.box('satin', -half, -half + 0.12, H - 0.25, H, 0, D, { color: '#f7f1e8' });
  kit.box('satin', half - 0.12, half, H - 0.25, H, 0, D, { color: '#f7f1e8' });
  for (const sign of [-1, 1]) {
    const x = sign * 1.35;
    kit.plane('elevator', x, 1.25, D - 0.05, 1.66, 2.5, '-z', { color: '#ffffff' });
    kit.box('brass', x - 0.95, x + 0.95, 2.5, 2.62, D - 0.1, D - 0.02, { color: '#c9a46a' });
    kit.box('screen', x - 0.22, x + 0.22, 2.7, 2.86, D - 0.06, D - 0.05, { color: '#ffb54d' });
  }
  draft.anchors.push({ id: 'elevator', x: 0, z: D - 1.2 });
  spot(draft, {
    id: 'elevator',
    action: 'elevator',
    x0: -2.4,
    x1: 2.4,
    z0: D - 2.0,
    z1: D,
    label: 'Take the elevator to the roof',
    touchLabel: 'Roof',
  });
  const deskX0 = half - 3.6;
  const deskX1 = half - 1.2;
  const deskZ0 = 3.0;
  const deskZ1 = 3.8;
  kit.box('panel', deskX0, deskX1, 0, 1.08, deskZ0, deskZ1, { color: '#a5805f', uv: 1.08, ao: true });
  kit.box('marble', deskX0 - 0.08, deskX1 + 0.08, 1.08, 1.14, deskZ0 - 0.08, deskZ1 + 0.08, { color: '#7c776f', uv: 1.7 });
  kit.box('plastic', deskX0 + 0.5, deskX0 + 1.0, 1.14, 1.45, deskZ0 + 0.35, deskZ0 + 0.4, { color: '#1b1b1d' });
  kit.cylinder('brass', deskX1 - 0.35, deskZ0 + 0.4, 1.14, 1.5, 0.02, { color: '#c9a46a', segments: 8 });
  kit.cylinder('light', deskX1 - 0.35, deskZ0 + 0.4, 1.5, 1.68, 0.12, { top: 0.06, color: '#ffdcae', segments: 14 });
  solid(draft, deskX0 - 0.08, deskX1 + 0.08, 0, 1.14, deskZ0 - 0.08, deskZ1 + 0.08);
  solid(draft, deskX0, half, 0, 1.14, deskZ1, deskZ1 + 1.3);
  draft.anchors.push({ id: 'clerk', x: deskX0 + 1.3, z: deskZ1 + 0.6 }, { id: 'clerk-look', x: deskX0 + 1.3, z: 0 });
  shadow(draft, deskX0, deskX1, deskZ0, deskZ1);
  kit.box('fabric', -half + 0.7, -half + 3.8, 0, 0.012, 2.4, 6.2, { color: '#8a6d58' });
  sofa(draft, -half + 0.4, -half + 1.3, 2.8, 5.6, '-x', '#36475c');
  sofa(draft, -half + 2.9, -half + 3.8, 3.0, 3.9, '+x', '#9a7b5c');
  sofa(draft, -half + 2.9, -half + 3.8, 4.5, 5.4, '+x', '#9a7b5c');
  kit.box('gloss', -half + 1.7, -half + 2.6, 0.38, 0.44, 3.4, 5.0, { color: '#1e1a17' });
  kit.box('chrome', -half + 1.75, -half + 2.55, 0, 0.38, 3.45, 4.95, { color: '#b9a27a' });
  solid(draft, -half + 1.7, -half + 2.6, 0, 0.44, 3.4, 5.0);
  shadow(draft, -half + 1.7, -half + 2.6, 3.4, 5.0, 0.8);
  kit.plane('art', -half + 0.03, 2.75, 4.2, 2.0, 2.0, '+x', { color: '#ffffff' });
  plant(draft, -half + 0.7, D - 0.8, 1.4);
  plant(draft, half - 0.7, D - 0.8, 1.4);
  plant(draft, half - 0.7, 1.0, 1.1);
  for (let index = 0; index < 8; index++) {
    const angle = (index / 8) * Math.PI * 2;
    const x = Math.cos(angle) * 0.7;
    const z = D / 2 + Math.sin(angle) * 0.7;
    kit.cylinder('brass', x, z, H - 1.6, H, 0.01, { color: '#c9a46a', segments: 4 });
    kit.sphere('light', x, H - 1.6, z, 0.12, { color: '#ffe0b2', segments: 12 });
  }
  kit.cylinder('brass', 0, D / 2, H - 0.06, H, 0.4, { color: '#c9a46a', segments: 20 });
  kit.box('brass', -half + 0.03, -half + 0.08, 1.0, 2.0, 1.0, 2.2, { color: '#b48a4e' });
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 5; column++) {
      kit.box('satin', -half + 0.08, -half + 0.09, 1.08 + row * 0.23, 1.26 + row * 0.23, 1.06 + column * 0.22, 1.24 + column * 0.22, {
        color: '#6d5233',
      });
    }
  }
  draft.spawn = { x: 0, z: 2.5 };
  exitSpot(draft);
}

function garage(draft: RoomDraft): void {
  const { kit, W, D, H } = draft;
  const half = W / 2;
  draft.door = { width: 5.4, height: 3.4 };
  draft.ambient = { sky: '#eef3f8', ground: '#55585c', intensity: 0.52 };
  for (const x of [-half / 2, half / 2]) light(draft, x, H - 0.8, D / 2, '#f2f7ff', 24, 12);
  light(draft, 0, H - 0.8, D - 2.5, '#f2f7ff', 20, 10);
  shell(draft, {
    floor: 'concrete',
    floorUv: 3,
    floorTint: '#aab0b6',
    floorSurface: 'concrete',
    walls: 'paint',
    wallTint: '#cfccc5',
    ceilingTint: '#8f8c86',
    base: '#2d2d2d',
    door: 'shutter',
  });
  for (const [x0, x1, z0, z1] of [
    [-half, half, D - 0.02, D],
    [-half, -half + 0.02, 0, D],
    [half - 0.02, half, 0, D],
  ] as const) {
    kit.box('paint', x0, x1, 0.12, 1.2, z0, z1, { color: '#62676e' });
    kit.box('paint', x0, x1, 1.2, 1.3, z0, z1, { color: '#f2c230' });
  }
  for (let z = 2; z < D; z += 3) kit.box('metal', -half, half, H - 0.4, H, z - 0.12, z + 0.12, { color: '#5b6067' });
  for (const x of [-half / 2, half / 2]) {
    for (const z of [D * 0.3, D * 0.72]) {
      kit.cylinder('metal', x, z, H - 0.4, H, 0.015, { color: '#222', segments: 4 });
      kit.cylinder('metal', x, z, H - 0.75, H - 0.4, 0.45, { top: 0.15, color: '#3b4046', segments: 18, open: true });
      kit.cylinder('dim', x, z, H - 0.62, H - 0.6, 0.3, { color: '#f6f9ff', segments: 18 });
    }
  }
  const bays = W >= 13.5 ? 4 : 3;
  const bayWidth = Math.min(3.3, (W - 1.2) / bays);
  const carZ = D - 3.6;
  for (let index = 0; index <= bays; index++) {
    const x = (index - bays / 2) * bayWidth;
    kit.box('paint', x - 0.05, x + 0.05, 0, 0.006, carZ - 2.6, D - 0.6, { color: '#f2c230', ao: false });
  }
  for (let index = 0; index < bays; index++) {
    const x = (index - (bays - 1) / 2) * bayWidth;
    draft.anchors.push({ id: `bay-${index}`, x, z: carZ });
    spot(draft, {
      id: `car-${index}`,
      action: `car:${index}`,
      x0: x - bayWidth / 2,
      x1: x + bayWidth / 2,
      z0: carZ - 3.4,
      z1: D,
      label: 'Take this car',
      touchLabel: 'Take',
      priority: 1,
    });
  }
  const benchZ0 = 1.6;
  const benchZ1 = Math.min(4.6, carZ - 3.2);
  if (benchZ1 - benchZ0 > 1.2) {
    kit.box('metal', -half, -half + 0.7, 0, 0.9, benchZ0, benchZ1, { color: '#b23a2e', ao: true });
    kit.box('satin', -half, -half + 0.75, 0.9, 0.95, benchZ0, benchZ1, { color: '#6b4a2f' });
    kit.box('paint', -half + 0.01, -half + 0.03, 1.4, 2.4, benchZ0, benchZ1, { color: '#8b8f94' });
    for (let z = benchZ0 + 0.3; z < benchZ1 - 0.2; z += 0.35) {
      kit.box('chrome', -half + 0.03, -half + 0.06, 1.55, 1.55 + 0.25 + ((z * 7) % 0.3), z, z + 0.05, { color: '#cfd3d8' });
    }
    solid(draft, -half, -half + 0.75, 0, 0.95, benchZ0, benchZ1);
    shadow(draft, -half, -half + 0.75, benchZ0, benchZ1);
  }
  for (let index = 0; index < 4; index++) {
    kit.cylinder('rubber', half - 0.55, 1.7, index * 0.24, index * 0.24 + 0.22, 0.34, { color: '#1c1c1c', segments: 18 });
  }
  solid(draft, half - 0.9, half - 0.2, 0, 0.96, 1.35, 2.05);
  for (const [z, hue] of [
    [3.0, '#1f4e8c'],
    [3.7, '#b23a2e'],
  ] as const) {
    kit.cylinder('metal', half - 0.5, z, 0, 0.9, 0.29, { color: hue, segments: 16, ao: true });
    solid(draft, half - 0.8, half - 0.2, 0, 0.9, z - 0.3, z + 0.3);
  }
  shadow(draft, half - 0.9, half - 0.2, 1.35, 4.0, 0.9);
  kit.box('rubber', -half + 1, half - 1, 0, 0.004, carZ - 2.4, D - 0.8, { color: '#5d6166' });
  draft.spawn = { x: 0, z: 2.8 };
  spot(draft, { id: 'exit', action: 'exit', x0: -2.8, x1: 2.8, z0: 0, z1: 1.4, label: 'Leave', touchLabel: 'Leave', priority: 0.5 });
}

function bank(draft: RoomDraft): void {
  const { kit, W, D, H } = draft;
  const half = W / 2;
  draft.ambient = { sky: '#fff0db', ground: '#6a5848', intensity: 0.46 };
  light(draft, -half / 2, H - 2.2, D * 0.35, '#ffd9a6', 15, 12);
  light(draft, half / 2, H - 2.2, D * 0.35, '#ffd9a6', 15, 12);
  light(draft, 0, H - 2.2, D - 2.2, '#ffe2bd', 15, 10);
  light(draft, -half + 1.2, 2.6, 3.4, '#dff0ff', 10, 5);
  shell(draft, {
    floor: 'marble',
    floorUv: 2.0,
    floorSurface: 'tile',
    walls: 'paint',
    wallTint: '#d9cebd',
    ceilingTint: '#dcd3c4',
    base: '#2b1d15',
    door: 'wood',
  });
  kit.plane('panel', 0, 1.2, D - 0.03, W, 2.4, '-z', { uv: 2.4, color: '#c89f80' });
  kit.plane('panel', -half + 0.03, 1.2, D / 2, D, 2.4, '+x', { uv: 2.4, color: '#c89f80' });
  kit.plane('panel', half - 0.03, 1.2, D / 2, D, 2.4, '-x', { uv: 2.4, color: '#c89f80' });
  for (const sign of [-1, 1]) kit.box('satin', sign * (draft.door.width / 2 + 0.15), sign * half, 2.4, 2.5, 0, 0.09, { color: '#4a3226' });
  kit.box('satin', -half, half, 2.4, 2.5, D - 0.09, D, { color: '#4a3226' });
  kit.box('satin', -half, -half + 0.09, 2.4, 2.5, 0, D, { color: '#4a3226' });
  kit.box('satin', half - 0.09, half, 2.4, 2.5, 0, D, { color: '#4a3226' });
  kit.box('satin', -half, half, H - 0.35, H, 0, 0.15, { color: '#f8f1e6' });
  kit.box('satin', -half, half, H - 0.35, H, D - 0.15, D, { color: '#f8f1e6' });
  for (const x of [-half / 2, half / 2]) {
    for (const z of [D * 0.3, D * 0.6]) {
      kit.box('satin', x - 0.5, x + 0.5, 0, 0.3, z - 0.5, z + 0.5, { color: '#e9e2d6', ao: true });
      kit.cylinder('marble', x, z, 0.3, H - 0.4, 0.36, { color: '#ffffff', segments: 24, uv: 1.5 });
      kit.box('satin', x - 0.48, x + 0.48, H - 0.4, H, z - 0.48, z + 0.48, { color: '#efe8dc' });
      solid(draft, x - 0.5, x + 0.5, 0, H, z - 0.5, z + 0.5);
      shadow(draft, x - 0.5, x + 0.5, z - 0.5, z + 0.5, 0.8);
    }
  }
  const counterZ0 = D - 3.7;
  const counterZ1 = D - 3.0;
  const gateX0 = half - 1.5;
  const gateX1 = half - 0.5;
  kit.box('panel', -half, gateX0, 0, 1.12, counterZ0, counterZ1, { color: '#b88f70', uv: 1.12, ao: true });
  kit.box('marble', -half, gateX0 + 0.04, 1.12, 1.18, counterZ0 - 0.08, counterZ1, { color: '#6f6a63', uv: 2 });
  kit.box('panel', gateX1, half, 0, 1.12, counterZ0, counterZ1, { color: '#b88f70', uv: 1.12, ao: true });
  kit.box('marble', gateX1 - 0.04, half, 1.12, 1.18, counterZ0 - 0.08, counterZ1, { color: '#6f6a63', uv: 2 });
  kit.box('satin', gateX0, gateX1, 0.1, 0.95, counterZ0 + 0.3, counterZ0 + 0.36, { color: '#6b4a35' });
  kit.box('glass', -half, gateX0, 1.18, 2.35, counterZ0 + 0.3, counterZ0 + 0.32, { color: '#d6e6ee' });
  kit.box('glass', gateX1, half, 1.18, 2.35, counterZ0 + 0.3, counterZ0 + 0.32, { color: '#d6e6ee' });
  for (let x = -half; x <= gateX0 + 0.01; x += 1.6)
    kit.box('brass', x - 0.03, x + 0.03, 1.18, 2.38, counterZ0 + 0.27, counterZ0 + 0.35, { color: '#c9a46a' });
  kit.box('brass', -half, gateX0, 2.35, 2.4, counterZ0 + 0.27, counterZ0 + 0.35, { color: '#c9a46a' });
  solid(draft, -half, gateX0, 0, 2.4, counterZ0, counterZ1);
  solid(draft, gateX1, half, 0, 2.4, counterZ0, counterZ1);
  shadow(draft, -half, half, counterZ0, counterZ1, 1, 0.3);
  for (const x of [-half * 0.55, 0, half * 0.45]) {
    kit.box('satin', x - 0.6, x + 0.6, 0, 0.78, counterZ1 + 0.5, counterZ1 + 1.2, { color: '#3b2a20', ao: true });
    kit.box('plastic', x - 0.22, x + 0.22, 0.78, 1.1, counterZ1 + 0.85, counterZ1 + 0.9, { color: '#1b1b1d' });
    kit.box('screen', x - 0.2, x + 0.2, 0.8, 1.08, counterZ1 + 0.845, counterZ1 + 0.85, { color: '#86c5ff' });
    solid(draft, x - 0.6, x + 0.6, 0, 0.78, counterZ1 + 0.5, counterZ1 + 1.2);
  }
  kit.box('satin', -1.75, 1.75, 0, 3.4, D - 0.25, D - 0.03, { color: '#2e2e30' });
  kit.plane('vault', 0, 1.75, D - 0.26, 3.0, 3.0, '-z', { color: '#ffffff' });
  draft.anchors.push({ id: 'vault', x: 0, z: D - 1.2 });
  spot(draft, {
    id: 'vault',
    action: 'vault',
    x0: -1.6,
    x1: 1.6,
    z0: D - 2.2,
    z1: D - 0.3,
    label: 'Crack the vault',
    touchLabel: 'Vault',
    priority: 0.5,
  });
  draft.anchors.push({ id: 'clerk', x: -half * 0.55, z: counterZ1 + 0.28 }, { id: 'clerk-look', x: -half * 0.55, z: 0 });
  spot(draft, {
    id: 'teller',
    action: 'atm',
    x0: -half + 0.8,
    x1: gateX0 - 0.3,
    z0: counterZ0 - 1.4,
    z1: counterZ0,
    label: 'Talk to the teller',
    touchLabel: 'Teller',
  });
  const atms = Math.max(2, Math.min(3, Math.floor((counterZ0 - 2.2) / 1.25)));
  for (let index = 0; index < atms; index++) {
    const z = 2.2 + index * 1.25;
    kit.box('metal', -half, -half + 0.4, 0, 1.75, z - 0.48, z + 0.48, { color: '#9da2a8', ao: true });
    kit.plane('atm', -half + 0.401, 1.05, z, 0.82, 1.23, '+x', { color: '#ffffff' });
    solid(draft, -half, -half + 0.4, 0, 1.75, z - 0.48, z + 0.48);
  }
  spot(draft, {
    id: 'atm',
    action: 'atm',
    x0: -half + 0.4,
    x1: -half + 1.7,
    z0: 1.6,
    z1: 2.2 + (atms - 1) * 1.25 + 0.6,
    label: 'Use the ATM',
    touchLabel: 'ATM',
  });
  for (const z of [counterZ0 - 1.4, counterZ0 - 2.6]) {
    for (const x of [-2, -0.6, 0.8]) {
      kit.cylinder('brass', x, z, 0, 0.04, 0.16, { color: '#b48a4e', segments: 12 });
      kit.cylinder('brass', x, z, 0.04, 0.95, 0.03, { color: '#c9a46a', segments: 8 });
      kit.sphere('brass', x, 0.98, z, 0.05, { color: '#c9a46a', segments: 8 });
    }
    kit.box('fabric', -2, 0.8, 0.82, 0.86, z - 0.015, z + 0.015, { color: '#8c1c24' });
  }
  for (const z of [2.4, 4.4]) {
    if (z + 0.5 > counterZ0 - 0.4) continue;
    kit.box('satin', half - 0.6, half - 0.1, 0.42, 0.48, z - 0.8, z + 0.8, { color: '#6b4a35', ao: true });
    kit.box('satin', half - 0.55, half - 0.15, 0, 0.42, z - 0.75, z - 0.65, { color: '#3b2a20' });
    kit.box('satin', half - 0.55, half - 0.15, 0, 0.42, z + 0.65, z + 0.75, { color: '#3b2a20' });
    solid(draft, half - 0.6, half - 0.1, 0, 0.48, z - 0.8, z + 0.8);
    shadow(draft, half - 0.6, half - 0.1, z - 0.8, z + 0.8, 0.7);
  }
  plant(draft, half - 0.6, 1.0, 1.2);
  plant(draft, -half + 0.6, counterZ0 - 0.6, 1.2);
  for (const x of [-half / 2, 0, half / 2]) {
    for (const z of [D * 0.25, D * 0.5]) pendant(draft, x, z, H - 1.8, '#ffe1b8', 0.24);
  }
  draft.spawn = { x: 0, z: 2.5 };
  exitSpot(draft);
}

function barberChair(draft: RoomDraft, x: number, z: number): void {
  const { kit } = draft;
  kit.cylinder('chrome', x, z, 0, 0.05, 0.34, { color: '#d8dbde', segments: 20, ao: true });
  kit.cylinder('chrome', x, z, 0.05, 0.42, 0.07, { color: '#d8dbde', segments: 12 });
  kit.box('chrome', x - 0.3, x + 0.3, 0.42, 0.48, z - 0.3, z + 0.3, { color: '#c9cdd1' });
  kit.box('leather', x - 0.28, x + 0.28, 0.48, 0.62, z - 0.28, z + 0.28, { color: '#7d1717' });
  kit.box('leather', x + 0.2, x + 0.34, 0.6, 1.32, z - 0.27, z + 0.27, { color: '#7d1717' });
  kit.box('leather', x + 0.22, x + 0.34, 1.34, 1.52, z - 0.13, z + 0.13, { color: '#5e1212' });
  for (const side of [-1, 1]) {
    kit.box('chrome', x - 0.28, x + 0.3, 0.74, 0.78, z + side * 0.33 - 0.04, z + side * 0.33 + 0.04, { color: '#d8dbde' });
    kit.box('chrome', x + 0.18, x + 0.22, 0.48, 0.76, z + side * 0.33 - 0.03, z + side * 0.33 + 0.03, { color: '#d8dbde' });
  }
  kit.box('chrome', x - 0.62, x - 0.3, 0.16, 0.2, z - 0.2, z + 0.2, { color: '#c9cdd1' });
  kit.box('chrome', x - 0.34, x - 0.3, 0.2, 0.48, z - 0.04, z + 0.04, { color: '#c9cdd1' });
  solid(draft, x - 0.62, x + 0.36, 0, 1.0, z - 0.38, z + 0.38);
  shadow(draft, x - 0.5, x + 0.36, z - 0.36, z + 0.36, 0.9, 0.2);
}

function barber(draft: RoomDraft): void {
  const { kit, W, D, H } = draft;
  const half = W / 2;
  draft.ambient = { sky: '#fff1df', ground: '#5c4f45', intensity: 0.6 };
  draft.exposure = 0.9;
  light(draft, 0.4, H - 0.6, D * 0.3, '#ffe0b8', 15, 8);
  light(draft, 0.4, H - 0.6, D * 0.74, '#ffe0b8', 15, 8);
  light(draft, -half + 1.4, 2.4, D / 2, '#fff0d8', 7, 5);
  shell(draft, {
    floor: 'paint',
    floorUv: 1,
    floorTint: '#e4ddd1',
    floorSurface: 'tile',
    walls: 'paint',
    wallTint: '#d6c9b2',
    ceilingTint: '#cfc5b6',
    base: '#2a1f19',
  });
  const tile = 0.5;
  for (let x = -half; x < half - 0.01; x += tile) {
    for (let z = 0; z < D - 0.01; z += tile) {
      if ((Math.round((x + half) / tile) + Math.round(z / tile)) % 2 === 0) continue;
      kit.plane('gloss', x + tile / 2, 0.004, z + tile / 2, tile, tile, '+y', { color: '#1c1c1e' });
    }
  }
  for (const [x0, x1, z0, z1] of [
    [half - 0.06, half, 0, D],
    [-half, half, D - 0.06, D],
  ] as const) {
    kit.box('wood', x0, x1, 0, 1.1, z0, z1, { color: '#4a2e20', uv: 1.2 });
    kit.box('wood', x0 - (x1 - x0 < 1 ? 0.03 : 0), x1, 1.1, 1.16, z0 - (x1 - x0 < 1 ? 0 : 0.03), z1, { color: '#2f1d14' });
  }
  const mirrorZ0 = 1.4;
  const mirrorZ1 = D - 1.0;
  kit.box('wood', -half, -half + 0.08, 0, 0.92, mirrorZ0, mirrorZ1, { color: '#3a2418' });
  kit.box('wood', -half, -half + 0.48, 0.86, 0.92, mirrorZ0, mirrorZ1, { color: '#4a2e20' });
  kit.box('marble', -half, -half + 0.5, 0.92, 0.96, mirrorZ0, mirrorZ1, { color: '#f4f1ec' });
  kit.box('wood', -half, -half + 0.05, 1.12, 2.42, mirrorZ0 - 0.06, mirrorZ1 + 0.06, { color: '#2f1d14' });
  kit.box('chrome', -half + 0.05, -half + 0.06, 1.18, 2.36, mirrorZ0, mirrorZ1, { color: '#6f7880' });
  solid(draft, -half, -half + 0.5, 0, 0.96, mirrorZ0, mirrorZ1);
  for (let z = mirrorZ0 + 0.4; z < mirrorZ1 - 0.2; z += 0.5) {
    const hue = ['#2f7d4f', '#1f4fa8', '#b7791f', '#7c2d12'][Math.round(z * 2) % 4] ?? '#2f7d4f';
    kit.cylinder('glass', -half + 0.25, z, 0.96, 1.18, 0.04, { color: hue, segments: 10 });
    kit.cylinder('metal', -half + 0.25, z, 1.18, 1.22, 0.02, { color: '#222222', segments: 8 });
  }
  for (let z = mirrorZ0 + 0.6; z < mirrorZ1; z += 1.6) {
    kit.sphere('light', -half + 0.12, 2.5, z, 0.07, { color: '#fff0d6', segments: 10 });
    kit.box('brass', -half + 0.02, -half + 0.08, 2.46, 2.54, z - 0.02, z + 0.02, { color: '#c9a46a' });
  }
  const chairs = Math.max(2, Math.min(3, Math.floor((mirrorZ1 - mirrorZ0) / 1.7)));
  const step = (mirrorZ1 - mirrorZ0) / chairs;
  const chairX = -half + 1.35;
  for (let index = 0; index < chairs; index++) barberChair(draft, chairX, mirrorZ0 + step * (index + 0.5));
  const middle = mirrorZ0 + step * (Math.floor(chairs / 2) + 0.5);
  draft.anchors.push({ id: 'clerk', x: chairX + 0.95, z: middle - 0.55 }, { id: 'clerk-look', x: 0, z: 1 });
  spot(draft, {
    id: 'barber',
    action: 'shop:barber',
    x0: -half + 0.5,
    x1: chairX + 1.6,
    z0: mirrorZ0,
    z1: mirrorZ1,
    label: 'Get a new look',
    touchLabel: 'Barber',
    priority: 1,
  });
  sofa(draft, half - 0.75, half - 0.1, 1.9, Math.min(D - 1.2, 4.3), '+x', '#5a3424');
  plant(draft, half - 0.55, 0.75, 0.85);
  const poleX = half - 2.3;
  const poleZ = D - 0.2;
  for (let index = 0; index < 9; index++) {
    const y0 = 1.3 + index * 0.13;
    const hue = index % 3 === 0 ? '#d7263d' : index % 3 === 1 ? '#f4f1ea' : '#1f4fa8';
    kit.cylinder('gloss', poleX, poleZ, y0, y0 + 0.13, 0.09, { color: hue, segments: 14 });
  }
  for (const y of [1.24, 2.47]) {
    kit.cylinder('chrome', poleX, poleZ, y, y + 0.06, 0.11, { color: '#d8dbde', segments: 14 });
    kit.box('chrome', poleX - 0.03, poleX + 0.03, y, y + 0.05, poleZ, D, { color: '#d8dbde' });
  }
  kit.box('wood', half - 1.4, half - 0.06, 0.0, 0.85, D - 1.5, D - 0.9, { color: '#3a2418', ao: true });
  solid(draft, half - 1.4, half, 0, 0.85, D - 1.5, D - 0.9);
  pendant(draft, -1, D * 0.3, H - 0.7, '#ffe2bd');
  pendant(draft, -1, D * 0.72, H - 0.7, '#ffe2bd');
  kit.plane('art', 0.6, 1.95, D - 0.07, 1.5, 0.95, '-z', { color: '#ffffff' });
  for (const shelfY of [1.45, 1.95]) {
    const shelfX0 = half - 1.9;
    const shelfX1 = half - 0.3;
    kit.box('wood', shelfX0, shelfX1, shelfY - 0.04, shelfY, D - 0.3, D - 0.06, { color: '#3a2418' });
    for (let x = shelfX0 + 0.12; x < shelfX1 - 0.08; x += 0.19) {
      const kind = Math.round(x * 13 + shelfY * 7) % 4;
      const hue = ['#2f7d4f', '#f2ede4', '#1f4fa8', '#b7791f'][kind] ?? '#2f7d4f';
      kit.cylinder(kind === 1 ? 'plastic' : 'glass', x, D - 0.18, shelfY, shelfY + 0.16 + (kind % 2) * 0.06, 0.045, {
        color: hue,
        segments: 10,
      });
    }
  }

  draft.spawn = { x: 0.6, z: 1.6 };
  exitSpot(draft);
}

const LAYOUTS: Record<InteriorKind, (draft: RoomDraft) => void> = { guns: gunStore, market, club, lobby, garage, bank, barber };

export function draftRoom(kind: InteriorKind, width: number, depth: number, height: number): RoomDraft {
  const draft = createDraft(width, depth, height);
  LAYOUTS[kind](draft);
  return draft;
}
