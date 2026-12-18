import axios from 'axios';

const API = import.meta.env.VITE_API_URL || 'http://localhost:4000/api/v1';
let accessToken = null;

export const setAccessToken = (token) => {
  accessToken = token;
};

export const getAccessToken = () => accessToken;

const client = axios.create({
  baseURL: API,
  withCredentials: true
});

client.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

export async function getApiHealth() {
  const response = await axios.get(`${API.replace(/\/api\/v1\/?$/, '')}/health`, {
    withCredentials: true,
    validateStatus: () => true
  });
  return response.data;
}

export async function api(path, options = {}) {
  try {
    const method = (options.method || 'GET').toUpperCase();
    let data = options.body;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        // leave string as-is
      }
    }
    const response = await client.request({
      url: path,
      method,
      data,
      headers: {
        ...(options.headers || {})
      }
    });
    if (response.status === 204) return null;
    return response.data;
  } catch (error) {
    const message =
      error.response?.data?.error?.message ||
      error.response?.data?.message ||
      error.message ||
      'Request failed';
    throw new Error(message);
  }
}

export async function uploadImages(files) {
  const formData = new FormData();
  for (const file of files) {
    formData.append('images', file);
  }
  try {
    const response = await client.post('/uploads/images', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data.files || [];
  } catch (error) {
    const message = error.response?.data?.error?.message || error.message || 'Image upload failed';
    throw new Error(message);
  }
}
