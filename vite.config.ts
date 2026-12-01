import { defineConfig, type Plugin } from 'vite';

/** Runs the multiplayer rooms inside `npm run dev`, so one command is enough. */
function gameServer(): Plugin {
  return {
    name: 'game-server',
    apply: 'serve',
    async configureServer(server) {
      if (!server.httpServer || process.env.VITEST) return;
      const { attachGame } = (await server.ssrLoadModule(
        '/src/server/attach.ts',
      )) as typeof import('./src/server/attach');
      const stop = attachGame(server.httpServer);
      server.httpServer.once('close', stop);
    },
  };
}

export default defineConfig({
  plugins: [gameServer()],
  build: {
    // The 3D library is large; it loads once from the host computer.
    chunkSizeWarningLimit: 900,
  },
});
