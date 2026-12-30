# Pachetul SCL — Scalabilitate

- **Responsabil:** Marinca Delia - Adelina
- **Vezi și:** `docs/capacity.md`, `docs/adr/002-scl-indexuri.md`

## Ce înseamnă aici

Pentru noi, scalabilitate înseamnă două lucruri concrete: timpul de răspuns
la listarea cursurilor să nu crească odată cu numărul de cursuri din bază, și
să existe o cifră măsurată, nu ghicită, pentru câte cereri pe secundă suportă
aplicația.

Pragul ales: **p95 sub 800 ms la `GET /api/courses`**.

## Ce am făcut

**Date realiste.** Pe o bază cu zece cursuri orice interogare e instantanee,
deci măsurătoarea n-ar însemna nimic. `server/src/db/seed.js` generează
20.000 de cursuri, 10.002 utilizatori și ~190.000 de înscrieri în 2–3
secunde. Generatorul are sămânță fixă, deci două rulări dau aceleași date.

**Măsurătoare de referință.** `load/catalog.yml` descrie scenariul Artillery:
login o dată, apoi trei cereri per utilizator virtual, pe trepte crescătoare,
urmate de o rampă care caută punctul de rupere. Rezultatul e în
`load/rezultate/baseline.json`, iar codul măsurat e marcat cu eticheta
`scl-before`.

**Găsit cauza.** `EXPLAIN QUERY PLAN` a arătat că SQLite citea toate cele
20.000 de rânduri și le sorta într-un arbore temporar la fiecare cerere.

**Optimizare.** Patru indexuri compuse, potrivite pe clauzele folosite
efectiv de rute. Motivele și variantele respinse sunt în ADR-002.

**Măsurătoare după.** Aceleași condiții,
`load/rezultate/dupa-indexuri.json`.

**Grafice.** `load/grafic.js` desenează din cele două fișiere JSON patru
panouri — timpul de răspuns, același mărit pe zona normală cu linia
obiectivului de 800 ms, throughput-ul și erorile — în
`load/rezultate/grafice.svg`. Se regenerează cu `npm run grafic`.

## Rezultatul

| | Înainte | După |
|---|---|---|
| Capacitate (p95 sub 800 ms) | 67 req/s | 90 req/s |
| p95 la sarcină comparabilă | 2.566 ms la 80 req/s | 37 ms la 90 req/s |
| Cedează la | ~96 req/s | ~216 req/s |
| Răspunsuri reușite în test | 3.950 | 13.489 |
| Throughput în limita obiectivului | 63,5 răsp./s | 90,2 răsp./s |
| Rata erorilor pe tot testul | 76,2% | 44,2% |

## Cum se reproduce

    npm run db:init
    npm run seed
    npm run dev
    # în alt terminal:
    npm run load

Măsurătoarea se face cu `npm run dev` pornit, deci Vite rulează pe aceeași
mașină. Pe un server dedicat cifrele ar fi mai mari. Ce contează e că ambele
rulări s-au făcut la fel, deci diferența dintre ele e reală.

## Ce nu rezolvă

Pe scurt, detaliat în `capacity.md` și ADR-002: căutarea `LIKE '%text%'` nu
poate folosi un index B-tree și ar avea nevoie de FTS5; cifrele descriu un
singur proces Node.js cu SQLite, iar mai multe instanțe ar cere altă bază de
date; p95-ul agregat din Artillery induce în eroare și trebuie citit pe
trepte.