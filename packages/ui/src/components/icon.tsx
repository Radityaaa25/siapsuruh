import type { LucideIcon } from "lucide-react";
import * as Lucide from "lucide-react";
import { cn } from "../lib/cn";

const NAMES = {
  "add-photo": "ImagePlus",
  "arrow-left": "ArrowLeft",
  "arrow-right": "ArrowRight",
  "bar-chart": "ChartColumn",
  bank: "Landmark",
  bell: "Bell",
  bolt: "Zap",
  camera: "Camera",
  check: "Check",
  "check-circle": "CircleCheck",
  "chevron-down": "ChevronDown",
  "chevron-right": "ChevronRight",
  clipboard: "ClipboardList",
  clock: "Clock",
  "cloud-off": "CloudOff",
  copy: "Copy",
  download: "Download",
  edit: "Pencil",
  "edit-note": "NotebookPen",
  ewallet: "WalletCards",
  external: "ExternalLink",
  eye: "Eye",
  "eye-off": "EyeOff",
  filter: "SlidersHorizontal",
  flag: "Flag",
  gavel: "Gavel",
  "gpp-maybe": "ShieldQuestion",
  handshake: "Handshake",
  help: "CircleHelp",
  history: "History",
  home: "House",
  image: "Image",
  info: "Info",
  "install-mobile": "Smartphone",
  language: "Languages",
  link: "Link2",
  list: "List",
  "location-off": "MapPinOff",
  lock: "Lock",
  logout: "LogOut",
  mail: "Mail",
  map: "Map",
  message: "MessageCircle",
  "map-pin": "MapPin",
  mic: "Mic",
  minus: "Minus",
  "my-location": "LocateFixed",
  navigation: "Navigation",
  package: "Package",
  payments: "Banknote",
  photo: "Camera",
  play: "Play",
  plus: "Plus",
  power: "Power",
  qris: "QrCode",
  receipt: "ReceiptText",
  refresh: "RefreshCw",
  scale: "Scale",
  search: "Search",
  send: "Send",
  settings: "Settings",
  share: "Share2",
  shield: "Shield",
  "shield-check": "ShieldCheck",
  "shopping-bag": "ShoppingBag",
  sparkles: "Sparkles",
  "star-fill": "Star",
  sun: "Sun",
  moon: "Moon",
  tool: "Wrench",
  trash: "Trash2",
  "trending-up": "TrendingUp",
  tune: "SlidersHorizontal",
  upload: "Upload",
  "upload-file": "FileUp",
  user: "User",
  users: "Users",
  wallet: "Wallet",
  warning: "TriangleAlert",
  x: "X",
} as const;

export type IconName = keyof typeof NAMES;

type IconProps = {
  name: IconName | string;
  size?: number;
  className?: string;
  strokeWidth?: number;
  "aria-hidden"?: boolean;
};

const lib = Lucide as unknown as Record<string, LucideIcon | undefined>;

export function Icon({ name, size, className, strokeWidth = 2, ...rest }: IconProps) {
  const componentName = (NAMES as Record<string, string>)[name] ?? "CircleHelp";
  const Cmp = lib[componentName] ?? lib.CircleHelp;
  if (!Cmp) return null;
  const filled = name === "star-fill";
  return (
    <Cmp
      aria-hidden={rest["aria-hidden"] ?? true}
      className={cn("icon", className)}
      style={size ? { width: size, height: size } : undefined}
      strokeWidth={strokeWidth}
      fill={filled ? "currentColor" : "none"}
    />
  );
}
