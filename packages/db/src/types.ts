export type Idr = number | string;

export type ChecklistRow = { id?: string; label: string; done?: boolean };

export type ProfileRow = {
  id: string;
  full_name: string;
  avatar_url: string | null;
  bio: string | null;
  avg_rating: Idr | null;
  rating_count: number;
  completed_jobs: number;
  level: "bronze" | "silver" | "gold";
  phone_verified_at: string | null;
  identity_status: "unverified" | "pending" | "verified" | "rejected";
};

export type AccountRow = {
  user_id: string;
  wallet_balance_idr: Idr;
  escrow_balance_idr: Idr;
  reward_points: number;
  cod_debt_idr: Idr;
  cancelled_jobs: number;
};

export type JobRow = {
  id: string;
  requester_id: string;
  solver_id: string | null;
  title: string;
  raw_description: string;
  job_mode: "offline" | "online";
  category: string;
  area_label: string | null;
  price_idr: Idr;
  agreed_price_idr: Idr | null;
  reward_points_offer: number;
  ai_checklist: ChecklistRow[] | null;
  checklist_state: ChecklistRow[] | null;
  ai_meta: {
    estimatedMinutes?: number;
    skills?: string[];
    posting_photos?: string[];
  } | null;
  payment_method: "escrow" | "cod";
  commission_idr: Idr;
  status: string;
  is_route: boolean;
  route_distance_m: number | null;
  created_at: string;
  submitted_at: string | null;
  completed_at: string | null;
};

export type JobStopRow = {
  id: string;
  job_id: string;
  seq: number;
  kind: "pickup" | "destination" | "waypoint";
  label: string;
  area_label: string | null;
  public_lat: number | null;
  public_lng: number | null;
  private_lat: number | null;
  private_lng: number | null;
  address_text: string | null;
  notes: string | null;
};

export type ProofRow = {
  id: string;
  job_id: string;
  uploader_id: string;
  kind: string;
  storage_path: string;
  file_name: string | null;
  stop_id: string | null;
};

export type NearbyJobRow = {
  id: string;
  title: string;
  category: string;
  job_mode: "offline" | "online";
  area_label: string | null;
  price_idr: Idr;
  reward_points_offer: number;
  ai_checklist: ChecklistRow[] | null;
  lat: number | null;
  lng: number | null;
  distance_m: Idr | null;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  kind: string;
  payload: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
};

export type LedgerRow = {
  id: string;
  tx_type: string;
  amount_idr: Idr;
  escrow_delta_idr: Idr;
  points_delta: number;
  created_at: string;
  job_id: string | null;
};

export type OfferRow = {
  id: string;
  job_id: string;
  solver_id: string;
  offered_price_idr: Idr;
  message: string | null;
  status: string;
  created_at: string;
};

export type MessageRow = {
  id: string;
  job_id: string;
  sender_id: string;
  body: string | null;
  image_path: string | null;
  created_at: string;
};

export type ReviewRow = {
  id: string;
  job_id: string;
  reviewer_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
};

export type DisputeRow = {
  job_id: string;
  reason: string;
  resolution: string | null;
};

export type JobReviewRow = {
  job_id: string;
  rating: number;
  comment: string | null;
};
