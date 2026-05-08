# Universe Query Explorer

A fully client-side, read-only SQL dashboard for a DuckDB database file. Everything runs in the browser via [DuckDB-WASM](https://duckdb.org/docs/api/wasm/overview) — no backend, no server-side logic.

## Project structure

```
duckdb-dashboard/
├── index.html      # Page markup
├── styles.css      # Styling
├── app.js          # DuckDB-WASM initialization + query logic
├── data/
│   └── universe.duckdb   # Your database file (drop it here)
└── README.md
```

## How it works

1. The browser loads `index.html`, which loads `app.js` as an ES module.
2. `app.js` imports DuckDB-WASM from jsDelivr (CDN), initializes a worker, and `fetch()`es `./data/universe.duckdb` from the same origin.
3. The fetched bytes are registered with DuckDB and opened as the default database in read-only mode.
4. The user types SQL in the textarea and runs it; results render into an HTML table.

The `.duckdb` file lives entirely in browser memory after fetch — there's no path back to disk, so "read-only" is enforced both by the DuckDB engine (`accessMode: READ_ONLY`) and by the architecture itself.

## Running locally

You **cannot** open `index.html` directly with `file://` — browsers block `fetch()` from `file://` origins for security. You need a static HTTP server. Pick whichever is convenient:

### Python (zero install on most machines)

```bash
cd duckdb-dashboard
python3 -m http.server 8000
```

Then open <http://localhost:8000/> in your browser.

### Node.js

```bash
cd duckdb-dashboard
npx serve .
```

### VS Code

Install the "Live Server" extension, right-click `index.html` → "Open with Live Server".

## Replacing the database

Drop your `.duckdb` file into the `data/` directory and name it `universe.duckdb`. Or, change the `DB_PATH` constant at the top of `app.js`:

```js
const DB_PATH = './data/your-file.duckdb';
```

## Notes on file size

- Files up to ~50MB load comfortably. 8–10MB (your target) is well within range.
- The browser fetches the entire file into memory. There's no streaming or partial reads.
- The DuckDB-WASM runtime itself is ~5MB on first load (then cached by the browser).

## Read-only enforcement

Three layers, in order of strength:

1. **`db.open({ accessMode: READ_ONLY })`** — DuckDB's engine refuses any write.
2. **In-memory only** — even if a write succeeded, it would never reach the file on disk.
3. **Client-side regex blocklist** in `app.js` rejects `INSERT`, `UPDATE`, etc. before they reach the engine, for clearer error messages. Cosmetic, not security.

A user with devtools can run any query they like against their in-memory copy, but they cannot affect the source file or other users' sessions.

## Dependencies

The only runtime dependency is DuckDB-WASM, loaded from `cdn.jsdelivr.net` at runtime. If your network blocks jsDelivr, you'll need to self-host the `@duckdb/duckdb-wasm` bundle and update the import URL in `app.js`.
