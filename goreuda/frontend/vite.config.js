import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 개발 중에는 /api 요청을 백엔드(기본 4000번 포트)로 전달합니다.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': process.env.GOREUDA_API || 'http://localhost:4000' },
  },
});
