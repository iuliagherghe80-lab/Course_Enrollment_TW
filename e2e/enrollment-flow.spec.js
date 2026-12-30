import { test, expect } from "@playwright/test";

test("flux complet student: autentificare, cautare, inscriere si anulare", async ({
  page,
}) => {
  // 1. Autentificare
  await page.goto("/login");
  await page.getByLabel(/email/i).fill("e2e.student@test.ro");
  await page.getByLabel(/parolă/i).fill("Parola123!");
  await page.getByRole("button", { name: /intră în cont/i }).click();

  await expect(page).toHaveURL(/\/courses/);
  await expect(
    page.getByRole("heading", { name: /catalog cursuri/i }),
  ).toBeVisible();

  // 2. Căutare curs
  await page.getByPlaceholder(/statistica/i).fill("E2E101");
  const courseCard = page.locator(".catalog-card", { hasText: "E2E101" });
  await expect(courseCard).toBeVisible();

  // 3. Înscriere
  await courseCard.getByRole("button", { name: /inscrie|înscrie/i }).click();
  await expect(page.getByRole("status")).toContainText(
    /te-ai inscris la E2E101/i,
  );
  // 4. Verificare în "Înscrierile mele"
  await page.getByRole("link", { name: /înscrierile mele/i }).click();
  await expect(page).toHaveURL(/\/my-enrollments/);

  const enrollmentCard = page.locator("article", { hasText: "E2E101" });
  await expect(enrollmentCard).toBeVisible();
  await expect(enrollmentCard).toContainText(/înscris|enrolled/i);

  // 5. Anulare
  await enrollmentCard
    .getByRole("button", { name: /anulează înscrierea/i })
    .click();
  await expect(enrollmentCard).toContainText(/anulat|cancelled/i);
});
