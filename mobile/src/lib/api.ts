import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// The live Houzeey API. Override with EXPO_PUBLIC_API_URL for local testing.
export const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://handsome-upliftment-production.up.railway.app';

// The website, for pages the app opens in the browser (for example, going live).
export const SITE_URL = process.env.EXPO_PUBLIC_SITE_URL || 'https://www.houzeey.com';

const TOKEN_KEY = 'houzeey_token';

// SecureStore keeps the login token in the iPhone Keychain / Android Keystore.
// (The web preview has no SecureStore, so it falls back to localStorage.)
export async function getToken(): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(TOKEN_KEY) ?? null;
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string | null) {
  if (Platform.OS === 'web') {
    if (token) globalThis.localStorage?.setItem(TOKEN_KEY, token);
    else globalThis.localStorage?.removeItem(TOKEN_KEY);
    return;
  }
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(API_URL + path, { method: options.method || 'GET', headers, body });
  } catch (e) {
    console.warn(`Request to ${path} failed:`, e);
    throw new ApiError('No internet connection. Please try again.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Something went wrong (${res.status})`, res.status, data.code);
  return data as T;
}

const get = <T>(path: string) => request<T>(path);
const post = <T>(path: string, body: unknown = {}) => request<T>(path, { method: 'POST', body });
const del = <T>(path: string, body?: unknown) => request<T>(path, { method: 'DELETE', body });
const put = <T>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body });

// ---- Types (match the API responses) ----
export type User = {
  id: string;
  name: string;
  email: string;
  role: 'buyer' | 'seller';
  verified: boolean;
  is_admin: boolean;
  avatar_url: string | null;
  phone?: string | null;
  created_at?: string;
  buyer_finance?: 'cash' | 'pre_approved' | 'arranging' | null;
  buyer_settle?: '30' | '60' | '90' | null;
  buyer_sell_first?: boolean | null;
};

export type Listing = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  address: string | null;
  suburb: string | null;
  state: string | null;
  postcode: string | null;
  property_type: string | null;
  price: string | null;
  price_max: string | null;
  price_display: 'exact' | 'range' | 'contact' | null;
  beds: number | null;
  baths: number | null;
  cars: number | null;
  land_size: number | null;
  status: string;
  features: string[];
  contract_ready?: boolean;
  review_only?: boolean;
  created_at: string;
  seller_name: string;
  seller_verified?: boolean;
  primary_image?: string | null;
  video: { url: string; thumbnailUrl: string | null } | null;
};

export type Post = Listing & {
  images: string[];
  like_count: number;
  liked: boolean;
  saved: boolean;
  comment_count: number;
  recent_comments: { id: string; body: string; name: string; created_at: string }[];
};

export type LiveOpenHome = {
  id: string;
  starts_at: string;
  kind: 'link' | 'houzeey';
  live_status: 'scheduled' | 'live' | 'ended';
  past: boolean;
  url: string | null;
  room: boolean;
};

export type ListingDetail = Listing & {
  images: { id: string; url: string }[];
  seller_since?: string;
  live_open_homes?: LiveOpenHome[];
  inspection_questions?: string[];
  interested?: boolean;
  video_watched?: boolean;
};

// ---- Offers ----
export type OfferStatus = 'pending' | 'countered' | 'accepted' | 'rejected' | 'withdrawn';
export type OfferEvent = {
  made_by_role: 'buyer' | 'seller';
  action: 'submitted' | 'countered' | 'accepted' | 'rejected' | 'withdrawn';
  offer_price: string | null;
  settlement_date: string | null;
  note: string | null;
  created_at: string;
};
export type BuyerCard = {
  buyer_verified?: boolean;
  buyer_finance?: string | null;
  buyer_settle?: string | null;
  buyer_sell_first?: boolean | null;
};
export type Offer = BuyerCard & {
  id: string;
  listing_id: string;
  buyer_id: string;
  seller_id: string;
  offer_price: string;
  deposit_amount: string | null;
  settlement_date: string | null;
  finance_clause: boolean;
  building_inspection: boolean;
  conditions: string | null;
  status: OfferStatus;
  current_offer_by: 'buyer' | 'seller';
  listing_address: string | null;
  listing_suburb: string | null;
  listing_state: string | null;
  listing_postcode: string | null;
  listing_price: string | null;
  listing_price_display: Listing['price_display'];
  listing_image: string | null;
  buyer_name?: string;
  seller_name?: string;
  history: OfferEvent[];
};

// ---- Messages ----
export type Conversation = {
  id: string;
  listing_id: string | null;
  listing_title: string | null;
  listing_suburb: string | null;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: string | number;
  other_user_id: string;
  other_user_name: string;
};
export type ChatMessage = { id: string; conversation_id: string; sender_id: string; content: string; created_at: string };

// ---- Inspections ----
export type Slot = { id: string; listing_id: string; datetime: string };
export type Inspection = BuyerCard & {
  id: string;
  listing_id: string;
  slot_id: string | null;
  datetime: string;
  status: 'requested' | 'confirmed' | 'declined';
  notes: string | null;
  answers?: { q: string; a: string }[] | null;
  booker_name?: string;
  listing_address?: string;
  listing_suburb?: string;
  owner_name?: string;
};

export type LiveRoom = {
  id: string;
  listing: { id: string; suburb: string; state: string; address?: string };
  starts_at: string;
  status: 'scheduled' | 'live' | 'ended';
  is_owner: boolean;
  can_watch: boolean;
  reason: 'blocked' | 'verify' | null;
  play_url: string | null;
};

export type LiveMessage = { id: number; body: string; name: string; is_owner: boolean; mine: boolean; user_id?: string; created_at: string };

export type Comment = { id: string; body: string; name: string; created_at: string; user_id?: string };

export type MyListing = Listing & {
  solicitor_review_status: 'pending' | 'approved' | 'rejected' | 'superseded' | null;
  enquiries: string | number;
};

export type IdentityCheck = {
  status: 'pending' | 'approved' | 'rejected';
  method?: 'upload' | 'didit';
  provider_status?: string | null;
  notes?: string | null;
};

export type SolicitorFirm = { id: string; firm: string; contact_name: string; phone: string | null; email: string; states: string[]; suburbs: string; website: string | null; referral_fee: boolean };

export const api = {
  auth: {
    login: (email: string, password: string) => post<{ token: string; user: User }>('/api/auth/login', { email, password }),
    register: (data: { name: string; email: string; password: string; role: 'buyer' | 'seller' }) =>
      post<{ token: string; user: User }>('/api/auth/register', data),
    logout: () => post<{ success: boolean }>('/api/auth/logout'),
    me: () => get<User>('/api/auth/me'),
    forgotPassword: (email: string) => post<{ message?: string }>('/api/auth/forgot-password', { email }),
    deleteAccount: (password: string) => del<{ success: boolean }>('/api/auth/account', { password }),
  },
  feed: (params: { q?: string; filter?: 'all' | 'video'; limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return get<{ posts: Post[]; hasMore: boolean }>(`/api/social/feed?${qs}`);
  },
  listing: (id: string) => get<ListingDetail>(`/api/listings/${id}`),
  like: (id: string) => post(`/api/social/listings/${id}/like`),
  unlike: (id: string) => del(`/api/social/listings/${id}/like`),
  comments: (id: string) => get<Comment[]>(`/api/social/listings/${id}/comments`),
  comment: (id: string, body: string) => post<Comment>(`/api/social/listings/${id}/comments`, { body }),
  saved: {
    list: () => get<Listing[]>('/api/saved'),
    save: (id: string) => post(`/api/saved/${id}`),
    unsave: (id: string) => del(`/api/saved/${id}`),
  },
  sell: {
    create: (form: FormData) => post<{ id: string; status: string }>('/api/listings', form),
    update: (id: string, data: { status?: string; contract_ready?: boolean }) => put<Listing>(`/api/listings/${id}`, data),
    mine: () => get<MyListing[]>('/api/listings/my'),
    videoUploadUrl: (listingId: string, contentType: string, fileSize: number) =>
      post<{ videoId: string; uploadUrl: string; headers: Record<string, string> }>(
        `/api/videos/listings/${listingId}/upload-url`, { contentType, fileSize }),
    videoComplete: (videoId: string) => post(`/api/videos/${videoId}/complete`),
    solicitorList: (state?: string) => get<SolicitorFirm[]>(`/api/solicitors${state ? `?state=${encodeURIComponent(state)}` : ''}`),
  },
  identity: {
    me: () => get<IdentityCheck | null>('/api/identity/me'),
  },
  // Quick ID check through Didit
  idCheck: {
    start: () => post<{ url: string; session_id: string; callback: string }>('/api/id-check/didit/start', {}),
    status: () => get<IdentityCheck | null>('/api/id-check/didit/status'),
  },
  // Houzeey Live: owners stream from the website; invited buyers watch and chat here.
  live: {
    get: (id: string) => get<LiveRoom>(`/api/live/${id}`),
    chat: (id: string, after = 0) => get<{ status: LiveRoom['status']; messages: LiveMessage[] }>(`/api/live/${id}/chat?after=${after}`),
    send: (id: string, body: string) => post<LiveMessage>(`/api/live/${id}/chat`, { body }),
    hide: (id: string, messageId: number) => del(`/api/live/${id}/chat/${messageId}`),
    block: (id: string, userId: string) => post(`/api/live/${id}/block`, { user_id: userId }),
    report: (id: string, reason: string, messageId?: number) => post(`/api/live/${id}/report`, { reason, ...(messageId ? { message_id: messageId } : {}) }),
  },
  // Report a listing, message, comment or person; block someone so you can't message each other.
  safety: {
    report: (kind: 'listing' | 'message' | 'comment' | 'user', id: string, reason: string) => post('/api/safety/report', { kind, id, reason }),
    blocks: () => get<{ id: string; name: string; created_at: string }[]>('/api/safety/blocks'),
    block: (userId: string) => post('/api/safety/blocks', { user_id: userId }),
    unblock: (userId: string) => del(`/api/safety/blocks/${userId}`),
  },
  startConversation: (listingId: string, recipientId: string, message: string) =>
    post<{ conversation_id: string }>('/api/conversations', { listing_id: listingId, recipient_id: recipientId, message }),
  conversations: {
    list: () => get<Conversation[]>('/api/conversations'),
    messages: (id: string) => get<ChatMessage[]>(`/api/conversations/${id}/messages`),
    send: (id: string, content: string) => post<ChatMessage>(`/api/conversations/${id}/messages`, { content }),
  },
  // "Register your interest": verified ID, the 3 buyer questions and the owner's questions. Not an offer.
  interest: {
    register: (listingId: string, data: { buyer_finance: string; buyer_settle: string; buyer_sell_first: string; answers: string[] }) =>
      post<{ interested: boolean }>(`/api/social/listings/${listingId}/interest`, data),
    withdraw: (listingId: string) => del<{ interested: boolean }>(`/api/social/listings/${listingId}/interest`),
    watched: (listingId: string) => post(`/api/social/listings/${listingId}/watched`),
  },
  offers: {
    mine: () => get<Offer[]>('/api/offers/mine'),
    received: () => get<Offer[]>('/api/offers/received'),
    submit: (data: {
      listing_id: string; offer_price: number; deposit_amount: number; settlement_date: string;
      finance_clause: boolean; finance_days: number | null; building_inspection: boolean; building_days: number | null; conditions: string | null;
    }) => post<Offer>('/api/offers', data),
    counter: (id: string, data: { offer_price: number; settlement_date: string; note?: string }) => post<Offer>(`/api/offers/${id}/counter`, data),
    accept: (id: string) => post<Offer>(`/api/offers/${id}/accept`),
    reject: (id: string) => post<Offer>(`/api/offers/${id}/reject`),
    withdraw: (id: string) => post<Offer>(`/api/offers/${id}/withdraw`),
  },
  inspections: {
    slots: (listingId: string) => get<Slot[]>(`/api/inspections/listing/${listingId}/slots`),
    mine: () => get<Inspection[]>('/api/inspections/mine'),
    forListing: (listingId: string) => get<Inspection[]>(`/api/inspections/listing/${listingId}`),
    book: (slotId: string, notes: string) => post<Inspection>(`/api/inspections/book/${slotId}`, { notes }),
    request: (listingId: string, datetime: string, notes: string) => post<Inspection>(`/api/inspections/request/${listingId}`, { datetime, notes }),
    confirm: (id: string) => post<Inspection>(`/api/inspections/${id}/confirm`),
    decline: (id: string) => post<Inspection>(`/api/inspections/${id}/decline`),
    cancel: (id: string) => del(`/api/inspections/${id}`),
  },
};
