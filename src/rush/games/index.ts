import { balloon } from './balloon';
import { bar } from './bar';
import { maths } from './maths';
import { memory } from './memory';
import { odd } from './odd';
import { pop } from './pop';
import { swipe } from './swipe';
import { tap } from './tap';
import { trick } from './trick';
import type { Game, GameId } from './types';

export type { GameId, Game };
// The registry hands out games without their puzzle types, since the room and the
// phone only ever treat the puzzle as something to pass between `make` and `score`.
export type AnyGame = Game<any, any>;

export const GAMES: Record<GameId, AnyGame> = { tap, memory, maths, odd, bar, pop, swipe, balloon, trick };

/** The special round: played once in a match, never drawn as a normal round. */
export const SPECIAL_ID: GameId = 'trick';

/** The games a match is drawn from, which leaves out the special round. */
export const GAME_IDS: GameId[] = (Object.keys(GAMES) as GameId[]).filter((id) => id !== SPECIAL_ID);

/** Any game at all, including the special round. */
export const isGame = (id: unknown): id is GameId => typeof id === 'string' && Object.hasOwn(GAMES, id);

/** A game that can be in the normal rotation. */
export const isNormal = (id: unknown): id is GameId => GAME_IDS.includes(id as GameId);
