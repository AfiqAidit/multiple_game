import RAPIER from '@dimforge/rapier3d-compat';
import { TICK, MOVE } from './constants';
import { PROPS, PROP_SPAWNS, STATICS, type Part, type PropSpawn, type PropType, type StaticBox } from './map';

export interface Prop {
  spawn: PropSpawn;
  type: PropType;
  body: RAPIER.RigidBody;
}

export interface GameWorld {
  physics: RAPIER.World;
  props: Prop[];
}

export interface LevelData {
  statics: StaticBox[];
  props: PropSpawn[];
}

export const DEFAULT_LEVEL: LevelData = { statics: STATICS, props: PROP_SPAWNS };

let ready: Promise<void> | undefined;
export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init();
  return ready;
}

export function yawQuat(yaw: number) {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

function volume(part: Part): number {
  const [a, b, c] = part.size;
  if (part.shape === 'box') return a * b * c;
  if (part.shape === 'cylinder') return Math.PI * a * a * b;
  return (4 / 3) * Math.PI * a ** 3;
}

function colliderFor(part: Part): RAPIER.ColliderDesc {
  const [a, b, c] = part.size;
  if (part.shape === 'box') return RAPIER.ColliderDesc.cuboid(a / 2, b / 2, c / 2);
  if (part.shape === 'cylinder') return RAPIER.ColliderDesc.cylinder(b / 2, a);
  return RAPIER.ColliderDesc.ball(a);
}

export function createWorld(level: LevelData = DEFAULT_LEVEL): GameWorld {
  const physics = new RAPIER.World({ x: 0, y: -MOVE.gravity, z: 0 });
  physics.timestep = TICK;

  for (const s of level.statics) {
    const tilt = (s.tiltX ?? 0) / 2;
    physics.createCollider(
      RAPIER.ColliderDesc.cuboid(s.size[0] / 2, s.size[1] / 2, s.size[2] / 2)
        .setTranslation(...s.at)
        .setRotation({ x: Math.sin(tilt), y: 0, z: 0, w: Math.cos(tilt) })
        .setFriction(0.8),
    );
  }

  const props = level.props.map((spawn): Prop => {
    const type: PropType = PROPS[spawn.type];
    const body = physics.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(...spawn.at)
        .setRotation(yawQuat(spawn.yaw ?? 0))
        .setAngularDamping(0.4)
        .setCcdEnabled(true),
    );
    const total = type.parts.reduce((sum, p) => sum + volume(p), 0);
    for (const part of type.parts) {
      const desc = colliderFor(part)
        .setTranslation(...part.offset)
        .setMass((type.mass * volume(part)) / total)
        .setFriction(0.7);
      if (spawn.type === 'ball') desc.setRestitution(0.75);
      physics.createCollider(desc, body);
    }
    return { spawn, type, body };
  });

  // Queries only see colliders after the first step.
  physics.step();
  return { physics, props };
}

export function resetProp(prop: Prop): void {
  const [x, y, z] = prop.spawn.at;
  prop.body.setTranslation({ x, y, z }, true);
  prop.body.setRotation(yawQuat(prop.spawn.yaw ?? 0), true);
  prop.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  prop.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
}
