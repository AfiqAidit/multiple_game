import { describe, expect, it } from 'vitest';
import { createDirector, crunchCues, endCues, HEARD, place, shotCues, type Cue, type Scene, type Sound } from '../src/audio/director';
import type { Look } from '../src/forest/game';
import type { Pose } from '../src/net/timeline';

const DT = 1 / 60;
const pose = (extra: Partial<Pose> = {}): Pose => ({
  x: 0, z: -4, heading: 0, speed: 0, activity: null, down: false, ...extra,
});

/** A round in its middle, heard by a deer standing at the origin. */
function scene(extra: Partial<Scene> = {}): Scene {
  const poses = extra.poses ?? [pose({ x: 0, z: 0 }), pose()];
  return {
    time: 60, left: 200, headStart: 0, armed: true, chase: 0, poses,
    looks: poses.map((): Look => 'doe'),
    you: 0, role: 'deer', watching: false, meals: 0,
    listener: { x: 0, z: 0, yaw: 0 }, headphones: false,
    ...extra,
  };
}

/** Plays the same scene for a while and counts what is heard. */
function listen(seconds: number, current: Scene, director = createDirector()) {
  const cues: Cue[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) cues.push(...director.frame(current, DT));
  return (sound: Sound) => cues.filter((c) => c.sound === sound).length;
}

describe('where a sound comes from', () => {
  const ear = { x: 0, z: 0, yaw: 0 };

  it('is louder when near and silent when far', () => {
    expect(place(ear, 0, -2, 20)!.gain).toBeGreaterThan(place(ear, 0, -12, 20)!.gain);
    expect(place(ear, 0, -25, 20)).toBeNull();
  });

  it('comes from the side it is on, as you face', () => {
    expect(place(ear, 6, 0, 20)!.pan).toBeGreaterThan(0.5);
    expect(place(ear, -6, 0, 20)!.pan).toBeLessThan(-0.5);
    // Turned to face the other way, left and right swap.
    expect(place({ ...ear, yaw: Math.PI }, 6, 0, 20)!.pan).toBeLessThan(-0.5);
    // Facing a sound puts it in the middle.
    expect(place({ ...ear, yaw: -Math.PI / 2 }, 6, 0, 20)!.pan).toBeCloseTo(0);
  });
});

describe('animals', () => {
  it('are heard walking in a steady rhythm', () => {
    const heard = listen(4.2, scene({ poses: [pose(), pose({ speed: 1.5 })], you: 0 }));
    expect(heard('step')).toBeGreaterThanOrEqual(7);
    expect(heard('step')).toBeLessThanOrEqual(9);
  });

  it('sound different when galloping', () => {
    const heard = listen(2, scene({ poses: [pose(), pose({ speed: 6.5 })] }));
    expect(heard('gallop')).toBeGreaterThan(7);
    expect(heard('step')).toBe(0);
  });

  it('are silent when standing, fallen or far away', () => {
    const poses = [pose(), pose(), pose({ speed: 2, down: true }), pose({ speed: 1.5, z: -40 })];
    const heard = listen(3, scene({ poses }));
    expect(heard('step') + heard('gallop')).toBe(0);
  });

  it('do not become a wall of noise in a large herd', () => {
    const poses = Array.from({ length: 40 }, (_, i) => pose({ speed: 1.5, z: -2 - i * 0.2 }));
    const heard = listen(4.2, scene({ poses }));
    expect(heard('step')).toBeLessThanOrEqual(HEARD * 11);
  });

  it('are heard eating, drinking and rubbing antlers', () => {
    for (const [activity, sound] of [['graze', 'munch'], ['drink', 'lap'], ['rub', 'knock']] as const) {
      expect(listen(3, scene({ poses: [pose(), pose({ activity })] }))(sound), activity).toBeGreaterThan(2);
    }
    expect(listen(2, scene({ poses: [pose(), pose({ activity: 'headbutt' })] }))('knock')).toBe(1);
  });

  it('are heard falling once, but not if already down when you arrive', () => {
    const director = createDirector();
    const standing = scene({ poses: [pose(), pose()] });
    const fallen = scene({ poses: [pose(), pose({ down: true })] });
    listen(0.1, standing, director);
    expect(listen(1, fallen, director)('thud')).toBe(1);
    expect(listen(1, fallen)('thud')).toBe(0);
  });
});

describe('footsteps', () => {
  const loudest = (distance: number, speed = 1.5) => {
    const director = createDirector();
    const current = scene({ poses: [pose(), pose({ z: -distance, speed })] });
    let gain = 0;
    for (let i = 0; i < 120; i++) for (const c of director.frame(current, DT)) gain = Math.max(gain, c.gain);
    return gain;
  };

  it('are soft, and fade quickly with distance', () => {
    expect(loudest(2)).toBeLessThan(0.25);
    expect(loudest(8)).toBeLessThan(loudest(2) / 3);
    expect(loudest(14)).toBe(0);
    expect(loudest(2, 6.5)).toBeLessThan(0.4);
  });
});

describe('not giving yourself away', () => {
  const busy = [pose({ x: 0, z: 0, speed: 1.5 }), pose({ z: -50 })];
  const eating = [pose({ x: 0, z: 0, activity: 'graze' }), pose({ z: -50 })];

  it('plays nothing for your own deer on speakers', () => {
    expect(listen(3, scene({ poses: busy }))('step')).toBe(0);
    expect(listen(3, scene({ poses: eating }))('munch')).toBe(0);
  });

  it('plays your own deer when you wear headphones', () => {
    expect(listen(3, scene({ poses: busy, headphones: true }))('step')).toBeGreaterThan(0);
    expect(listen(3, scene({ poses: eating, headphones: true }))('munch')).toBeGreaterThan(0);
  });

  it('chimes for a mushroom you ate only in headphones', () => {
    for (const headphones of [false, true]) {
      const director = createDirector();
      director.frame(scene({ headphones }), DT);
      const cues = director.frame(scene({ headphones, meals: 1 }), DT);
      expect(cues.some((c) => c.sound === 'meal')).toBe(headphones);
    }
  });

  it('lets hunters hear their own boots', () => {
    const poses = [pose({ x: 0, z: 0, speed: 2.2 })];
    const heard = listen(3, scene({ poses, looks: ['hunter'], role: 'hunter' }));
    expect(heard('boot')).toBeGreaterThan(4);
  });
});

describe('round signals', () => {
  const quiet = { poses: [pose()] };

  it('sounds a horn at the start, but not when rejoining later', () => {
    expect(listen(1, scene({ ...quiet, time: 0.1 }))('start')).toBe(1);
    expect(listen(1, scene({ ...quiet, time: 90 }))('start')).toBe(0);
  });

  it('sounds a horn once when hunters may shoot', () => {
    const director = createDirector();
    listen(0.5, scene({ ...quiet, headStart: 0.5 }), director);
    expect(listen(1, scene({ ...quiet, headStart: 0 }), director)('open')).toBe(1);
    // Practice has no head start, so no horn for it.
    expect(listen(1, scene({ ...quiet, headStart: 0 }))('open')).toBe(0);
  });

  it('ticks through the last ten seconds', () => {
    const director = createDirector();
    let ticks = 0;
    for (let left = 15; left >= 0; left -= DT) {
      ticks += director.frame(scene({ ...quiet, left }), DT).filter((c) => c.sound === 'tick').length;
    }
    expect(ticks).toBe(10);
  });

  it('sounds the horn when the chase begins, and counts it down', () => {
    const director = createDirector();
    director.frame(scene({ ...quiet, armed: false }), DT);
    expect(director.frame(scene({ ...quiet, armed: false, chase: 60 }), DT).map((c) => c.sound)).toEqual(['open']);
    let ticks = 0;
    for (let chase = 12; chase > 0; chase -= DT) {
      ticks += director.frame(scene({ ...quiet, chase }), DT).filter((c) => c.sound === 'tick').length;
    }
    expect(ticks).toBe(10);
  });

  it('tells only hunters and watchers that a shot was wasted', () => {
    const shot = { type: 'shot', by: 'H', shooter: 1, from: [0, 1.6, 0], to: [2, 0, 2], outcome: 'deer' } as const;
    const ear = { x: 0, z: 0, yaw: 0 };
    expect(shotCues({ ...shot, from: [0, 1.6, 0], to: [2, 0, 2] }, ear, false, false).map((c) => c.sound)).toEqual(['shot']);
  });

  it('clicks when your crossbow is ready again', () => {
    const director = createDirector();
    const hunter = (reload: number, bolts = 3) => scene({ ...quiet, role: 'hunter', crossbow: { bolts, reload } });
    director.frame(hunter(1), DT);
    expect(director.frame(hunter(0), DT).map((c) => c.sound)).toContain('reloaded');
    director.frame(hunter(1, 0), DT);
    expect(director.frame(hunter(0, 0), DT).map((c) => c.sound)).not.toContain('reloaded');
  });

  it('lets everyone hear a shot and what it did', () => {
    const shot = (outcome: 'caught' | 'deer' | 'miss' | 'friend') =>
      shotCues(
        { type: 'shot', by: 'H', shooter: 1, from: [80, 1.6, 80], to: [82, 0, 80], outcome },
        { x: -30, z: -30, yaw: 0 },
        false,
      );
    expect(shot('miss').map((c) => c.sound)).toEqual(['shot', 'miss']);
    expect(shot('caught').map((c) => c.sound)).toEqual(['shot', 'caught']);
    expect(shot('deer').map((c) => c.sound)).toEqual(['shot', 'ordinary']);
    expect(shot('friend').map((c) => c.sound)).toEqual(['shot', 'ouch']);
    expect(shot('friend')[1].gain).toBeGreaterThanOrEqual(0.25);
    expect(shot('caught')[0].gain).toBeGreaterThanOrEqual(0.3);
  });

  it('lets a hunter hear a mushroom eaten anywhere, fainter and from the right side when far', () => {
    const ear = { x: 0, z: 0, yaw: 0 };
    const near = crunchCues(ear, 3, 0)[0];
    const far = crunchCues(ear, 60, 0)[0];
    expect(near.sound).toBe('crunch');
    expect(near.gain).toBeGreaterThan(far.gain);
    // Never silent, even on the far side of the forest.
    expect(far.gain).toBeGreaterThanOrEqual(0.2);
    expect(crunchCues(ear, 200, 0)[0].gain).toBeGreaterThanOrEqual(0.2);
    expect(far.pan).toBeGreaterThan(0);
    expect(crunchCues(ear, -60, 0)[0].pan).toBeLessThan(0);
  });

  it('plays a winning or losing tune for your side', () => {
    expect(endCues('lasted', 'deer')[0].sound).toBe('win');
    expect(endCues('lasted', 'hunter')[0].sound).toBe('lose');
    expect(endCues('caught', 'hunter')[0].sound).toBe('win');
    expect(endCues('survived', 'deer')[0].sound).toBe('lose');
    expect(endCues('abandoned', 'hunter')).toEqual([]);
  });
});
