import axios from "axios";

const api = axios.create({
  baseURL: process.env.API_URL ?? "http://localhost:3000",
});

const hongguoApi = {
  getList(limit, offset) {
    return api.post("/get-list", {
      limit,
      offset,
    });
  },

  getBookIdBySeries(seriesId) {
    return api.post("/book-by-series-id", {
      series_id: seriesId,
    });
  },

  getBookDetails(seriesId) {
    return api.post("/book-details-by-series-id", {
      series_id: seriesId,
    });
  },
};

export default hongguoApi;
