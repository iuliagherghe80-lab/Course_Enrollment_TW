import { useEffect, useState } from "react";
import { coursesApi } from "../api/courses";
import { enrollmentsApi } from "../api/enrollments";
import { useAuth } from "../context/useAuth";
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
  const [inscrierileMele, setInscrierileMele] = useState({});
  const [reincarca, setReincarca] = useState(0);

  const { user } = useAuth();
  const esteStudent = user?.role === "STUDENT";

  useEffect(() => {
    const ceas = setTimeout(() => {
      setCautare(cautareScrisa);
      setPage(1);
    }, 300);

    return () => clearTimeout(ceas);
  }, [cautareScrisa]);

  useEffect(() => {
    if (!esteStudent) {
      return;
    }

    let activ = true;

    async function incarcaInscrierile() {
      try {
        const date = await enrollmentsApi.listMine();
        if (!activ) {
          return;
        }
        const dupaCurs = {};
        for (const item of date.items) {
          if (item.status === "ENROLLED" || item.status === "WAITLISTED") {
            dupaCurs[item.courseId] = item.status;
          }
        }
        setInscrierileMele(dupaCurs);
      } catch {
        //Butoanele raman pe neutru
      }
    }

    incarcaInscrierile();
    return () => { activ = false; };
  }, [esteStudent, reincarca]);

  useEffect(() => {
    if (!mesaj) {
      return;
    }
    const ceas = setTimeout(() => setMesaj(null), 4000);
    return () => clearTimeout(ceas);
  }, [mesaj]);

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
  }, [cautare, department, semester, sort, order, page, reincarca]);

  function schimbaFiltru(functieDeSetare, valoare) {
    functieDeSetare(valoare);
    setPage(1);
  }

  function arataMesaj(text, fel) {
    setMesaj({ text, fel });
  }

  async function inscrieLa(curs) {
    setCursInLucru(curs.id);

    try {
      const raspuns = await enrollmentsApi.enroll(curs.id);
      const stare = raspuns?.enrollment?.status;

      setInscrierileMele((vechi) => ({ ...vechi, [curs.id]: stare }));

      if (stare === "WAITLISTED") {
        arataMesaj(`${curs.code} este plin. Ai intrat pe lista de asteptare.`, "atentie");
      } else {
        arataMesaj(`Te-ai inscris la ${curs.code}.`, "reusita");
      }

      setReincarca((n) => n + 1);
    } catch (err) {
      arataMesaj(err?.message || "Inscrierea nu a reusit.", "eroare");
    } finally {
      setCursInLucru(null);
    }
  }

  async function anuleazaLa(curs) {
    setCursInLucru(curs.id);

    try {
      await enrollmentsApi.cancel(curs.id);

      setInscrierileMele((vechi) => {
        const nou = { ...vechi };
        delete nou[curs.id];
        return nou;
      });

      arataMesaj(`Ai renuntat la ${curs.code}.`, "reusita");
      setReincarca((n) => n + 1);
    } catch (err) {
      arataMesaj(err?.message || "Anularea nu a reusit.", "eroare");
    } finally {
      setCursInLucru(null);
    }
  }

  const ultimaPagina = Math.max(1, Math.ceil(total / LIMITA));

  return (
    <section className="catalog">
      <h1>Catalog cursuri</h1>
      <div className="catalog-filtre">
        <label>
          Cauta dupa cod sau titlu
          <input type="search" value={cautareScrisa}
            onChange={(e) => setCautareScrisa(e.target.value)}
            placeholder="de exemplu: statistica"
          />
        </label>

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

      {mesaj && (
        <div className={`catalog-toast ${mesaj.fel}`} role="status">
          {mesaj.text}
          <button type="button" className="catalog-toast-inchide" onClick={() => setMesaj(null)}>
            ×
          </button>
        </div>
      )}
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

              const acum = new Date();
              const fereastraDeschisa =
                new Date(curs.enrollStart) <= acum && acum < new Date(curs.enrollEnd);

              const stareaMea = inscrierileMele[curs.id];
              const seTrimite = cursInLucru === curs.id;

              let clasaLocuri = "catalog-locuri";
              let textLocuri = locuriRamase + " locuri libere din " + curs.capacity;
              if (estePlin) {
                clasaLocuri = "catalog-locuri plin";
                textLocuri = "Niciun loc liber";
              }

              let textAnulare = "Renunta";
              if (seTrimite) {
                textAnulare = "Se trimite...";
              }

              let textInscriere = "Inscrie-ma";
              if (seTrimite) {
                textInscriere = "Se trimite...";
              } else if (!fereastraDeschisa) {
                textInscriere = "Inscrieri inchise";
              } else if (estePlin) {
                textInscriere = "Intra pe lista de asteptare";
              }

              return (
                <article className="catalog-card" key={curs.id}>
                  <h2>{curs.code} — {curs.title}</h2>

                  <p className="catalog-meta">
                    {curs.department} · Sem. {curs.semester} · An {curs.year} · {curs.credits} credite
                  </p>

                  <p className={clasaLocuri}>{textLocuri}</p>

                  {!fereastraDeschisa && (
                    <p className="catalog-inchis">
                      Inscrierile sunt inchise pentru acest curs.
                    </p>
                  )}

                  {stareaMea === "ENROLLED" && (
                    <p className="catalog-starea-mea reusita">Esti inscris la acest curs.</p>
                  )}

                  {stareaMea === "WAITLISTED" && (
                    <p className="catalog-starea-mea atentie">Esti pe lista de asteptare.</p>
                  )}

                  {esteStudent && stareaMea && (
                    <button
                      type="button"
                      disabled={seTrimite}
                      onClick={() => anuleazaLa(curs)}
                    >
                      {textAnulare}
                    </button>
                  )}

                  {esteStudent && !stareaMea && (
                    <button
                      type="button"
                      disabled={seTrimite || !fereastraDeschisa}
                      onClick={() => inscrieLa(curs)}
                    >
                      {textInscriere}
                    </button>
                  )}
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