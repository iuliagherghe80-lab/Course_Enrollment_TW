# Raport de capacitate — catalogul de cursuri (SCL)

- **Autor:** Marinca Delia - Adelina
- **Data:** 2026-12-30
- **Obiectiv:** p95 sub 800 ms la `GET /api/courses`
- **Grafice:** `load/rezultate/grafice.svg`

## Ce am măsurat

`GET /api/courses` e cel mai apelat endpoint din aplicație: fiecare căutare,
filtrare sau schimbare de pagină trece prin el. Am vrut să aflu de la câte
cereri pe secundă cedează și cu cât pot urca pragul prin indexare.

Am ales p95, nu media, pentru că o medie bună poate ascunde faptul că una din
douăzeci de cereri durează câteva secunde. Exact alea le simte omul.

## Cum am măsurat

Ambele rulări, în aceleași condiții:

- 20.000 de cursuri, 10.002 utilizatori, ~190.000 de înscrieri, din
  `npm run seed`. Generatorul are sămânță fixă, deci datele ies identice de
  fiecare dată.
- `npm run dev` pornit, deci serverul și Vite împart același procesor. Nu e
  un server de producție; pe unul dedicat cifrele ar fi mai mari. Din același
  motiv, aceste valori nu se compară cu cele măsurate pe alt calculator.
- Artillery 2.0.34, scenariul din `load/catalog.yml`.
- Autentificare o singură dată la început, cu token-ul refolosit, ca să nu
  măsor și costul login-ului.
- Fiecare utilizator virtual face trei cereri: listare simplă, listare
  filtrată după departament, căutare după text.

Sarcina urcă în trei trepte — 10, 30 și 60 de utilizatori pe secundă, câte 30
de secunde fiecare — apoi printr-o rampă de la 60 la 300. Rampa e acolo ca să
găsească punctul de rupere, nu ca să fie ținută.

## Înainte de indexare

`load/rezultate/baseline.json`, pe eticheta `scl-before`.

| Cereri/s | p50 | p95 | Răspunsuri/s | |
|---|---|---|---|---|
| 30 | 9–10 ms | 15–19 ms | 30,1 | normal |
| 67 | 19 ms | 361 ms | 63,5 | încă sub obiectiv |
| 81 | 944 ms | 1.408 ms | 72,0 | **obiectiv depășit** |
| 80 | 1.940 ms | 2.566 ms | 71,4 | |
| 99 | 3.198 ms | 4.867 ms | 65,5 | |
| 96 | 6.570 ms | 7.866 ms | 42,8 | apar timeout-uri |
| peste | — | — | 0 | niciun răspuns |

Din 16.613 cereri lansate, doar 3.950 au primit răspuns: **76,2% rata
erorilor**, din care 12.530 timeout-uri și 133 de conexiuni refuzate.

**Capacitate: ~67 de cereri pe secundă, adică 63,5 răspunsuri reușite pe
secundă în limita obiectivului.**

## De ce

Am rulat `EXPLAIN QUERY PLAN` pe listare:

    EXPLAIN QUERY PLAN
    SELECT * FROM courses ORDER BY title ASC, id ASC LIMIT 20 OFFSET 0;

Răspunsul: `SCAN courses` plus `USE TEMP B-TREE FOR ORDER BY`. Adică la
fiecare cerere SQLite citea toate cele 20.000 de rânduri, le sorta într-un
arbore temporar, arunca 19.980 și returna 20. Costul creștea cu mărimea
tabelului, nu cu ce cerea clientul.

## Ce am schimbat

Patru indexuri în `server/src/db/schema.js`:

| Index | Coloane | Pentru |
|---|---|---|
| `courses_title_id` | `(title, id)` | ordonarea implicită |
| `courses_department_title` | `(department, title, id)` | filtrul pe departament plus ordonare |
| `courses_semester_year` | `(semester, year)` | filtrele pe semestru și an |
| `courses_credits_id` | `(credits, id)` | sortarea după credite |

Ordinea coloanelor contează. Catalogul se ordonează după `title`, cu `id` ca
ultim criteriu pentru paginare stabilă, deci indexul trebuie să aibă exact
aceleași coloane, în aceeași ordine. Altfel SQLite nu-l folosește și tot
construiește arborele temporar.

## Efectul pe interogări

Măsurat cu `node server/src/db/masura.js`, media a 30 de rulări pe o copie a
bazei:

| Interogare | Fără indexuri | Cu indexuri | |
|---|---|---|---|
| Listare implicită | 3,52 ms | 0,26 ms | de 13 ori mai rapid |
| Filtru pe departament | 3,02 ms | 0,04 ms | de 75 de ori mai rapid |
| Căutare `LIKE '%...%'` | 3,90 ms | 1,53 ms | de 2,5 ori mai rapid |
| Numărare totală | 0,04 ms | 0,07 ms | puțin mai lent |

Planurile s-au schimbat la fel de clar: listarea a trecut de la `SCAN courses`
plus arbore temporar la `SCAN courses USING INDEX courses_title_id`, iar
filtrul pe departament de la `SCAN` la
`SEARCH courses USING INDEX courses_department_title (department=?)`.

## După indexare

`load/rezultate/dupa-indexuri.json`.

| Cereri/s | p50 | p95 | Răspunsuri/s | |
|---|---|---|---|---|
| 30 | 3 ms | 15 ms | 30,0 | normal |
| 75 | 5 ms | 27 ms | 74,4 | |
| 90 | 5–6 ms | 37 ms | 90,2 | încă normal |
| 135 | 478 ms | 1.408 ms | 115,3 | **obiectiv depășit** |
| 156 | 2.231 ms | 2.780 ms | 130,4 | |
| 216 | 6.703 ms | 7.710 ms | 147,9 | apar timeout-uri |
| peste | — | — | 0 | colaps |

Din 24.160 de cereri lansate, 13.489 au primit răspuns: **44,2% rata
erorilor**, față de 76,2% înainte.

**Capacitate: ~90 de cereri pe secundă, adică 90,2 răspunsuri reușite pe
secundă în limita obiectivului.**

## Comparație

| | Înainte | După | |
|---|---|---|---|
| Capacitate (p95 sub 800 ms) | 67 req/s | 90 req/s | +34% |
| Throughput în limita obiectivului | 63,5 răsp./s | 90,2 răsp./s | +42% |
| p95 la 80, respectiv 90 req/s | 2.566 ms | 37 ms | de ~69 ori mai bine |
| p50 la sarcină mică | 9 ms | 3 ms | de 3 ori mai bine |
| Cedează la | ~96 req/s | ~216 req/s | |
| Rata erorilor pe tot testul | 76,2% | 44,2% | |
| Răspunsuri reușite | 3.950 | 13.489 | de 3,4 ori mai multe |

Cel mai important nu e creșterea pragului cu 34%, ci că în zona normală de
lucru timpul de răspuns a devenit aproape constant. Înainte, la 80 de cereri
pe secundă, aplicația răspundea în 2,5 secunde. Acum, la o sarcină mai mare,
răspunde în 37 de milisecunde.

Graficele din `load/rezultate/grafice.svg` arată același lucru: în al doilea
panou se vede unde taie fiecare rulare linia obiectivului de 800 ms — roșul
pe la 33 de secunde, verdele abia pe la 57.

## Ce nu merge și ce ne-a costat

**P95-ul agregat arată mai prost: 6.570 ms înainte, 7.710 ms după.** Nu e o
regresie. Ambele rulări trimit aceeași sarcină, dar versiunea cu indexuri
duce mult mai mult trafic înainte să cedeze, deci multe cereri ajung să fie
servite lent la finalul rampei și intră în calcul. Înainte, aceleași cereri
nu primeau niciun răspuns, deci nici nu apăreau în statistică. Comparația
bună e cea pe trepte, de mai sus.

**Numărarea totală a devenit puțin mai lentă, 0,04 → 0,07 ms.** Fără
indexurile noi, SQLite folosea `courses_code_semester_year` ca index
acoperitor; acum alege `courses_credits_id`, care iese ceva mai prost.
Vorbim de sutimi de milisecundă, deci practic nu contează, dar e un efect
secundar real al faptului că optimizatorul are mai multe variante din care să
aleagă.

**Căutarea după text câștigă, dar nu din motivul evident.** Filtrul folosește
`LIKE '%text%'`, cu `%` la început, iar un index B-tree nu poate fi folosit
pentru așa ceva. Totuși interogarea a devenit de 2,5 ori mai rapidă, pentru
că SQLite folosește `courses_title_id` ca să scape de sortare, chiar dacă
filtrarea rămâne o scanare completă. Pentru ca filtrarea în sine să fie
rapidă ar trebui un index FTS5, care iese din tema asta.

**Indexurile costă la scriere.** Fiecare `INSERT` și `UPDATE` pe `courses`
actualizează și cele patru indexuri, iar fișierul bazei e mai mare.
Catalogul e citit mult mai des decât scris, deci merită.

**Pragul e pentru un singur proces.** Totul descrie o instanță Node.js cu
SQLite. Mai multe instanțe ar cere o bază de date cu server propriu, cum
scrie și în ADR-001 pentru CON.