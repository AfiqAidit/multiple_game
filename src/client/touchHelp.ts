// "How to play" for touch screens: the same rules, with buttons in place of keys.

const PARAGRAPHS = [
  ['Deer:', 'your hunger bar keeps draining and you die if it empties. Walk to a mushroom (a yellow marker floats over it), tap Use and stand still to eat. Computer deer never eat them, but graze like you can. The deer win if any of them lasts the 5 minutes.'],
  ['Hunters:', 'you have 5 bolts. Aim with the dot in the middle and tap Fire. Hit a real player and the bolt comes back; anything else uses it up. Shooting opens after 20 seconds.'],
  ['The chase:', 'when every bolt is gone, the deer hunt the hunters for 1 minute. Gallop into a hunter, or tap Headbutt right beside one.'],
] as const;

const CONTROLS = [
  ['Left thumb', 'Move. Push to the edge to run (computer deer rarely do)'],
  ['Right thumb', 'Drag to look'],
  ['Use', 'Eat a mushroom (or pretend to graze)'],
  ['Headbutt', 'Knock down a hunter in the chase'],
  ['Look', 'Look around'],
  ['Fire', 'Hunter: shoot. Keep your thumb on it and drag to aim'],
  ['Pause', 'Menu (the round carries on)'],
] as const;

/** Swaps the keyboard instructions for ones that name the on-screen buttons. */
export function useTouchHelp(): void {
  const details = [...document.querySelectorAll('details')].find(
    (d) => d.querySelector('summary')?.textContent?.trim() === 'How to play',
  );
  if (!details) return;
  const summary = details.querySelector('summary');
  const text = PARAGRAPHS.map(([lead, rest]) => {
    const p = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = lead;
    p.append(strong, ` ${rest}`);
    return p;
  });
  const list = document.createElement('dl');
  for (const [name, what] of CONTROLS) {
    const dt = document.createElement('dt');
    dt.textContent = name;
    const dd = document.createElement('dd');
    dd.textContent = what;
    list.append(dt, dd);
  }
  details.replaceChildren(...(summary ? [summary] : []), ...text, list);
}
