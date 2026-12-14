export interface PhotoSpot {
  id: number;
  lat: number;
  lng: number;
  title: string;
  photo_url: string;
  best_time: string | null;
  composition_tips: string | null;
  user: {
    username: string;
  };
}

export interface CreateSpotPayload {
  lat: number;
  lng: number;
  title: string;
  photo_url: string;
  best_time?: string;
  composition_tips?: string;
}

export interface SocialComment {
  id: number;
  content: string;
  created_at: string;
  author: {
    id: number;
    username: string;
  };
}

export interface SpotSocial {
  likeCount: number;
  likedByMe: boolean;
  comments: SocialComment[];
  nextCursor: number | null;
}

export interface LikeState {
  liked: boolean;
  likeCount: number;
}
