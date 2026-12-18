# Course Enrollment Platform

Platformă de înscriere la cursuri opționale cu număr limitat de locuri. Studenții caută în ofertă, se înscriu cât timp fereastra este deschisă și intră pe lista de așteptare atunci când cursul s-a umplut. Administratorii gestionează oferta, capacitățile și perioadele de înscriere.

Proiect realizat la disciplina Tehnologii Web, anul universitar 2026–2027. Pachete arhitecturale: CON (concurență și consistență) și SCL (scalabilitate și capacitate).

## Echipa

- Alexia Duțu — înscrieri, listă de așteptare, pachetul CON
- Delia Marinca — cursuri, catalog, pachetul SCL
- Iulia Gherghe — platformă, autentificare, securitate

Contribuțiile se văd în istoricul Git. Modul în care am folosit asistentul AI și un caz tehnic pentru fiecare dintre noi sunt descrise în `docs/ai-usage.md`.

## Ce face aplicația

Un student autentificat vede catalogul, poate căuta după cod sau titlu, poate filtra după departament, semestru și an, și poate ordona rezultatele. Lista este paginată. Pe fiecare curs vede capacitatea, locurile rămase și fereastra de înscriere.

Când apasă pe înscriere, se întâmplă unul din trei lucruri: dacă mai e loc, intră direct; dacă nu mai e, ajunge pe lista de așteptare cu o poziție; dacă fereastra e închisă, cererea e respinsă. Își poate anula oricând înscrierea, iar dacă era un loc ocupat, primul student de pe listă e promovat automat în aceeași tranzacție.

Administratorul adaugă și modifică cursuri, setează capacitatea și perioada, și are o pagină de rapoarte cu gradul de ocupare.

## Reguli pe care sistemul le garantează

Patru reguli nu pot fi încălcate, indiferent ce trimite clientul:

1. Numărul de înscrieri active nu depășește niciodată capacitatea cursului.
2. Un student nu poate avea două înscrieri active la același curs.
3. Înscrierile în afara ferestrei sunt respinse.
4. Anularea unui loc ocupat promovează primul student de pe lista de așteptare.

Prima regulă este invarianta critică a proiectului. Nu o verificăm doar în interfață și nici doar în cod: alocarea locului se face printr-un `UPDATE` condiționat de `enrolled_count < capacity`, în aceeași tranzacție cu inserarea înscrierii, iar baza de date are în plus o constrângere `CHECK` care respinge orice depășire. Detaliile și alternativele pe care le-am analizat sunt în `docs/adr/001-con-alocare-locuri.md`.

## Tehnologii

Node.js 22 LTS și Express 5 pentru API, Sequelize 6 peste SQLite în mod WAL, React 19 cu Vite și React Router pentru interfață. Totul în JavaScript cu module ECMAScript, fără TypeScript.

Pentru testare folosim Jest și Supertest pe backend, Playwright pentru fluxul end-to-end și k6 pentru testele de încărcare. Nu am folosit servicii plătite, containere sau microservicii.

## Instalare și rulare

```bash
git clone https://github.com/iuliagherghe80-lab/Course_Enrollment_TW.git
cd Course_Enrollment_TW
npm install
npm run install:all
```

Copiați fișierele de configurare și completați-le:

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

În `server/.env`:

```
PORT=3000
NODE_ENV=development
DB_STORAGE=./data/app.sqlite
JWT_SECRET=pune-aici-o-valoare-proprie
CORS_ORIGIN=http://localhost:5173
NOTIFY_URL=http://localhost:4000/notify
NOTIFY_TIMEOUT_MS=2000
```

În `client/.env`:

```
VITE_API_URL=http://localhost:3000/api
```

Apoi creați baza de date, populați-o și porniți:

```bash
npm run db:init
npm run seed
npm run dev
```

Serverul ascultă pe `http://localhost:3000`, interfața pe `http://localhost:5173`. Verificare rapidă că backendul trăiește:

```bash
curl http://localhost:3000/api/health
```

Câteva lucruri de care ne-am lovit și noi:

- `npm run seed` durează în jur de [x] secunde, pentru că scrie 10.000 de studenți. Nu-l întrerupeți la mijloc, pentru că rămâne cu date parțiale. Dacă se întâmplă, ștergeți `server/data/app.sqlite` și rulați din nou `npm run db:init`.
- Dacă primiți `EADDRINUSE`, a rămas un server pornit dintr-o sesiune anterioară. Pe Windows: `netstat -ano | findstr :3000`, apoi `taskkill /PID <pid> /F`.
- Simulatorul de notificări se pornește separat, cu `npm run sim:notify`. Dacă nu rulează, promovările din lista de așteptare funcționează oricum, doar că apare un avertisment în consolă. Era și intenția: o notificare picată nu trebuie să anuleze promovarea.

## Conturi de test

Create de `npm run seed`, valabile doar local:

- student: `student@test.ro` / `Student123!`
- administrator: `admin@test.ro` / `Admin123!`

## Structura proiectului

```
server/
  src/
    models/       definițiile Sequelize și constrângerile
    routes/       rutele Express
    services/     logica de business, inclusiv alocarea locurilor
    middleware/   autentificare, autorizare, tratarea erorilor
  tests/
  seed/
client/
  src/
load/             scenariile k6 și rezultatele brute
docs/             documentația, ADR-urile și dovezile pentru pachete
```

## Modelul de date

Trei tabele principale.

**users** ține `email` (unic), `password_hash`, `full_name` și `role`, care e `STUDENT` sau `ADMIN`. Parolele nu sunt stocate niciodată în clar.

**courses** ține `code`, `title`, `department`, `credits`, `capacity`, `enrolled_count`, `semester`, `year`, `enroll_start` și `enroll_end`. Un cod de curs se repetă de la un an la altul, așa că unicitatea este pe combinația `(code, semester, year)`, nu pe cod singur. Mai avem `CHECK (capacity > 0)`, `CHECK (enrolled_count BETWEEN 0 AND capacity)` și `CHECK (enroll_start < enroll_end)`.

**enrollments** leagă studentul de curs și ține `status`, `waitlist_position` și datele de creare și modificare. Regula „o singură înscriere activă" este impusă de un index unic parțial pe `(student_id, course_id)`, aplicat doar stărilor `ENROLLED` și `WAITLISTED`. Un student care s-a retras poate deci să se înscrie din nou, fără să încalce indexul.

Coloana `enrolled_count` e modificată exclusiv de serviciul de înscriere. Nicio rută nu o scrie direct.

## Stările înscrierii

```
cerere cu loc liber   ->  ENROLLED
cerere fără loc       ->  WAITLISTED

ENROLLED    ->  CANCELLED
WAITLISTED  ->  ENROLLED     promovare, după o anulare
WAITLISTED  ->  CANCELLED    studentul iese de pe listă
WAITLISTED  ->  EXPIRED      s-a închis fereastra de înscriere
```

Orice altă tranziție e respinsă cu 409. Avem teste negative pentru fiecare caz, inclusiv pentru cererile repetate trimise de două ori la rând.

## API

Autentificare:

```
POST   /api/auth/register
POST   /api/auth/login
POST   /api/auth/logout
GET    /api/auth/me
```

Cursuri:

```
GET    /api/courses
GET    /api/courses/:id
POST   /api/courses          admin
PATCH  /api/courses/:id      admin
DELETE /api/courses/:id      admin
```

Listarea acceptă `search`, `department`, `semester`, `year`, `sort`, `order`, `page` și `limit`. Implicit ordonăm după `title` crescător, cu 20 de rezultate pe pagină, iar `limit` e plafonat la 100. Valorile acceptate pentru `sort` sunt verificate pe o listă fixă, altfel parametrul ajunge direct în `ORDER BY`. Ordonarea include `id` ca ultim criteriu, ca să nu apară aceeași înregistrare pe două pagini când două cursuri au același titlu.

Răspunsul arată așa:

```json
{
  "items": [],
  "page": 1,
  "limit": 20,
  "total": 0
}
```

Înscrieri:

```
POST   /api/courses/:id/enroll
DELETE /api/courses/:id/enroll
GET    /api/me/enrollments
```

Rapoarte pentru administratori:

```
GET    /api/admin/reports
```

## Erori

Toate erorile ies în același format, ca să nu trebuiască interfața să ghicească:

```json
{
  "error": {
    "code": "COURSE_FULL",
    "message": "Nu mai sunt locuri disponibile.",
    "details": []
  }
}
```

Folosim 400 pentru date invalide, 401 pentru lipsa autentificării, 403 când rolul nu are dreptul, 404 pentru resurse inexistente, 409 pentru conflictele de business (curs plin, înscriere dublă, în afara ferestrei) și 500 pentru restul. Mesajele nu conțin detalii interne, iar parolele, hash-urile și token-urile nu ajung nici în răspunsuri, nici în jurnale.

## Securitate

Parolele sunt stocate ca hash. Secretele stau în `.env`, care e în `.gitignore`; în repository există doar `.env.example`. Validăm pe server tot ce vine de la client, nu doar în formulare. Drepturile se verifică pe fiecare operație și pe fiecare obiect: un student nu poate citi sau anula înscrierea altuia, lucru pe care îl testăm explicit. Interogările trec prin Sequelize, deci sunt parametrizate. CORS e restrâns la originea din `CORS_ORIGIN`.

## Teste

```bash
npm test
npm run coverage
npm run test:e2e
```

Avem teste de unitate pe tranzițiile de stare și pe regulile de capacitate, teste de integrare pe listare, filtrare, sortare, paginare și persistență, teste negative pe permisiuni și pe date invalide, și un test end-to-end care parcurge autentificarea, căutarea, înscrierea și anularea.

Ultima rulare: [x]% statement coverage și [x]% branch coverage pe codul de backend scris de noi. Am exclus dependențele, migrările și fișierele de configurare; excluderile sunt justificate în `docs/testing.md`, împreună cu zonele pe care știm că le-am testat insuficient și cu riscul pe care îl acceptăm acolo.

## CON: ce se întâmplă la 20 de cereri pe un singur loc

```bash
npm run db:init && npm run seed
npm test -- con
```

Seed-ul lasă intenționat un curs cu un singur loc liber. Testul trimite 20 de cereri simultane pentru el și verifică două lucruri separat: ce au primit clienții și ce a rămas în baza de date. Rezultatul corect este o singură înscriere în `ENROLLED`, restul pe lista de așteptare, și `enrolled_count` egal cu `capacity`. Nicio rulare nu trebuie să producă supraalocare.

Am ales varianta cu `UPDATE` condiționat în loc de citire urmată de scriere, pentru că a doua lasă o fereastră între verificare și alocare pe care două cereri simultane o pot traversa împreună. Am verificat asta: implementarea naivă pică testul. Limitele SQLite la scrieri concurente și ce am măsurat sunt discutate în `docs/adr/001-con-alocare-locuri.md`, iar dovezile în `docs/packages/con.md`.

## SCL: unde se sufocă aplicația și ce am optimizat

```bash
npm run load
```

Scenariul rulează trei niveluri de încărcare plus un experiment de saturare, pe 10.000 de studenți și aproximativ 20.000 de ediții de curs, cu obiectiv p95 sub 800 ms la listare.

Măsurătoarea de referință e pe tag-ul `scl-before`, înainte de a adăuga indexurile. Comparația se face pe același calculator și pe același set de date, altfel nu înseamnă nimic:

```bash
git checkout scl-before && npm run load
git checkout main && npm run load
```

Blocajul era la listarea cu filtrare și ordonare, care făcea scanare completă de tabel. După indexurile pe `(department, title)` și pe `(semester, year)`, p95 a scăzut de la [x] ms la [x] ms, iar throughput-ul a crescut de la [x] la [x] cereri pe secundă. Planurile de interogare înainte și după, graficele și descrierea mediului de test sunt în `docs/capacity.md` și în `docs/packages/scl.md`.

Cifrele nu se compară între calculatoare diferite.

## Rulare în mod producție

```bash
npm run build
NODE_ENV=production npm start
```

Serverul servește și fișierele statice ale clientului, totul pe portul 3000. Demonstrația rulează local, fără găzduire publică.

## Limitări cunoscute

SQLite serializează scrierile, așa că la încărcare mare cererile de înscriere se așază la coadă. Pentru profilul cerut în temă este suficient, dar pentru trafic real ar trebui un server de bază de date separat. Am lăsat asta ca limită asumată, nu ca problemă nerezolvată.

Promovarea din lista de așteptare se face sincron, în cererea de anulare. E simplu și previzibil, dar înseamnă că anularea durează puțin mai mult. O coadă de joburi ar fi fost alternativa, însă nu era în pachetele noastre.

Notificările merg către un simulator local, nu către un serviciu real de email. Simulatorul poate întoarce la cerere erori, întârzieri și răspunsuri duplicate, ca să putem testa determinist comportamentul la eșec.

Interfața e testată pe Chrome și Firefox, pe ecrane de la 360px în sus. Nu am testat pe Safari.

## Documentație

- `docs/requirements.md` — cerințe, actori, fluxuri, criterii de acceptare
- `docs/architecture.md` — arhitectura și fluxul datelor
- `docs/testing.md` — strategia de testare, coverage, lacune și riscuri
- `docs/capacity.md` — modelul de sarcină, rezultatele și estimarea capacității
- `docs/ai-usage.md` — instrumentele AI folosite și cazul tehnic al fiecăruia
- `docs/adr/` — deciziile arhitecturale pentru CON și SCL
- `docs/packages/` — dovezile reproductibile pentru cele două pachete