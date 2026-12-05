// A tiny way to build page elements. Text is only ever added as text, never as
// HTML, because names and clues come from other people.
export type Child = Node | string | null | false | undefined;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, unknown>> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value as EventListener);
    else if (key in el) (el as unknown as Record<string, unknown>)[key] = value;
    else el.setAttribute(key, String(value));
  }
  for (const child of children) if (child) el.append(child);
  return el;
}

let toastTimer = 0;

/** A short message at the bottom of the page. */
export function toast(text: string): void {
  document.getElementById('toast')?.remove();
  document.body.append(h('div', { id: 'toast', role: 'alert' }, text));
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => document.getElementById('toast')?.remove(), 3500);
}
