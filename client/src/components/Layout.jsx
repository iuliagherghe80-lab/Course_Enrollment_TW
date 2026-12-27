import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <Link to="/courses" className="brand">
          Course Enrollment
        </Link>

        <nav className="app-nav" aria-label="Navigație principală">
          <NavLink to="/courses">Catalog</NavLink>
          {user?.role === "STUDENT" && (
            <NavLink to="/my-enrollments">Înscrierile mele</NavLink>
          )}
          {user?.role === "ADMIN" && (
            <NavLink to="/admin/reports">Rapoarte</NavLink>
          )}
        </nav>

        <div className="app-user">
          <span>
            {user?.email} ({user?.role})
          </span>
          <button type="button" onClick={handleLogout}>
            Deconectare
          </button>
        </div>
      </header>

      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}