import axios from 'axios';
import type { AxiosProgressEvent } from 'axios';
import type {
  CommentPage,
  CreateSpotPayload,
  CreateSpotUrlPayload,
  LikeResponse,
  PhotoSpot,
  SpotComment,
  UpdateSpotPayload,
} from '../types';

export type UploadProgress = (percent: number) => void;

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api',
});

// Request interceptor to attach JWT token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

// Response interceptor to handle token expiration
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && (error.response.status === 401 || error.response.status === 403)) {
      // Clear token to prevent fake-logged-in UI
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      // Dispatch a custom event so the AuthContext can pick it up
      window.dispatchEvent(new Event('auth:unauthorized'));
    }
    return Promise.reject(error);
  },
);

const apiOrigin = ((): string => {
  const base = api.defaults.baseURL ?? '';
  try {
    return new URL(base).origin;
  } catch {
    return '';
  }
})();

/**
 * Local media URLs are stored as stable API paths (`/api/media/<key>`), so the
 * record survives host/port changes. Legacy records keep their absolute URL.
 */
export const resolveMediaUrl = (url: string): string => {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  if (url.startsWith('/')) return `${apiOrigin}${url}`;
  return url;
};

export const fetchSpots = async (): Promise<PhotoSpot[]> => {
  const response = await api.get<PhotoSpot[]>('/spots');
  return response.data;
};

export const fetchSpot = async (id: number): Promise<PhotoSpot> => {
  const response = await api.get<PhotoSpot>(`/spots/${id}`);
  return response.data;
};

const progressHandler = (onProgress?: UploadProgress) =>
  onProgress
    ? (event: AxiosProgressEvent) => {
        if (typeof event.total === 'number' && event.total > 0) {
          onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        }
      }
    : undefined;

export const createSpot = async (
  data: CreateSpotPayload,
  onProgress?: UploadProgress,
): Promise<PhotoSpot> => {
  const response = await api.post<PhotoSpot>('/spots', data, {
    onUploadProgress: progressHandler(onProgress),
    timeout: 120_000,
  });
  return response.data;
};

export const createSpotFromUrl = async (data: CreateSpotUrlPayload): Promise<PhotoSpot> => {
  const response = await api.post<PhotoSpot>('/spots', data);
  return response.data;
};

export const updateSpot = async (id: number, data: UpdateSpotPayload): Promise<PhotoSpot> => {
  const response = await api.put<PhotoSpot>(`/spots/${id}`, data);
  return response.data;
};

export const deleteSpot = async (id: number): Promise<void> => {
  await api.delete(`/spots/${id}`);
};

export const likeSpot = async (id: number): Promise<LikeResponse> => {
  const response = await api.post<LikeResponse>(`/spots/${id}/like`);
  return response.data;
};

export const unlikeSpot = async (id: number): Promise<LikeResponse> => {
  const response = await api.delete<LikeResponse>(`/spots/${id}/like`);
  return response.data;
};

export const fetchComments = async (
  spotId: number,
  cursor?: number | null,
  limit = 20,
): Promise<CommentPage> => {
  const response = await api.get<CommentPage>(`/spots/${spotId}/comments`, {
    params: { limit, ...(cursor ? { cursor } : {}) },
  });
  return response.data;
};

export const createComment = async (spotId: number, body: string): Promise<SpotComment> => {
  const response = await api.post<SpotComment>(`/spots/${spotId}/comments`, { body });
  return response.data;
};

export const deleteComment = async (spotId: number, commentId: number): Promise<void> => {
  await api.delete(`/spots/${spotId}/comments/${commentId}`);
};

export const readApiError = (error: unknown, fallback: string): string => {
  const candidate = error as { response?: { data?: { error?: string } } };
  return candidate.response?.data?.error || fallback;
};

export default api;
