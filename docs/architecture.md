# Arhitectura sistemului

## Stack și mod de rulare
- **Backend:** Node.js 22 LTS (ESM), Express 5 REST API (`server/src/index.js`).
- **Persistență:** Sequelize 6 peste SQLite (`WAL`, `PRAGMA foreign_keys=ON`, `PRAGMA busy_timeout=5000`).
- **Frontend:** React 19 + Vite + React Router (`client/src`). În `NODE_ENV=production`, serverul servește direct `client/dist` cu fallback SPA (rutele `/api/*` inexistente rămân `404` JSON).
- **Integrare externă simulată:** `server/src/sim/notifySimulator.js` (`npm run sim:notify`, port `4000`), apelat după `commit` la promovarea de pe waitlist.
- Fără microservicii, containere obligatorii sau servicii cloud plătite.

## Inițializare și separarea modulelor
- `server/src/index.js` exportă `createApp()` și `startServer()`. La pornirea directă se execută `connectDatabase()` și `createSchema()` înainte de `app.listen()`.
- **Persoana A (Înscrieri & CON):** `models/Enrollment.js`, `services/enrollmentService.js`, `routes/enrollments.js`, `MyEnrollmentsPage.jsx`.
- **Persoana B (Cursuri & SCL):** `models/Course.js`, `routes/courses.js`, `db/seed.js`, `db/masura.js`, `load/*`, `CoursesPage.jsx`.
- **Persoana C (Platformă & Securitate):** `models/User.js`, `utils/password.js`, `middleware/auth.js`, `middleware/errorHandle.js`, `routes/auth.js`, `routes/adminReports.js`, `sim/notifySimulator.js`, `AdminReportsPage.jsx`, `.github/workflows/ci.yml`, `e2e/*`.

## Politica de autentificare, CORS și erori
- **Parole:** hash `crypto.scryptSync` cu salt aleator per utilizator (`salt:derivedHex`), verificare prin `crypto.timingSafeEqual`. Parolele și hash-urile nu sunt returnate în răspunsuri (`defaultScope` exclude `passwordHash`) și nu apar în jurnale.
- **Sesiune / Token:** `POST /api/auth/register` și `POST /api/auth/login` emit un token semnat HMAC-SHA256 (`HS256`, cu `exp`) returnat în JSON **și** setat ca cookie `HttpOnly; SameSite=Lax` (`Secure` în producție). `requireAuth` acceptă `Authorization: Bearer <token>` sau cookie-ul `auth_token`. `verifyAuthToken` validează explicit algoritmul (`HS256`), semnătura (`timingSafeEqual`), expirarea și parsează JSON în `try/catch`.
- **Autorizare:** rolurile `STUDENT` și `ADMIN` sunt verificate pe server (`requireRole`) pe fiecare rută privilegiată. Înregistrarea forțează mereu rolul `STUDENT`.
- **CORS:** restrâns la originea din `CORS_ORIGIN` (implicit `http://localhost:5173`), cu `credentials: true`.
- **Format unic de erori:** `{ "error": { "code": "...", "message": "...", "details": [] } }`. `errorHandle.js` mapează `SyntaxError` (`400 INVALID_JSON`), erorile Sequelize (`409 CONFLICT`, `400 VALIDATION_ERROR`, `400 INVALID_REFERENCE`), iar pentru erorile `500` ascunde detaliile interne și stack trace-ul.

## Contractul simulatorului de notificări
- Endpoint: `POST ${NOTIFY_URL}` (implicit `http://localhost:4000/notify`), timeout `NOTIFY_TIMEOUT_MS` (implicit `2000 ms`).
- Moduri deterministe (`POST /config` sau `?mode=...`): `ok`, `error` (`500` / status configurabil), `delay`, `duplicate`.
- Deduplicare după `${event}:${enrollmentId}`. Apelul se face **după `commit`** și în afara cozii de scriere: eșecul sau timeout-ul notificării **nu anulează** promovarea.

## Decizii și dovezi
- ADR-uri: `docs/adr/001-con-alocare-locuri.md`, `docs/adr/002-scl-indexuri.md`
- Dovezi pachete: `docs/packages/con-package.md`, `docs/packages/scl-package.md`
- Capacitate: `docs/capacity.md`