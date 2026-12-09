// URL do API Gateway (definida em VITE_API_URL no docker-compose / .env).
export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");
