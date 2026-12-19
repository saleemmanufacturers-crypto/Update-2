import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'disable-vite-client-ws',
      apply: 'serve',
      transform(code, id) {
        if (id.includes('/vite/dist/client/client.mjs')) {
          return code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR WebSocket disabled */',
            )
            .replace(
              'await wsTransport.disconnect();',
              '/* HMR disconnect disabled */',
            )
            .replace(
              'wsTransport.send(data);',
              '/* HMR send disabled */',
            )
            .replace(
              'throw new Error("send was called before connect");',
              'return;',
            )
            .replace(
              'throw new Error("invoke was called before connect");',
              'return;',
            );
        }
      },
    },
  ],
  server: {
    port: 3000,
    host: '0.0.0.0',
    allowedHosts: true,
    hmr: false,
    ws: false,
  },
});
