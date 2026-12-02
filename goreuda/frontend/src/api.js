// 백엔드 API 클라이언트. API 키는 브라우저에 존재하지 않습니다.
function clientId() {
  let id = localStorage.getItem('goreuda.client');
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
    localStorage.setItem('goreuda.client', id);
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

export const api = {
  health: () => request('/api/health'),
  search: (query, opts = {}) => request('/api/search', { method: 'POST', body: { query, ...opts } }),
  rescore: (id, weights, overrides) => request(`/api/search/${id}/rescore`, { method: 'POST', body: { weights, overrides } }),
  history: () => request('/api/history'),
  clearHistory: () => request('/api/history', { method: 'DELETE' }),
  savePreference: (category, weights) => request(`/api/preferences/${category}`, { method: 'PUT', body: { weights } }),
  saved: () => request('/api/saved'),
  save: (product) => request('/api/saved', { method: 'POST', body: { product } }),
  unsave: (id) => request(`/api/saved/${id}`, { method: 'DELETE' }),
};
