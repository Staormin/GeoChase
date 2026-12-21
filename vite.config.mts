import { fileURLToPath, URL } from 'node:url';
import Vue from '@vitejs/plugin-vue';
// Plugins
import AutoImport from 'unplugin-auto-import/vite';
import Fonts from 'unplugin-fonts/vite';
import Components from 'unplugin-vue-components/vite';
// Utilities
import { defineConfig } from 'vite';
import istanbul from 'vite-plugin-istanbul';
import Layouts from 'vite-plugin-vue-layouts-next';
import Vuetify, { transformAssetUrls } from 'vite-plugin-vuetify';
import { VueRouterAutoImports } from 'vue-router/unplugin';
import VueRouter from 'vue-router/vite';

// https://vitejs.dev/config/
// `--mode e2e` builds the production bundle the end-to-end tests run against.
export default defineConfig(({ mode }) => ({
  // Base public path when served in production. Required for GitHub Pages under a project subpath.
  base: '/GeoChase/',
  plugins: [
    VueRouter({
      dts: 'src/typed-router.d.ts',
    }),
    Layouts(),
    AutoImport({
      imports: [
        'vue',
        VueRouterAutoImports,
        {
          pinia: ['defineStore', 'storeToRefs'],
        },
      ],
      dts: 'src/auto-imports.d.ts',
      eslintrc: {
        enabled: true,
      },
      vueTemplate: true,
    }),
    Components({
      dts: 'src/components.d.ts',
    }),
    Vue({
      template: { transformAssetUrls },
    }),
    // https://github.com/vuetifyjs/vuetify-loader/tree/master/packages/vite-plugin#readme
    Vuetify({
      autoImport: true,
      styles: {
        configFile: 'src/styles/settings.scss',
      },
    }),
    Fonts({
      fontsource: {
        families: [
          {
            name: 'Roboto',
            weights: [100, 300, 400, 500, 700, 900],
            styles: ['normal', 'italic'],
          },
        ],
      },
    }),
    // Only for coverage runs: the plugin turns source maps on in every build it takes part in.
    process.env.VITE_COVERAGE === 'true' &&
      istanbul({
        include: 'src/*',
        exclude: ['node_modules', 'tests'],
        extension: ['.ts', '.vue'],
        requireEnv: true, // Only instrument when VITE_COVERAGE=true
        forceBuildInstrument: true, // Also instrument in build mode
      }),
    mode === 'e2e' && {
      // Every test loads the whole app in a fresh browser: compressing the same files for each
      // test costs more CPU than sending them uncompressed over localhost.
      name: 'e2e-uncompressed-preview',
      configurePreviewServer(server) {
        server.middlewares.use((request, _response, next) => {
          delete request.headers['accept-encoding'];
          next();
        });
      },
    },
  ],
  optimizeDeps: {
    exclude: ['vuetify', 'vue-router', 'vue-router/experimental'],
  },
  define: {
    'process.env': {},
    // Keeps the component references the end-to-end tests read the map through.
    ...(mode === 'e2e' ? { __VUE_PROD_DEVTOOLS__: 'true' } : {}),
  },
  build: {
    sourcemap: mode !== 'e2e',
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('src', import.meta.url)),
    },
    extensions: ['.js', '.json', '.jsx', '.mjs', '.ts', '.tsx', '.vue'],
  },
  server: {
    port: 3000,
  },
}));
