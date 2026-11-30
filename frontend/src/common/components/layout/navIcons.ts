import {
  ArrowLeftRight,
  BarChart2,
  Building2,
  BrainCircuit,
  CheckSquare,
  ClipboardCheck,
  Compass,
  Database,
  FileText,
  Globe,
  House,
  Inbox,
  LayoutDashboard,
  Library,
  Package,
  Plug,
  ScrollText,
  Search,
  Send,
  ShieldCheck,
  Users,
  UsersRound,
  Workflow,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

// Allowlist of icons a theme's navigation[].icon may reference by name —
// keeps config.json declarative without letting it import arbitrary
// components. Add to this list as new nav-item icons are needed. Mirrors
// CARD_ICONS in WorkspaceLandingPage.tsx. Its own small file so a screen that
// only needs the icons (the not-found links) does not pull in the sidebar.
export const NAV_ICONS: Record<string, LucideIcon> = {
  House,
  LayoutDashboard,
  BarChart2,
  Database,
  FileText,
  Workflow,
  Plug,
  Inbox,
  Users,
  Building2,
  UsersRound,
  Library,
  Globe,
  ShieldCheck,
  BrainCircuit,
  Search,
  Send,
  Package,
  CheckSquare,
  ClipboardCheck,
  ScrollText,
  Compass,
  ArrowLeftRight,
};
