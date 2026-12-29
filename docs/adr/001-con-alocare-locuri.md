# ADR-001: Alocarea atomică a locurilor și gestionarea concurenței (CON)

- **Status:** Acceptat
- **Autor:** Alexia Duțu (Persoana A)
- **Data:** 2026-12-27

## Context și problemă
Invarianta critică a platformei este ca `enrolled_count` să nu depășească niciodată `capacity`, nici atunci când mai mulți studenți trimit simultan cereri de înscriere pentru ultimul loc liber.

## Alternative analizate
1. **Citire urmată de scriere (`SELECT` apoi `UPDATE`) fără protecție concurentă:**
   - Respinsă. Între citirea lui `enrolled_count` și actualizare există o fereastră (race condition) pe care două sau mai multe cereri o pot traversa simultan, ducând la supraalocare.
2. **Doar `CHECK (enrolled_count <= capacity)` fără `UPDATE` atomic:**
   - Respinsă ca mecanism unic. Previne coruperea bazei de date, dar ar transforma cererile concurente valide în erori de constrângere (`500`) în loc să plaseze automat studentul pe lista de așteptare (`WAITLISTED`).
3. **Alocare atomică + tranzacție `IMMEDIATE` + coadă de scrieri (`enqueueWrite`) + constrângeri DB (aleasă):**
   - Combină protecția din cod cu garanțiile din baza de date.

## Soluția aleasă
- **La nivel de bază de date (`server/src/db/schema.js`):**
  - `CHECK (enrolled_count >= 0 AND enrolled_count <= capacity)`.
  - Index unic parțial `enrollments_active_unique` pe `(student_id, course_id)` pentru `status IN ('ENROLLED', 'WAITLISTED')`.
  - `PRAGMA journal_mode=WAL;`, `PRAGMA foreign_keys=ON;`, `PRAGMA busy_timeout=5000;`.
- **La nivel de serviciu (`server/src/services/enrollmentService.js`):**
  - `UPDATE courses SET enrolled_count = enrolled_count + 1 WHERE id = :courseId AND enrolled_count < capacity` executat în aceeași tranzacție cu `Enrollment.create(...)`.
  - Dacă `UPDATE`-ul nu modifică niciun rând, studentul intră direct în `WAITLISTED` cu următoarea poziție liberă.
  - Tranzacții de tip `Transaction.TYPES.IMMEDIATE`.
  - Serializarea scrierilor prin coada în memorie `enqueueWrite`.
  - Verificare explicită `if (!transaction.finished) await transaction.rollback();` în `catch`.

## Experimentul de validare
Am creat un test automat cu **20 de studenți care trimit simultan** `POST /api/courses/:id/enroll` pe un curs cu `capacity = 1` (`server/tests/enrollment.test.js`):
- **Fără `busy_timeout` și coadă:** 1 cerere a reușit (`201`), celelalte **19 au eșuat cu `500 INTERNAL_ERROR` (`SQLITE_BUSY`)**.
- **Doar cu `busy_timeout=5000` și `IMMEDIATE`:** au apărut erori `SQLITE_ERROR: cannot rollback - no transaction is active` (4/20 reușite, 27.3 secunde).
- **Cu `busy_timeout=5000` + `IMMEDIATE` + `enqueueWrite`:** **20/20 cereri procesate în 251.8 ms**, exact **1 `ENROLLED`**, **19 `WAITLISTED`**, `0` erori `500` și `enrolled_count === 1` în baza de date.

## Limite asumate (10%)
- **Single-writer în SQLite:** `enqueueWrite` serializează scrierile la nivelul unui singur proces Node.js. Soluția funcționează excelent pentru un singur server, dar **nu scalează orizontal pe mai multe instanțe Node.js** care împart același fișier SQLite. Pentru producție la scară mare ar fi necesar PostgreSQL/MySQL cu row-level locking (`SELECT ... FOR UPDATE`).
- **Promovare sincronă:** promovarea de pe lista de așteptare rulează în aceeași cerere de anulare. Dacă notificarea externă întârzie, este izolată **după `commit` și în afara cozii de scriere**, deci nu blochează baza de date.