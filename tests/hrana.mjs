// Máy chủ Turso thu nhỏ để kiểm thử: hiểu phần giao thức /v2/pipeline mà app dùng, chạy trên SQLite có sẵn trong Node.

import { DatabaseSync } from 'node:sqlite';

const decode = (a) => (a.type === 'null' ? null : a.type === 'integer' ? Number(a.value) : a.type === 'blob' ? Buffer.from(a.base64, 'base64') : a.value);
const encode = (v) => (v === null ? { type: 'null' } : typeof v === 'number' ? { type: 'integer', value: String(v) } : v instanceof Uint8Array ? { type: 'blob', base64: Buffer.from(v).toString('base64').replace(/=+$/, '') } : { type: 'text', value: v });

export function createHrana({ token = 'test-token' } = {}) {
  const db = new DatabaseSync(':memory:');
  const exec = ({ sql, args = [] }) => {
    const q = db.prepare(sql);
    const params = args.map(decode);
    const cols = q.columns();
    if (cols.length) return { cols: cols.map((c) => ({ name: c.name })), rows: q.all(...params).map((r) => cols.map((c) => encode(r[c.name]))), affected_row_count: 0 };
    return { cols: [], rows: [], affected_row_count: Number(q.run(...params).changes) };
  };
  const batch = ({ steps }) => {
    const results = [];
    const errors = [];
    const holds = (c) => !c || (c.type === 'not' ? !holds(c.cond) : c.type === 'ok' ? !!results[c.step] : false);
    steps.forEach((s, i) => {
      results[i] = null;
      errors[i] = null;
      if (!holds(s.condition)) return;
      try {
        results[i] = exec(s.stmt);
      } catch (err) {
        errors[i] = { message: err.message, code: 'SQLITE_ERROR' };
      }
    });
    return { step_results: results, step_errors: errors };
  };
  const handle = (auth, body) => {
    if (auth !== `Bearer ${token}`) return { status: 401, json: { error: 'Unauthorized' } };
    const results = body.requests.map((r) => {
      try {
        return { type: 'ok', response: { type: r.type, ...(r.type === 'close' ? {} : { result: r.type === 'batch' ? batch(r.batch) : exec(r.stmt) }) } };
      } catch (err) {
        return { type: 'error', error: { message: err.message, code: 'SQLITE_ERROR' } };
      }
    });
    return { status: 200, json: { baton: null, base_url: null, results } };
  };
  const fetchImpl = async (url, init) => {
    const r = handle(init.headers.Authorization, JSON.parse(init.body));
    return new Response(JSON.stringify(r.json), { status: r.status });
  };
  return { db, handle, fetchImpl };
}
