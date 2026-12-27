import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await register({ fullName, email, password });
      navigate("/courses", { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-page">
      <h1>Înregistrare student</h1>

      <form onSubmit={handleSubmit} className="auth-form">
        <label>
          Nume complet
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            autoComplete="name"
          />
        </label>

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
          Parolă (minim 8 caractere)
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
            autoComplete="new-password"
          />
        </label>

        {error && (
          <div role="alert" className="error-box">
            <p>{error.message || "Înregistrarea a eșuat."}</p>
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
          {submitting ? "Se creează contul..." : "Creează cont"}
        </button>
      </form>

      <p>
        Ai deja cont? <Link to="/login">Autentifică-te</Link>
      </p>
    </section>
  );
}