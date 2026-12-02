import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 개발 중에는 /api 요청을 백엔드(기본 4000번 포트)로 전달합니다.
export default defineConfig({
  plugins: [react()],
  base: './', // 정적 호스팅(하위 경로)에서도 동작하도록 상대 경로로 빌드
  server: {
    port: 5173,
    fs: { allow: ['..'] }, // 미리보기 모드가 backend/src 의 순수 JS 모듈을 재사용
    proxy: { '/api': process.env.GOREUDA_API || 'http://localhost:4000' },
  },
});
