import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await login({ email, password });
      const redirectTo = location.state?.from?.pathname || "/courses";
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-page">
      <h1>Autentificare</h1>

      <form onSubmit={handleSubmit} className="auth-form">
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </label>

        <label>
          Parolă
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
        </label>

        {error && (
          <div role="alert" className="error-box">
            <p>{error.message || "Autentificarea a eșuat."}</p>
            {Array.isArray(error.details) && error.details.length > 0 && (
              <ul>
                {error.details.map((d, idx) => (
                  <li key={`${d.field || "field"}-${idx}`}>{d.message}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <button type="submit" disabled={submitting}>
          {submitting ? "Se autentifică..." : "Intră în cont"}
        </button>
      </form>

      <p>
        Nu ai cont? <Link to="/register">Înregistrează-te</Link>
      </p>
    </section>
  );
}