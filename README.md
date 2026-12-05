# Antler and Arrow (working title)

A browser game for a company game day (about 15 players on Mac and Windows
laptops). Players hide as deer among computer-controlled deer and complete
missions, while hunters try to pick them out with only five bolts each.

**Current stage: playable game with sound.** Up to 20 people join a room with a
code. Deer players finish missions among the computer deer, and hunters try to
shoot the players with five bolts each. A rehearsal with real people is still to
come.

## Host a game for your group

You need [Node.js](https://nodejs.org) on the one laptop that hosts. Other
players only need a browser on the same Wi-Fi.

Install once, from this folder:

```bash
npm install --legacy-peer-deps
```

Start the game:

```bash
npm run host
```

The window prints two addresses. The host opens http://localhost:4000. Everyone
else opens the address shown after "For other players". Then:

1. The host types the host code (`afiq`) in the **Room code** box and clicks
   **Join**. **Create a room** and the practice buttons appear. Doing the same
   again hides them.
2. The host enters a name and clicks **Create a room**.
3. Others enter their name and the 4-character room code, then click **Join**.
4. The host sets hunters and missions if wanted, clicks **Start round**, and
   everyone clicks **Enter as deer** or **Enter as hunter**.
5. After each round the scoreboard appears. Click **Play next round**.

Keep the window open and the host laptop awake. Press Ctrl+C to stop. To use a
different port, set `PORT` before starting.

## Playing on a phone or iPad

Open the game's address in the phone's browser, then turn the phone sideways
(landscape). Portrait works too, but the view is narrow.

- **Left thumb:** touch and drag anywhere on the left half to move. The ring
  appears under your thumb. Keep the knob inside the ring to walk. Push it to the
  edge, or past it, to run (a dashed ring lights up). Computer deer rarely run, so
  it draws attention.
- **Right thumb:** drag anywhere on the right half to look around.
- **Buttons:** deer get **Use**, **Headbutt** and **Look**. Hunters get **Fire**, and
  aim with the dot in the middle. The pause button (top right) opens the menu, and
  **Show list** or **Hide** folds the mission list. The button the corner hint
  talks about glows.
- **Caught players:** the stick flies the camera, with arrow buttons to rise and
  sink.
- Both thumbs work at once. The page does not scroll or zoom while you play.
- **Low graphics** starts ticked on touch screens, until someone changes it in
  **Settings**.
- To try the controls on a computer, add `?touch=1` to the address
  (`http://localhost:5173/?touch=1`). `?touch=0` turns them off.
- Not yet tried on a real phone or iPad. iPhones cannot go full screen from a web
  page, so the browser's bars take some of the view. Adding the page to the Home
  Screen hides them.

## Host settings

Only the host sees these, in the lobby.

- **Hunters:** by default they are drawn at random, and everyone hunts once before
  anyone hunts twice. **Auto** is 1 hunter for up to 5 players, 2 for 6 to 10 and
  3 for 11 or more. You can set 1 to 6, and everyone else is a deer. **Draw again**
  picks a new random set.
- **Choosing by hand:** tap a player's **Deer** or **Hunter** button. The choice
  lasts for one round. **Choose at random** drops it.
- **Missions:** 0 to 6 of each task, and the **Team goal per deer** (actions the
  team needs for each deer player). The usual setup is 3, 3, 3, 2 with a goal of 8.
  Long lists may not fit in 5 minutes. Each place counts once before any counts
  twice.
- The choices are remembered in the host's browser and used for the next room.
- **Names:** a small white name floats over each hunter. Trees hide it. Deer are
  never named.

**If others cannot open the address:**

- Allow incoming connections if macOS or Windows Firewall asks.
- Check that everyone is on the same Wi-Fi, with VPNs off.
- Guest and some office networks block devices from reaching each other. Ask IT,
  or use a separate router.

Anyone on that network can open the game while it runs, so use a network you
trust. The connection is not encrypted.

## Rules

| Side | Wins when |
| --- | --- |
| Deer | The team total is full, or they knock down every hunter in the chase |
| Hunters | Every deer player is caught, the 5 minutes run out, or any hunter survives the chase |

**Missions come first for deer.** Filling the team total is how they win, and
staying hidden is how they manage it, because caught deer add nothing more.

- Each hunter has **5 bolts**. A bolt that hits a player comes back. Hitting a
  computer deer, or missing, uses it up.
- **Deer are not told how many bolts are left**, only whether hunters still have
  any.
- **Head start:** nobody can shoot for the first 20 seconds.
- There are 2 seconds between one hunter's shots.
- Trunks and rocks stop bolts. Bushes do not.
- **Caught players** watch with a free camera (W A S D, Space up, C down). Ask
  them not to give hints.
- Everyone is told when a player is caught.

### The chase

When every hunter's bolts are gone, hunters must **survive for 1 minute**. A deer
player knocks one down by galloping into them, or by pressing **F** right beside
them, facing them. The hunter is thrown clear and falls. Hunters run slower than
deer but turn faster. Missions and the round clock no longer matter once the chase
starts.

To try it alone, enter the host code and click **Practise the chase**: you start as a
deer beside a computer hunter who runs away.

### When a round ends

The round ends **the moment the clock reaches zero**, and hunters win. After a
deciding shot or knockdown it carries on for 3 seconds so everyone sees it.

Suggested for 15 people: 3 hunters and 12 deer. These settings have not been
balanced by real play. They are at the top of `src/net/room.ts` and
`src/forest/missions.ts`.

## Scoreboard and turns

| Who | Points |
| --- | --- |
| Deer | 1 for each mission action, 3 for never being shot, 3 for each hunter knocked down |
| Hunter | 4 for each player caught, 3 for never being knocked down |
| Winning side | 5 each |

- The lobby shows each person's points from the last round and their total. Once
  everyone has hunted, it says so, which is a natural point to announce a winner.
  With 5-minute rounds, 15 people need about half an hour.
- **Scores are kept by name** while the room is open. Someone who closes their tab
  can rejoin with the same name. A refresh or reconnect keeps the score too.
- Stopping the host program **erases all scores**. Take a photo of the final board.
- Someone who drops out of a round keeps points for missions and catches only. A
  round in which every deer player left does not count.
- **Reset scores** (host, two clicks) starts again, for example after a practice
  round.

The point values are at the top of `src/net/scores.ts` and have not been tried
with real players.

## The edge of the map

A wooden fence, with a bare track inside it, marks where the playing area ends.

## Sound

- Sound starts after your first click on the page.
- **Settings** in the menu has sound, volume and **Headphones**. **M** turns sound
  on or off during a round.
- You hear footsteps and hoofbeats, eating, drinking and antler rubbing nearby,
  shots from anywhere, round signals and a forest background.
- **Headphones off (default):** nothing plays for your own deer, including the
  mission chime, so a laptop speaker does not point you out. Tick the box only if
  you are really wearing headphones.
- Deer footsteps are soft and fade quickly with distance. Hunter footsteps can be
  heard by deer within about 24 metres.
- All sounds are generated by the game. There are no audio files.

## During a round

- **Team target:** 8 actions for each deer player, in 5 minutes. Caught players
  still count towards the target, and what they finished still counts too.
- **Refreshing the page** puts you back in your place.
- **If someone drops,** the computer steers their deer. After 15 seconds their
  remaining missions are removed from the team target, and a dropped hunter's
  bolts no longer count.
- **Joining late:** you wait in the lobby for the next round. Latecomers are not
  made to hunt repeatedly to catch up.
- **Esc** opens the menu. The round carries on.
- **Host leaving** passes the host role to another player. Closing the hosting
  window ends every room.

After the host code, the first screen also offers practice rounds as a deer, as a
hunter, or straight into the chase.

## Can it handle 15 players?

Measured on a MacBook with an Apple M4 Pro, with all players simulated on the same
computer:

| What | Result |
| --- | --- |
| Host: time to update a room | 0.14 ms on average, of 16.7 ms available |
| Host: 15 live connections | 20 updates a second each, at most 53 ms apart |
| Network | About 22 KB a second per player, under 3 Mbit/s from the host |
| Drawing 48 characters | About 7 ms a frame |
| First load | About 8.5 MB per player, downloaded again on refresh |

**Not measured:** real Wi-Fi, and ordinary Windows laptops. The host is very
unlikely to be the limit. Slower graphics are the main risk, because each frame
draws about 2 million triangles. Test the weakest laptop before game day.

## Low graphics

For a slower laptop, open **Settings** and tick **Low graphics**. It draws fewer pixels,
turns off shadows and thins the grass and the trees beyond the edge. Trees, rocks
and bushes inside the forest stay, so nobody gains an advantage. The game suggests
it once if drawing stays slow.

In one test on an Apple M4 Pro with 48 characters, low graphics roughly halved the
drawing time and the number of triangles. It has not been tried on a slow laptop.

## Putting it online

The game needs **one program that keeps running** (`dist-server/main.js`), because
rooms live in its memory and every player must connect to the same one.
`render.yaml` sets this up on [Render](https://render.com).

1. In Render, choose **New**, then **Blueprint**, and select this repository.
2. After the first deploy, note the service address ending in `onrender.com`.
3. In the Vercel project, remove `game1.afiqaidit.dev` from its **Domains**.
4. In Vercel's DNS records for `afiqaidit.dev`, delete anything still set for
   `game1`, then add a **CNAME** record: name `game1`, value the `onrender.com`
   address (without `https://`).
5. In Render, open the service's custom domains and click **Verify**.

- **Updates do not publish themselves.** After new code is pushed, use **Manual
  Deploy** in Render. A deploy restarts the program, which closes every room and
  erases the scores, so never deploy during a session.
- **Free plan, no charges:** do not add a payment card to the Render account.
  According to Render's documentation, free services are then suspended until the
  next month if an allowance runs out, and Render emails you when you approach a
  limit and again if you exceed it. Check usage on the Billing page. The game also
  tells players when it cannot reach the host.
- **Sleep:** a free service sleeps after 15 minutes with no traffic and takes about
  a minute to wake, so open the game a few minutes early. An open room sends a
  short message every 4 minutes to stay awake.
- **Data:** about 22 KB a second for each player during rounds. A 30-minute game
  day with 15 people is estimated at under 0.7 GB of the 5 GB included each month.
- Vercel Functions are not suitable as the code stands: new connections may reach
  different instances, and connections end at a time limit.

Once online, anyone who knows the address can open the game and join a room if
they have its code. Opening a room needs the host code.

### Host code

The default is `afiq`. It is typed in the **Room code** box, in any letter case.
Anyone who can read this code can see it. For a private one, set `HOST_PASSWORD`
on the host (in Render, under the service's environment variables). Use letters
and numbers only, 4 at most, because the box takes no more than that.

## Develop

```bash
npm run dev
```

Open http://localhost:5173. Multiplayer works across tabs on this computer.

`--legacy-peer-deps` works around an error some npm 10 versions raise while
installing the test tool.

## Missions

| Task (each deer) | Times | Where | Stand still for |
| --- | --- | --- | --- |
| Eat berries | 3 | 3 bushes with red berries | 6 s |
| Graze | 3 | 3 flower meadows | 6 s |
| Rub antlers | 3 | 3 dead trees | 3.2 s |
| Drink | 2 | The pond | 6.6 s |

Each of the 3 land tasks needs a **different place each time**. That is 11 actions
on each deer's list. The team needs **8 per deer player** (88 for 11 deer), so
quicker deer can cover for others. In automated runs, one deer walking without
pause did 8 in about 2 minutes and all 11 in about 3.

Walk to a coloured marker and press **E**. Your deer turns to face the spot, as
computer deer do. Moving cancels the activity. Markers and the list appear only on
your own screen.

Computer deer also stop to eat grass wherever they happen to be, about once a
minute each. Pressing **E** away from the markers does the same.

**Tab** closes the mission list down to its heading and opens it again. The hint
at the bottom left appears only when there is something to do where you stand.

## Controls

| Key | Action |
| --- | --- |
| W A S D or arrows | Move |
| Mouse | Look (if the mouse is not captured, hold a button and drag) |
| Shift | Run. Computer deer rarely do, so it draws attention |
| E | Eat, drink or rub antlers, depending on where you stand |
| F | Headbutt |
| Q | Look around |
| Click or Space | Hunter: shoot |
| Tab | Close or open the mission list |
| M | Sound on or off |
| Esc | Menu |

## Next stages

1. Rehearsal with all 15 players, then adjust the rules, points and sound
   levels.

## Check it

```bash
npm test
```

```bash
npm run build
```

## Layout

| Path | Contents |
| --- | --- |
| `src/forest/layout.ts` | Map: trees, rocks, pond and activity spots |
| `src/forest/mover.ts` | Movement shared by players and computer deer, and its speeds |
| `src/forest/brain.ts` | How computer deer behave |
| `src/forest/missions.ts` | Mission lists. Round length, task counts and team target are here |
| `src/forest/hud.ts` | Mission panel, progress bar and messages |
| `src/forest/game.ts` | The simulation, with no drawing code |
| `src/forest/shooting.ts` | Where a bolt goes and what it hits |
| `src/net/scores.ts` | Points, the scoreboard and whose turn it is to hunt |
| `src/audio/` | When sounds play (`director.ts`) and how they are generated (`synth.ts`) |
| `src/net/` | Rooms, lobby, messages and smoothing between updates |
| `src/server/` | The host program: web server and live connections |
| `src/client/` | Menus, connection and 3D view in the browser |
| `src/client/touch.ts` | On-screen stick and buttons for touch screens. The stick maths is in `touchMath.ts` |
| `src/forest/render/` | Model loading, scenery and animation |
| `public/assets/` | 3D models. See [CREDITS.md](public/assets/CREDITS.md) |
| `tests/` | Automated checks |

## Credits

3D models by [Quaternius](https://quaternius.com) and
[Kay Lousberg](https://www.kaylousberg.com), released under CC0. The game does
not use files from Oh Deer or any other commercial game.

Libraries: [three.js](https://threejs.org) (MIT) and
[ws](https://github.com/websockets/ws) (MIT).
