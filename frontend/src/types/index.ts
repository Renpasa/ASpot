export interface PhotoSpotUser {
  username: string;
}

export interface PhotoSpot {
  id: number;
  user_id: number;
  place_id: string | null;
  lat: number | null;
  lng: number | null;
  title: string | null;
  caption: string | null;
  hashtags: string | null;
  photo_url: string;
  media_key: string | null;
  mime_type: string | null;
  is_fixture: boolean;
  best_time: string | null;
  composition_tips: string | null;
  created_at: string;
  updated_at: string;
  user: PhotoSpotUser;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  isOwner: boolean;
}

export interface CreateSpotPayload {
  photo_base64: string;
  photo_mime: string;
  caption?: string;
  lat?: number;
  lng?: number;
  hashtags?: string;
  best_time?: string;
  composition_tips?: string;
  title?: string;
}

export interface CreateSpotUrlPayload {
  photo_url: string;
  title: string;
  lat: number;
  lng: number;
  caption?: string;
  hashtags?: string;
  best_time?: string;
  composition_tips?: string;
}

export interface UpdateSpotPayload {
  title?: string | null;
  caption?: string | null;
  hashtags?: string | null;
  best_time?: string | null;
  composition_tips?: string | null;
  place_id?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface SpotComment {
  id: number;
  spot_id: number;
  body: string;
  created_at: string;
  user: PhotoSpotUser;
  isMine: boolean;
}

export interface CommentPage {
  comments: SpotComment[];
  nextCursor: number | null;
  total: number;
}

export interface LikeResponse {
  liked: boolean;
  likeCount: number;
}

export type DiscoveryMode = 'nearby' | 'inspiration';

export type NearbyLocationState =
  | 'idle'
  | 'locating'
  | 'located'
  | 'denied'
  | 'unavailable'
  | 'manual';
