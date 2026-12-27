# Dovezi reproductibile — Pachetul CON

## Pași de rulare
Din rădăcina proiectului:
```bash
npm test
npm run coverage



Ce verifică suita server/tests/enrollment.test.js
1. canTransition — toate cele 4 tranziții valide și 4 tranziții invalide.
2. Înscriere cu loc liber (201 ENROLLED), dublă înscriere (409 ALREADY_ENROLLED), fereastră închisă (409 WINDOW_CLOSED).
3. Autorizare: 401 fără token, 403 pentru rolul ADMIN.
4. Anularea unui ENROLLED promovează automat primul student WAITLISTED și recalculează pozițiile rămase pe listă.
5. expireWaitlistForCourse trece înscrierile WAITLISTED în EXPIRED după închiderea ferestrei.
6. Testul CON (20 de cereri concurente pentru capacity = 1):
     Verifică răspunsurile HTTP ale celor 20 de clienți (20 x 201, 1 ENROLLED, 19 WAITLISTED, 0 erori 500).

    Verifică starea finală direct în SQLite (enrolled_count = 1, COUNT(ENROLLED) = 1, COUNT(WAITLISTED) = 19).

7. Test negativ și idempotență: un student nu poate anula înscrierea altui student (404), iar dubla anulare întoarce 404 fără a modifica enrolled_count.

Rezultate măsurate (ultima rulare)
    - Teste: 18/18 passed, 0 failed (durată totală: 1656.18 ms).
    - Testul CON: 281.57 ms pentru 20 de cereri simultane (1 ENROLLED, 19 WAITLISTED, 0 erori 500).
    - Coverage total backend: 87.99% line coverage / 62.32% branch coverage / 92.86% function coverage.
    - Coverage pe fișierele modulului A:
        - server/src/models/Enrollment.js: 100.00% line / 100.00% branch
        - server/src/routes/enrollments.js: 94.03% line / 80.00% branch
        - server/src/services/enrollmentService.js: 88.77% line / 72.55% branch