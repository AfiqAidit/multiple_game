import { describe, expect, it } from 'vitest';
import { createForest, POND } from '../src/forest/layout';
import { createMissions } from '../src/forest/missions';
import { promptFor, type Situation } from '../src/forest/prompt';

const forest = createForest();
const atPond = { x: POND.x + POND.stand, z: POND.z, busy: false };
const nowhere = { x: 0, z: 14, busy: false };

const ask = (extra: Partial<Situation> = {}) =>
  promptFor(forest, { headStart: 0, chase: 0, deer: nowhere, missions: createMissions(), hunters: [], ...extra });

describe('the hint at the bottom left', () => {
  it('shows nothing while there is nothing to do', () => {
    expect(ask()).toBeNull();
    // A hunter gets no standing instructions at all.
    expect(ask({ deer: undefined })).toBeNull();
  });

  it('offers the activity when a deer is close to a mission', () => {
    expect(ask({ deer: atPond })).toEqual({ key: 'E', text: 'Drink', note: undefined });
  });

  it('says when a place no longer counts', () => {
    const missions = createMissions();
    const bush = forest.spots.findIndex((s) => s.kind === 'berries');
    const { x, z, stand } = forest.spots[bush];
    const deer = { x: x + stand, z, busy: false };
    expect(ask({ deer, missions })).toMatchObject({ text: 'Eat berries', note: undefined });
    missions[0].places.push(bush);
    expect(ask({ deer, missions })).toMatchObject({ key: 'E', note: 'already counted' });
  });

  it('hides while the activity is under way', () => {
    expect(ask({ deer: { ...atPond, busy: true } })).toBeNull();
  });

  it('counts down to the first shot, for both sides', () => {
    expect(ask({ headStart: 11.2 })).toEqual({ text: 'Shooting opens in 12 s' });
    expect(ask({ headStart: 11.2, deer: undefined })).toEqual({ text: 'Shooting opens in 12 s' });
  });

  it('offers a headbutt only beside a hunter during the chase', () => {
    expect(ask({ chase: 30, deer: atPond, hunters: [{ x: 30, z: 30 }] })).toBeNull();
    expect(ask({ chase: 30, hunters: [{ x: 1.5, z: 14 }] })).toEqual({ key: 'F', text: 'Headbutt' });
    expect(ask({ chase: 30, deer: undefined, hunters: [{ x: 0, z: 14 }] })).toBeNull();
  });
});
