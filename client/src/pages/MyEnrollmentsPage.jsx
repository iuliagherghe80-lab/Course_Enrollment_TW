import { useEffect, useState } from "react";
import { enrollmentsApi } from "../api/enrollments";

const STATUS_LABELS = {
  ENROLLED: "Înscris",
  WAITLISTED: "Listă de așteptare",
  CANCELLED: "Anulat",
  EXPIRED: "Expirat",
};

const STATUS_STYLES = {
  ENROLLED: { background: "#dcfce7", color: "#166534" },
  WAITLISTED: { background: "#fef3c7", color: "#92400e" },
  CANCELLED: { background: "#f3f4f6", color: "#374151" },
  EXPIRED: { background: "#fee2e2", color: "#991b1b" },
};

function isWindowOpen(course) {
  if (!course?.enrollStart || !course?.enrollEnd) return false;
  const now = Date.now();
  return (
    now >= new Date(course.enrollStart).getTime() &&
    now <= new Date(course.enrollEnd).getTime()
  );
}

export function MyEnrollmentsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busyCourseId, setBusyCourseId] = useState(null);

  async function loadEnrollments() {
    setError(null);
    setLoading(true);
    try {
      const data = await enrollmentsApi.listMine();
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err?.message || "Nu s-au putut încărca înscrierile.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEnrollments();
  }, []);

  async function handleCancel(courseId) {
    setActionError(null);
    setBusyCourseId(courseId);
    try {
      await enrollmentsApi.cancel(courseId);
      await loadEnrollments();
    } catch (err) {
      setActionError(err?.message || "Nu s-a putut anula înscrierea.");
    } finally {
      setBusyCourseId(null);
    }
  }

  async function handleEnroll(courseId) {
    setActionError(null);
    setBusyCourseId(courseId);
    try {
      await enrollmentsApi.enroll(courseId);
      await loadEnrollments();
    } catch (err) {
      setActionError(err?.message || "Nu s-a putut efectua înscrierea.");
    } finally {
      setBusyCourseId(null);
    }
  }

  if (loading) {
    return (
      <section>
        <h1>Înscrierile mele</h1>
        <p>Se încarcă înscrierile...</p>
      </section>
    );
  }

  return (
    <section style={{ textAlign: "left", padding: "1rem 1.5rem" }}>
      <h1>Înscrierile mele</h1>

      {error && (
        <div
          role="alert"
          style={{
            padding: "0.75rem 1rem",
            marginBottom: "1rem",
            borderRadius: "6px",
            background: "#fee2e2",
            color: "#991b1b",
          }}
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={loadEnrollments}
            style={{ marginTop: "0.5rem" }}
          >
            Reîncearcă
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          style={{
            padding: "0.75rem 1rem",
            marginBottom: "1rem",
            borderRadius: "6px",
            background: "#fee2e2",
            color: "#991b1b",
          }}
        >
          {actionError}
        </div>
      )}

      {!error && items.length === 0 ? (
        <p>Nu ai nicio înscriere încă. Mergi în Catalog pentru a alege un curs.</p>
      ) : (
        <div
          style={{
            display: "grid",
            gap: "1rem",
            gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
            marginTop: "1rem",
          }}
        >
          {items.map((item) => {
            const isActive =
              item.status === "ENROLLED" || item.status === "WAITLISTED";
            const canReEnroll =
              item.status === "CANCELLED" && isWindowOpen(item.course);
            const isBusy = busyCourseId === item.courseId;
            const badgeStyle = STATUS_STYLES[item.status] || {
              background: "#f3f4f6",
              color: "#374151",
            };

            return (
              <article
                key={item.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: "8px",
                  padding: "1rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.5rem",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.5rem",
                    flexWrap: "wrap",
                  }}
                >
                  <strong>
                    {item.course
                      ? `${item.course.code} — ${item.course.title}`
                      : `Curs #${item.courseId}`}
                  </strong>
                  <span
                    style={{
                      ...badgeStyle,
                      padding: "0.2rem 0.6rem",
                      borderRadius: "999px",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                    }}
                  >
                    {STATUS_LABELS[item.status] || item.status}
                  </span>
                </div>

                {item.course && (
                  <p style={{ fontSize: "0.9rem" }}>
                    {item.course.department} · Sem. {item.course.semester} · An{" "}
                    {item.course.year} · {item.course.credits} credite
                  </p>
                )}

                {item.status === "WAITLISTED" && item.waitlistPosition && (
                  <p style={{ fontSize: "0.9rem", fontWeight: 500 }}>
                    Poziție pe lista de așteptare: #{item.waitlistPosition}
                  </p>
                )}

                {isActive && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleCancel(item.courseId)}
                    style={{ marginTop: "0.5rem", alignSelf: "flex-start" }}
                  >
                    {isBusy ? "Se anulează..." : "Anulează înscrierea"}
                  </button>
                )}

                {canReEnroll && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleEnroll(item.courseId)}
                    style={{ marginTop: "0.5rem", alignSelf: "flex-start" }}
                  >
                    {isBusy ? "Se înscrie..." : "Reînscrie-te"}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}