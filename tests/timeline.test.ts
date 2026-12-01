import { describe, expect, it } from 'vitest';
import type { ActorState } from '../src/net/protocol';
import { DELAY, Timeline } from '../src/net/timeline';

const at = (x: number, heading = 0, activity = 0): ActorState[] => [[x, 0, heading, 1, activity]];

describe('smoothing between updates', () => {
  it('has nothing to draw before the first update', () => {
    expect(new Timeline().advance(0.016)).toBeNull();
  });

  it('moves steadily although updates come 20 times a second', () => {
    const timeline = new Timeline();
    const seen: number[] = [];
    let sent = 0;
    for (let frame = 0; frame < 120; frame++) {
      const time = frame / 60;
      while (sent <= time) {
        timeline.push(sent, at(sent * 10));
        sent += 0.05;
      }
      seen.push(timeline.advance(1 / 60)![0].x);
    }
    const steps = seen.slice(30).map((x, i, all) => (i ? x - all[i - 1] : 0.17)).slice(1);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps)).toBeLessThan(0.4);
    // Drawn only slightly behind.
    expect(seen.at(-1)!).toBeGreaterThan((119 / 60 - DELAY - 0.1) * 10);
  });

  it('turns the short way round', () => {
    const timeline = new Timeline();
    timeline.push(0, at(0, 3.1));
    timeline.push(0.2, at(0, -3.1));
    const [pose] = timeline.advance(0)!;
    expect(Math.abs(pose.heading)).toBeGreaterThan(3);
  });

  it('names the activity', () => {
    const timeline = new Timeline();
    timeline.push(0, at(0, 0, 2));
    expect(timeline.advance(0)![0].activity).toBe('drink');
  });
});
