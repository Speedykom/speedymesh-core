// The shapes of GET /api/search/. A hit carries
// discovery fields only: never a schema, a preview or data.

export type SearchHitType =
  | 'data_product'
  | 'dashboard'
  | 'chart'
  | 'pipeline'
  | 'data_contract'
  | 'user'
  | 'organization'
  | 'team';

/** Consumable objects and safe people profiles open; discoverable assets stay locked. */
export type SearchAccess = 'consumable' | 'discoverable';

/** Discovery fields, then the details only a consumable hit is matched on. */
export type SearchMatchField =
  | 'name'
  | 'purpose'
  | 'owner'
  | 'team'
  | 'domain'
  | 'tag'
  | 'description'
  | 'schema_field'
  | 'port'
  | 'flow'
  | 'task';

export interface SearchNamed {
  id: string;
  name: string;
}

export interface SearchHit {
  type: SearchHitType;
  id: string;
  name: string;
  title: string;
  snippet: string | null;
  owner: SearchNamed | null;
  team: SearchNamed | null;
  domain: SearchNamed | null;
  tags: string[];
  access_type: string | null;
  access: SearchAccess;
  /** Present on team hits; directory member counts are omitted unless visible to the caller. */
  parent_organization?: SearchNamed;
  member_count?: number;
  actions: {
    open: string | null;
    request_access: string | null;
  };
  /** A discoverable hit only ever matches on a discovery field. */
  match: { field: SearchMatchField; value: string } | null;
}

export interface SearchFacets {
  type: Partial<Record<SearchHitType, number>>;
  domain: Array<SearchNamed & { count: number }>;
  tags: Array<{ value: string; count: number }>;
  /** `name` is shown; `username` is what the owner filter takes. */
  owner: Array<SearchNamed & { username: string; count: number }>;
}

export interface SearchResponse {
  query: string;
  provider: 'datahub' | 'orm';
  total: number;
  truncated: boolean;
  page: number;
  page_size: number;
  facets: SearchFacets;
  results: SearchHit[];
}

export interface SearchParams {
  q: string;
  types?: SearchHitType[];
  domain?: string;
  tags?: string[];
  owner?: string;
  page?: number;
  pageSize?: number;
  /** Only products the caller or one of the caller's teams holds. */
  held?: boolean;
}
