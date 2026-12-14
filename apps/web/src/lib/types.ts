import type { AiPreview, JobCategory, JobMode, JobStatus } from "@siapsuruh/validators";

export type ChecklistItem = { id: string; label: string; done?: boolean };

export type JobStop = {
  id: string;
  kind: "pickup" | "destination" | "waypoint";
  label: string;
  area: string;
  address?: string;
  notes?: string;
  lat?: number;
  lng?: number;
  mapsUrl: string;
};

export type JobProof = {
  id?: string;
  label: string;
  stopId?: string;
  uploaderId?: string;
  kind?: string;
  url?: string;
  externalUrl?: string;
};

export type Job = {
  id: string;
  title: string;
  description: string;
  category: JobCategory;
  mode: JobMode;
  status: JobStatus;
  paymentMethod?: "escrow" | "cod";
  commission?: number;
  price: number;
  points: number;
  distanceM: number;
  location: string;
  area: string;
  lat?: number;
  lng?: number;
  isRoute?: boolean;
  routeDistanceM?: number;
  stops?: JobStop[];
  postedAt: string;
  duration: number;
  skills: string[];
  checklist: ChecklistItem[];
  requesterId?: string;
  solverId?: string;
  poster: { name: string; initials: string; rating: number; verified?: boolean };
  solver?: { name: string; initials: string; rating: number };
  role?: "solver" | "requester" | "none";
  photos?: string[];
  proofs?: JobProof[];
  proofPhotos?: string[];
  submittedAt?: string;
  completedAt?: string;
  dispute?: { reason: string; chronology: string; status: "review" | "resolved" };
  review?: { rating: number; comment?: string };
};

export type Offer = {
  id: string;
  jobId: string;
  amount: number;
  message: string;
  createdAt: string;
  status: "pending" | "accepted" | "declined";
};

export type ChatMessage = {
  id: string;
  from: "me" | "them";
  text: string;
  imageUrl?: string;
  time: string;
};

export type Notification = {
  id: string;
  title: string;
  body: string;
  time: string;
  icon: string;
  tone: "primary" | "success" | "warning" | "info" | "danger";
  read: boolean;
  href?: string;
};

export type LedgerEntry = {
  id: string;
  title: string;
  detail: string;
  amount: number;
  time: string;
  tone: "in" | "out" | "escrow" | "fee";
  status?: string;
};

export type Profile = {
  name: string;
  initials: string;
  avatarUrl?: string;
  area: string;
  bio: string;
  rating: number;
  reviews: number;
  completed: number;
  level: "Bronze" | "Silver" | "Gold";
  verified: boolean;
  phoneVerified?: boolean;
  identityStatus?: "unverified" | "pending" | "verified" | "rejected";
  skills: string[];
  completionRate: number;
  pointsToNext: string;
  nextLevel?: { label: string; remaining: number; percent: number };
};

export type Review = {
  id: string;
  reviewerName: string;
  reviewerInitials: string;
  rating: number;
  comment: string;
  time: string;
  jobTitle: string;
};

export type DraftPreview = {
  text: string;
  preview: AiPreview | null;
  loading: boolean;
  mode?: JobMode;
  category?: JobCategory;
  paymentMethod?: "escrow" | "cod";
  photos?: string[];
  error?: string;
};

export type DemoState = {
  balance: number;
  escrow: number;
  points: number;
  creditLimit: number;
  creditRemaining: number;
  creditDebt: number;
  codDebt: number;
  feed: Job[];
  mine: Job[];
  offers: Offer[];
  chats: Record<string, ChatMessage[]>;
  notifications: Notification[];
  ledger: LedgerEntry[];
  profile: Profile;
  draft: DraftPreview;
  reviews?: Review[];
  blockedUserIds?: string[];
  lastPublishedId?: string;
  checkIn?: { jobId: string; at: string; accuracy: number };
};
