// app.js — DuckDB-WASM query dashboard
// Fetches a hardcoded .duckdb file and provides a read-only SQL query interface.

import * as duckdb from 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.33.1-dev45.0/+esm';

// === Configuration ===
const DB_PATH = './data/universe.duckdb';

// === DOM refs ===
const statusEl = document.getElementById('status');
const schemaEl = document.getElementById('schema');
const runBtn = document.getElementById('run-btn');
const resultsWrap = document.getElementById('results-wrap');
const resultsTable = document.getElementById('results');
const queryMeta = document.getElementById('query-meta');
const editor = document.getElementById('editor');

let conn = null;

function setStatus(msg, kind) {
  statusEl.textContent = msg;
  statusEl.className = 'status ' + kind;
}

async function init() {
  try {
    setStatus('Initializing DuckDB-WASM...', 'loading');
    const bundles = duckdb.getJsDelivrBundles();
    const bundle = await duckdb.selectBundle(bundles);
    const worker_url = URL.createObjectURL(
      new Blob([`importScripts("${bundle.mainWorker}");`], { type: 'text/javascript' })
    );
    const worker = new Worker(worker_url);
    const logger = new duckdb.ConsoleLogger();
    const db = new duckdb.AsyncDuckDB(logger, worker);
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    URL.revokeObjectURL(worker_url);

    setStatus(`Fetching ${DB_PATH}...`, 'loading');
    const res = await fetch(DB_PATH);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${DB_PATH}. Make sure you're serving the directory over HTTP, not opening the HTML directly with file://`);
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    await db.registerFileBuffer('universe.duckdb', buf);

    // Open the registered file as the default database in read-only mode.
    // This sidesteps the ATTACH+USE multi-statement pattern, which fails in duckdb-wasm.
    await db.open({ path: 'universe.duckdb', accessMode: duckdb.DuckDBAccessMode.READ_ONLY });
    conn = await db.connect();

    const tables = await conn.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema='main' ORDER BY table_name`
    );
    const tableNames = tables.toArray().map(r => r.table_name);
    schemaEl.style.display = 'block';
    schemaEl.innerHTML = '<strong>Tables:</strong> ' + (tableNames.length
      ? tableNames.map(n => `<span class="table-name" data-table="${n}">${n}</span>`).join(', ')
      : '(none)');
    schemaEl.querySelectorAll('.table-name').forEach(el => {
      el.addEventListener('click', () => {
        editor.value = `SELECT * FROM ${el.dataset.table} LIMIT 100;`;
      });
    });

    runBtn.disabled = false;
    setStatus(
      `Database ready (${(buf.length / 1024 / 1024).toFixed(2)} MB, ${tableNames.length} tables). Read-only mode.`,
      'ready'
    );
  } catch (e) {
    console.error(e);
    setStatus('Init error: ' + e.message, 'error');
  }
}

window.runQuery = async function () {
  if (!conn) {
    setStatus('Database not ready yet.', 'error');
    return;
  }
  const sql = editor.value.trim();
  if (!sql) return;

  // Strip comments before checking for blocked keywords.
  const lower = sql
    .toLowerCase()
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const blocked = /\b(insert|update|delete|drop|create|alter|attach|detach|copy|export|pragma|truncate|replace|load|install)\b/;
  if (blocked.test(lower)) {
    setStatus('Only read-only SELECT/WITH queries are allowed.', 'error');
    return;
  }

  queryMeta.textContent = 'Running...';
  const start = performance.now();
  try {
    const result = await conn.query(sql);
    const elapsed = (performance.now() - start).toFixed(0);
    const rows = result.toArray();
    const fields = result.schema.fields.map(f => f.name);

    const escape = s => s.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
    let html = '<thead><tr>' + fields.map(f => `<th>${escape(f)}</th>`).join('') + '</tr></thead><tbody>';
    const display = rows.slice(0, 1000);
    for (const row of display) {
      html += '<tr>' + fields.map(f => {
        const v = row[f];
        const s = v === null || v === undefined
          ? '∅'
          : (typeof v === 'bigint' ? v.toString() : String(v));
        return `<td>${escape(s)}</td>`;
      }).join('') + '</tr>';
    }
    html += '</tbody>';
    resultsTable.innerHTML = html;
    resultsWrap.style.display = 'block';
    queryMeta.textContent =
      `${rows.length} row${rows.length === 1 ? '' : 's'} in ${elapsed}ms` +
      (rows.length > 1000 ? ' (showing first 1000)' : '');
    setStatus('Query successful.', 'ready');
  } catch (e) {
    queryMeta.textContent = '';
    setStatus('Query error: ' + e.message, 'error');
  }
};

editor.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    if (!runBtn.disabled) window.runQuery();
  }
});

init();
