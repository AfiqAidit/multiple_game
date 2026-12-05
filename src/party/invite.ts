// Where phones should go to join a party game. The host often opens the page as
// "localhost", which only that computer can reach, so the network address is used.

/** Whether a page at this host name can only be opened on this computer. */
export const onlyThisComputer = (hostname: string) =>
  hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.localhost');

/** Home and office networks first; virtual and VPN adapters tend to use the rest. */
function likelihood(address: string): number {
  const { hostname } = new URL(address);
  return hostname.startsWith('192.168.') ? 0 : hostname.startsWith('10.') ? 1 : 2;
}

/** Web addresses other devices could use, the most likely first. Empty if there are none. */
export function reachable(page: { origin: string; hostname: string }, network: string[]): string[] {
  if (!onlyThisComputer(page.hostname)) return [page.origin];
  return [...network].sort((a, b) => likelihood(a) - likelihood(b));
}

/** What a QR code holds: a game's page, such as `/rush`, with the room code filled in. */
export const joinUrl = (base: string, page: string, code: string) => `${base}${page}?code=${encodeURIComponent(code)}`;

/** The same page, short enough to type. */
export const typedAddress = (base: string, page: string) => `${base.replace(/^https?:\/\//, '')}${page}`;

/** The room code in an invitation link, or null if there is none worth using. */
export function invitedCode(search: string): string | null {
  const code = new URLSearchParams(search).get('code')?.trim().toUpperCase() ?? '';
  return /^[A-Z0-9]{4}$/.test(code) ? code : null;
}
