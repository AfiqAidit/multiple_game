import { describe, expect, it } from 'vitest';
import { EAT_REACH } from '../src/forest/hunger';
import { promptFor, type Situation } from '../src/forest/prompt';

const mushroom = { x: 10, z: 10 };
const beside = { x: mushroom.x + EAT_REACH - 0.2, z: mushroom.z, busy: false };
const nowhere = { x: 0, z: 14, busy: false };

const ask = (extra: Partial<Situation> = {}) =>
  promptFor({ headStart: 0, chase: 0, deer: nowhere, mushrooms: [mushroom], hunters: [], ...extra });

describe('the hint at the bottom left', () => {
  it('shows nothing while there is nothing to do', () => {
    expect(ask()).toBeNull();
    // A hunter gets no standing instructions at all.
    expect(ask({ deer: undefined })).toBeNull();
  });

  it('offers to eat when a deer is beside a mushroom', () => {
    expect(ask({ deer: beside })).toEqual({ key: 'E', text: 'Eat mushroom' });
    expect(ask({ deer: { ...beside, x: mushroom.x + EAT_REACH + 1 } })).toBeNull();
  });

  it('hides while the activity is under way', () => {
    expect(ask({ deer: { ...beside, busy: true } })).toBeNull();
  });

  it('counts down to the first shot, for both sides', () => {
    expect(ask({ headStart: 11.2 })).toEqual({ text: 'Shooting opens in 12 s' });
    expect(ask({ headStart: 11.2, deer: undefined })).toEqual({ text: 'Shooting opens in 12 s' });
  });

  it('offers a headbutt only beside a hunter during the chase', () => {
    expect(ask({ chase: 30, deer: beside, hunters: [{ x: 30, z: 30 }] })).toBeNull();
    expect(ask({ chase: 30, hunters: [{ x: 1.5, z: 14 }] })).toEqual({ key: 'F', text: 'Headbutt' });
    expect(ask({ chase: 30, deer: undefined, hunters: [{ x: 0, z: 14 }] })).toBeNull();
  });
});
