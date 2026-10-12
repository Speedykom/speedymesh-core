import {
  BarChart3,
  Database,
  FileSignature,
  LayoutDashboard,
  User,
  Workflow,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { SearchHit, SearchHitType } from '../interface';

export const HIT_TYPE_ICONS: Record<SearchHitType, LucideIcon> = {
  data_product: Database,
  dashboard: LayoutDashboard,
  chart: BarChart3,
  pipeline: Workflow,
  data_contract: FileSignature,
  user: User,
};

export const HIT_TYPE_LABEL_KEYS: Record<SearchHitType, string> = {
  data_product: 'search.groups.data_product',
  dashboard: 'search.groups.dashboard',
  chart: 'search.groups.chart',
  pipeline: 'search.groups.pipeline',
  data_contract: 'search.groups.data_contract',
  user: 'search.groups.user',
};

/** One key per hit: ids are only unique within a type. */
export const hitKey = (hit: SearchHit) => `${hit.type}:${hit.id}`;
