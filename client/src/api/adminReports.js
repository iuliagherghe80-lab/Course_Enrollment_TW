import { apiClient } from "./client";

export const adminReportsApi = {
  async getReports(params, signal) {
    const { data } = await apiClient.get("/admin/reports", { params, signal });
    return data;
  },
};