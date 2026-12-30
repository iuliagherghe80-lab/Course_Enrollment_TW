import { useEffect, useState } from "react";
import { adminReportsApi } from "../api/adminReports";
import "./AdminReportsPage.css";

const DEPARTAMENTE = ["CSIE", "MATE", "FABIZ", "REI", "MAN", "FIN", "MK", "ETA"];
const LIMIT = 20;

export function AdminReportsPage() {
  const [department, setDepartment] = useState("");
  const [semester, setSemester] = useState("");
  const [sort, setSort] = useState("occupancyPercent");
  const [order, setOrder] = useState("desc");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const [summary, setSummary] = useState(null);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadReports() {
      setLoading(true);
      setError(null);

      const params = { sort, order, page, limit: LIMIT };
      if (department) params.department = department;
      if (semester) params.semester = semester;

      try {
        const data = await adminReportsApi.getReports(params, controller.signal);
        setSummary(data.summary);
        setItems(data.items);
        setTotal(data.total);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err?.message || "Nu s-au putut încărca rapoartele.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadReports();
    return () => controller.abort();
  }, [department, semester, sort, order, page, reloadKey]);

  const totalPages = Math.max(1, Math.ceil(total / LIMIT));

  return (
    <section className="reports">
      <h1>Rapoarte administrare</h1>

      {summary && (
        <div className="reports-summary">
          <div className="reports-stat">
            <span>Total cursuri</span>
            <strong>{summary.totalCourses}</strong>
          </div>
          <div className="reports-stat">
            <span>Locuri ocupate</span>
            <strong>
              {summary.totalEnrolled} / {summary.totalCapacity}
            </strong>
          </div>
          <div className="reports-stat">
            <span>Grad mediu de ocupare</span>
            <strong>{summary.overallOccupancyPercent}%</strong>
          </div>
          <div className="reports-stat">
            <span>Studenți pe lista de așteptare</span>
            <strong>{summary.totalWaitlisted}</strong>
          </div>
        </div>
      )}

      <div className="reports-filters">
        <label>
          Departament
          <select
            value={department}
            onChange={(e) => {
              setDepartment(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Toate</option>
            {DEPARTAMENTE.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>

        <label>
          Semestru
          <select
            value={semester}
            onChange={(e) => {
              setSemester(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Ambele</option>
            <option value="1">1</option>
            <option value="2">2</option>
          </select>
        </label>

        <label>
          Ordonează după
          <select
            value={`${sort}:${order}`}
            onChange={(e) => {
              const [col, dir] = e.target.value.split(":");
              setSort(col);
              setOrder(dir);
              setPage(1);
            }}
          >
            <option value="occupancyPercent:desc">Grad ocupare, descrescător</option>
            <option value="occupancyPercent:asc">Grad ocupare, crescător</option>
            <option value="waitlistCount:desc">Listă așteptare, descrescător</option>
            <option value="enrolledCount:desc">Înscriși, descrescător</option>
            <option value="title:asc">Titlu, A–Z</option>
          </select>
        </label>
      </div>

      {error && (
        <div role="alert" className="reports-error">
          <p>{error}</p>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)}>
            Reîncearcă
          </button>
        </div>
      )}

      {loading && <p>Se încarcă rapoartele...</p>}

      {!loading && !error && items.length === 0 && (
        <p>Nu există cursuri pentru filtrele selectate.</p>
      )}

      {!loading && !error && items.length > 0 && (
        <>
          <div className="reports-table-wrap">
            <table className="reports-table">
              <thead>
                <tr>
                  <th>Cod</th>
                  <th>Titlu</th>
                  <th>Dept.</th>
                  <th>Sem./An</th>
                  <th>Înscriși / Capacitate</th>
                  <th>Ocupare</th>
                  <th>Așteptare</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.code}</td>
                    <td>{item.title}</td>
                    <td>{item.department}</td>
                    <td>
                      {item.semester} / {item.year}
                    </td>
                    <td>
                      {item.enrolledCount} / {item.capacity}
                    </td>
                    <td>{item.occupancyPercent}%</td>
                    <td>{item.waitlistCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="reports-pagination">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Înapoi
            </button>
            <span>
              Pagina {page} din {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Înainte
            </button>
          </div>
        </>
      )}
    </section>
  );
}