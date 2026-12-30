import axios from "axios";

const baseURL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";

export const apiClient = axios.create({
  baseURL,
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  const token = sessionStorage.getItem("auth_token");
  if (token && !config.headers?.Authorization) {
    config.headers = {
      ...config.headers,
      Authorization: `Bearer ${token}`,
    };
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const apiError = error?.response?.data?.error;
    if (apiError) {
      return Promise.reject(apiError);
    }
    return Promise.reject({
      code: "NETWORK_ERROR",
      message: error?.message || "Nu s-a putut contacta serverul.",
      details: [],
    });
  }
);