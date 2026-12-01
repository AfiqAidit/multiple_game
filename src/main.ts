import * as THREE from 'three';
import { Input } from './input';
import { placeCamera, type View } from './render/camera';
import { Character } from './render/character';
import { buildScene, propModel } from './render/scene';
import { TICK } from './sim/constants';
import { SPAWN } from './sim/map';
import { Player } from './sim/player';
import { createWorld, DEFAULT_LEVEL, initPhysics, resetProp } from './sim/world';
import './style.css';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function main() {
  await initPhysics();
  const world = createWorld();
  const player = new Player(world, SPAWN);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  $('game').appendChild(renderer.domElement);

  const scene = buildScene(DEFAULT_LEVEL.statics);
  const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 120);
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  const character = new Character();
  scene.add(character.model);

  // Each moving thing keeps its last two physics poses so drawing can blend between them.
  const pose = () => ({ position: new THREE.Vector3(), rotation: new THREE.Quaternion() });
  const props = world.props.map((prop) => {
    const model = propModel(prop.type);
    scene.add(model);
    return { prop, model, previous: pose(), current: pose() };
  });
  const feet = { previous: new THREE.Vector3(), current: new THREE.Vector3() };

  const capture = () => {
    for (const { prop, previous, current } of props) {
      previous.position.copy(current.position);
      previous.rotation.copy(current.rotation);
      current.position.copy(prop.body.translation());
      current.rotation.copy(prop.body.rotation());
    }
    feet.previous.copy(feet.current);
    feet.current.copy(player.position);
  };
  /** Stops a teleport from being drawn as a fast slide. */
  const snap = () => {
    capture();
    capture();
  };
  snap();

  let view: View = 'third';
  const respawn = () => {
    player.teleport(SPAWN);
    snap();
  };
  const input = new Input(
    renderer.domElement,
    (code) => {
      if (code === 'KeyV') view = view === 'third' ? 'first' : 'third';
      if (code === 'KeyR') respawn();
      if (code === 'KeyT') {
        world.props.forEach(resetProp);
        respawn();
      }
    },
    (playing) => {
      $('menu').hidden = playing;
      $('crosshair').hidden = !playing;
    },
  );
  const play = $<HTMLButtonElement>('play');
  play.disabled = false;
  play.textContent = 'Play';
  play.addEventListener('click', () => {
    play.blur();
    input.start();
  });

  let last = performance.now();
  let pending = 0;
  let eyeHeight = player.eyeHeight;
  let facing = 0;
  const eye = new THREE.Vector3();

  const tick = () => {
    const wasCrouched = player.crouched;
    const before = player.position.y;
    player.step(input.command());
    world.physics.step();

    for (const prop of world.props) if (prop.body.translation().y < -10) resetProp(prop);
    if (player.position.y < -10) player.teleport(SPAWN);
    capture();

    // Tucking the legs in mid-air moves the feet instantly, so do not blend it.
    if (wasCrouched !== player.crouched && Math.abs(player.position.y - before) > 0.4) {
      feet.previous.copy(feet.current);
      eyeHeight = player.eyeHeight;
    }
  };

  renderer.setAnimationLoop((now: number) => {
    const dt = Math.min(Math.max(now - last, 0) / 1000, 0.25);
    last = now;
    pending += dt;
    while (pending >= TICK) {
      tick();
      pending -= TICK;
    }
    const blend = pending / TICK;

    for (const { model, previous, current } of props) {
      model.position.lerpVectors(previous.position, current.position, blend);
      model.quaternion.slerpQuaternions(previous.rotation, current.rotation, blend);
    }

    character.model.position.lerpVectors(feet.previous, feet.current, blend);
    // In third person the body turns towards the direction of travel.
    const heading = player.speed > 0.5 ? Math.atan2(-player.velocity.x, -player.velocity.z) : facing;
    const turn = Math.atan2(Math.sin(heading - facing), Math.cos(heading - facing));
    facing += turn * Math.min(dt * 14, 1);
    character.model.rotation.y = facing;
    character.model.visible = view === 'third';
    character.update(dt, player.speed, player.grounded, player.crouched);

    eyeHeight += (player.eyeHeight - eyeHeight) * Math.min(dt * 16, 1);
    eye.copy(character.model.position).y += eyeHeight;
    placeCamera(camera, world, view, eye, input.yaw, input.pitch);

    $('speed').textContent = `${player.speed.toFixed(1)} m/s`;
    $('state').textContent = `${player.grounded ? 'On ground' : 'In air'}${player.crouched ? ' · Crouched' : ''}`;

    renderer.render(scene, camera);
  });

  // Lets automated checks inspect the game during development.
  if (import.meta.env.DEV) Object.assign(window, { game: { player, world, input } });
}

main().catch((error: unknown) => {
  console.error(error);
  $<HTMLButtonElement>('play').textContent = 'Could not start. Check that hardware graphics (WebGL) is on.';
});
