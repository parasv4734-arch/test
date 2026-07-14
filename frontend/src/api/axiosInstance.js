const API_BASE = "http://127.0.0.1:8000";

const getApiBase = () => {
  if (typeof window !== "undefined") {
    let host = window.location.hostname || "127.0.0.1";
    if (host === "localhost") {
      host = "127.0.0.1";
    }
    return `http://${host}:8000`;
  }
  return API_BASE;
};

const axiosInstance = {
  get: async (url, config = {}) => {
    const apiBase = getApiBase();
    let targetUrl = `${apiBase}${url}`;
    if (config.params) {
      const searchParams = new URLSearchParams();
      Object.entries(config.params).forEach(([key, val]) => {
        if (val !== undefined && val !== null) {
          searchParams.append(key, val);
        }
      });
      targetUrl += `?${searchParams.toString()}`;
    }
    const token = localStorage.getItem("lexdocx_token");
    const res = await fetch(targetUrl, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        ...(config.headers || {}),
      }
    });
    if (!res.ok) {
      throw new Error(`HTTP error! status: ${res.status}`);
    }
    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      // Empty response body
    }
    return { data };
  },
  post: async (url, body = {}, config = {}) => {
    const apiBase = getApiBase();
    const token = localStorage.getItem("lexdocx_token");
    const res = await fetch(`${apiBase}${url}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        ...(config.headers || {}),
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      throw new Error(`HTTP error! status: ${res.status}`);
    }
    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      // Empty response body
    }
    return { data };
  },
  patch: async (url, body = {}, config = {}) => {
    const apiBase = getApiBase();
    const token = localStorage.getItem("lexdocx_token");
    const res = await fetch(`${apiBase}${url}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        ...(config.headers || {}),
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      throw new Error(`HTTP error! status: ${res.status}`);
    }
    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      // Empty response body
    }
    return { data };
  }
};

export default axiosInstance;
