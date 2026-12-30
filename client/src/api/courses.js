import {apiClient} from "./client";

export const coursesApi={
    async list(params, signal){
        const {data}=await apiClient.get("/courses", {params, signal});
        return data;
    },

    async getById(id){
        const {data}=await apiClient.get(`/courses/${id}`);
        return data;
    },
};