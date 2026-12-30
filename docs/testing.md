# Strategia de testare

## Niveluri și instrumente
- **Unitate & integrare backend:** `node --test` + `fetch` nativ (`npm test`, `npm run coverage`).
  - `server/tests/auth.test.js` — register/login/logout, escaladare rol, cookie HttpOnly vs Bearer, token malformat/expirat/`alg: "none"`, lipsă `JWT_SECRET`, `INVALID_JSON`, mapări `errorHandler`, `PRAGMA` DB.
  - `server/tests/course.test.js` — constrângeri DB `CHECK` și unicitate `(code, semester, year)`.
  - `server/tests/courses-list.test.js` — filtrare, sortare (allowlist), tie-breaker `id`, paginare, plafon `limit=100`, teste negative.
  - `server/tests/courses-admin.test.js` — CRUD `ADMIN`, `401`/`403`, refuz micșorare capacitate și ștergere curs cu înscrieri active.
  - `server/tests/enrollment.test.js` — tranziții valide/invalide, alocare atomică, promovare waitlist, test negativ și **testul CON (20 cereri concurente pe 1 loc)**.
  - `server/tests/notify-simulator.test.js` — `ok`, `duplicate`, `error` (`500`), `timeout` (`delay > NOTIFY_TIMEOUT_MS`), validare payload/config; verifică faptul că eșecul notificării nu anulează promovarea.
  - `server/tests/admin-reports.test.js` — permisiuni `401`/`403`, cifre agregate (`summary`, `occupancyPercent`, `waitlistCount`), filtre și validare query.
- **E2E automatizat:** Playwright (`npm run test:e2e`, `e2e/enrollment-flow.spec.js`) pe bază izolată (`server/data/e2e.sqlite`, porturi `3100`/`5174`): autentificare → căutare → înscriere → „Înscrierile mele” → anulare.
- **Încărcare / SCL:** Artillery 2.0.34 (`npm run load`, `load/catalog.yml`), 3 niveluri + rampă de saturare, comparație `scl-before` vs indexat în `docs/capacity.md`.
- **CI:** GitHub Actions (`.github/workflows/ci.yml`) rulează instalarea, `npm run coverage` și `npm run build` pe fiecare PR și push în `main`.

## Acoperire backend (coverage)
Praguri țintă: ≥70% statements/lines, ≥60% branches.

Ultima măsurătoare locală (`npm run coverage`, înainte de merge-ul `feat/admin-reports`):
- **52/52 teste trecute**, 0 eșecuri.
- **Total:** `96.33%` line coverage, `89.01%` branch coverage, `95.03%` function coverage.
- Pe module critice: `errorHandle.js` (`100%` / `100%`), `auth.js` middleware (`98.47%` / `92.00%`), `password.js` (`100%` / `100%`), `notifySimulator.js` (`91.62%` / `82.93%`), `enrollmentService.js` (`92.05%` / `78.43%`).

*(Actualizați cifra cu output-ul final al `npm run coverage` după merge-ul `feat/admin-reports`.)*

## Excluderi justificate
- `node_modules/`, `client/dist/`, `server/data/*.sqlite` (dependențe, build, date runtime).
- `server/src/db/seed.js`, `server/src/db/masura.js`, `load/grafic.js`, `e2e/seed-e2e.mjs` (scripturi utilitare de date/măsurare).
- Fișiere de configurare (`.env.example`, `vite.config.js`, `eslint.config.js`, `playwright.config.js`).

## Lacune cunoscute și riscuri
- Ramura de servire statică `NODE_ENV=production` din `server/src/index.js` și blocul `isMainModule` nu sunt acoperite de testele unitare (verificare manuală prin `npm run build && NODE_ENV=production npm start`).
- Nu există teste unitare pentru componentele React izolate; acoperirea UI se bazează pe fluxul Playwright E2E și verificare manuală.
- `client` ESLint are o atenționare/eroare în `MyEnrollmentsPage.jsx:48` (`react-hooks/set-state-in-effect`), motiv pentru care lint-ul nu blochează încă CI-ul.
- Nu s-a testat în Safari / pe dispozitive fizice iOS.