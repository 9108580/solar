import { defineConfig, loadEnv, transformWithEsbuild } from 'vite';

// Existing quote components contain JSX in .js files. Keep their import paths stable.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'REACT_APP_');
  return {
    plugins: [{
      name: 'solar-jsx',
      enforce: 'pre',
      transform(source, id) {
        if (!/\/src\/.*\.js$/.test(id)) return;
        return transformWithEsbuild(source, id, { loader: 'jsx', jsx: 'automatic' });
      },
    }],
    optimizeDeps: { esbuildOptions: { loader: { '.js': 'jsx' } } },
    define: {
      'process.env.PUBLIC_URL': JSON.stringify(''),
      'process.env.REACT_APP_SUPABASE_URL': JSON.stringify(env.REACT_APP_SUPABASE_URL || ''),
      'process.env.REACT_APP_SUPABASE_ANON_KEY': JSON.stringify(env.REACT_APP_SUPABASE_ANON_KEY || ''),
    },
    build: {
      outDir: 'build',
      sourcemap: false,
      rollupOptions: { output: {
        hashCharacters: "hex",
        entryFileNames: 'static/js/main.[hash].js',
        chunkFileNames: 'static/js/[name].[hash].chunk.js',
        assetFileNames: 'static/[ext]/[name].[hash][extname]',
      } },
    },
  };
});
