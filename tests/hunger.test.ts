import { describe, expect, it } from 'vitest';
import {
  CRITICAL,
  drain,
  eat,
  feed,
  grow,
  HUNGER_RATES,
  hungerLevel,
  LOW,
  MEAL,
  MUSHROOMS_AT_ONCE,
  mushroomCount,
  mushroomNear,
  mushroomsOf,
  plantGarden,
  REGROW_SECONDS,
  REGROW_SOON,
} from '../src/forest/hunger';
import { createForest, randomFrom, PLAY_RADIUS } from '../src/forest/layout';

const forest = createForest();

describe('the hunger bar', () => {
  it('empties in about a minute and a half at the normal speed', () => {
    let hunger = 1;
    let seconds = 0;
    for (; hunger > 0; seconds += 0.1) hunger = drain(hunger, 0.1);
    expect(seconds).toBeGreaterThan(80);
    expect(seconds).toBeLessThan(100);
  });

  it('empties faster or slower as the host chooses, and never goes below zero', () => {
    expect(drain(1, 10, 0)).toBeGreaterThan(drain(1, 10, 1));
    expect(drain(1, 10, 1)).toBeGreaterThan(drain(1, 10, 2));
    expect(drain(1, 10, 1)).toBeCloseTo(1 - 10 * HUNGER_RATES[1]);
    expect(drain(0.01, 100, 2)).toBe(0);
  });

  it('is refilled a little by each mushroom, up to full', () => {
    expect(feed(0.2)).toBeCloseTo(0.2 + MEAL);
    expect(feed(0.9)).toBe(1);
  });

  it('turns orange at 30 per cent and red at 15', () => {
    expect(hungerLevel(1)).toBe('fine');
    expect(hungerLevel(LOW + 0.01)).toBe('fine');
    expect(hungerLevel(LOW)).toBe('low');
    expect(hungerLevel(CRITICAL + 0.01)).toBe('low');
    expect(hungerLevel(CRITICAL)).toBe('critical');
    expect(hungerLevel(0)).toBe('critical');
  });
});

describe('the places mushrooms grow', () => {
  it('are spread out, in the open and inside the playing area', () => {
    const places = forest.mushrooms;
    expect(places.length).toBeGreaterThanOrEqual(MUSHROOMS_AT_ONCE + 8);
    for (const [i, a] of places.entries()) {
      expect(Math.hypot(a.x, a.z)).toBeLessThan(PLAY_RADIUS - 3);
      for (const o of forest.obstacles) expect(Math.hypot(a.x - o.x, a.z - o.z)).toBeGreaterThan(o.radius + 1);
      for (const b of places.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(5);
    }
  });

  it('leave the trees where they were', () => {
    // The first tree is placed before any mushroom, so it is a fixed point.
    expect(createForest().scenery.slice(0, 3)).toEqual(forest.scenery.slice(0, 3));
    expect(createForest().obstacles).toEqual(forest.obstacles);
  });
});

describe('the garden', () => {
  const random = () => randomFrom(5);

  it('starts with a fixed number of mushrooms in different places', () => {
    const garden = plantGarden(forest, random());
    expect(garden.growing).toHaveLength(MUSHROOMS_AT_ONCE);
    expect(new Set(garden.growing).size).toBe(MUSHROOMS_AT_ONCE);
    expect(mushroomsOf(forest, garden)).toHaveLength(MUSHROOMS_AT_ONCE);
  });

  it('grows a new one elsewhere after one is eaten', () => {
    const next = random();
    const garden = plantGarden(forest, next);
    const eaten = garden.growing[0];
    eat(garden, eaten);
    expect(garden.growing).toHaveLength(MUSHROOMS_AT_ONCE - 1);
    // Eating the same one twice does nothing.
    eat(garden, eaten);
    expect(garden.waiting).toHaveLength(1);
    grow(garden, forest, REGROW_SECONDS - 1, next);
    expect(garden.growing).toHaveLength(MUSHROOMS_AT_ONCE - 1);
    grow(garden, forest, 2, next);
    expect(garden.growing).toHaveLength(MUSHROOMS_AT_ONCE);
    expect(garden.growing).not.toContain(eaten);
    expect(new Set(garden.growing).size).toBe(MUSHROOMS_AT_ONCE);
  });

  it('grows one mushroom for each deer player, but never fewer than the minimum', () => {
    expect(mushroomCount(1, 24)).toBe(MUSHROOMS_AT_ONCE);
    expect(mushroomCount(8, 24)).toBe(8);
    expect(mushroomCount(12, 24)).toBe(12);
    // Some places are always left bare for new mushrooms to grow in.
    expect(mushroomCount(19, 24)).toBe(19);
    expect(mushroomCount(22, 24)).toBe(20);
    expect(mushroomCount(40, 24)).toBe(20);
    expect(plantGarden(forest, random(), 12).growing).toHaveLength(12);
    expect(plantGarden(forest, random()).growing).toHaveLength(MUSHROOMS_AT_ONCE);
  });

  it('grows them back sooner when fewer than half are left', () => {
    const next = random();
    const garden = plantGarden(forest, next, 12);
    for (const index of [...garden.growing].slice(0, 6)) eat(garden, index);
    // The first six leave 6 of 12 growing: not yet short, so the usual wait.
    expect(garden.waiting.every((w) => w.left === REGROW_SECONDS)).toBe(true);
    eat(garden, garden.growing[0]);
    expect(garden.waiting.at(-1)!.left).toBe(REGROW_SOON);
    grow(garden, forest, REGROW_SOON + 0.1, next);
    expect(garden.growing).toHaveLength(12 - 7 + 1);
  });

  it('finds the nearest mushroom within reach', () => {
    const near = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 5, z: 5 }];
    expect(mushroomNear(near, { x: 0.9, z: 0.1 })).toBe(1);
    expect(mushroomNear(near, { x: 10, z: 10 })).toBe(-1);
    expect(mushroomNear([], { x: 0, z: 0 })).toBe(-1);
  });
});
