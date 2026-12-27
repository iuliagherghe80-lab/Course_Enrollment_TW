import { useEffect, useState } from "react";
import { authApi } from "../api/auth";
import { AuthContext } from "./AuthContextObj";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => sessionStorage.getItem("auth_token"));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadMe() {
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const data = await authApi.me(token);
        if (active) setUser(data.user);
      } catch {
        sessionStorage.removeItem("auth_token");
        if (active) {
          setToken(null);
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadMe();
    return () => {
      active = false;
    };
  }, [token]);

  async function login(credentials) {
    const data = await authApi.login(credentials);
    if (data.token) sessionStorage.setItem("auth_token", data.token);
    setToken(data.token ?? null);
    setUser(data.user);
    return data.user;
  }

  async function register(payload) {
    const data = await authApi.register(payload);
    if (data.token) sessionStorage.setItem("auth_token", data.token);
    setToken(data.token ?? null);
    setUser(data.user);
    return data.user;
  }

  async function logout() {
    try {
      await authApi.logout(token);
    } finally {
      sessionStorage.removeItem("auth_token");
      setToken(null);
      setUser(null);
    }
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
