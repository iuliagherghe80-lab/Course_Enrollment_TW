import { apiClient } from "./client";

export const authApi = {
  async register(payload) {
    const { data } = await apiClient.post("/auth/register", payload);
    return data;
  },

  async login(credentials) {
    const { data } = await apiClient.post("/auth/login", credentials);
    return data;
  },

  async logout() {
    const { data } = await apiClient.post("/auth/logout");
    return data;
  },

  async me() {
    const { data } = await apiClient.get("/auth/me");
    return data;
  },
};