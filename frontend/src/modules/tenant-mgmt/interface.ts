export type VcStatus = 'none' | 'pending' | 'issued' | 'suspended';
export type ProvisioningStatus =
  | 'draft'
  | 'provisioning'
  | 'active'
  | 'failed'
  | 'suspended';

export interface SovereignTenant {
  id: string;
  org_name: string;
  did: string;
  vc_status: VcStatus;
  provisioning_status: ProvisioningStatus;
  // Why the identity setup failed; empty unless the organization is failed.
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
}
