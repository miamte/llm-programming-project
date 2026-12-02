// 검색 기록 · 사용자 취향(가중치) 저장소 (SQLite, Node 내장 node:sqlite)
// 로그인 없이 브라우저마다 발급되는 익명 clientId 로 구분합니다.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function openStore(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS searches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id TEXT NOT NULL,
      query TEXT NOT NULL,
      parsed_json TEXT,
      result_count INTEGER,
      top_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_searches_client ON searches(client_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS preferences (
      client_id TEXT NOT NULL,
      category TEXT NOT NULL,
      weights_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (client_id, category)
    );
    CREATE TABLE IF NOT EXISTS saved_products (
      client_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      product_json TEXT NOT NULL,
      saved_at TEXT NOT NULL,
      PRIMARY KEY (client_id, product_id)
    );
  `);

  const now = () => new Date().toISOString();
  return {
    addSearch(clientId, { query, parsed, resultCount, top }) {
      db.prepare('INSERT INTO searches (client_id, query, parsed_json, result_count, top_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(clientId, query, JSON.stringify(parsed), resultCount, JSON.stringify(top ?? []), now());
      // 사용자당 최근 100개만 보관
      db.prepare('DELETE FROM searches WHERE client_id = ? AND id NOT IN (SELECT id FROM searches WHERE client_id = ? ORDER BY id DESC LIMIT 100)').run(clientId, clientId);
    },
    listSearches(clientId, limit = 20) {
      return db.prepare('SELECT id, query, parsed_json, result_count, top_json, created_at FROM searches WHERE client_id = ? ORDER BY id DESC LIMIT ?')
        .all(clientId, limit)
        .map((r) => ({ id: r.id, query: r.query, parsed: JSON.parse(r.parsed_json || 'null'), resultCount: r.result_count, top: JSON.parse(r.top_json || '[]'), createdAt: r.created_at }));
    },
    deleteSearches(clientId) {
      db.prepare('DELETE FROM searches WHERE client_id = ?').run(clientId);
    },
    getPreferences(clientId) {
      const rows = db.prepare('SELECT category, weights_json FROM preferences WHERE client_id = ?').all(clientId);
      return Object.fromEntries(rows.map((r) => [r.category, JSON.parse(r.weights_json)]));
    },
    setPreference(clientId, category, weights) {
      db.prepare('INSERT INTO preferences (client_id, category, weights_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(client_id, category) DO UPDATE SET weights_json = excluded.weights_json, updated_at = excluded.updated_at')
        .run(clientId, category, JSON.stringify(weights), now());
    },
    listSaved(clientId) {
      return db.prepare('SELECT product_json, saved_at FROM saved_products WHERE client_id = ? ORDER BY saved_at DESC').all(clientId)
        .map((r) => ({ ...JSON.parse(r.product_json), savedAt: r.saved_at }));
    },
    saveProduct(clientId, product) {
      db.prepare('INSERT OR REPLACE INTO saved_products (client_id, product_id, product_json, saved_at) VALUES (?, ?, ?, ?)')
        .run(clientId, product.id, JSON.stringify(product), now());
    },
    removeSaved(clientId, productId) {
      db.prepare('DELETE FROM saved_products WHERE client_id = ? AND product_id = ?').run(clientId, productId);
    },
    close() { db.close(); },
  };
}
