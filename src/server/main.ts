// Hosts the game for everyone on the same network: `npm run host`.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { attachImposter } from '../imposter/attach';
import { attachRush } from '../rush/attach';
import { attachGame, lanAddresses } from './attach';
import { webServer } from './web';

const port = Number(process.env.PORT) || 4000;
const files = fileURLToPath(new URL('../dist/', import.meta.url));

if (!existsSync(files)) {
  console.error('The game has not been built yet. Run: npm run host');
  process.exit(1);
}

const server = webServer(files);
const addresses = lanAddresses(port);
attachGame(server, addresses);
attachImposter(server, addresses);
attachRush(server, addresses);

server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? `Port ${port} is already in use. Close the other program, or set a different PORT.`
      : error.message,
  );
  process.exit(1);
});

server.listen(port, '0.0.0.0', () => {
  console.log('\nAntler and Arrow, Imposter and Team Rush are running. Keep this window open.\n');
  console.log(`  On this computer:  http://localhost:${port}`);
  if (addresses.length === 0) console.log('  No network found. Connect to Wi-Fi, then start again.');
  for (const address of addresses) console.log(`  For other players: ${address}   (imposter: ${address}/imposter, team rush: ${address}/rush, big screen: ${address}/screen)`);
  console.log('\nAnyone on the same network can open these while this runs. Press Ctrl+C to stop.\n');
});
