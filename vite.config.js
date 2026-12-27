import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { canConnect } from './src/lib/config';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (mode === 'deployment' && !canConnect(env.VITE_SUPABASE_URL?.trim(), env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim())) {
    throw new Error('배포 전에 Supabase URL과 공개용 키를 환경변수에 입력해 주세요.');
  }
  return {
    base: './',
    plugins: [react()],
    build: { rollupOptions: { output: { manualChunks: { supabase: ['@supabase/supabase-js'] } } } },
  };
});
