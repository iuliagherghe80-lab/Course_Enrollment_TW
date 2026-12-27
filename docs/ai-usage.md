Utilizarea asistentului AI — Cazuri tehnice

## Persoana A — Alexia Duțu (Înscrieri & pachetul CON)

    Am folosit asistentul AI pentru a structura schema `enrollments`, rutele REST și suita de teste de concurență (`server/tests/enrollment.test.js`).

### Cazul tehnic: `SQLITE_BUSY` și `cannot rollback - no transaction is active` la 20 de cereri simultane
- Ce s-a întâmplat: la prima rulare a testului CON cu 20 de cereri `POST /api/courses/:id/enroll` trimise simultan via `Promise.all`, doar 1 cerere a trecut și 19 au primit `500 INTERNAL_ERROR` (`SQLITE_BUSY`).
- Prima încercare: adăugarea `PRAGMA busy_timeout=5000` și schimbarea tranzacțiilor în `Transaction.TYPES.IMMEDIATE`. Rezultatul a fost mai lent (`27.3s`) și au trecut doar 4/20 cereri, cu eroare `SQLITE_ERROR: cannot rollback - no transaction is active`.
- Analiză și rezolvare: am verificat că Sequelize peste SQLite partajează conexiunea și nu poate gestiona 20 de tranzacții `IMMEDIATE` simultane fără contenție, iar `transaction.rollback()` eșua pe tranzacții deja închise. Am rezolvat prin adăugarea unei cozi de serializare a scrierilor (`enqueueWrite`) în `server/src/services/enrollmentService.js`, păstrând `UPDATE`-ul atomic și constrângerile DB, plus garda `if (!transaction.finished)` înainte de `rollback()`.
- Verificare: rerularea `npm test` și `npm run coverage` a trecut **18/18 teste** (CON în `281.57 ms`, `1 ENROLLED`, `19 WAITLISTED`, `0` erori `500`).