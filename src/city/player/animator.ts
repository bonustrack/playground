import { Matrix4, Quaternion, Vector3, type AnimationAction, type Bone } from 'three';
import { mechanism } from './gear';
import type { CharacterInstance, CharacterTemplate, ClipName } from './characters';

export interface Motion {
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  duck: number;
  grounded: boolean;
  sprinting: boolean;
  slot: 1 | 2;
  reloading: boolean;
  reload: number | undefined;
  empty: boolean;
  reloadSeconds: number;
  alive: boolean;
  focus: Vector3 | null;
}

export interface AnimatorState {
  base: string;
  arms: string;
  dead: boolean;
  legYaw: number;
  aimError: number;
  handError: number[];
  gripError: number[];
  weights: Record<string, number>;
}

export interface Animator {
  update: (motion: Motion, dt: number, apply: boolean) => void;
  fire: () => void;
  hit: (part: 'head' | 'body' | 'legs') => void;
  state: () => AnimatorState;
}

interface Track {
  action: AnimationAction | null;
  duration: number;
  time: number;
  weight: number;
}

const BASE: readonly ClipName[] = [
  'Idle_Loop',
  'Walk_Loop',
  'Jog_Fwd_Loop',
  'Crouch_Idle_Loop',
  'Crouch_Fwd_Loop',
  'Jump_Start',
  'Jump_Loop',
  'Jump_Land',
];
const ARMS: readonly ClipName[] = ['Rifle_Aim_Neutral', 'Pistol_Aim_Neutral', 'Pistol_Reload', 'Pistol_Shoot'];
const WALK_STRIDE = 1.29;
const JOG_STRIDE = 5.0;
const CROUCH_SPEED = 0.75;
const SPINE: readonly [string, number][] = [
  ['spine_01', 0.3],
  ['spine_02', 0.3],
  ['spine_03', 0.4],
];
const MAX_AIM = 1.7;
const MAX_LOOK = 1.2;
const CONVERGE_FAR = 25;
const WEIGHT_FLOOR = 0.003;
const CURL: Record<string, readonly number[]> = {
  index_r: [0.45, 0.55, 0.35],
  middle_r: [1.35, 1.45, 0.85],
  ring_r: [1.35, 1.45, 0.85],
  pinky_r: [1.3, 1.4, 0.8],
  index_l: [0.9, 1.0, 0.6],
  middle_l: [0.95, 1.05, 0.6],
  ring_l: [0.95, 1.05, 0.6],
  pinky_l: [0.9, 1.0, 0.6],
};
const POSED = [
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'neck_01',
  'Head',
  'upperarm_r',
  'lowerarm_r',
  'hand_r',
  'upperarm_l',
  'lowerarm_l',
  'hand_l',
];

function approach(value: number, target: number, dt: number, seconds: number): number {
  return value + (target - value) * (1 - Math.exp(-dt / seconds));
}

export function createAnimator(instance: CharacterInstance, template: CharacterTemplate): Animator {
  const parts = { 1: mechanism(instance.guns[1]), 2: mechanism(instance.guns[2]) };
  const tracks = new Map<ClipName, Track>();
  for (const [name, clip] of template.clips) {
    const action = instance.mixer.clipAction(clip);
    action.play();
    action.setEffectiveTimeScale(0);
    action.setEffectiveWeight(0);
    tracks.set(name, { action, duration: clip.duration, time: 0, weight: 0 });
  }
  const track = (name: ClipName): Track => tracks.get(name) ?? { action: null, duration: 1, time: 0, weight: 0 };
  const targets = new Map<ClipName, number>();
  const bones = instance.bones;
  const pelvis = bones.get('pelvis');
  const neck = bones.get('neck_01');
  const head = bones.get('Head');
  const headForward = new Vector3();
  const look = new Quaternion();
  const spine = SPINE.map(([name, share]) => [bones.get(name), share] as const);
  let phase = 0;
  let lean = 0;
  let legYaw = 0;
  let airTime = 0;
  let landTime = 1;
  let wasGrounded = true;
  let wasAlive = true;
  let wasReloading = false;
  let reloadTime = 0;
  let shootTime = 1;
  let kick = 0;
  let deathWeight = 0;
  let deathTime = 0;
  let hitClip: ClipName | null = null;
  let hitTime = 0;
  let pending = 0;
  let lastMotion: Motion | null = null;
  const yawTurn = new Quaternion();
  const aim = new Vector3();
  const gunForward = new Vector3();
  const delta = new Quaternion();
  const share = new Quaternion();
  const world = new Quaternion();
  const parent = new Quaternion();
  const identity = new Quaternion();
  const saves = SPINE.map(() => ({ world: new Quaternion(), parent: new Quaternion() }));
  const curls = template.fingers.flatMap((joint) => {
    const bone = bones.get(joint.name);
    const angle = CURL[`${joint.finger}_${joint.name.slice(-1)}`]?.[joint.segment - 1] ?? 0;
    return bone ? [{ bone, target: joint.rest.clone().multiply(new Quaternion().setFromAxisAngle(joint.axis, angle)) }] : [];
  });
  const posed = [...POSED, ...template.fingers.map((joint) => joint.name)].flatMap((name) => {
    const bone = bones.get(name);
    return bone ? [{ bone, sampled: bone.quaternion.clone() }] : [];
  });
  const arms = (['r', 'l'] as const).map((side) => ({
    side,
    upper: bones.get(`upperarm_${side}`),
    lower: bones.get(`lowerarm_${side}`),
    hand: bones.get(`hand_${side}`),
  }));
  const shoulderAt = new Vector3();
  const elbowAt = new Vector3();
  const wristAt = new Vector3();
  const goal = new Vector3();
  const axis = new Vector3();
  const toElbow = new Vector3();
  const toWrist = new Vector3();
  const turn = new Quaternion();
  const gunTurn = new Quaternion();
  const eyeAt = new Vector3();
  const toFocus = new Vector3();
  const aimPoint = new Vector3();
  const gunAt = new Vector3();
  const gunScale = new Vector3();
  const want = new Quaternion();
  const localFrame = new Matrix4();
  const worldFrame = new Matrix4();
  const third = new Vector3();
  const dirWorld = new Vector3();
  const widthWorld = new Vector3();

  const rotateWorld = (bone: Bone, rotation: Quaternion): void => {
    bone.getWorldQuaternion(world);
    world.premultiply(rotation);
    if (bone.parent) bone.parent.getWorldQuaternion(parent).invert();
    else parent.identity();
    bone.quaternion.copy(parent.multiply(world));
    bone.updateWorldMatrix(false, false);
  };

  const basis = (target: Matrix4, dir: Vector3, width: Vector3): Matrix4 => {
    third.crossVectors(dir, width).normalize();
    axis.crossVectors(third, dir).normalize();
    return target.makeBasis(dir, axis, third);
  };

  const reach = (upper: Bone, lower: Bone, hand: Bone, amount: number): void => {
    upper.getWorldPosition(shoulderAt);
    lower.getWorldPosition(elbowAt);
    hand.getWorldPosition(wristAt);
    goal.lerpVectors(wristAt, goal, amount);
    const a = shoulderAt.distanceTo(elbowAt);
    const b = elbowAt.distanceTo(wristAt);
    const c = Math.min(a + b - 0.002, Math.max(0.02, shoulderAt.distanceTo(goal)));
    toElbow.subVectors(shoulderAt, elbowAt);
    toWrist.subVectors(wristAt, elbowAt);
    axis.crossVectors(toElbow, toWrist);
    if (axis.lengthSq() > 1e-10) {
      axis.normalize();
      const current = toElbow.angleTo(toWrist);
      const wanted = Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - c * c) / (2 * a * b))));
      rotateWorld(lower, turn.setFromAxisAngle(axis, wanted - current));
      hand.getWorldPosition(wristAt);
    }
    toWrist.subVectors(wristAt, shoulderAt).normalize();
    toElbow.subVectors(goal, shoulderAt).normalize();
    rotateWorld(upper, turn.setFromUnitVectors(toWrist, toElbow));
  };

  const solveHead = (): void => {
    const strength = 1 - deathWeight;
    if (strength <= 0.01 || !head || !neck) return;
    head.getWorldQuaternion(world);
    headForward.copy(template.headForward).applyQuaternion(world);
    look.setFromUnitVectors(headForward, aim);
    const angle = 2 * Math.acos(Math.min(1, Math.abs(look.w)));
    const limit = Math.min(1, MAX_LOOK / Math.max(angle, 1e-6)) * strength * 0.5;
    for (const bone of [neck, head]) {
      bone.getWorldQuaternion(world);
      share.slerpQuaternions(identity, look, limit);
      world.premultiply(share);
      if (bone.parent) bone.parent.getWorldQuaternion(parent).invert();
      else parent.identity();
      bone.quaternion.copy(parent.multiply(world));
      bone.updateMatrixWorld(false);
    }
  };

  const solveArms = (motion: Motion): void => {
    const strength = (1 - deathWeight) * (1 - track('Pistol_Reload').weight);
    if (strength <= 0.01) return;
    const rig = template.weapons[motion.slot];
    const gun = instance.guns[motion.slot];
    gun.updateWorldMatrix(true, false, true);
    gun.matrixWorld.decompose(gunAt, gunTurn, gunScale);
    for (const { side, upper, lower, hand } of arms) {
      if (!upper || !lower || !hand) continue;
      const aimHand = side === 'r' ? rig.right : rig.left;
      goal.copy(aimHand.wrist).applyMatrix4(gun.matrixWorld);
      reach(upper, lower, hand, strength);
      const frame = template.hands[side];
      dirWorld.copy(aimHand.dir).applyQuaternion(gunTurn);
      widthWorld.copy(aimHand.width).applyQuaternion(gunTurn);
      basis(worldFrame, dirWorld, widthWorld);
      basis(localFrame, frame.dir, frame.width);
      want.setFromRotationMatrix(worldFrame.multiply(localFrame.transpose()));
      hand.getWorldQuaternion(world);
      world.slerp(want, strength);
      if (hand.parent) hand.parent.getWorldQuaternion(parent).invert();
      hand.quaternion.copy(parent.multiply(world));
      hand.updateMatrixWorld(true);
    }
  };

  const stepBase = (motion: Motion, dt: number): void => {
    for (const name of BASE) targets.set(name, 0);
    const speed = Math.hypot(motion.vx, motion.vz);
    const forwardX = -Math.sin(motion.yaw);
    const forwardZ = -Math.cos(motion.yaw);
    const ahead = motion.vx * forwardX + motion.vz * forwardZ;
    const side = motion.vx * -forwardZ + motion.vz * forwardX;
    let direction = 1;
    let wantYaw = 0;
    if (speed > 0.3) {
      const angle = Math.atan2(side, ahead);
      if (Math.abs(angle) <= 1.92) wantYaw = Math.max(-1.22, Math.min(1.22, angle));
      else {
        direction = -1;
        wantYaw = Math.max(-1.22, Math.min(1.22, angle - Math.sign(angle) * Math.PI));
      }
    }
    legYaw = approach(legYaw, -wantYaw, dt, 0.1);
    if (!motion.grounded) airTime += dt;
    if (motion.grounded && !wasGrounded && airTime > 0.3) landTime = 0;
    if (motion.grounded) airTime = 0;
    wasGrounded = motion.grounded;
    landTime += dt;
    if (!motion.grounded && airTime > 0.06) {
      if (airTime < 0.32) {
        targets.set('Jump_Start', 1);
        track('Jump_Start').time = 0.62 + airTime;
      } else {
        targets.set('Jump_Loop', 1);
        const loop = track('Jump_Loop');
        loop.time = (loop.time + dt) % loop.duration;
      }
      return;
    }
    const crouched = motion.duck > 0.5;
    if (crouched) {
      if (speed > 0.3) {
        targets.set('Crouch_Fwd_Loop', 1);
        const walk = track('Crouch_Fwd_Loop');
        const rate = Math.min(2.2, Math.max(0.6, speed / CROUCH_SPEED));
        walk.time = (((walk.time + dt * rate * direction) % walk.duration) + walk.duration) % walk.duration;
      } else targets.set('Crouch_Idle_Loop', 1);
    } else if (speed < 0.25) targets.set('Idle_Loop', 1);
    else {
      const jog = Math.min(1, Math.max(0, (speed - 1.4) / 2.0));
      const moving = Math.min(1, speed / 0.6);
      targets.set('Walk_Loop', (1 - jog) * moving);
      targets.set('Jog_Fwd_Loop', jog * moving);
      targets.set('Idle_Loop', 1 - moving);
      phase = (((phase + (dt * speed * direction) / (WALK_STRIDE + (JOG_STRIDE - WALK_STRIDE) * jog)) % 1) + 1) % 1;
      track('Walk_Loop').time = phase * track('Walk_Loop').duration;
      track('Jog_Fwd_Loop').time = phase * track('Jog_Fwd_Loop').duration;
    }
    if (landTime < 0.45) {
      const land = track('Jump_Land');
      land.time = 0.2 + landTime;
      const amount = 0.55 * (1 - landTime / 0.45);
      for (const name of BASE) targets.set(name, (targets.get(name) ?? 0) * (1 - amount));
      targets.set('Jump_Land', amount);
    }
    const idle = track('Idle_Loop');
    idle.time = (idle.time + dt) % idle.duration;
    const crouchIdle = track('Crouch_Idle_Loop');
    crouchIdle.time = (crouchIdle.time + dt) % crouchIdle.duration;
  };

  const stepArms = (motion: Motion, dt: number): void => {
    if (motion.reloading && !wasReloading) reloadTime = 0;
    wasReloading = motion.reloading;
    const reload = track('Pistol_Reload');
    reloadTime += (dt * reload.duration) / Math.max(0.5, motion.reloadSeconds);
    if (motion.reload !== undefined && motion.reloading) reloadTime = Math.max(0, motion.reload) * reload.duration;
    const reloading = motion.reloading && reloadTime < reload.duration && (motion.reload ?? 0) >= 0;
    reload.time = Math.min(reload.duration - 0.01, reloadTime);
    shootTime += dt;
    const shoot = track('Pistol_Shoot');
    shoot.time = Math.min(shoot.duration - 0.01, shootTime);
    const shooting = motion.slot === 2 && shootTime < 0.3 && !reloading ? 1 : 0;
    const reloadWeight = reloading ? 1 : 0;
    const hold = 1 - Math.max(reloadWeight, shooting);
    targets.set('Rifle_Aim_Neutral', motion.slot === 1 ? hold : 0);
    targets.set('Pistol_Aim_Neutral', motion.slot === 2 ? hold : 0);
    targets.set('Pistol_Reload', reloadWeight);
    targets.set('Pistol_Shoot', shooting);
    kick = approach(kick, 0, dt, motion.slot === 1 ? 0.06 : 0.1);
  };

  const applyWeights = (dt: number): void => {
    const living = 1 - deathWeight;
    let baseSum = 0;
    for (const name of BASE) {
      const item = track(name);
      item.weight = approach(item.weight, targets.get(name) ?? 0, dt, name === 'Jump_Land' ? 0.06 : 0.13);
      if (item.weight < WEIGHT_FLOOR) item.weight = 0;
      baseSum += item.weight;
    }
    let armSum = 0;
    for (const name of ARMS) {
      const item = track(name);
      item.weight = approach(item.weight, targets.get(name) ?? 0, dt, 0.11);
      if (item.weight < WEIGHT_FLOOR) item.weight = 0;
      armSum += item.weight;
    }
    for (const [name, item] of tracks) {
      if (!item.action) continue;
      let weight = item.weight;
      if (BASE.includes(name)) weight = baseSum > 0 ? (weight / baseSum) * living : 0;
      else if (ARMS.includes(name)) weight = armSum > 0 ? (weight / armSum) * living : 0;
      else if (name === 'Death01') weight = deathWeight;
      else weight = name === hitClip ? living * Math.max(0, 1 - hitTime / item.duration) : 0;
      item.action.time = item.time;
      item.action.setEffectiveWeight(weight);
    }
  };

  const solveAim = (motion: Motion): void => {
    const strength = (1 - deathWeight) * (1 - 0.6 * track('Pistol_Reload').weight);
    if (strength <= 0.01) return;
    const gun = instance.guns[motion.slot];
    gun.updateWorldMatrix(true, false, true);
    const pitch = motion.pitch + kick;
    aim.set(-Math.sin(motion.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(motion.yaw) * Math.cos(pitch));
    const e = gun.matrixWorld.elements;
    gunForward.set(e[8] ?? 0, e[9] ?? 0, e[10] ?? 1).normalize();
    if (head) head.getWorldPosition(eyeAt);
    let reachOut = CONVERGE_FAR;
    if (motion.focus) {
      const along = toFocus.subVectors(motion.focus, eyeAt).dot(aim);
      if (along > 0.4 && toFocus.addScaledVector(aim, -along).length() < 0.7) reachOut = along;
    }
    aimPoint.copy(eyeAt).addScaledVector(aim, reachOut);
    const passes = reachOut < 6 ? 3 : 1;
    for (let pass = 0; pass < passes; pass++) {
      if (pass > 0) {
        gun.updateWorldMatrix(true, false, true);
        gunForward.set(e[8] ?? 0, e[9] ?? 0, e[10] ?? 1).normalize();
      }
      gunAt.setFromMatrixPosition(gun.matrixWorld);
      toFocus.subVectors(aimPoint, gunAt).normalize();
      delta.setFromUnitVectors(gunForward, toFocus);
      const angle = 2 * Math.acos(Math.min(1, Math.abs(delta.w)));
      if (angle < 0.002) break;
      if (angle > MAX_AIM) {
        share.copy(delta);
        delta.slerpQuaternions(identity, share, MAX_AIM / angle);
      }
      spine.forEach(([bone], index) => {
        const saved = saves[index];
        if (!bone || !saved) return;
        bone.getWorldQuaternion(saved.world);
        if (bone.parent) bone.parent.getWorldQuaternion(saved.parent);
        else saved.parent.identity();
      });
      spine.forEach(([bone, portion], index) => {
        const saved = saves[index];
        if (!bone || !saved) return;
        share.slerpQuaternions(identity, delta, portion * strength);
        world.copy(saved.world).premultiply(share);
        parent.copy(saved.parent).invert();
        bone.quaternion.copy(parent.multiply(world));
      });
    }
  };

  return {
    update: (motion, dt, apply) => {
      pending += dt;
      lastMotion = motion;
      if (motion.alive && !wasAlive) {
        deathWeight = 0;
        deathTime = 0;
        hitClip = null;
        for (const item of tracks.values()) item.weight = 0;
      }
      if (!motion.alive && wasAlive) deathTime = 0;
      if (motion.alive !== wasAlive) pending = dt;
      wasAlive = motion.alive;
      if (!apply) return;
      const step = Math.min(0.25, pending);
      pending = 0;
      if (!motion.alive) {
        deathWeight = approach(deathWeight, 1, step, 0.04);
        deathTime = Math.min(track('Death01').duration - 0.01, deathTime + step);
        track('Death01').time = deathTime;
      }
      if (hitClip) {
        hitTime += step;
        track(hitClip).time = Math.min(track(hitClip).duration - 0.01, hitTime);
        if (hitTime > track(hitClip).duration) hitClip = null;
      }
      stepBase(motion, step);
      stepArms(motion, step);
      applyWeights(step);
      for (const item of posed) item.bone.quaternion.copy(item.sampled);
      instance.mixer.update(0);
      for (const item of posed) item.sampled.copy(item.bone.quaternion);
      if (pelvis && Math.abs(legYaw) > 0.001 && deathWeight < 0.99)
        pelvis.quaternion.premultiply(yawTurn.setFromAxisAngle(template.rootUp, legYaw * (1 - deathWeight)));
      instance.guns[1].visible = motion.slot === 1 && deathWeight < 0.5;
      instance.guns[2].visible = motion.slot === 2 && deathWeight < 0.5;
      const progress = motion.reloading ? Math.min(1, reloadTime / track('Pistol_Reload').duration) : -1;
      parts[motion.slot].update(motion.slot, shootTime / 0.1, progress, motion.empty);
      solveAim(motion);
      lean = approach(lean, motion.sprinting && motion.alive ? 0.21 : 0, step, 0.09);
      const chest = bones.get('spine_01');
      if (chest && chest.parent && lean > 0.001) {
        chest.parent.getWorldQuaternion(parent);
        aim.set(Math.cos(motion.yaw), 0, -Math.sin(motion.yaw)).applyQuaternion(parent.invert());
        chest.quaternion.premultiply(share.setFromAxisAngle(aim, -lean));
      }
      solveHead();
      solveArms(motion);
      const grip = (1 - deathWeight) * (1 - track('Pistol_Reload').weight);
      if (grip > 0.01) for (const { bone, target } of curls) bone.quaternion.slerp(target, grip);
    },
    fire: () => {
      shootTime = 0;
      kick = Math.min(0.12, kick + 0.045);
    },
    hit: (part) => {
      hitClip = part === 'head' ? 'Hit_Head' : 'Hit_Chest';
      hitTime = 0;
      track(hitClip).time = 0;
    },
    state: () => {
      const dominant = (names: readonly ClipName[]): string => {
        let best = '';
        let weight = 0;
        for (const name of names) {
          const value = track(name).action?.getEffectiveWeight() ?? 0;
          if (value > weight) {
            weight = value;
            best = name;
          }
        }
        return best;
      };
      const weights: Record<string, number> = {};
      for (const [name, item] of tracks) weights[name] = Math.round((item.action?.getEffectiveWeight() ?? 0) * 100) / 100;
      let aimError = -1;
      if (lastMotion) {
        const gun = instance.guns[lastMotion.slot];
        const e = gun.matrixWorld.elements;
        gunForward.set(e[8] ?? 0, e[9] ?? 0, e[10] ?? 1).normalize();
        toFocus.subVectors(aimPoint, gunAt.setFromMatrixPosition(gun.matrixWorld)).normalize();
        aimError = Math.round((gunForward.angleTo(toFocus) * 180) / Math.PI);
      }
      const handError = arms.map(({ side, hand }) => {
        if (!lastMotion || !hand) return -1;
        const rig = template.weapons[lastMotion.slot];
        goal.copy(side === 'r' ? rig.right.wrist : rig.left.wrist).applyMatrix4(instance.guns[lastMotion.slot].matrixWorld);
        return Math.round(wristAt.setFromMatrixPosition(hand.matrixWorld).distanceTo(goal) * 100);
      });
      const gripError = arms.map(({ side }) => {
        const tip = bones.get(`middle_03_${side}`);
        if (!lastMotion || !tip) return -1;
        const rig = template.weapons[lastMotion.slot];
        goal.copy(side === 'r' ? rig.right.contact : rig.left.contact).applyMatrix4(instance.guns[lastMotion.slot].matrixWorld);
        return Math.round(wristAt.setFromMatrixPosition(tip.matrixWorld).distanceTo(goal) * 100);
      });
      return { base: dominant(BASE), arms: dominant(ARMS), dead: deathWeight > 0.5, legYaw, aimError, handError, gripError, weights };
    },
  };
}
