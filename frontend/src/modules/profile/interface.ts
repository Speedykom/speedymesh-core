import type { DiscoverAccessStatus } from '@/modules/discover/interface';
import type { SearchHit, SearchNamed } from '@/modules/search/interface';

export type ProfileType = 'user' | 'team' | 'organization';
export type ProfileObjectType =
  | 'data_product'
  | 'data_contract'
  | 'dashboard'
  | 'pipeline';

export interface ProfileHeader {
  type: ProfileType;
  id: string;
  name: string;
  username?: string;
  parent_organization?: SearchNamed;
  member_count?: number;
}

export interface ProfileHit extends SearchHit {
  access_status: DiscoverAccessStatus | null;
}

export interface ProfileObjectListing {
  total: number;
  truncated: boolean;
  incomplete: boolean;
  results: ProfileHit[];
}

export interface ProfileResponse {
  profile: ProfileHeader;
  objects: Record<ProfileObjectType, ProfileObjectListing>;
  incomplete: boolean;
  page: number;
  page_size: number;
}

export interface ProfileParams {
  type: ProfileType;
  id: string;
  page?: number;
  pageSize?: number;
}
