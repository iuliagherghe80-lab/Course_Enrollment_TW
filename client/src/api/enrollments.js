import { apiClient } from "./client";

export const enrollmentsApi = {
  async listMine() {
    const { data } = await apiClient.get("/me/enrollments");
    return data;
  },

  async enroll(courseId) {
    const { data } = await apiClient.post(`/courses/${courseId}/enroll`);
    return data;
  },

  async cancel(courseId) {
    const { data } = await apiClient.delete(`/courses/${courseId}/enroll`);
    return data;
  },
};