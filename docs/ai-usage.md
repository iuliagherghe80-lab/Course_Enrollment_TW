## Persoana C — Gherghe Iulia (Platformă, autentificare, securitate, rapoarte & E2E)

Am folosit asistentul AI pentru scheletul proiectului, autentificare, formatul unic de erori, simulatorul de notificări, rapoartele de administrare, workflow-ul CI și testul E2E Playwright. Am inspectat fiecare modificare și am verificat independent testele, coverage-ul și comportamentul în browser.

### Cazul tehnic: neconcordanță între cookie HttpOnly, CORS și startup-ul SQLite
- **Cerința:** autentificare și autorizare efective pe server, CORS configurat corect, constrângeri DB active la runtime și tratare uniformă a erorilor.
- **Intervenția agentului:** a analizat codul existent de pe `origin/main` după integrarea modulelor A și B, a identificat discrepanțele dintre auth/CORS/startup și a propus modificări țintite plus teste negative.
- **Inspecția:** s-au găsit mai multe defecte reale:
  1. `server/src/index.js` nu apela `connectDatabase()` și `createSchema()` la pornire, deci `PRAGMA foreign_keys=ON`, `WAL` și `busy_timeout=5000` nu erau active la rulare normală.
  2. `routes/auth.js` seta cookie-ul HttpOnly `auth_token`, dar `requireAuth` citea doar header-ul `Authorization: Bearer`, iar `cors()` nu avea `credentials: true`.
  3. `verifyAuthToken` apela `JSON.parse()` fără `try/catch` (token malformat → risc de `500` în loc de `401`).
  4. `express.json()` pe JSON invalid nu era mapat în formatul unic de eroare (`INVALID_JSON`, `400`).
  5. În testele noi, interogarea `PRAGMA foreign_keys` returna alt format decât `PRAGMA journal_mode` în Sequelize/SQLite (`[row]` vs `[[row]]`).
- **Remedierea:** s-au extras `createApp()` și `startServer()` în `server/src/index.js` (cu `connectDatabase()`, `createSchema()`, `credentials: true` și fallback SPA în producție), s-a adăugat suport pentru cookie în `requireAuth` + `try/catch` și verificare `alg === "HS256"` în `verifyAuthToken`, s-a mapat `SyntaxError` la `400 INVALID_JSON` și s-a completat suita de teste negative (`server/tests/auth.test.js`).
- **Rezultatul:** toate testele trec (`52/52` după integrarea simulatorului), branch coverage-ul pe `errorHandle.js` a urcat de la `23.08%` la `100%`, pe `middleware/auth.js` la `92.00%`, pe `utils/password.js` la `100%`, iar totalul backend este `96.33%` line / `89.01%` branch.