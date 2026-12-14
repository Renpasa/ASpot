import axios from 'axios';
import type { LikeState, PhotoSpot, CreateSpotPayload, SocialComment, SpotSocial } from '../types';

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
  }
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
  }
);

export const fetchSpots = async (): Promise<PhotoSpot[]> => {
  const response = await api.get<PhotoSpot[]>('/spots');
  return response.data;
};

export const createSpot = async (data: CreateSpotPayload): Promise<PhotoSpot> => {
  const response = await api.post<PhotoSpot>('/spots', data);
  return response.data;
};

export const fetchSpotSocial = async (spotId: number, cursor?: number): Promise<SpotSocial> => {
  const config = cursor === undefined ? undefined : { params: { cursor } };
  const response = await api.get<SpotSocial>(`/spots/${spotId}/social`, config);
  return response.data;
};

export const likeSpot = async (spotId: number): Promise<LikeState> => {
  const response = await api.post<LikeState>(`/spots/${spotId}/likes`);
  return response.data;
};

export const unlikeSpot = async (spotId: number): Promise<LikeState> => {
  const response = await api.delete<LikeState>(`/spots/${spotId}/likes`);
  return response.data;
};

export const createSpotComment = async (spotId: number, content: string): Promise<SocialComment> => {
  const response = await api.post<SocialComment>(`/spots/${spotId}/comments`, { content });
  return response.data;
};

export const deleteSpotComment = async (spotId: number, commentId: number): Promise<void> => {
  await api.delete(`/spots/${spotId}/comments/${commentId}`);
};

export default api;
