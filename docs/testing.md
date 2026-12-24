# Strategia de testare

## Niveluri de testare
- **Unitate:** tranziții de stare, reguli de business, validări.
- **Integrare:** rute API, permisiuni (401/403), constrângeri și persistență SQLite.
- **E2E:** flux complet (autentificare, căutare, înscriere, anulare).
- **Concurență (CON):** 20 cereri simultane pe ultimul loc + verificare finală în DB.
- **Încărcare (SCL / bază):** 3 niveluri + saturație (k6), comparație înainte/după pe același mediu.
- **Simulator notificări:** timeout, eroare, răspuns duplicat (fără a anula promovarea).

## Praguri orientative de coverage (backend)
- Statement coverage: țintă ≥ 70%
- Branch coverage: țintă ≥ 60%

## Excluderi justificate
- `node_modules/`, cod generat automat, migrări, fișiere de configurare (`.env.example`, `vite.config.js`, `eslint.config.js`).

## Lacune și riscuri curente
- Scheletul actual nu are încă auth real, modelele `Course`/`Enrollment` și suitele Jest/Supertest/Playwright.
- Risc: testele E2E și rapoartele agregate depind de alinierea contractelor API cu A și B.