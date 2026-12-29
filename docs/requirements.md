# Cerințe — Modulul de Înscrieri și Listă de Așteptare (Persoana A)

## Actori
- **Student (`STUDENT`)**: caută cursuri în catalog, se înscrie la cursuri în fereastra activă, intră pe lista de așteptare când cursul este plin, își consultă înscrierile și poate anula o înscriere activă.
- **Administrator (`ADMIN`)**: gestionează oferta de cursuri și capacitățile (nu poate efectua acțiuni de înscriere ca student).

## Cazuri de utilizare și fluxuri principale

### UC1 — Înscriere la curs (`POST /api/courses/:id/enroll`)
1. Studentul autentificat trimite o cerere de înscriere pentru `courseId`.
2. Serverul verifică existența cursului (`404 COURSE_NOT_FOUND`) și dacă fereastra de înscriere este deschisă (`409 WINDOW_CLOSED`).
3. Serverul verifică dacă studentul nu are deja o înscriere activă (`ENROLLED` sau `WAITLISTED`) la acel curs (`409 ALREADY_ENROLLED`).
4. Într-o tranzacție `IMMEDIATE`, serverul execută un `UPDATE` atomic condiționat de `enrolled_count < capacity`:
   - dacă `metadata > 0`, inserează înscrierea cu status `ENROLLED` (`201 Created`).
   - dacă `metadata === 0`, calculează următoarea poziție liberă și inserează înscrierea cu status `WAITLISTED` (`201 Created`).

### UC2 — Anulare înscriere și promovare automată (`DELETE /api/courses/:id/enroll`)
1. Studentul autentificat cere anularea înscrierii active pentru `courseId`.
2. Dacă nu există o înscriere activă a acelui student, serverul răspunde cu `404 ENROLLMENT_NOT_FOUND`.
3. În aceeași tranzacție:
   - înscrierea trece în `CANCELLED` (`waitlist_position = null`).
   - dacă fostul status a fost `WAITLISTED`, pozițiile studenților rămași pe listă cu `waitlist_position > fosta_pozitie` scad cu `1`.
   - dacă fostul status a fost `ENROLLED`, se caută primul student `WAITLISTED` (ordonat după `waitlist_position ASC, created_at ASC`):
     - dacă există, este promovat în `ENROLLED`, pozițiile celorlalți rămași pe listă scad cu `1`, iar după `commit` se trimite notificarea asincronă (`NOTIFY_URL`).
     - dacă nu există, `enrolled_count` scade cu `1`.

### UC3 — Consultarea înscrierilor proprii (`GET /api/me/enrollments`)
1. Studentul autentificat vizualizează în pagina `/my-enrollments` toate înscrierile proprii, badge-ul de status, poziția pe waitlist (dacă e cazul) și acțiunile disponibile (**Anulează înscrierea** pentru active, **Reînscrie-te** pentru `CANCELLED` când fereastra e deschisă).

## Tranzițiile de stare permise

| Din | În | Când |
| :--- | :--- | :--- |
| — | `ENROLLED` | există loc liber |
| — | `WAITLISTED` | curs plin |
| `ENROLLED` | `CANCELLED` | studentul renunță |
| `WAITLISTED` | `ENROLLED` | promovare după o anulare |
| `WAITLISTED` | `CANCELLED` | studentul iese de pe listă |
| `WAITLISTED` | `EXPIRED` | s-a închis fereastra de înscriere |

Orice altă tranziție este respinsă cu `409 INVALID_TRANSITION`.

## Criterii de acceptare
- Un student nu poate avea două înscrieri active la același curs (impus atât din cod, cât și prin indexul unic parțial `enrollments_active_unique`).
- `enrolled_count` este întotdeauna egal cu numărul real de înscrieri `ENROLLED` și nu depășește niciodată `capacity`.
- Cererile în afara ferestrei de înscriere primesc `409 WINDOW_CLOSED`.
- Un student nu poate anula înscrierea altui student (`404 ENROLLMENT_NOT_FOUND`).
- Erorile respectă formatul comun `{ "error": { "code", "message", "details" } }`.