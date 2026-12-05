// 백엔드 API 클라이언트. API 키는 브라우저에 존재하지 않습니다.
// 백엔드에 연결할 수 없으면(정적 미리보기 배포 등) 미리보기 모드로 전환합니다.
import { previewApi } from './preview.js';

function clientId() {
  let id = null;
  try { id = localStorage.getItem('goreuda.client'); } catch { /* 저장 불가 */ }
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
    try { localStorage.setItem('goreuda.client', id); } catch { /* 저장 불가 */ }
  }
  return id;
}

async function request(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: { 'content-type': 'application/json', 'x-goreuda-client': clientId() },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('서버에 연결하지 못했어요. 백엔드가 실행 중인지 확인해 주세요.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || '요청을 처리하지 못했어요.');
  return data;
}

const serverApi = {
  health: () => request('/api/health'),
  search: (query, opts = {}) => request('/api/search', { method: 'POST', body: { query, ...opts } }),
  rescore: (id, weights, overrides) => request(`/api/search/${id}/rescore`, { method: 'POST', body: { weights, overrides } }),
  guide: (query, parsed) => request('/api/guide', { method: 'POST', body: { query, parsed } }),
  history: () => request('/api/history'),
  clearHistory: () => request('/api/history', { method: 'DELETE' }),
  savePreference: (category, weights) => request(`/api/preferences/${category}`, { method: 'PUT', body: { weights } }),
  saved: () => request('/api/saved'),
  save: (product) => request('/api/saved', { method: 'POST', body: { product } }),
  unsave: (id) => request(`/api/saved/${id}`, { method: 'DELETE' }),
};

// 첫 상태 확인에서 백엔드가 응답하지 않으면 미리보기 모드
let mode = null;
async function detect() {
  if (mode) return mode;
  try {
    const res = await fetch('/api/health');
    const d = await res.json();
    mode = res.ok && d.ok ? 'server' : 'preview';
  } catch {
    mode = 'preview';
  }
  return mode;
}

export const api = new Proxy({}, {
  get: (_, name) => async (...args) => ((await detect()) === 'server' ? serverApi : previewApi)[name](...args),
});
