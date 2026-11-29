import {
  AlertTriangle, Bot, BedDouble, Bell, Boxes, Building2, CalendarCheck, CalendarX, Calculator, ChartLine, ChartNoAxesCombined,
  Check, CircleCheck, CircleUser, CircleX, ClipboardList, CloudRain, Coffee, Compass, Cpu, Flag, Gauge, Globe, Handshake,
  Heart, History, House, IdCard, IndianRupee, Inbox, Landmark, Layers, LayoutDashboard, Leaf, Lock, LogOut, Luggage, Mail, Map,
  MapPin, Menu, MessageSquare, MessageSquareText, Moon, PartyPopper, PenLine, Receipt, Search, SearchX, ShieldCheck, ShoppingBag,
  Smile, Sparkles, Star, Sun, Target, TrendingUp, User, Users, Utensils, Wallet, Waves, X,
} from 'lucide-react';

/** One icon set for the whole UI: Lucide, at the text size, with one stroke weight. */
const ICONS = {
  dashboard: LayoutDashboard,
  analytics: ChartNoAxesCombined,
  map: Map,
  growth: Layers,
  hotel: Building2,
  room: BedDouble,
  bookings: CalendarCheck,
  restaurant: Utensils,
  inventory: Boxes,
  kyc: IdCard,
  profile: CircleUser,
  user: User,
  users: Users,
  activity: ClipboardList,
  lock: Lock,
  luggage: Luggage,
  admin: ShieldCheck,
  mail: Mail,
  assistant: Bot,
  close: X,
  menu: Menu,
  check: Check,
  success: CircleCheck,
  rejected: CircleX,
  warning: AlertTriangle,
  notFound: Compass,
  empty: Inbox,
  ml: Cpu,
  noResults: SearchX,
  search: Search,
  flag: Flag,
  heart: Heart,
  location: MapPin,
  leaf: Leaf,
  globe: Globe,
  holiday: PartyPopper,
  rain: CloudRain,
  sun: Sun,
  evening: Moon,
  breakfast: Coffee,
  museum: Landmark,
  shopping: ShoppingBag,
  budget: Wallet,
  target: Target,
  review: PenLine,
  reviews: MessageSquare,
  reviewIntel: MessageSquareText,
  sentiment: Smile,
  receipt: Receipt,
  pricing: ChartLine,
  recent: History,
  recommended: Sparkles,
  predict: Calculator,
  risk: Gauge,
  currency: IndianRupee,
  cancel: CalendarX,
  demand: TrendingUp,
  home: House,
  handshake: Handshake,
  star: Star,
  waves: Waves,
  logout: LogOut,
  bell: Bell,
};

export default function Icon({ name, filled = false, size = '1em', className = '' }) {
  const Glyph = ICONS[name];
  if (!Glyph) return null;
  return (
    <Glyph
      className={`ui-icon ${className}`.trim()}
      width={size}
      height={size}
      strokeWidth={1.75}
      fill={filled ? 'currentColor' : 'none'}
      aria-hidden="true"
      focusable="false"
    />
  );
}
