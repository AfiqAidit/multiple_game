# Team Rush: finalising the games and scoring

Working notes so the next session can carry on from here. Written 3 December 2026, updated 4 December.

**Current focus:** Team Rush only, meaning the phone page (`/rush`) and the big
screen (`/screen`). **The Imposter game is parked: leave it alone for now.**

**Priority:** make each game feel right and make the scoring good, one game at a
time, with feedback from a real person (Afiq).

## Where things stand

- Playable: 8 mini-games, Tigers against Penguins, cube pets, animated how-tos,
  live race on the TV, podium, and a QR code to join.
- All 320 automated tests passed at the last run.
- **Not yet tried on a real phone:** touch feel, QR scanning, Wi-Fi, sound.
- **Nothing is committed**, and the online Render site does not have Team Rush.
- Restart `npm run host` after any code change. The server that was started at
  1:45 on 3 December predates the QR code and three of the games.

### Run a test

```bash
npm run host
```

1. Laptop: open `http://localhost:4000/screen`, type the host code, **Open a room**.
2. Phones on the same Wi-Fi: scan the QR code.
3. **To try one game:** on the big screen click **Games**, then **Try it now**.
   One player is enough.
4. A full match needs at least 2 players, one in each team.

## Question 1: 8 games, 16, or the host chooses?

**Today:** 8 games. A match is 4, 6 or 8 rounds. No game repeats within a match,
and the next match includes the ones the last match left out.

**Built on 3 December: the host game picker and test round.**

- **Games** on the big screen's lobby: every game is a tile that can be switched
  in or out. All are in by default, and at least one must stay.
- A match draws only from the chosen games. With more rounds than games, some
  repeat, but never twice in a row.
- **Try it now** plays one test round, with as few as one player. Afterwards the
  big screen lists what each player counted and the points it earned. The results
  stay up for 2 minutes.
- A test round does not count towards "games left out of the last match".

**Recommendation for the number of games:**

1. **Finalise the current 8** with feedback.
2. **Then grow to 12.** That covers two 6-round matches with no repeat.
3. Go to 16 only if the game day needs it. Every extra game has to be built,
   balanced and tested.

### Ideas for games 9 to 16

| Idea | What players do | What is new about it |
| --- | --- | --- |
| Count the Crowd | Pets flash up for 2 seconds; pick how many of one kind there were | Memory and estimating |
| Number Rush | Tap 1 to 25 in a shuffled grid | Searching in order |
| Perfect Five | Hold a button and let go at exactly 5 seconds, with no clock shown | Sense of time |
| Trace It | Draw over a shape with a finger; closer scores more | Drawing |
| Fruit Catch | Drag a basket to catch fruit and dodge rocks | Steering |
| Beat Tap | Tap in time with a pulsing beat | Rhythm |
| Team Rocket | The rocket climbs only when most of the team taps together | **Co-operation** (a new mode) |
| Pass the Spark | Teammates take turns, one at a time, while the rest cheer | **Relay** (a new mode) |

All 8 current games are the same *mode*: everyone sprints alone and the results
are averaged. The last two ideas would add real teamwork.

## Question 2: is scoring time based, like Kahoot?

**No bonus for answering each item quickly.** Each game is a sprint in a fixed
time, so a faster player gets through more and scores more.

**How points work (streaks and cap built 3 December):**

- Player's round points = their count ÷ the game's **par** × 100. Par is a "good,
  ordinary result".
- **At most 200 points** per player per round, so one game cannot decide a match.
- **Streaks:** every 5 right in a row adds 2 to the count (Quick Maths, Odd One
  Out, Swipe Dash, Pet Pop), or 20 in Stop the Bar. A wrong answer, a bomb or a
  miss starts the run again.
- Team's round score = the **average** of its players. Match = the sum of the
  rounds. The top 3 players by total are shown.

| Game | Time | What counts | Par (= 100 pts) | Count that reaches 200 |
| --- | --- | --- | --- | --- |
| Tap Rush | 15 s | 1 per tap, up to 10 a second | 80 | out of reach (150 gives 188) |
| Memory | 30 s | Longest pattern repeated | 7 | 14 |
| Quick Maths | 30 s | +1 right, −1 wrong, streaks | 17 | 34 |
| Odd One Out | 30 s | +1 right, −1 wrong, streaks | 12 | 24 |
| Stop the Bar | 30 s or 5 hearts | A hit is 10 to 20 by closeness, streaks | 100 | 200 |
| Pet Pop | 20 s | +1 pet, −2 bomb, streaks | 21 | 42 |
| Swipe Dash | 20 s | +1 right, −1 wrong, streaks | 19 | 38 |
| Pump It | 30 s | Pumps banked; a burst balloon gives 0 | 55 | 110 |

**Still to fix:** the pars are guesses until real players have tried each game.

## Question 3: Odd One Out (redesigned, waiting for your test)

**Was:** random emoji pairs, some hard (moon and smiley faces) and some obvious
(dog and cat). Emoji also look different on iPhone and Android.

**Now (built 3 December):** our own drawn faces and the cube pets, the same on
every phone. Exactly one square differs, always in **shape** and never only in
colour, so colour-blind players are not worse off. It gets harder in steps, and
the phone shows the level:

| Level | Grids | Size | Face difference | Pet difference |
| --- | --- | --- | --- | --- |
| 1 | first 3 | 3×3 | wink, round mouth, flat mouth | tilted 24°, much smaller |
| 2 | next 4 | 4×4 | angry or arched eyebrows, open grin | facing the other way, tilted 17° |
| 3 | next 5 | 5×5 | eyes looking aside, cheeks, small smile | tilted 12°, a bit smaller |
| 4 | the rest | 6×6 | eyes aside, one eyebrow raised, cheeks, small smile | facing the other way, tilted 10°, slightly smaller |

Scoring is unchanged (+1 right, −1 wrong). **Par is now 10**, a guess.

**Tell me after trying it:**

- Which level did you reach, and what did you count?
- Is any kind of difference too easy or unfair on your phone?
- Is 6×6 too small to see comfortably?

The settings are the `STEPS` table in `src/rush/games/odd.ts`; the drawings are in
`src/rush/art.ts`.

## Teams: the host chooses 2, 3 or 4 (built 4 December)

- **Teams:** Tigers (red), Penguins (blue), Pandas (green), Pigs (pink). The host
  picks how many next to the rounds setting. The default stays 2.
- **Balancing:** the smallest team gets the next player. **Shuffle teams** deals
  everyone out evenly, and changing the number of teams deals everyone out again.
  The **⇄** button moves a player to the next team.
- **Fairness:** a team's score is still the average of its players. Every team
  needs at least one player, so 4 teams need at least 4 players.
- **TV:** camps in two columns with the QR code between them, and up to four
  lanes on the race track.
- **Mascots:** four pets are taken as team mascots, so players choose from 20.
- A winner is the highest total. If the top teams are level it is a draw.
- With about 14 people: 2 teams of 7, 3 teams of about 5, 4 teams of 3 or 4.

## Special round: "Trick Button" (built 4 December, not yet tried on real phones)

Inspired by the trick levels of *Pressing Under Pressure* by Donitz (itch.io). The
rules and tricks below are our own.

**Placement and trigger**

- Plays **once per match**, as an extra round in the last third. It does not use
  up one of the 4, 6 or 8 rounds.
- The host switches it on or off under **Games** ("Surprise round"; default on,
  remembered with the other host settings). Under that tile, **Try it now** plays
  it once as a test round (one player is enough).
  **Still open:** a "Play it now" button that starts it in the middle of a match.
  Not built; the order and the 4, 6, 8 rounds would need more thought.
- **No animated how-to**, since that would give the trick away. The intro says
  "Special round: read every line carefully!"
- Because a trick only works once, it is not in the normal rotation.

**How it runs (about 30 s plus intro and results)**

1. **Remember this (6 s):** 2 rules appear, such as "If you see 🍎, PRESS".
2. **Five steps, about 4 s each:** a line of text and sometimes an icon. Press, do
   not press, press twice or hold before the timer runs out.
3. The rules never come back. Remembering them is the game. The first step is
   always an easy one.

**Pool of tricks (5 picked at random for each match, at most 2 memory rules)**

| Trick | Rule you were told | A later step shows | Right answer |
| --- | --- | --- | --- |
| Icon beats words | If you see 🍎, press | "DO NOT PRESS" with 🍎 | Press |
| Words with no icon | If you see 🍎, press | "DO NOT PRESS" with no icon | Don't press |
| Plain instruction | none | "PRESS!" | Press |
| Double press | If you see ⭐, press twice | "Press once" with ⭐ | Press twice |
| Wrong icon | If you see 🍎, press | 🍐 and "PRESS" | Don't press |
| Reversal | After 🔄, do the opposite | 🔄, then "PRESS" | Don't press |
| Fake countdown | none | "3, 2, 1" that stops on 1, then "PRESS NOW" | Press only at "PRESS NOW" |
| Do nothing | If the button shakes, do nothing | "PRESS!" and the button shakes | Don't press |
| Hold, don't tap | If you see ⏳, hold for 2 s | ⏳ and "PRESS" | Hold |
| Own team's icon | Tigers press on 🐯, Penguins on 🐧 (and so on) | 🐯 | Press for Tigers only |

Colour rules (for example "press when the button turns red") are allowed: Afiq
says nobody in the group is colour-blind.

**What was built (and where)**

- The rules and tricks: `src/rush/games/trick.ts`. The pool has 13 tricks (the 10
  above, with "Icon beats words" and "Words with no icon" as two, plus *Wrong icon*
  using the pear, a **red button** rule, and "PRESS TWICE" and "HOLD" given in
  words). Each match tells **two rules** from 8 (apple, pear, star, hourglass,
  turning arrows, shaking button, red button, own team's pet). Step 1 is always a
  plain "PRESS!", each told rule is tested at least once, and two more steps come
  from the tricks that need no rule or only the told ones.
- **One right answer:** `decide()` works the answer out from what a step shows and
  the rules told, so rules cannot clash (a test checks 400 seeds with 2, 3 and 4
  teams). The own-team trick shows the mascot of a team that is playing, and only
  that team presses; the room scores each player from their own team.
- **Anti-cheat:** the phone sends only 5 numbers: 0 nothing, 1 press, 2 twice,
  3 hold, 4 anything that can never be right (too early, three taps). The room
  re-scores them with `make(seed, teams)` and `score(puzzle, acts, team)`.
- Pictures are our own drawn SVGs (`trickIcon` in `src/rush/art.ts`) and the cube
  pets, so they look the same on every phone.
- Phone screen: `src/rush/play/trick.ts`. Timings: 6 s remember, 5 steps of 4 s, one
  spare second (27 s in all). A press shorter than 1.2 s is a press, longer is a
  hold. The space bar works on a laptop.
- In the room: `specialSlot()` and `withSpecial()` in `src/rush/room.ts` put it
  among the normal rounds. It is **not** in `GAME_IDS`, so `lineup()` and the game
  picker never draw it as a normal round. The 4 s intro and `DOUBLE POINTS` come
  from `special` in the game definition. "Round 3 of 6" counts only normal rounds.

**To test on a real phone**

1. Is 4 s a step too short or too long? Is a 1.2 s hold right?
2. Is the "Remember!" screen long enough at 6 s?
3. Do the colours and pictures read well in a bright room (apple and pear in
   particular)?
4. Is 200 points for 4 right (and a cap of 400 for a perfect run) too much for one
   round? Par is 4 and is only a guess.
5. Does a double tap register? The two presses must come within the same step.

**Scoring (decided: it must be rewarding; built)**

- **Double points.** Scored like any round, then doubled. The cap for this round is
  **400** instead of 200. The TV shows "DOUBLE POINTS".
- **+100 for a perfect run** (all 5 steps right). With par 4 a perfect run (count
  7) is 350 + 100, which the cap brings to 400. Four right and one wrong (count 3)
  is 150, and a count of 4 is 200.
- +1 for each right step, −1 for a wrong one; the 5-in-a-row bonus applies.
- Teams are still averaged.
- The server checks it: the phone sends what the player did in each step and the
  room works out the right answers from the same seed.

## Finalising each game: the feedback loop

One game at a time: change it → Afiq plays it on a phone (**Games**, then **Try
it now**) → fill in its row → adjust → mark it **final**. Note the counts shown on
the big screen after each try, to set a fair par.

| Game | Fun (1–5) | Too easy / right / too hard | Too short / right / too long | Score feels fair? | Notes | Verdict (keep / change / drop) |
| --- | --- | --- | --- | --- | --- | --- |
| Odd One Out | | | | | Redesigned 3 Dec; please test | |
| Tap Rush | | | | | | |
| Memory | | | | | | |
| Quick Maths | | | | | | |
| Stop the Bar | | | | | Now 5 hearts instead of 5 tries; please test | |
| Pet Pop | | | | | | |
| Swipe Dash | | | | | | |
| Pump It | | | | | | |

**What to watch in each, with today's settings:**

| Game | Watch for | Current setting |
| --- | --- | --- |
| Tap Rush | Tired thumbs; is it just mashing? | 15 s |
| Memory | Is the flashing too slow or fast? Is a replay after a mistake annoying? | 0.38 s lit, 0.16 s gap; starts at 2 |
| Quick Maths | Does it get harder at a good rate? | Add and subtract first, × later |
| Stop the Bar | Are 5 hearts right? Is the speed-up fair? Does it respond the instant you tap? | 5 hearts, 30 s; speeds up and the zone shrinks over 12 tries; 0.6 s between tries |
| Pet Pop | Too frantic or too slow? | Pets stay 1.2 s, falling to about 0.75 s; about 1 in 5 is a bomb |
| Swipe Dash | Do swipes register on your phone? | About 3 in 10 arrows are red after the first 4; 34 px swipe |
| Pump It | Is the risk exciting? | Bursts between the 4th and 30th pump; unbanked pumps are kept at time-up |

Between games: 6 s how-to, 7 s round result.

## Decisions waiting for Afiq

| Decision | Recommendation | Choice |
| --- | --- | --- |
| How many games to aim for (8, 12, 16) | 12 | |
| Host game picker and test mode | Yes | **Yes, built 3 December** |
| Scoring: sprint, sprint with streaks, or Kahoot style | Streaks | **Streaks, built 3 Dec** |
| Cap a player's round at 200 points | Yes | **Yes, built 3 Dec** |
| Odd One Out with our own drawings, or only the hard emoji | Own drawings | **Own drawings, built 3 Dec** |
| Which new games from the list | Choose after the first 8 are final | |
| Custom number of teams | 2 to 4 | **Yes, 2 to 4 (built 4 Dec)** |
| Bonus round with a trick button | Once per match, double points | **Yes, built 4 Dec** |
| Bonus round trigger | Switch under Games | **Switch built 4 Dec**; "Play it now" button still open |

## Order of work

1. ~~Host game picker and test mode.~~ Done.
2. Odd One Out redesign: **built, waiting for Afiq's test.**
3. ~~Scoring changes: streak bonus and round cap.~~ Done, plus 5 hearts in Stop the Bar.
3a. ~~Teams 2 to 4.~~ Done 4 December. Tried with 11 simulated players on 2, 3 and 4 teams; not yet on real phones.
3b. ~~Trick Button special round.~~ Built 4 December (see above); tried only in the browser with simulated players. Needs a test on real phones.
4. The other seven games, one at a time, with feedback.
5. New games up to the chosen number.
6. A rehearsal with a real group, then set the pars from real results.

## Notes for whoever continues

| What | Where |
| --- | --- |
| A game's rules and scoring (`make`, `clean`, `score`, `par`, `max`) | `src/rush/games/<game>.ts` |
| Game list and ids | `src/rush/games/index.ts`, `src/rush/games/types.ts` |
| A game's phone screen | `src/rush/play/<game>.ts`, registered in `src/rush/main.ts` |
| Animated how-to | `src/rush/demo.ts` and `src/rush/style.css` |
| Match flow, timings, line-up (`lineup()`) | `src/rush/room.ts` |
| Team and player points | `src/rush/teams.ts` |
| Settings sent by the host (`ROUND_CHOICES`, `surprise`) | `src/rush/protocol.ts` |
| The special round (rules, tricks, scoring) | `src/rush/games/trick.ts`, `src/rush/play/trick.ts` |
| Big screen and host controls | `src/rush/screen.ts` |
| Tests (the `best()` helper must know every game) | `tests/rush.test.ts` |

- **Picker:** the chosen ids are in the room settings (`Settings.games`), and a
  `test` message starts a one-game round. See `parseSettings` and `lineup()`.
- **Scoring must stay checkable:** the phone sends what the player did and the
  server scores it again from the same puzzle. Keep new rules inside `score()`.
- **Check changes with** `npm run typecheck`, `npm test` and `npm run build`.
  A build replaces `dist/`, which a running `npm run host` serves.
- **Ask before** committing, pushing or installing anything. Commits use the
  repository's own Git email setting. The GitHub repository is public.
