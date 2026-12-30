Utilizarea asistentului AI — Cazuri tehnice

## Persoana A — Alexia Duțu (Înscrieri & pachetul CON)

    Am folosit asistentul AI pentru a structura schema `enrollments`, rutele REST și suita de teste de concurență (`server/tests/enrollment.test.js`).

### Cazul tehnic: `SQLITE_BUSY` și `cannot rollback - no transaction is active` la 20 de cereri simultane
- Ce s-a întâmplat: la prima rulare a testului CON cu 20 de cereri `POST /api/courses/:id/enroll` trimise simultan via `Promise.all`, doar 1 cerere a trecut și 19 au primit `500 INTERNAL_ERROR` (`SQLITE_BUSY`).
- Prima încercare: adăugarea `PRAGMA busy_timeout=5000` și schimbarea tranzacțiilor în `Transaction.TYPES.IMMEDIATE`. Rezultatul a fost mai lent (`27.3s`) și au trecut doar 4/20 cereri, cu eroare `SQLITE_ERROR: cannot rollback - no transaction is active`.
- Analiză și rezolvare: am verificat că Sequelize peste SQLite partajează conexiunea și nu poate gestiona 20 de tranzacții `IMMEDIATE` simultane fără contenție, iar `transaction.rollback()` eșua pe tranzacții deja închise. Am rezolvat prin adăugarea unei cozi de serializare a scrierilor (`enqueueWrite`) în `server/src/services/enrollmentService.js`, păstrând `UPDATE`-ul atomic și constrângerile DB, plus garda `if (!transaction.finished)` înainte de `rollback()`.
- Verificare: rerularea `npm test` și `npm run coverage` a trecut **18/18 teste** (CON în `281.57 ms`, `1 ENROLLED`, `19 WAITLISTED`, `0` erori `500`).

## Marinca Delia - Adelina (Catalogul de cursuri & pachetul SCL)

    Am folosit asistentul AI pentru schema tabelei `courses`, rutele de
    catalog și administrare, generatorul de date, scenariul Artillery,
    scripturile de măsurare și interfața de catalog. Am inspectat fiecare
    modificare propusă înainte să o preiau și am rulat eu testele.

### Cazul tehnic: o optimizare reușită care arăta ca o regresie
- **Cerința:** pachetul SCL cere o optimizare măsurabilă, cu măsurători
  comparabile înainte și după.
- **Intervenția agentului:** a propus patru indexuri compuse pe `courses`,
  aliniate la clauzele `ORDER BY` și `WHERE` din rute, plus un script de
  măsurare a interogărilor și unul de generare a graficelor.
- **Inspecția:** am verificat că ordinea coloanelor din fiecare index
  corespunde ordonării reale din `routes/courses.js`, inclusiv criteriul `id`
  pentru paginare stabilă, și am rulat `EXPLAIN QUERY PLAN` ca să confirm că
  indexurile chiar sunt folosite.
- **Defectul:** după rularea testului de încărcare, p95-ul agregat raportat
  de Artillery era mai prost decât înainte, 6.570 → 7.710 ms, deși toate
  celelalte semne arătau o aplicație mult mai rapidă. În plus, documentul
  inițial conținea cifre pe interogări măsurate pe alt calculator decât al
  meu, ceea ce specificația interzice explicit.
- **Remedierea:** am comparat pe trepte de sarcină în loc de agregat, și am
  scris artefactul explicit în `docs/capacity.md`. Am remăsurat interogările
  pe calculatorul meu cu `server/src/db/masura.js`, iar rezultatul a
  contrazis o afirmație din draft: căutarea `LIKE` nu devenise mai lentă, ci
  de 2,5 ori mai rapidă, pentru că indexul elimină sortarea. Am corectat.
- **Rezultatul:** capacitatea sustenabilă a urcat de la 67 la 90 de cereri pe
  secundă, p95 la ~90 de cereri pe secundă este 37 ms față de 2.566 ms la 80
  de cereri pe secundă înainte, iar rata erorilor a scăzut de la 76,2% la
  44,2%. Toate cifrele din documente sunt măsurate pe același calculator.