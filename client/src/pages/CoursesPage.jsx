import { useEffect, useState } from "react";
import { coursesApi } from "../api/courses";
import { enrollmentsApi } from "../api/enrollments";
import "./CoursesPage.css";

const DEPARTAMENTE = ["CSIE", "MATE", "FABIZ", "REI", "MAN", "FIN", "MK", "ETA"];
const LIMITA = 20;

const SORTARI = [
  { valoare: "title", eticheta: "Titlu" },
  { valoare: "code", eticheta: "Cod" },
  { valoare: "credits", eticheta: "Credite" },
  { valoare: "capacity", eticheta: "Capacitate" },
  { valoare: "year", eticheta: "An" },
];

export function CoursesPage() {
  const [cautareScrisa, setCautareScrisa] = useState("");
  const [cautare, setCautare] = useState("");
  const [department, setDepartment] = useState("");
  const [semester, setSemester] = useState("");
  const [sort, setSort] = useState("title");
  const [order, setOrder] = useState("asc");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [cursInLucru, setCursInLucru] = useState(null);
  const [mesaj, setMesaj] = useState(null);

  useEffect(() => {
    const ceas = setTimeout(() => {
      setCautare(cautareScrisa);
      setPage(1);
    }, 300);

    return () => clearTimeout(ceas);
  }, [cautareScrisa]);

  useEffect(() => {
    const controler = new AbortController();

    async function incarca() {
      setLoading(true);
      setError(null);

      const parametri = { sort, order, page, limit: LIMITA };
      if (cautare !== "") {
        parametri.search = cautare;
      }
      if (department !== "") {
        parametri.department = department;
      }
      if (semester !== "") {
        parametri.semester = semester;
      }

      try {
        const date = await coursesApi.list(parametri, controler.signal);
        setItems(date.items);
        setTotal(date.total);
      } catch (err) {
        if (controler.signal.aborted) {
          return;
        }
        setError(err?.message || "Nu s-au putut incarca cursurile.");
      }
      finally {
        if (!controler.signal.aborted) {
          setLoading(false);
        }
      }
    }

    incarca();

    return () => controler.abort();
  }, [cautare, department, semester, sort, order, page]);

  function schimbaFiltru(functieDeSetare, valoare) {
    functieDeSetare(valoare);
    setPage(1);
  }

  async function inscrieLa(curs) {
    setMesaj(null);
    setCursInLucru(curs.id);

    try {
      const raspuns = await enrollmentsApi.enroll(curs.id);
      const stare = raspuns?.enrollment?.status;
      if (stare === "WAITLISTED") {
        setMesaj(`Cursul ${curs.code} este plin. Ai intrat pe lista de asteptare.`);
      } else {
        setMesaj(`Te-ai inscris la ${curs.code}.`);
      }
    } catch (err) {
      setMesaj(err?.message || "Inscrierea nu a reusit.");
    } finally {
      setCursInLucru(null);
    }
  }

  const ultimaPagina = Math.max(1, Math.ceil(total / LIMITA));

  return (
    <section className="catalog">
      <h1>Catalog cursuri</h1>
      <div className="catalog-filtre">
        <labell>
          Cauta dupa cod sau titlu
          <input type="search" value={cautareScrisa}
            onChange={(e) => setCautareScrisa(e.target.value)}
            placeholder="de exemplu: statistica"
          />
        </labell>

        <label>
          Departament
          <select
            value={department}
            onChange={(e) => schimbaFiltru(setDepartment, e.target.value)}
          >
            <option value="">Toate</option>
            {DEPARTAMENTE.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>

        <label>
          Semestru
          <select
            value={semester}
            onChange={(e) => schimbaFiltru(setSemester, e.target.value)}
          >
            <option value="">Ambele</option>
            <option value="1">1</option>
            <option value="2">2</option>
          </select>
        </label>

        <label>
          Ordoneaza dupa
          <select
            value={`${sort}:${order}`}
            onChange={(e) => {
              const [coloana, directie] = e.target.value.split(":");
              setSort(coloana);
              setOrder(directie);
              setPage(1);
            }}
          >
            {SORTARI.map((s) => (
              <optgroup key={s.valoare} label={s.eticheta}>
                <option value={`${s.valoare}:asc`}>{s.eticheta}, crescator</option>
                <option value={`${s.valoare}:desc`}>{s.eticheta}, descrescator</option>
              </optgroup>
            ))}
          </select>
        </label>
      </div>

      {mesaj && <p className="catalog-mesaj" role="status">{mesaj}</p>}
      {error && (
        <div className="catalog-eroare" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => setPage(page)}>Reincearca</button>
        </div>
      )}

      {loading && <p>Se incarca cursurile...</p>}
      {!loading && !error && items.length === 0 && (
        <p>Niciun curs nu corespunde filtrelor alese.</p>
      )}

      {!loading && !error && items.length > 0 && (
        <>
          <p className="catalog-meta">{total} cursuri gasite</p>

          <div className="catalog-lista">
            {items.map((curs) => {
              const locuriRamase = curs.capacity - curs.enrolledCount;
              const estePlin = locuriRamase <= 0;

              return (
                <article className="catalog-card" key={curs.id}>
                  <h2>{curs.code} — {curs.title}</h2>

                  <p className="catalog-meta">
                    {curs.department} · Sem. {curs.semester} · An {curs.year} · {curs.credits} credite
                  </p>

                  <p className={estePlin ? "catalog-locuri plin" : "catalog-locuri"}>
                    {estePlin
                      ? "Niciun loc liber"
                      : `${locuriRamase} locuri libere din ${curs.capacity}`}
                  </p>

                  <button
                    type="button"
                    disabled={cursInLucru === curs.id}
                    onClick={() => inscrieLa(curs)}
                  >
                    {cursInLucru === curs.id
                      ? "Se trimite..."
                      : estePlin ? "Intra pe lista de asteptare" : "Inscrie-ma"}
                  </button>
                </article>
              );
            })}
          </div>

          <div className="catalog-paginare">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Inapoi
            </button>

            <span>Pagina {page} din {ultimaPagina}</span>

            <button
              type="button"
              disabled={page >= ultimaPagina}
              onClick={() => setPage(page + 1)}
            >
              Inainte
            </button>
          </div>
        </>
      )}
    </section>
  );
}