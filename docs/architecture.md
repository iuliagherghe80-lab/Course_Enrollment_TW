# Arhitectura sistemului

## Stack și mod de rulare
- Backend: Node.js (ESM), Express REST API (`server/src/index.js`).
- Persistență: Sequelize cu SQLite (mod WAL planificat).
- Frontend: React + Vite SPA (`client/src`), servită în producție de server sau rulată separat în dev.
- Fără microservicii, containere obligatorii sau servicii cloud plătite.

## Module și responsabilități
- **Persoana A (Înscrieri & CON):** model `Enrollment`, alocare atomică, anulare, promovare din waitlist, pagina „Înscrierile mele”.
- **Persoana B (Cursuri & SCL):** model `Course`, catalog (filtrare/sortare/paginare), administrare cursuri, seed sintetic, teste k6 + indexuri.
- **Persoana C (Platformă & Securitate):** autentificare/roluri, validare, format unic de erori, rapoarte admin, simulator notificări, CI/coverage, E2E.

## Fluxul datelor și convenții comune
- Toate erorile API respectă structura `{ "error": { "code": "...", "message": "...", "details": [] } }`.
- Autentificarea/autorizarea se verifică pe server (`req.user` în test/dev controlat până la integrarea completă a auth-ului).
- Notificările după promovare se apelează în afara tranzacției DB (prin simulator local configurat din `.env`).

## Decizii și dovezi (în lucru)
- ADR-uri: `docs/adr/`
- Dovezi pachete: `docs/packages/`