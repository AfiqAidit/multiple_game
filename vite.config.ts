import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Short addresses for the extra games. */
const PAGES: Record<string, string> = { '/imposter': '/imposter.html', '/rush': '/rush.html', '/screen': '/screen.html' };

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
      const { attachImposter } = (await server.ssrLoadModule(
        '/src/imposter/attach.ts',
      )) as typeof import('./src/imposter/attach');
      const { attachRush } = (await server.ssrLoadModule(
        '/src/rush/attach.ts',
      )) as typeof import('./src/rush/attach');
      const stop = [attachGame(server.httpServer), attachImposter(server.httpServer), attachRush(server.httpServer)];
      server.httpServer.once('close', () => stop.forEach((fn) => fn()));
      // The same short addresses as the hosted game.
      server.middlewares.use((request, _response, next) => {
        const page = PAGES[request.url?.split('?')[0] ?? ''];
        if (page) request.url = page;
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [gameServer()],
  build: {
    // The 3D library is large; it loads once from the host computer.
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        imposter: resolve(__dirname, 'imposter.html'),
        rush: resolve(__dirname, 'rush.html'),
        screen: resolve(__dirname, 'screen.html'),
      },
    },
  },
});
