import RAPIER from '@dimforge/rapier3d-compat';
import { BODY, MOVE, TICK } from './constants';
import type { Vec3 } from './map';
import type { GameWorld } from './world';

/** One tick of player intent. This is what a client will later send to the server. */
export interface Command {
  /** -1 (back) to 1 (forward). */
  forward: number;
  /** -1 (left) to 1 (right). */
  right: number;
  /** View direction in radians. 0 looks towards -Z. */
  yaw: number;
  /** True only on the tick where jump was pressed. */
  jump: boolean;
  crouch: boolean;
  run: boolean;
}

export const IDLE: Command = { forward: 0, right: 0, yaw: 0, jump: false, crouch: false, run: false };

const SKIN = 0.02;
const SNAP_DISTANCE = 0.3;

const capsule = (height: number, shrink = 0) =>
  new RAPIER.Capsule((height - 2 * BODY.radius) / 2, BODY.radius - shrink);

export class Player {
  /** Position of the feet. */
  readonly position = { x: 0, y: 0, z: 0 };
  readonly velocity = { x: 0, y: 0, z: 0 };
  grounded = false;
  crouched = false;

  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;

  constructor(
    private readonly world: GameWorld,
    spawn: Vec3,
  ) {
    const { physics } = world;
    this.body = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = physics.createCollider(
      // No friction, or objects being pushed cling to the player and ride up off the floor.
      RAPIER.ColliderDesc.capsule((BODY.standHeight - 2 * BODY.radius) / 2, BODY.radius)
        .setFriction(0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min),
      this.body,
    );

    this.controller = physics.createCharacterController(SKIN);
    this.controller.setSlideEnabled(true);
    this.controller.enableAutostep(MOVE.stepHeight, 0.15, false);
    this.controller.setMaxSlopeClimbAngle((MOVE.maxSlopeDegrees * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((MOVE.maxSlopeDegrees * Math.PI) / 180);

    this.teleport(spawn);
  }

  get height(): number {
    return this.crouched ? BODY.crouchHeight : BODY.standHeight;
  }

  get eyeHeight(): number {
    return this.crouched ? BODY.crouchEye : BODY.standEye;
  }

  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  teleport([x, y, z]: Vec3): void {
    this.crouched = false;
    this.collider.setShape(capsule(BODY.standHeight));
    Object.assign(this.position, { x, y: y + SKIN, z });
    Object.assign(this.velocity, { x: 0, y: 0, z: 0 });
    this.grounded = false;
    this.syncBody();
  }

  /** Advances the player by one tick. Call before stepping the physics world. */
  step(cmd: Command): void {
    this.updateCrouch(cmd.crouch);

    let jumped = false;
    if (cmd.jump && this.grounded) {
      this.velocity.y = MOVE.jumpSpeed;
      this.grounded = false;
      jumped = true;
    }

    const wish = this.wishVelocity(cmd);
    if (this.grounded) {
      this.applyFriction();
      this.accelerate(wish, wish.speed, MOVE.groundAccelerate);
      this.velocity.y = 0;
    } else {
      this.accelerate(wish, Math.min(wish.speed, MOVE.airWishSpeedCap), MOVE.airAccelerate);
    }

    // Gravity is applied in two halves so jump height does not depend on tick rate.
    const halfGravity = (MOVE.gravity * TICK) / 2;
    if (!this.grounded) this.velocity.y -= halfGravity;

    this.move(jumped);

    if (!this.grounded) this.velocity.y = Math.max(this.velocity.y - halfGravity, -MOVE.maxSpeed);
  }

  private move(jumped: boolean): void {
    const wasGrounded = this.grounded;
    if (wasGrounded) this.controller.enableSnapToGround(SNAP_DISTANCE);
    else this.controller.disableSnapToGround();

    const desired = {
      x: this.velocity.x * TICK,
      // A small downward push keeps contact with the floor and detects ledges.
      y: wasGrounded ? -MOVE.gravity * TICK * TICK : this.velocity.y * TICK,
      z: this.velocity.z * TICK,
    };
    this.controller.computeColliderMovement(this.collider, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    const moved = this.controller.computedMovement();
    this.pushObjects(desired);

    this.position.x += moved.x;
    this.position.y += moved.y;
    this.position.z += moved.z;

    // Lose the speed that an obstacle took away.
    const wanted = Math.hypot(desired.x, desired.z);
    // A step also slows the player for a moment, and must not cost any speed.
    if (Math.hypot(moved.x, moved.z) < wanted * 0.9 && !(wasGrounded && this.isStep(desired))) {
      this.velocity.x = moved.x / TICK;
      this.velocity.z = moved.z / TICK;
    }

    // Bumped the ceiling.
    if (this.velocity.y > 0 && moved.y < desired.y * 0.5) this.velocity.y = 0;

    this.grounded = !jumped && this.velocity.y <= 0 && this.controller.computedGrounded();
    if (this.grounded) this.velocity.y = 0;

    this.body.setNextKinematicTranslation(this.centre());
  }

  /**
   * Shoves loose objects that are in the way. Done here rather than by the physics
   * library so the push stays horizontal and objects do not get lifted into the air.
   */
  private pushObjects(desired: { x: number; z: number }): void {
    const length = Math.hypot(desired.x, desired.z);
    if (length === 0) return;
    const x = desired.x / length;
    const z = desired.z / length;
    const pushed = new Set<number>();

    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const hit = this.controller.computedCollision(i);
      const body = hit?.collider?.parent();
      // A mostly vertical contact means standing on the object.
      if (!hit || !body?.isDynamic() || Math.abs(hit.normal1.y) > 0.7 || pushed.has(body.handle)) continue;
      pushed.add(body.handle);

      const velocity = body.linvel();
      const closing = this.speed - (velocity.x * x + velocity.z * z);
      if (closing <= 0) continue;
      const impulse = closing * Math.min(body.mass(), MOVE.pushMass);
      body.applyImpulse({ x: x * impulse, y: 0, z: z * impulse }, true);
    }
  }

  /** True when whatever is ahead is low enough to walk up onto. */
  private isStep(desired: { x: number; z: number }): boolean {
    const length = Math.hypot(desired.x, desired.z);
    const raised = this.centre();
    raised.y += MOVE.stepHeight;
    const hit = this.world.physics.castShape(
      raised,
      { x: 0, y: 0, z: 0, w: 1 },
      { x: desired.x / length, y: 0, z: desired.z / length },
      capsule(this.height, SKIN),
      0,
      length + 2 * SKIN,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      this.collider,
    );
    return hit === null;
  }

  private wishVelocity(cmd: Command) {
    const sin = Math.sin(cmd.yaw);
    const cos = Math.cos(cmd.yaw);
    let x = -sin * cmd.forward + cos * cmd.right;
    let z = -cos * cmd.forward - sin * cmd.right;
    const length = Math.hypot(x, z);
    if (length === 0) return { x: 0, z: 0, speed: 0 };
    x /= length;
    z /= length;
    let speed: number = cmd.run ? MOVE.runSpeed : MOVE.walkSpeed;
    if (this.crouched && this.grounded) speed = MOVE.walkSpeed * MOVE.crouchSpeedFactor;
    return { x, z, speed: speed * Math.min(length, 1) };
  }

  private applyFriction(): void {
    const speed = this.speed;
    if (speed < 0.01) {
      this.velocity.x = this.velocity.z = 0;
      return;
    }
    const drop = Math.max(speed, MOVE.stopSpeed) * MOVE.friction * TICK;
    const scale = Math.max(speed - drop, 0) / speed;
    this.velocity.x *= scale;
    this.velocity.z *= scale;
  }

  private accelerate(wish: { x: number; z: number; speed: number }, cappedSpeed: number, accel: number): void {
    const current = this.velocity.x * wish.x + this.velocity.z * wish.z;
    const missing = cappedSpeed - current;
    if (missing <= 0) return;
    const gain = Math.min(accel * wish.speed * TICK, missing);
    this.velocity.x += wish.x * gain;
    this.velocity.z += wish.z * gain;
  }

  private updateCrouch(wants: boolean): void {
    if (wants === this.crouched) return;
    const difference = BODY.standHeight - BODY.crouchHeight;

    if (wants) {
      this.crouched = true;
      // In the air the legs tuck up, which is what makes crouch jumping work.
      if (!this.grounded) this.position.y += difference;
    } else {
      // In the air try to extend the legs downwards first, otherwise upwards.
      const candidates = this.grounded ? [this.position.y] : [this.position.y - difference, this.position.y];
      const y = candidates.find((candidate) => this.fits(candidate, BODY.standHeight));
      if (y === undefined) return;
      this.position.y = y;
      this.crouched = false;
    }

    this.collider.setShape(capsule(this.height));
    this.syncBody();
  }

  private fits(feetY: number, height: number): boolean {
    const hit = this.world.physics.intersectionWithShape(
      { x: this.position.x, y: feetY + height / 2, z: this.position.z },
      { x: 0, y: 0, z: 0, w: 1 },
      capsule(height, SKIN),
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      this.collider,
    );
    return hit === null;
  }

  private centre() {
    return { x: this.position.x, y: this.position.y + this.height / 2, z: this.position.z };
  }

  /** Moves the physics body immediately, without sweeping through the world. */
  private syncBody(): void {
    this.body.setTranslation(this.centre(), true);
    this.world.physics.propagateModifiedBodyPositionsToColliders();
  }
}
