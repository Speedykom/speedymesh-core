export type VcStatus = 'none' | 'pending' | 'issued' | 'suspended';
export type ProvisioningStatus =
  | 'draft'
  | 'provisioning'
  | 'active'
  | 'failed'
  | 'suspended';

export type DidTier = 'own_domain' | 'fallback';

export interface SovereignTenant {
  id: string;
  org_name: string;
  did: string;
  did_tier: DidTier;
  did_domain: string;
  did_portable: boolean;
  vc_status: VcStatus;
  provisioning_status: ProvisioningStatus;
  /** Why provisioning failed (e.g. the credential was not issued in time); empty otherwise. */
  provisioning_error: string;
  identity_hub_participant_id: string;
  identity_hub_issuer_endpoint: string;
  credential_service_endpoint: string;
  created_at: string;
  updated_at: string;
  provisioned_at: string | null;
  suspended_at: string | null;
}

export interface CreateSovereignTenantRequest {
  org_name: string;
  /** The domain the organization controls; left out, it gets the fallback (not portable) DID. */
  did_domain?: string;
}
