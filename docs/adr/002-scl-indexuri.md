# ADR-002: Indexarea catalogului de cursuri (SCL)

- **Status:** Acceptat
- **Autor:** Marinca Delia - Adelina
- **Data:** 2026-12-30

## Problema

`GET /api/courses` e cel mai apelat endpoint din aplicație. Pe 20.000 de
cursuri, măsurătoarea de referință a arătat că depășește obiectivul de 800 ms
la p95 de pe la 81 de cereri pe secundă și nu mai răspunde deloc peste 96.

`EXPLAIN QUERY PLAN` a arătat de ce: `SCAN courses` plus
`USE TEMP B-TREE FOR ORDER BY`. La fiecare cerere, SQLite citea tot tabelul
și îl sorta într-un arbore temporar, ca să returneze 20 de rânduri.

## Ce am luat în calcul

1. **Cache în memorie pentru primele pagini.** Respins. Ascundea problema în
   loc s-o rezolve: orice filtru sau pagină necachată lovea tot scanarea
   completă. Plus bătaia de cap cu invalidarea la fiecare modificare de curs.

2. **Paginare cu cursor în loc de `OFFSET`.** Amânat. Rezolvă `OFFSET`-urile
   mari, dar nu sortarea, care era problema reală. Și ar fi schimbat
   contractul API-ului, deja folosit de interfață.

3. **Index FTS5 pentru căutarea după text.** Amânat. E singura soluție bună
   pentru `LIKE '%text%'`, dar căutarea nu era bottleneck-ul.

4. **Indexuri compuse, potrivite pe `ORDER BY` și `WHERE` (ales).** Atacă
   direct cauza, nu cere cod nou în rute, nu schimbă API-ul.

## Decizia

Patru indexuri în `server/src/db/schema.js`, create cu
`CREATE INDEX IF NOT EXISTS` în `createSchema()`:

- `courses_title_id (title, id)` — ordonarea implicită.
- `courses_department_title (department, title, id)` — filtru plus ordonare;
  acoperă și numărarea totalului.
- `courses_semester_year (semester, year)` — filtrele pe semestru și an.
- `courses_credits_id (credits, id)` — sortarea după credite.

Coloanele sunt în aceeași ordine ca în clauzele `ORDER BY` din
`routes/courses.js`, inclusiv `id` la final pentru paginare stabilă. Cu altă
ordine, indexul nu e folosit la ordonare.

## Validarea

Două rulări Artillery în aceleași condiții, pe aceleași date, detaliate în
`docs/capacity.md`: `load/rezultate/baseline.json` (pe eticheta `scl-before`)
și `load/rezultate/dupa-indexuri.json`.

- Capacitate la p95 sub 800 ms: **67 → 90 cereri pe secundă**.
- p95 la sarcină comparabilă: **2.566 ms → 37 ms**.
- Cedează la: **~96 → ~216 cereri pe secundă**.
- Răspunsuri reușite: **3.950 → 13.489**.
- Planul: `SCAN courses` + arbore temporar →
  `SCAN courses USING INDEX courses_title_id`.

Toate testele trec după modificare, deci nu s-a schimbat nimic funcțional.

## Ce câștigăm și ce plătim

**Câștigăm.** În zona normală de lucru, timpul de răspuns nu mai depinde de
câte cursuri sunt în tabel. Măsurat pe interogări, media a 30 de rulări:
listarea 3,52 → 0,26 ms, filtrul pe departament 3,02 → 0,04 ms, căutarea
textuală 3,90 → 1,53 ms. Modificarea stă într-un singur fișier și nu atinge
rutele.

**Plătim:**

- Scrierile pe `courses` sunt mai lente, pentru că fiecare `INSERT` și
  `UPDATE` actualizează cele patru indexuri. Fișierul bazei e mai mare.
- Numărarea totală a devenit puțin mai lentă, 0,04 → 0,07 ms, pentru că
  optimizatorul alege acum `courses_credits_id` în locul indexului acoperitor
  folosit înainte. Diferența e în sutimi de milisecundă.
- Căutarea `LIKE '%text%'` rămâne o scanare completă. A ieșit totuși mai
  rapidă, pentru că indexul elimină sortarea, dar filtrarea în sine nu
  beneficiază. Ar trebui FTS5.
- P95-ul agregat din Artillery arată mai prost după optimizare. E un artefact
  de calcul, explicat în `docs/capacity.md`. Cine se uită doar la agregat
  trage concluzia greșită.

Merită, pentru că acest catalog e citit mult mai des decât e scris.