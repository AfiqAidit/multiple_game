import { describe, expect, it } from 'vitest';
import { GAME_IDS, GAMES, isGame, isNormal, SPECIAL_ID, type GameId } from '../src/rush/games';
import { balloon } from '../src/rush/games/balloon';
import { bar, BAR_BONUS, HIT, judge, LONGEST_MS, position, type Attempt } from '../src/rush/games/bar';
import { memory } from '../src/rush/games/memory';
import { maths } from '../src/rush/games/maths';
import { odd, type Face } from '../src/rush/games/odd';
import { BOMB_COST, HOLES, pop } from '../src/rush/games/pop';
import { rightWay, swipe } from '../src/rush/games/swipe';
import { tap } from '../src/rush/games/tap';
import {
  decide,
  fires,
  HOLD,
  NOTHING,
  ONCE,
  RULE_IDS,
  RULES,
  STEPS,
  TRICK_IDS,
  TRICKS,
  trick,
  TWICE,
  WRONG,
  type Puzzle,
  type RuleId,
  type Step,
  type TrickId,
} from '../src/rush/games/trick';
import { STREAK_BONUS, streakScore } from '../src/rush/games/types';
import { Hub } from '../src/rush/hub';
import { invitedCode, joinUrl, reachable, typedAddress } from '../src/party/invite';
import { CHOICES, MASCOTS } from '../src/rush/pets';
import { parseClientMessage, type ServerMessage } from '../src/rush/protocol';
import {
  CHEER_EVERY,
  FINAL_SECONDS,
  GRACE,
  INTRO_SECONDS,
  lineup,
  Room,
  SCORE_SECONDS,
  specialSlot,
  SUBMIT_GRACE,
  TEST_SCORE_SECONDS,
  withSpecial,
} from '../src/rush/room';
import { capOf, deal, leaders, MAX_TEAMS, points, ROUND_CAP, smaller, TEAMS, teamScore } from '../src/rush/teams';

type State = Extract<ServerMessage, { type: 'state' }>;

function seeded(seed = 7) {
  let x = seed;
  return () => {
    x = (x * 1664525 + 1013904223) % 4294967296;
    return x / 4294967296;
  };
}

describe('teams', () => {
  it('puts the next person in the smaller team', () => {
    expect(smaller([3, 4], () => 0.9)).toBe(0);
    expect(smaller([5, 4], () => 0.9)).toBe(1);
    expect(smaller([4, 4], () => 0.9)).toBe(1);
    expect(smaller([4, 4], () => 0.1)).toBe(0);
  });

  it('deals 14 players 7 and 7, and 13 players 7 and 6', () => {
    for (const [count, sizes] of [[14, [7, 7]], [13, [7, 6]]] as const) {
      const teams = deal(Array.from({ length: count }, (_, i) => i), seeded(count));
      const mine = [0, 1].map((t) => [...teams.values()].filter((v) => v === t).length).sort().reverse();
      expect(mine).toEqual([...sizes]);
    }
  });

  it('scores a team by its average, so a bigger team has no advantage', () => {
    expect(teamScore([100, 100, 100, 100, 100, 100, 100])).toBe(100);
    expect(teamScore([100, 100, 100, 100, 100, 100])).toBe(100);
    expect(teamScore([50, 100])).toBe(75);
    expect(teamScore([])).toBe(0);
  });

  it('counts a par result as 100, and never more than the most a person can score', () => {
    expect(points(tap, tap.par)).toBe(100);
    expect(points(tap, 0)).toBe(0);
    expect(points(tap, 10_000)).toBe(Math.round((tap.max / tap.par) * 1000) / 10);
    expect(points(tap, -5)).toBe(0);
  });

  it('gives no player more than 200 points in a round, in any game', () => {
    expect(ROUND_CAP).toBe(200);
    for (const id of GAME_IDS) expect(points(GAMES[id], GAMES[id].max), id).toBeLessThanOrEqual(200);
    expect(points(maths, maths.max)).toBe(200);
    expect(points(maths, maths.par)).toBe(100);
  });
});

/** Inputs that play each game as well as it can be played. */
function best(id: GameId, seed: number): unknown {
  if (id === 'tap') return Array(15).fill(8);
  if (id === 'maths') return maths.make(seed).map((q) => q.answer);
  if (id === 'odd') return odd.make(seed).map((g) => g.at);
  if (id === 'memory') {
    const pattern = memory.make(seed);
    return Array.from({ length: 9 }, (_, i) => pattern.slice(0, i + 2)).flat();
  }
  if (id === 'pop') return pop.make(seed).flatMap((p, i) => (p.pet === null ? [] : [i]));
  if (id === 'swipe') return swipe.make(seed).map(rightWay);
  if (id === 'balloon') return balloon.make(seed).map((burstsAt) => burstsAt - 1);
  return bar.make(seed).slice(0, 12).map((attempt) => middle(attempt));
}

/** The first moment the bar crosses the middle of the green. */
function middle(attempt: Attempt): number {
  let ms = 0;
  while (ms < 5900 && Math.abs(position(attempt, ms) - attempt.center) > 0.012) ms += 2;
  return ms;
}

/** A moment when the bar is well outside the green. */
function outside(attempt: Attempt): number {
  let ms = 0;
  while (ms < 5900 && Math.abs(position(attempt, ms) - attempt.center) <= attempt.width + 0.02) ms += 10;
  return ms;
}

describe('streaks', () => {
  const yes = (n: number) => Array(n).fill(true);

  it('adds a bonus for every five right in a row', () => {
    expect(streakScore(yes(4))).toBe(4);
    expect(streakScore(yes(5))).toBe(5 + STREAK_BONUS);
    expect(streakScore(yes(10))).toBe(10 + STREAK_BONUS * 2);
  });

  it('starts the run again after a wrong answer, and never goes below zero', () => {
    expect(streakScore([...yes(4), false, ...yes(4)])).toBe(7);
    expect(streakScore([...yes(5), false])).toBe(5 + STREAK_BONUS - 1);
    expect(streakScore([false, false, false])).toBe(0);
    expect(streakScore([...yes(3), false], 2)).toBe(1);
  });

  it('counts in the answer games', () => {
    const questions = maths.make(3);
    expect(maths.score(questions, questions.slice(0, 5).map((q) => q.answer))).toBe(7);
    const grids = odd.make(3);
    expect(odd.score(grids, grids.slice(0, 5).map((g) => g.at))).toBe(7);
    const arrows = swipe.make(3);
    expect(swipe.score(arrows, arrows.slice(0, 5).map(rightWay))).toBe(7);
  });
});

describe('mini-games', () => {
  it('builds the same puzzle from the same seed, and a different one from another', () => {
    for (const id of GAME_IDS) {
      const game = GAMES[id];
      expect(game.make(5)).toEqual(game.make(5));
    }
    expect(maths.make(1)).not.toEqual(maths.make(2));
  });

  it('always builds valid maths questions, for any seed', () => {
    for (let seed = 0; seed < 300; seed++) {
      for (const q of maths.make(seed)) {
        expect(new Set(q.options).size).toBe(4);
        expect(q.options.every((o) => Number.isInteger(o) && o >= 0)).toBe(true);
        expect(q.options[q.answer]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('gives a high score for playing well and never more than the maximum', () => {
    for (const id of GAME_IDS) {
      const game = GAMES[id];
      const input = game.clean(best(id, 11));
      expect(input, id).not.toBeNull();
      const score = game.score(game.make(11), input);
      expect(score, id).toBeGreaterThanOrEqual(game.par);
      expect(score, id).toBeLessThanOrEqual(game.max);
    }
  });

  it('scores nothing for doing nothing', () => {
    for (const id of GAME_IDS) {
      const game = GAMES[id];
      expect(game.score(game.make(3), game.clean([])), id).toBe(0);
    }
  });

  it('does not believe more taps than a thumb can manage', () => {
    expect(tap.score(null, Array(15).fill(40))).toBe(tap.max);
  });

  it('takes a point off for each wrong answer, and never goes below zero', () => {
    const questions = maths.make(4);
    const wrong = questions.map((q) => (q.answer + 1) % 4);
    expect(maths.score(questions, wrong)).toBe(0);
    const mixed = [questions[0].answer, wrong[1], questions[2].answer, questions[3].answer];
    expect(maths.score(questions, mixed)).toBe(2);
    const grids = odd.make(4);
    expect(odd.score(grids, [grids[0].at, grids[1].at, (grids[2].at + 1) % 9])).toBe(1);
  });

  it('lets a memory player repeat a pattern after a mistake, and gives the longest done', () => {
    const pattern = memory.make(9);
    const wrongPad = (pattern[0] + 1) % 4;
    // Mistake first, then the length-2 pattern, then length 3.
    const taps = [wrongPad, ...pattern.slice(0, 2), ...pattern.slice(0, 3)];
    expect(memory.score(pattern, taps)).toBe(3);
    expect(memory.score(pattern, [pattern[0]])).toBe(0);
  });

  it('scores a stop in the green by how near the middle it was, and nothing outside', () => {
    for (const attempt of bar.make(2).slice(0, 8)) {
      expect(judge(attempt, middle(attempt))).toBeGreaterThanOrEqual(HIT * 2 - 2);
      expect(judge(attempt, outside(attempt))).toBeNull();
      expect(judge(attempt, LONGEST_MS)).toBeNull();
    }
  });

  it('ends Stop the Bar when the five hearts are gone', () => {
    const attempts = bar.make(7);
    const hit = (i: number) => middle(attempts[i]);
    const miss = (i: number) => outside(attempts[i]);
    const one = bar.score(attempts, [hit(0)]);
    // Four misses leave one heart, so a hit after them still counts.
    expect(bar.score(attempts, [hit(0), miss(1), miss(2), miss(3), miss(4), hit(5)])).toBeGreaterThan(one);
    // The fifth miss ends it: nothing after counts.
    const ended = [hit(0), miss(1), miss(2), miss(3), miss(4), miss(5)];
    expect(bar.score(attempts, ended)).toBe(one);
    expect(bar.score(attempts, [...ended, hit(6), hit(7)])).toBe(one);
    // Running out of time on a try costs a heart too.
    expect(bar.score(attempts, [...Array(5).fill(LONGEST_MS), hit(5)])).toBe(0);
  });

  it('gives more tries than five, and a bonus for five hits in a row', () => {
    const attempts = bar.make(9);
    const stops = attempts.slice(0, 10).map(middle);
    const each = stops.map((ms, i) => judge(attempts[i], ms)!);
    expect(bar.score(attempts, stops)).toBe(each.reduce((sum, p) => sum + p, 0) + BAR_BONUS * 2);
  });

  it('does not believe more tries than fit into the time', () => {
    const attempts = bar.make(4);
    // Forty tries of 3 seconds each would take two minutes.
    const slow = attempts.map((attempt) => {
      for (let ms = 2800; ms < 5900; ms += 2) if (Math.abs(position(attempt, ms) - attempt.center) < attempt.width / 2) return ms;
      return LONGEST_MS;
    });
    expect(bar.score(attempts, slow)).toBe(bar.score(attempts, slow.slice(0, 11)));
  });

  it('makes every Odd One Out grid differ in just one way, getting bigger as it goes', () => {
    const changes = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const grids = odd.make(seed);
      expect(grids[0].size).toBe(3);
      expect(grids[grids.length - 1].size).toBe(6);
      grids.forEach((grid, i) => {
        if (i > 0) expect(grid.size).toBeGreaterThanOrEqual(grids[i - 1].size);
        expect(grid.at).toBeGreaterThanOrEqual(0);
        expect(grid.at).toBeLessThan(grid.size ** 2);
        const { item } = grid;
        if (item.kind === 'face') {
          const parts = Object.keys(item.base) as (keyof Face)[];
          const different = parts.filter((part) => item.base[part] !== item.odd[part]);
          expect(different, `seed ${seed}, grid ${i}`).toHaveLength(1);
          changes.add(`face ${different[0]}`);
        } else {
          expect(CHOICES).toContain(item.pet);
          // Never so small a change that nobody could see it.
          if (item.change === 'tilt') expect(Math.abs(item.amount)).toBeGreaterThanOrEqual(10);
          if (item.change === 'shrink') expect(item.amount).toBeLessThanOrEqual(0.86);
          changes.add(`pet ${item.change}`);
        }
      });
    }
    expect([...changes].sort()).toEqual(
      ['face brows', 'face cheeks', 'face eyes', 'face look', 'face mouth', 'pet shrink', 'pet tilt', 'pet turn'],
    );
  });

  it('accepts a tap on any square of the biggest Odd One Out grid, and none beyond', () => {
    expect(odd.clean([35])).toEqual([35]);
    expect(odd.clean([36])).toBeNull();
  });

  it('gives Pet Pop a point a pet and takes two for a bomb, counting each once', () => {
    const pops = pop.make(6);
    const pets = pops.flatMap((p, i) => (p.pet === null ? [] : [i]));
    const bombs = pops.flatMap((p, i) => (p.pet === null ? [i] : []));
    expect(pop.score(pops, pets.slice(0, 4))).toBe(4);
    // The fifth pet in a row earns the bonus.
    expect(pop.score(pops, pets.slice(0, 5))).toBe(5 + STREAK_BONUS);
    expect(pop.score(pops, [pets[0], pets[0], pets[0]])).toBe(1);
    expect(pop.score(pops, [...pets.slice(0, 4), bombs[0]])).toBe(4 - BOMB_COST);
    expect(pop.score(pops, bombs)).toBe(0);
    // Tapping every pop-up there is, bombs and all, still beats nobody who aims.
    expect(pop.score(pops, pops.map((_, i) => i))).toBeLessThan(pets.length);
  });

  it('never puts two things in one Pet Pop hole at once, for any seed', () => {
    for (let seed = 0; seed < 200; seed++) {
      const pops = pop.make(seed);
      expect(pops.length).toBeGreaterThan(25);
      expect(pops.some((p) => p.pet === null)).toBe(true);
      const busy: number[] = Array(HOLES).fill(0);
      for (const p of pops) {
        expect(p.at).toBeGreaterThanOrEqual(busy[p.hole]);
        expect(p.at + p.stay).toBeLessThan(pop.seconds * 1000 + 500);
        busy[p.hole] = p.at + p.stay;
      }
    }
  });

  it('wants the opposite swipe for a red arrow', () => {
    expect(rightWay({ dir: 0, flip: false })).toBe(0);
    expect(rightWay({ dir: 0, flip: true })).toBe(2);
    expect(rightWay({ dir: 3, flip: true })).toBe(1);
    const arrows = swipe.make(8);
    expect(arrows.slice(0, 4).every((a) => !a.flip)).toBe(true);
    expect(arrows.some((a) => a.flip)).toBe(true);
    const wrong = arrows.map((a) => (rightWay(a) + 1) % 4);
    expect(swipe.score(arrows, wrong)).toBe(0);
    expect(swipe.score(arrows, [rightWay(arrows[0]), rightWay(arrows[1]), wrong[2]])).toBe(1);
  });

  it('keeps a banked balloon and gives nothing for a burst one', () => {
    const bursts = balloon.make(12);
    expect(bursts.every((n) => n >= 4 && n <= 30)).toBe(true);
    expect(balloon.score(bursts, [bursts[0] - 1])).toBe(bursts[0] - 1);
    expect(balloon.score(bursts, [bursts[0]])).toBe(0);
    expect(balloon.score(bursts, [bursts[0] + 5, 3])).toBe(3);
    expect(balloon.score(bursts, Array(8).fill(40))).toBe(0);
  });

  it('rejects results in the wrong shape', () => {
    expect(tap.clean('lots')).toBeNull();
    expect(tap.clean(Array(99).fill(1))).toBeNull();
    expect(tap.clean([1.5])).toBeNull();
    expect(tap.clean([-1])).toBeNull();
    expect(maths.clean([4])).toBeNull();
    expect(maths.clean(Array(41).fill(0))).toBeNull();
    expect(memory.clean([0, 1, 7])).toBeNull();
    expect(bar.clean(Array(41).fill(1))).toBeNull();
    expect(bar.clean([99_999])).toBeNull();
    expect(pop.clean([80])).toBeNull();
    expect(swipe.clean([4])).toBeNull();
    expect(balloon.clean(Array(9).fill(1))).toBeNull();
    expect(balloon.clean([41])).toBeNull();
  });
});

describe('lineups', () => {
  it('plays no game twice in 6 or 8 rounds', () => {
    expect(GAME_IDS).toHaveLength(8);
    for (let seed = 1; seed < 40; seed++) {
      for (const rounds of [4, 6, 8]) expect(new Set(lineup(rounds, seeded(seed))).size).toBe(rounds);
    }
  });

  it('brings back the games left out of the last match', () => {
    for (let seed = 1; seed < 40; seed++) {
      const first = lineup(6, seeded(seed));
      const second = lineup(4, seeded(seed + 100), first);
      for (const id of GAME_IDS.filter((game) => !first.includes(game))) expect(second).toContain(id);
    }
  });

  it('uses every game before repeating one, and never the same twice in a row', () => {
    for (let seed = 1; seed < 30; seed++) {
      const order = lineup(8, seeded(seed));
      expect(order).toHaveLength(8);
      expect(new Set(order.slice(0, GAME_IDS.length)).size).toBe(GAME_IDS.length);
      order.slice(1).forEach((id, i) => expect(id).not.toBe(order[i]));
    }
  });
});

// ---- The room -----------------------------------------------------------------

/** A room with a screen and some players. The surprise round is off unless asked for, so rounds are all normal ones. */
function table(players: number, seed = 5, surprise = false) {
  let n = 0;
  const room = new Room('ABCD', { random: seeded(seed), token: () => `token${n++}` });
  const connect = (kind: 'player' | 'screen', name: string) => {
    const inbox: ServerMessage[] = [];
    const client = { send: (m: ServerMessage) => inbox.push(m) };
    const id = room.join(client, name, undefined, kind)!;
    return {
      id,
      client,
      inbox,
      get state() {
        return inbox.findLast((m): m is State => m.type === 'state')!;
      },
      get errors() {
        return inbox.filter((m) => m.type === 'error');
      },
    };
  };
  const screen = connect('screen', 'tv');
  const people = Array.from({ length: players }, (_, i) => connect('player', `P${i}`));
  if (!surprise) room.receive(screen.id, { type: 'settings', settings: { surprise: false } });
  return { room, screen, people, connect };
}
type Table = ReturnType<typeof table>;

/** What a player who plays well would send for the round being played. */
function goodResult(t: Table): unknown {
  const { game, seed } = t.screen.state;
  return best(game!, seed);
}

function toPlay(t: Table) {
  t.room.receive(t.screen.id, { type: 'start' });
  expect(t.screen.state.phase).toBe('intro');
  t.room.tick(INTRO_SECONDS + 0.1);
  expect(t.screen.state.phase).toBe('play');
}

/** Everyone in the listed teams sends the same, good, result. */
function submit(t: Table, who = t.people) {
  const input = goodResult(t);
  for (const p of who) t.room.receive(p.id, { type: 'result', input });
}

describe('the lobby', () => {
  it('makes the first screen the host and splits players across the teams', () => {
    const t = table(14);
    const { state } = t.screen;
    expect(state.host).toBe(t.screen.id);
    expect(state.phase).toBe('lobby');
    expect(state.players).toHaveLength(14);
    expect(state.players.filter((p) => p.team === 0)).toHaveLength(7);
    expect(state.players.filter((p) => p.team === 1)).toHaveLength(7);
  });

  it('puts a latecomer in the smaller team', () => {
    const t = table(5);
    const before = [0, 1].map((x) => t.screen.state.players.filter((p) => p.team === x).length);
    const late = t.connect('player', 'Late');
    const mine = t.screen.state.players.find((p) => p.id === late.id)!.team;
    expect(before[mine]).toBeLessThan(before[1 - mine]);
  });

  it('only lets the host screen start, shuffle, move players and change settings', () => {
    const t = table(4);
    const p = t.people[0];
    t.room.receive(p.id, { type: 'start' });
    t.room.receive(p.id, { type: 'settings', settings: { rounds: 8 } });
    expect(t.room.playing).toBe(false);
    expect(p.errors.length).toBe(2);
    expect(t.screen.state.settings.rounds).toBe(6);

    t.room.receive(t.screen.id, { type: 'settings', settings: { rounds: 8 } });
    expect(t.screen.state.settings.rounds).toBe(8);
    const team = t.screen.state.players[0].team;
    t.room.receive(t.screen.id, { type: 'move', player: t.screen.state.players[0].id });
    expect(t.screen.state.players[0].team).toBe(1 - team);
  });

  it('does not let a second screen take over the host', () => {
    const t = table(2);
    const other = t.connect('screen', 'tv2');
    t.room.receive(other.id, { type: 'start' });
    expect(t.room.playing).toBe(false);
    expect(other.state.host).toBe(t.screen.id);
  });

  it('needs a player in each team', () => {
    const t = table(2);
    for (const p of t.screen.state.players) {
      if (p.team === 1) t.room.receive(t.screen.id, { type: 'move', player: p.id });
    }
    t.room.receive(t.screen.id, { type: 'start' });
    expect(t.room.playing).toBe(false);
    expect(t.screen.errors.at(-1)).toMatchObject({ message: expect.stringContaining('Each team') });
  });
});

describe('a match', () => {
  it('goes from the intro to play, scores, and on to the next round', () => {
    const t = table(6);
    toPlay(t);
    expect(t.screen.state).toMatchObject({ round: 1, rounds: 6, left: GAMES[t.screen.state.game!].seconds });
    t.room.tick(GAMES[t.screen.state.game!].seconds + SUBMIT_GRACE + 0.1);
    expect(t.screen.state.phase).toBe('score');
    t.room.tick(SCORE_SECONDS + 0.1);
    expect(t.screen.state.phase).toBe('intro');
    expect(t.screen.state.round).toBe(2);
  });

  it('counts down the play time without the time allowed for sending results', () => {
    const t = table(4);
    toPlay(t);
    const total = GAMES[t.screen.state.game!].seconds;
    t.room.tick(5);
    expect(t.screen.state.left).toBe(total - 5);
    t.room.tick(total - 5 + 1); // the clock is out, results are still being waited for
    expect(t.screen.state.phase).toBe('play');
    expect(t.screen.state.left).toBe(0);
  });

  it('ends a round early once every player has sent a result', () => {
    const t = table(4);
    toPlay(t);
    submit(t);
    expect(t.screen.state.phase).toBe('score');
    expect(t.screen.state.result!.players.every((p) => p.points > 0)).toBe(true);
  });

  it('scores a result itself, so a made-up score is no use', () => {
    const t = table(4);
    toPlay(t);
    const cheat = t.people[0];
    // A claim of a huge live score only shows on the bars, and is capped.
    t.room.receive(cheat.id, { type: 'progress', score: 1000 });
    const game = GAMES[t.screen.state.game!];
    t.room.tick(0.6);
    expect(t.screen.state.players.find((p) => p.id === cheat.id)!.live).toBe(points(game, game.max));
    // A result that is not the right shape is ignored.
    t.room.receive(cheat.id, { type: 'result', input: 'a million' });
    t.room.receive(cheat.id, { type: 'result', input: Array(500).fill(9999) });
    t.room.tick(0.6);
    expect(t.screen.state.players.find((p) => p.id === cheat.id)!.submitted).toBe(false);
    // Doing nothing, then sending nothing, scores nothing.
    t.room.receive(cheat.id, { type: 'result', input: [] });
    t.room.tick(0.6);
    expect(t.screen.state.players.find((p) => p.id === cheat.id)!.live).toBe(0);
  });

  it('accepts only the first result from a player', () => {
    const t = table(4);
    toPlay(t);
    const p = t.people[0];
    t.room.receive(p.id, { type: 'result', input: [] });
    t.room.receive(p.id, { type: 'result', input: goodResult(t) });
    t.room.tick(0.6);
    expect(t.screen.state.players.find((x) => x.id === p.id)!.live).toBe(0);
  });

  it('ignores results outside the play phase, and from screens and onlookers', () => {
    const t = table(4);
    t.room.receive(t.screen.id, { type: 'start' });
    // Still the intro.
    t.room.receive(t.people[0].id, { type: 'result', input: [1] });
    t.room.tick(INTRO_SECONDS + 0.1);
    const late = t.connect('player', 'Late');
    t.room.receive(late.id, { type: 'result', input: goodResult(t) });
    t.room.receive(t.screen.id, { type: 'result', input: goodResult(t) });
    t.room.tick(0.6);
    expect(t.screen.state.players.find((p) => p.id === late.id)).toMatchObject({ playing: false, submitted: false });
    expect(t.screen.state.players.filter((p) => p.submitted)).toHaveLength(0);
  });

  it('averages each team, so a team with an extra player does not get ahead', () => {
    const t = table(5);
    toPlay(t);
    submit(t);
    const { teams } = t.screen.state.result!;
    // Everyone sent the same result, so both teams score the same.
    expect(teams[0]).toBe(teams[1]);
    expect(teams[0]).toBeGreaterThan(0);
  });

  it('gives a team the lead when its players do better, and declares the winner at the end', () => {
    const t = table(4);
    const rounds = 4;
    t.room.receive(t.screen.id, { type: 'settings', settings: { rounds } });
    t.room.receive(t.screen.id, { type: 'start' });
    for (let i = 0; i < rounds; i++) {
      t.room.tick(INTRO_SECONDS + 0.1);
      // Only team 0 plays well.
      submit(t, t.people.filter((p) => t.screen.state.players.find((x) => x.id === p.id)!.team === 0));
      t.room.tick(GAMES[t.screen.state.game!].seconds + SUBMIT_GRACE + 1);
      expect(['score', 'final']).toContain(t.screen.state.phase);
      t.room.tick(SCORE_SECONDS + 0.1);
    }
    const { state } = t.screen;
    expect(state.phase).toBe('final');
    expect(state.final!.winner).toBe(0);
    expect(state.final!.totals[0]).toBeGreaterThan(state.final!.totals[1]);
    expect(state.final!.mvps.length).toBeGreaterThan(0);
    const best = state.players.find((p) => p.id === state.final!.mvps[0].id)!;
    expect(best.team).toBe(0);
  });

  it('calls it a draw when the totals are level', () => {
    const t = table(2);
    t.room.receive(t.screen.id, { type: 'settings', settings: { rounds: 4 } });
    t.room.receive(t.screen.id, { type: 'start' });
    for (let i = 0; i < 4; i++) {
      t.room.tick(INTRO_SECONDS + 0.1);
      submit(t);
      t.room.tick(SCORE_SECONDS + 0.1);
    }
    expect(t.screen.state.final).toMatchObject({ winner: null });
  });

  it('returns to the lobby after the final, and the host can move on sooner', () => {
    const t = table(2);
    t.room.receive(t.screen.id, { type: 'settings', settings: { rounds: 4 } });
    t.room.receive(t.screen.id, { type: 'start' });
    for (let i = 0; i < 4; i++) {
      t.room.receive(t.screen.id, { type: 'next' }); // skip the intro
      submit(t);
      t.room.receive(t.screen.id, { type: 'next' }); // skip the scores
    }
    expect(t.screen.state.phase).toBe('final');
    t.room.receive(t.screen.id, { type: 'next' });
    expect(t.screen.state.phase).toBe('lobby');
    expect(t.room.playing).toBe(false);

    t.room.receive(t.screen.id, { type: 'start' });
    t.room.tick(10_000);
    for (let i = 0; i < 30; i++) t.room.tick(FINAL_SECONDS);
    expect(t.room.playing).toBe(false);
  });

  it('lets latecomers join, and play from the next round', () => {
    const t = table(4);
    toPlay(t);
    const late = t.connect('player', 'Late');
    submit(t);
    t.room.tick(SCORE_SECONDS + 0.1);
    expect(t.screen.state.players.find((p) => p.id === late.id)!.playing).toBe(true);
  });
});

/** Plays a whole match by skipping through it, and gives the games it had. */
function playThrough(t: Table): GameId[] {
  const games: GameId[] = [];
  t.room.receive(t.screen.id, { type: 'start' });
  while (t.screen.state.phase !== 'final') {
    if (t.screen.state.phase === 'intro') games.push(t.screen.state.game!);
    t.room.receive(t.screen.id, { type: 'next' });
  }
  t.room.receive(t.screen.id, { type: 'next' });
  return games;
}

describe('two to four teams', () => {
  const sizes = (t: Table) => {
    const n = t.screen.state.settings.teams;
    return Array.from({ length: n }, (_, team) => t.screen.state.players.filter((p) => p.team === team).length);
  };
  const setTeams = (t: Table, teams: number) => t.room.receive(t.screen.id, { type: 'settings', settings: { teams } });

  it('has four teams, each with its own mascot and colour', () => {
    expect(TEAMS).toHaveLength(MAX_TEAMS);
    expect(new Set(TEAMS.map((x) => x.mascot)).size).toBe(4);
    expect(new Set(TEAMS.map((x) => x.colour)).size).toBe(4);
    for (const team of TEAMS) expect(CHOICES).not.toContain(team.mascot);
  });

  it('starts with two teams and accepts only 2, 3 or 4', () => {
    const t = table(6);
    expect(t.screen.state.settings.teams).toBe(2);
    expect(t.screen.state.teams).toHaveLength(2);
    for (const bad of [1, 5, 0, '3', null]) {
      expect(parseClientMessage({ type: 'settings', settings: { teams: bad } })).toBeNull();
    }
    expect(parseClientMessage({ type: 'settings', settings: { teams: 4 } })).toEqual({ type: 'settings', settings: { teams: 4 } });
  });

  it('deals everyone out evenly when the number of teams changes', () => {
    for (const [players, teams] of [[14, 3], [14, 4], [13, 4], [7, 3]] as const) {
      const t = table(players, players + teams);
      setTeams(t, teams);
      const counts = sizes(t);
      expect(counts).toHaveLength(teams);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
      expect(counts.reduce((a, b) => a + b, 0)).toBe(players);
      expect(t.screen.state.teams).toHaveLength(teams);
    }
    const back = table(9);
    setTeams(back, 4);
    setTeams(back, 2);
    expect(sizes(back).sort()).toEqual([4, 5]);
  });

  it('puts a latecomer in a smallest team, and moves a player to the next team, wrapping round', () => {
    const t = table(5);
    setTeams(t, 3);
    const before = sizes(t);
    const late = t.connect('player', 'Late');
    const team = t.screen.state.players.find((p) => p.id === late.id)!.team;
    expect(before[team]).toBe(Math.min(...before));
    const mover = t.screen.state.players[0];
    const seen: number[] = [mover.team];
    for (let i = 0; i < 3; i++) {
      t.room.receive(t.screen.id, { type: 'move', player: mover.id });
      seen.push(t.screen.state.players.find((p) => p.id === mover.id)!.team);
    }
    expect(seen).toEqual([mover.team, (mover.team + 1) % 3, (mover.team + 2) % 3, mover.team]);
  });

  it('needs a player in every team before it can start', () => {
    const t = table(3);
    setTeams(t, 4);
    t.room.receive(t.screen.id, { type: 'start' });
    expect(t.room.playing).toBe(false);
    expect(t.screen.errors.at(-1)).toMatchObject({ message: expect.stringContaining('4') });
    t.connect('player', 'Fourth');
    t.room.receive(t.screen.id, { type: 'start' });
    expect(t.room.playing).toBe(true);
  });

  it('scores every team by its average, and names one winner, or a draw', () => {
    const t = table(6);
    setTeams(t, 3);
    toPlay(t);
    const first = t.screen.state.players.filter((p) => p.team === 0).map((p) => t.people.find((x) => x.id === p.id)!);
    submit(t, first);
    t.room.receive(t.screen.id, { type: 'next' });
    const { result, teams } = t.screen.state;
    expect(teams).toHaveLength(3);
    expect(result!.teams).toHaveLength(3);
    expect(result!.teams[0]).toBeGreaterThan(0);
    expect(result!.teams[1]).toBe(0);
    expect(leaders(result!.teams)).toEqual([0]);
  });

  it('finds the leaders, however many are level', () => {
    expect(leaders([5, 9, 2])).toEqual([1]);
    expect(leaders([9, 9, 2])).toEqual([0, 1]);
    expect(leaders([0, 0, 0, 0])).toEqual([0, 1, 2, 3]);
  });

  it('plays a whole four-team match and declares the team that earned most', () => {
    const t = table(8);
    setTeams(t, 4);
    t.room.receive(t.screen.id, { type: 'settings', settings: { rounds: 4 } });
    t.room.receive(t.screen.id, { type: 'start' });
    for (let i = 0; i < 4; i++) {
      t.room.receive(t.screen.id, { type: 'next' });
      // Only the players in team 2 play well.
      submit(t, t.people.filter((p) => t.screen.state.players.find((x) => x.id === p.id)!.team === 2));
      // The others never answer, so the host ends the round, then moves on from the scores.
      t.room.receive(t.screen.id, { type: 'next' });
      t.room.receive(t.screen.id, { type: 'next' });
    }
    const { final } = t.screen.state;
    expect(final!.totals).toHaveLength(4);
    expect(final!.winner).toBe(2);
    expect(t.screen.state.players.find((p) => p.id === final!.mvps[0].id)!.team).toBe(2);
  });

  it('keeps the smaller-team choice fair when several are level', () => {
    expect(smaller([2, 1, 1], () => 0)).toBe(1);
    expect(smaller([2, 1, 1], () => 0.9)).toBe(2);
    expect(smaller([3, 4, 5], () => 0.5)).toBe(0);
    const dealt = deal([1, 2, 3, 4, 5, 6, 7], seeded(3), 3);
    const counts = [0, 1, 2].map((team) => [...dealt.values()].filter((v) => v === team).length).sort();
    expect(counts).toEqual([2, 2, 3]);
  });
});

describe('choosing the games', () => {
  it('draws a match only from the chosen games, never the same twice in a row', () => {
    const pool: GameId[] = ['odd', 'bar', 'swipe'];
    for (let seed = 1; seed < 40; seed++) {
      for (const rounds of [4, 6, 8]) {
        const order = lineup(rounds, seeded(seed), [], pool);
        expect(order).toHaveLength(rounds);
        expect(order.every((id) => pool.includes(id))).toBe(true);
        expect(new Set(order).size).toBe(3);
        order.slice(1).forEach((id, i) => expect(id).not.toBe(order[i]));
      }
    }
    expect(lineup(4, seeded(2), [], ['pop'])).toEqual(['pop', 'pop', 'pop', 'pop']);
  });

  it('accepts only real games, each once, and at least one', () => {
    const settings = (games: unknown) => parseClientMessage({ type: 'settings', settings: { games } });
    expect(settings(['swipe', 'tap', 'swipe'])).toEqual({ type: 'settings', settings: { games: ['tap', 'swipe'] } });
    expect(settings([])).toBeNull();
    expect(settings(['nonsense'])).toBeNull();
    expect(settings(['toString'])).toBeNull();
    expect(settings('tap')).toBeNull();
    expect(parseClientMessage({ type: 'settings', settings: {} })).toBeNull();
    expect(parseClientMessage({ type: 'test', game: 'odd' })).toEqual({ type: 'test', game: 'odd' });
    expect(parseClientMessage({ type: 'test', game: 'constructor' })).toBeNull();
    expect(isGame('hasOwnProperty')).toBe(false);
  });

  it('changes one setting without losing the other', () => {
    const t = table(2);
    expect(t.screen.state.settings.games).toEqual(GAME_IDS);
    t.room.receive(t.screen.id, { type: 'settings', settings: { games: ['odd', 'bar'] } });
    t.room.receive(t.screen.id, { type: 'settings', settings: { rounds: 8 } });
    expect(t.screen.state.settings).toEqual({ rounds: 8, games: ['odd', 'bar'], teams: 2, surprise: false });
    t.room.receive(t.people[0].id, { type: 'settings', settings: { games: ['tap'] } });
    expect(t.screen.state.settings.games).toEqual(['odd', 'bar']);
  });

  it('plays only the chosen games in a match', () => {
    const t = table(2);
    t.room.receive(t.screen.id, { type: 'settings', settings: { rounds: 8, games: ['odd', 'bar'] } });
    const games = playThrough(t);
    expect(games).toHaveLength(8);
    expect(new Set(games)).toEqual(new Set(['odd', 'bar']));
  });
});

describe('a test round', () => {
  it('needs only one player, and plays just the game asked for', () => {
    const t = table(1);
    t.room.receive(t.screen.id, { type: 'test', game: 'odd' });
    expect(t.screen.state).toMatchObject({ phase: 'intro', test: true, game: 'odd', rounds: 1 });
    t.room.tick(INTRO_SECONDS + 0.1);
    submit(t);
    const { result, phase } = t.screen.state;
    expect(phase).toBe('score');
    expect(result!.players[0].raw).toBeGreaterThan(0);
    expect(result!.players[0].points).toBe(points(odd, result!.players[0].raw));
  });

  it('cannot start with nobody to play', () => {
    const t = table(0);
    t.room.receive(t.screen.id, { type: 'test', game: 'odd' });
    expect(t.room.playing).toBe(false);
    expect(t.screen.errors.at(-1)).toMatchObject({ message: expect.stringContaining('join') });
  });

  it('is only for the host', () => {
    const t = table(2);
    t.room.receive(t.people[0].id, { type: 'test', game: 'odd' });
    expect(t.room.playing).toBe(false);
  });

  it('leaves its results up to be read, then goes to the lobby without a winner', () => {
    const t = table(1);
    t.room.receive(t.screen.id, { type: 'test', game: 'tap' });
    t.room.receive(t.screen.id, { type: 'next' });
    submit(t);
    t.room.tick(SCORE_SECONDS + 5);
    expect(t.screen.state.phase).toBe('score');
    t.room.tick(TEST_SCORE_SECONDS);
    expect(t.screen.state).toMatchObject({ phase: 'lobby', test: false, final: null });

    t.room.receive(t.screen.id, { type: 'test', game: 'tap' });
    t.room.receive(t.screen.id, { type: 'next' });
    submit(t);
    t.room.receive(t.screen.id, { type: 'next' });
    expect(t.screen.state.phase).toBe('lobby');
  });

  it('can be run again from its results, but not interrupted', () => {
    const t = table(1);
    t.room.receive(t.screen.id, { type: 'test', game: 'maths' });
    t.room.receive(t.screen.id, { type: 'next' });
    // While it is being played, another test is ignored.
    t.room.receive(t.screen.id, { type: 'test', game: 'bar' });
    expect(t.screen.state.game).toBe('maths');
    submit(t);
    const seed = t.screen.state.seed;
    t.room.receive(t.screen.id, { type: 'test', game: 'maths' });
    expect(t.screen.state).toMatchObject({ phase: 'intro', game: 'maths', test: true, result: null });
    expect(t.screen.state.seed).not.toBe(seed);
  });

  it('is ignored during a real match', () => {
    const t = table(2);
    toPlay(t);
    const game = t.screen.state.game;
    t.room.receive(t.screen.id, { type: 'test', game: game === 'tap' ? 'bar' : 'tap' });
    submit(t);
    t.room.receive(t.screen.id, { type: 'test', game: 'bar' });
    expect(t.screen.state).toMatchObject({ test: false, phase: 'score', game });
  });

  it('does not count as having played the game', () => {
    const t = table(2);
    t.room.receive(t.screen.id, { type: 'settings', settings: { rounds: 6 } });
    const first = playThrough(t);
    const left = GAME_IDS.filter((id) => !first.includes(id));
    t.room.receive(t.screen.id, { type: 'test', game: left[0] });
    t.room.receive(t.screen.id, { type: 'next' });
    t.room.receive(t.screen.id, { type: 'next' });
    t.room.receive(t.screen.id, { type: 'next' });
    t.room.receive(t.screen.id, { type: 'settings', settings: { rounds: 4 } });
    const second = playThrough(t);
    for (const id of left) expect(second).toContain(id);
  });
});

describe('players dropping out', () => {
  it('does not wait for a player who has gone', () => {
    const t = table(4);
    toPlay(t);
    const gone = t.people[3];
    t.room.disconnect(gone.id, gone.client);
    submit(t, t.people.slice(0, 3));
    // Their place is held at first, so the round waits a moment.
    expect(t.screen.state.phase).toBe('play');
    t.room.tick(GRACE + 0.1);
    expect(t.screen.state.phase).toBe('score');
  });

  it('takes a returning player back to their own team, by token', () => {
    const t = table(4);
    const away = t.people[1];
    const team = t.screen.state.players.find((p) => p.id === away.id)!.team;
    t.room.receive(t.screen.id, { type: 'start' });
    t.room.disconnect(away.id, away.client);
    const inbox: ServerMessage[] = [];
    const id = t.room.join({ send: (m) => inbox.push(m) }, 'Whoever', 'token2');
    expect(id).toBe(away.id);
    expect(t.screen.state.players.find((p) => p.id === away.id)).toMatchObject({ team, here: true });
  });

  it('keeps a leaver’s points in the totals but not in their team’s average', () => {
    const t = table(4);
    toPlay(t);
    submit(t);
    const leaver = t.people[0];
    t.room.leave(leaver.id);
    const { state } = t.screen;
    expect(state.players.find((p) => p.id === leaver.id)!.here).toBe(false);
  });

  it('ends the match when nobody is left to play', () => {
    const t = table(2);
    toPlay(t);
    for (const p of t.people) t.room.leave(p.id);
    t.room.tick(0.25);
    expect(t.room.playing).toBe(false);
    expect(t.screen.state.phase).toBe('lobby');
    expect(t.screen.state.players).toHaveLength(0);
  });

  it('passes the host to another screen if the host screen is gone for good', () => {
    const t = table(2);
    const other = t.connect('screen', 'tv2');
    t.room.disconnect(t.screen.id, t.screen.client);
    t.room.tick(GRACE + 1);
    expect(other.state.host).toBe(other.id);
  });
});

describe('inviting phones', () => {
  const local = { origin: 'http://localhost:4000', hostname: 'localhost' };

  it('uses the network address when the big screen is open as localhost', () => {
    expect(reachable(local, ['http://172.16.0.3:4000', 'http://192.168.0.5:4000'])).toEqual([
      'http://192.168.0.5:4000',
      'http://172.16.0.3:4000',
    ]);
    const numeric = { origin: 'http://127.0.0.1:4000', hostname: '127.0.0.1' };
    expect(reachable(numeric, ['http://10.0.0.2:4000'])).toEqual(['http://10.0.0.2:4000']);
  });

  it('uses the page’s own address when phones can already reach it', () => {
    const online = { origin: 'https://example.onrender.com', hostname: 'example.onrender.com' };
    expect(reachable(online, ['http://10.1.1.1:4000'])).toEqual(['https://example.onrender.com']);
  });

  it('offers nothing when no phone could reach the page', () => {
    expect(reachable(local, [])).toEqual([]);
  });

  it('puts the room code in the link, and only reads a sensible one back', () => {
    const url = joinUrl('http://192.168.0.5:4000', '/rush', 'AB3D');
    expect(url).toBe('http://192.168.0.5:4000/rush?code=AB3D');
    expect(invitedCode(new URL(url).search)).toBe('AB3D');
    expect(invitedCode('?code=ab3d')).toBe('AB3D');
    expect(invitedCode('?code=<script>')).toBeNull();
    expect(invitedCode('?code=TOOLONG')).toBeNull();
    expect(invitedCode('')).toBeNull();
    expect(typedAddress('http://192.168.0.5:4000', '/rush')).toBe('192.168.0.5:4000/rush');
    expect(joinUrl('https://example.onrender.com', '/imposter', 'AB3D')).toBe('https://example.onrender.com/imposter?code=AB3D');
  });

  it('tells screens the network addresses, and players nothing', () => {
    const addresses = ['http://192.168.0.5:4000'];
    let n = 0;
    const room = new Room('ABCD', { random: seeded(1), token: () => `t${n++}`, addresses });
    const joinedAs = (kind: string) => {
      const inbox: ServerMessage[] = [];
      room.join({ send: (m) => inbox.push(m) }, 'x', undefined, kind);
      return inbox.find((m) => m.type === 'joined');
    };
    expect(joinedAs('screen')).toMatchObject({ addresses });
    expect(joinedAs('player')).toMatchObject({ addresses: [] });
  });
});

describe('pets and cheering', () => {
  it('gives each player a different pet, never a team mascot', () => {
    const t = table(14);
    const pets = t.screen.state.players.map((p) => p.pet);
    expect(new Set(pets).size).toBe(14);
    for (const pet of pets) expect(CHOICES).toContain(pet);
  });

  it('lets a player pick another pet, but not a mascot or a screen', () => {
    const t = table(2);
    const p = t.people[0];
    const wanted = CHOICES.find((c) => !t.screen.state.players.some((x) => x.pet === c))!;
    t.room.receive(p.id, { type: 'pet', pet: wanted });
    expect(t.screen.state.players.find((x) => x.id === p.id)!.pet).toBe(wanted);
    t.room.receive(p.id, { type: 'pet', pet: MASCOTS[0] });
    expect(t.screen.state.players.find((x) => x.id === p.id)!.pet).toBe(wanted);
    expect(parseClientMessage({ type: 'pet', pet: MASCOTS[1] })).toBeNull();
    expect(parseClientMessage({ type: 'pet', pet: 99 })).toBeNull();
    expect(parseClientMessage({ type: 'pet', pet: wanted })).toEqual({ type: 'pet', pet: wanted });
  });

  it('passes a cheer to screens only, and not too often', () => {
    const t = table(3);
    const heard = (inbox: ServerMessage[]) => inbox.filter((m) => m.type === 'cheer').length;
    const [a, b] = t.people;
    t.room.receive(a.id, { type: 'cheer' });
    t.room.receive(a.id, { type: 'cheer' });
    expect(heard(t.screen.inbox)).toBe(1);
    expect(heard(b.inbox)).toBe(0);
    t.room.tick(CHEER_EVERY + 0.01);
    t.room.receive(a.id, { type: 'cheer' });
    expect(heard(t.screen.inbox)).toBe(2);
    // A screen has nothing to cheer with.
    t.room.receive(t.screen.id, { type: 'cheer' });
    expect(heard(t.screen.inbox)).toBe(2);
  });
});

// ---- Trick Button -------------------------------------------------------------------

const SEEDS = Array.from({ length: 400 }, (_, i) => i * 7919 + 1);

/** What a perfect player in `team` would do in each step. */
const perfect = (puzzle: Puzzle, team: number) => puzzle.steps.map((step) => decide(step, puzzle.rules, team));

/** A step made by one trick, told the rules it needs. */
function stepOf(id: TrickId, random = () => 0.9, teams = 4): { step: Step; rules: (typeof RULES)[RuleId][] } {
  const rule = TRICKS[id].rule;
  return { step: { trick: id, ...TRICKS[id].make(random, teams) }, rules: rule ? [RULES[rule]] : [] };
}

describe('Trick Button: the pool of tricks', () => {
  it('builds the same puzzle from the same seed, for any number of teams', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      for (const teams of [2, 3, 4]) expect(trick.make(seed, teams)).toEqual(trick.make(seed, teams));
    }
    expect(trick.make(1)).not.toEqual(trick.make(2));
  });

  it('has five steps, an easy first one, and two rules, for any seed', () => {
    for (const seed of SEEDS) {
      for (const teams of [2, 3, 4]) {
        const puzzle = trick.make(seed, teams);
        expect(puzzle.steps).toHaveLength(STEPS);
        expect(puzzle.rules).toHaveLength(2);
        expect(new Set(puzzle.rules.map((r) => r.id)).size).toBe(2);
        expect(puzzle.steps[0].trick).toBe('plain');
        for (let team = 0; team < teams; team++) expect(decide(puzzle.steps[0], puzzle.rules, team)).toBe(ONCE);
        expect(new Set(puzzle.steps.map((s) => s.trick)).size).toBe(STEPS);
      }
    }
  });

  it('only uses tricks whose rule was told, and tests each rule that was told', () => {
    for (const seed of SEEDS) {
      const puzzle = trick.make(seed, 3);
      const told = puzzle.rules.map((r) => r.id);
      expect(told.length).toBeLessThanOrEqual(2);
      for (const step of puzzle.steps) {
        const rule = TRICKS[step.trick].rule;
        if (rule) expect(told).toContain(rule);
      }
      for (const id of told) expect(puzzle.steps.some((s) => TRICKS[s.trick].rule === id)).toBe(true);
    }
  });

  it('gives each step exactly one right answer: no told rule clashes with another', () => {
    for (const seed of SEEDS) {
      for (const teams of [2, 3, 4]) {
        const puzzle = trick.make(seed, teams);
        for (const step of puzzle.steps) {
          // At most one rule applies to what a step shows.
          expect(puzzle.rules.filter((r) => fires(r.id, step)).length).toBeLessThanOrEqual(1);
          // Nothing applies except what the step is about.
          const rule = TRICKS[step.trick].rule;
          for (const other of RULE_IDS) {
            if (fires(other, step)) expect(other, step.trick).toBe(rule);
          }
          for (let team = 0; team < teams; team++) {
            const answer = decide(step, puzzle.rules, team);
            expect([NOTHING, ONCE, TWICE, HOLD]).toContain(answer);
          }
        }
      }
    }
  });

  it('gives each trick in the pool the answer the rules call for', () => {
    const answer = (id: TrickId, random?: () => number) => {
      const { step, rules } = stepOf(id, random);
      return decide(step, rules, 0);
    };
    expect(answer('plain')).toBe(ONCE);
    expect(answer('words-twice')).toBe(TWICE);
    expect(answer('words-hold')).toBe(HOLD);
    expect(answer('countdown')).toBe(ONCE);
    expect(stepOf('countdown').step.stall).toBeGreaterThan(0);
    // The picture beats the words.
    expect(answer('icon-wins')).toBe(ONCE);
    // No picture, so the words are all there is.
    expect(answer('words-only')).toBe(NOTHING);
    expect(answer('wrong-icon')).toBe(NOTHING);
    expect(answer('double')).toBe(TWICE);
    // After the turning arrows, do the opposite of the words.
    expect(answer('reverse', () => 0.1)).toBe(NOTHING);
    expect(answer('reverse', () => 0.9)).toBe(ONCE);
    expect(answer('shake')).toBe(NOTHING);
    expect(answer('hold')).toBe(HOLD);
    expect(answer('red')).toBe(NOTHING);
    expect(TRICK_IDS).toHaveLength(13);
  });

  it('works the own team trick with 2, 3 and 4 teams', () => {
    for (const teams of [2, 3, 4]) {
      let found = 0;
      for (const seed of SEEDS) {
        const puzzle = trick.make(seed, teams);
        const step = puzzle.steps.find((s) => s.trick === 'team');
        if (!step) continue;
        found++;
        // The pet shown belongs to a team that is playing, and only that team presses.
        const pressing = Array.from({ length: teams }, (_, team) => team).filter((team) => decide(step, puzzle.rules, team) === ONCE);
        expect(pressing).toHaveLength(1);
        expect(step.icon).toEqual({ pet: MASCOTS[pressing[0]] });
        for (let team = 0; team < teams; team++) {
          if (team !== pressing[0]) expect(decide(step, puzzle.rules, team)).toBe(NOTHING);
        }
      }
      expect(found, `${teams} teams`).toBeGreaterThan(20);
    }
  });

  it('uses every trick and every rule across many matches', () => {
    const tricks = new Set<TrickId>();
    const rules = new Set<RuleId>();
    for (const seed of SEEDS) {
      const puzzle = trick.make(seed, 4);
      for (const step of puzzle.steps) tricks.add(step.trick);
      for (const rule of puzzle.rules) rules.add(rule.id);
    }
    expect(tricks.size).toBe(TRICK_IDS.length);
    expect(rules.size).toBe(RULE_IDS.length);
  });
});

describe('Trick Button: scoring', () => {
  const puzzle = trick.make(21, 2);
  const right = perfect(puzzle, 0);
  /** A wrong answer for a step. */
  const wrongFor = (act: number) => (act === ONCE ? NOTHING : ONCE);

  it('gives +1 for each right step, −1 for each wrong one, and a bonus for five in a row', () => {
    expect(trick.score(puzzle, right.slice(0, 3), 0)).toBe(3);
    expect(trick.score(puzzle, right, 0)).toBe(5 + STREAK_BONUS);
    expect(trick.score(puzzle, right.map((act, i) => (i === 4 ? wrongFor(act) : act)), 0)).toBe(4 - 1);
    expect(trick.score(puzzle, right.map(wrongFor), 0)).toBe(0);
    expect(trick.max).toBe(5 + STREAK_BONUS);
  });

  it('counts pressing too soon, or too often, as wrong', () => {
    expect(trick.score(puzzle, [WRONG, ...right.slice(1)], 0)).toBe(3);
    expect(trick.score(puzzle, [WRONG, WRONG, WRONG, WRONG, WRONG], 0)).toBe(0);
  });

  it('does the points twice, adds 100 for a perfect run, and stops at 400', () => {
    expect(trick.special).toMatchObject({ multiplier: 2, cap: 400, perfect: 100 });
    expect(capOf(trick)).toBe(400);
    expect(points(trick, 0)).toBe(0);
    expect(points(trick, trick.par)).toBe(200);
    expect(points(trick, 3)).toBe(150);
    // Not perfect: just double. A perfect run earns the bonus, which reaches the cap.
    expect(points(trick, 6)).toBe(300);
    expect(points(trick, trick.max)).toBe(400);
    expect(points(trick, trick.max + 50)).toBe(400);
    expect(points(trick, -3)).toBe(0);
  });

  it('keeps 200 as the most for every normal game', () => {
    expect(ROUND_CAP).toBe(200);
    for (const id of GAME_IDS) expect(capOf(GAMES[id]), id).toBe(200);
    for (const id of GAME_IDS) expect(points(GAMES[id], GAMES[id].max), id).toBeLessThanOrEqual(200);
  });

  it('takes the player’s own team into account', () => {
    const seed = SEEDS.find((s) => trick.make(s, 4).steps.some((step) => step.trick === 'team'))!;
    const made = trick.make(seed, 4);
    const own = perfect(made, 1);
    expect(trick.score(made, own, 1)).toBe(trick.max);
    // The same presses are not all right for a team that has a different pet.
    expect(perfect(made, 0)).not.toEqual(perfect(made, 1));
    expect(trick.score(made, own, 0)).toBeLessThan(trick.max);
  });

  it('accepts only up to five whole numbers from 0 to 4', () => {
    expect(trick.clean([1, 0, 2, 3, 4])).toEqual([1, 0, 2, 3, 4]);
    expect(trick.clean([])).toEqual([]);
    for (const bad of [[1, 1, 1, 1, 1, 1], [5], [-1], [1.5], ['1'], 'x', null, {}]) expect(trick.clean(bad), JSON.stringify(bad)).toBeNull();
  });

  it('scores nothing for doing nothing', () => {
    expect(trick.score(puzzle, [], 0)).toBe(0);
  });
});

describe('Trick Button: the special round in a match', () => {
  /** Plays a match by skipping through it, noting each round as its intro begins. */
  function schedule(t: Table) {
    const rounds: { game: GameId; round: number; left: number }[] = [];
    t.room.receive(t.screen.id, { type: 'start' });
    while (t.screen.state.phase !== 'final') {
      const s = t.screen.state;
      if (s.phase === 'intro') rounds.push({ game: s.game!, round: s.round, left: s.left });
      t.room.receive(t.screen.id, { type: 'next' });
    }
    return rounds;
  }
  const rounds = (t: Table, n: number) => t.room.receive(t.screen.id, { type: 'settings', settings: { rounds: n } });

  it('is switched on by default, and is not one of the normal games', () => {
    const t = table(4, 5, true);
    expect(t.screen.state.settings.surprise).toBe(true);
    expect(GAME_IDS).not.toContain(SPECIAL_ID);
    expect(isGame(SPECIAL_ID)).toBe(true);
    expect(isNormal(SPECIAL_ID)).toBe(false);
    for (const seed of SEEDS.slice(0, 100)) expect(lineup(8, seeded(seed))).not.toContain(SPECIAL_ID);
  });

  it('puts the round in the last third, once, without using up one of the rounds', () => {
    for (const n of [4, 6, 8]) {
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const t = table(4, seed, true);
        rounds(t, n);
        const played = schedule(t);
        expect(played, `${n} rounds, seed ${seed}`).toHaveLength(n + 1);
        expect(played.filter((r) => r.game === SPECIAL_ID)).toHaveLength(1);
        const at = played.findIndex((r) => r.game === SPECIAL_ID);
        expect(at).toBeGreaterThanOrEqual(Math.floor((2 * (n + 1)) / 3));
        // All the normal rounds are still played, each game once.
        const normal = played.filter((r) => r.game !== SPECIAL_ID);
        expect(normal.map((r) => r.round)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
        expect(new Set(normal.map((r) => r.game)).size).toBe(n);
        expect(t.screen.state.rounds).toBe(n);
      }
    }
  });

  it('chooses a place in the last third for any number of rounds', () => {
    for (const n of [4, 6, 8]) {
      const places = new Set<number>();
      for (const seed of SEEDS) places.add(specialSlot(n, seeded(seed)));
      for (const place of places) {
        expect(place).toBeGreaterThanOrEqual(Math.floor((2 * (n + 1)) / 3));
        expect(place).toBeLessThanOrEqual(n);
      }
      expect(places.size).toBeGreaterThan(1);
    }
    expect(withSpecial(['tap', 'odd', 'bar', 'pop'], seeded(3))).toHaveLength(5);
  });

  it('is left out when it is switched off', () => {
    const t = table(4, 5);
    expect(t.screen.state.settings.surprise).toBe(false);
    expect(schedule(t)).toHaveLength(6);
    const u = table(4, 5, true);
    u.room.receive(u.screen.id, { type: 'settings', settings: { surprise: false } });
    expect(schedule(u).some((r) => r.game === SPECIAL_ID)).toBe(false);
    u.room.receive(u.screen.id, { type: 'next' });
    u.room.receive(u.screen.id, { type: 'settings', settings: { surprise: true } });
    expect(schedule(u).some((r) => r.game === SPECIAL_ID)).toBe(true);
  });

  it('has a short intro, and the time its steps need', () => {
    const t = table(4, 5, true);
    const special = schedule(t).find((r) => r.game === SPECIAL_ID)!;
    expect(special.left).toBe(4);
    expect(trick.seconds).toBeGreaterThanOrEqual(6 + STEPS * 4);
    expect(GAMES.trick.special!.intro).toBe(4);
  });

  it('does not count as one of the games played, so the next match brings back the left-out ones', () => {
    const t = table(4, 5, true);
    rounds(t, 4);
    const first = schedule(t).filter((r) => r.game !== SPECIAL_ID).map((r) => r.game);
    t.room.receive(t.screen.id, { type: 'next' });
    const second = schedule(t).filter((r) => r.game !== SPECIAL_ID).map((r) => r.game);
    for (const id of GAME_IDS.filter((game) => !first.includes(game))) expect(second).toContain(id);
  });

  it('can be tried on its own by the host, with one player', () => {
    const t = table(1);
    t.room.receive(t.screen.id, { type: 'test', game: SPECIAL_ID });
    expect(t.screen.state).toMatchObject({ phase: 'intro', test: true, game: 'trick', rounds: 1 });
    expect(parseClientMessage({ type: 'test', game: 'trick' })).toEqual({ type: 'test', game: 'trick' });
  });

  it('is switched on and off by the host only, and the setting must be a yes or no', () => {
    expect(parseClientMessage({ type: 'settings', settings: { surprise: false } })).toEqual({ type: 'settings', settings: { surprise: false } });
    for (const bad of ['yes', 0, 1, null]) expect(parseClientMessage({ type: 'settings', settings: { surprise: bad } })).toBeNull();
    // It is never one of the games to pick from.
    expect(parseClientMessage({ type: 'settings', settings: { games: ['tap', 'trick'] } })).toBeNull();
    const t = table(2, 5, true);
    t.room.receive(t.people[0].id, { type: 'settings', settings: { surprise: false } });
    expect(t.screen.state.settings.surprise).toBe(true);
  });

  /** Plays the round with everyone doing what is right for their own team. */
  function playSpecial(t: Table, doing: (puzzle: Puzzle, team: number, id: number) => number[]) {
    t.room.receive(t.screen.id, { type: 'test', game: SPECIAL_ID });
    t.room.tick(GAMES.trick.special!.intro + 0.1);
    const s = t.screen.state;
    expect(s.phase).toBe('play');
    const puzzle = trick.make(s.seed, s.teams.length);
    for (const p of t.people) {
      const team = s.players.find((x) => x.id === p.id)!.team;
      t.room.receive(p.id, { type: 'result', input: doing(puzzle, team, p.id) });
    }
    expect(t.screen.state.phase).toBe('score');
    return t.screen.state.result!;
  }

  it('re-scores what each player did from the same seed, for their own team', () => {
    for (const teams of [2, 3, 4]) {
      const t = table(8, 9);
      t.room.receive(t.screen.id, { type: 'settings', settings: { teams } });
      const result = playSpecial(t, (puzzle, team) => perfect(puzzle, team));
      expect(result.players).toHaveLength(8);
      for (const p of result.players) expect(p, `${teams} teams`).toMatchObject({ raw: trick.max, points: 400 });
      expect(result.teams).toEqual(Array(teams).fill(400));
    }
  });

  it('gives a player who does nothing a low score, and ignores any claimed points', () => {
    const t = table(4, 9);
    const result = playSpecial(t, () => [NOTHING, NOTHING, NOTHING, NOTHING, NOTHING]);
    for (const p of result.players) expect(p.points).toBeLessThan(200);
    const u = table(2, 9);
    u.room.receive(u.screen.id, { type: 'test', game: SPECIAL_ID });
    u.room.tick(5);
    u.room.receive(u.people[0].id, { type: 'progress', score: 999 });
    u.room.receive(u.people[0].id, { type: 'result', input: { points: 999 } });
    expect(u.screen.state.result).toBeNull();
    expect(u.screen.state.players[0].live).toBeLessThanOrEqual(400);
  });

  it('averages the teams as usual, with double points and the bigger cap', () => {
    const t = table(4, 9);
    // Team 0 is perfect; team 1 does nothing.
    const result = playSpecial(t, (puzzle, team) => (team === 0 ? perfect(puzzle, 0) : [NOTHING, NOTHING, NOTHING, NOTHING, NOTHING]));
    expect(result.teams[0]).toBe(400);
    expect(result.teams[1]).toBeLessThan(result.teams[0]);
    expect(Math.max(...result.players.map((p) => p.points))).toBeLessThanOrEqual(400);
  });

  it('plays a whole match with the special round and ends with a winner', () => {
    const t = table(6, 12, true);
    t.room.receive(t.screen.id, { type: 'start' });
    let specialSeen = 0;
    while (t.screen.state.phase !== 'final') {
      const s = t.screen.state;
      if (s.phase === 'play') {
        if (s.game === SPECIAL_ID) specialSeen++;
        const puzzle = s.game === SPECIAL_ID ? trick.make(s.seed, s.teams.length) : null;
        for (const p of t.people) {
          const team = s.players.find((x) => x.id === p.id)!.team;
          t.room.receive(p.id, { type: 'result', input: puzzle ? perfect(puzzle, team) : best(s.game!, s.seed) });
        }
      } else t.room.receive(t.screen.id, { type: 'next' });
    }
    expect(specialSeen).toBe(1);
    expect(t.screen.state.final).not.toBeNull();
  });
});

describe('messages from browsers', () => {
  it('rejects malformed messages', () => {
    expect(parseClientMessage(null)).toBeNull();
    expect(parseClientMessage({ type: 'nope' })).toBeNull();
    expect(parseClientMessage({ type: 'progress', score: 'x' })).toBeNull();
    expect(parseClientMessage({ type: 'progress', score: -1 })).toBeNull();
    expect(parseClientMessage({ type: 'progress', score: Infinity })).toBeNull();
    expect(parseClientMessage({ type: 'settings', settings: { rounds: 5 } })).toBeNull();
    expect(parseClientMessage({ type: 'move', player: 'a' })).toBeNull();
    expect(parseClientMessage({ type: 'join', name: 3, code: 'ABCD' })).toBeNull();
  });

  it('accepts good ones, and never lets a create ask to be a player', () => {
    expect(parseClientMessage({ type: 'settings', settings: { rounds: 8 } })).toEqual({
      type: 'settings',
      settings: { rounds: 8 },
    });
    expect(parseClientMessage({ type: 'create', name: 'x', kind: 'player' })).toMatchObject({ kind: 'screen' });
    expect(parseClientMessage({ type: 'join', name: ' Aina  ', code: 'abcd ', kind: 'screen' })).toMatchObject({
      name: 'Aina',
      code: 'ABCD',
      kind: 'screen',
    });
    expect(parseClientMessage({ type: 'join', name: 'A', code: 'ABCD', kind: 'weird' })).toMatchObject({ kind: 'player' });
  });
});

describe('the hub', () => {
  function connect(hub: Hub) {
    const inbox: ServerMessage[] = [];
    const connection = hub.connect({ send: (m) => inbox.push(m) });
    return { inbox, connection };
  }
  const hub = () => new Hub({ random: seeded(3), token: () => 'tok', password: 'AFIQ' });

  it('opens rooms only for the host code, as a screen', () => {
    const h = hub();
    const a = connect(h);
    a.connection.message({ type: 'create', name: 'x', password: 'nope' });
    expect(a.inbox.at(-1)).toMatchObject({ type: 'error', fatal: true });
    expect(h.rooms.size).toBe(0);

    const b = connect(h);
    b.connection.message({ type: 'join', name: 'x', code: 'afiq' });
    expect(b.inbox.at(-1)).toEqual({ type: 'unlocked' });
    b.connection.message({ type: 'create', name: 'x', password: 'AFIQ' });
    expect(h.rooms.size).toBe(1);
    expect(b.inbox.find((m) => m.type === 'joined')).toMatchObject({ kind: 'screen' });
  });

  it('lets phones join by code as players', () => {
    const h = hub();
    const host = connect(h);
    host.connection.message({ type: 'create', name: 'x', password: 'AFIQ' });
    const code = [...h.rooms.keys()][0];
    const phone = connect(h);
    phone.connection.message({ type: 'join', name: 'Aina', code });
    expect(phone.inbox.find((m) => m.type === 'joined')).toMatchObject({ kind: 'player' });
    const bad = connect(h);
    bad.connection.message({ type: 'join', name: 'L', code: 'ZZZZ' });
    expect(bad.inbox.at(-1)).toMatchObject({ type: 'error', message: 'No room has that code.' });
  });
});
