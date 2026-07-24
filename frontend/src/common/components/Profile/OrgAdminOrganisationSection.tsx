import React from 'react';
import { useSelector } from 'react-redux';
import { useGetTeamsOfOrganizationAdminQuery } from '@/modules/admin/admin';
import { selectCurrentUser } from '@/modules/auth/auth';
import OrganisationCard from './OrganisationCard';

/**
 * Organisation card for the ORG ADMIN profile. Unlike the team-admin view, an
 * org admin isn't a team member, so the org can't be resolved via the team
 * chain. Instead the org name comes from `GET /teams/` (scope `team:read`,
 * which org admins have) and the admin identity is the current user (the JWT
 * carries the email that `/teams/` omits).
 */
const OrgAdminOrganisationSection = () => {
  const currentUser = useSelector(selectCurrentUser);
  const { data } = useGetTeamsOfOrganizationAdminQuery({});

  const adminName =
    data?.user?.full_name ||
    `${currentUser?.given_name ?? ''} ${currentUser?.family_name ?? ''}`.trim() ||
    currentUser?.preferred_username;

  return (
    <div className="mb-6">
      <OrganisationCard
        organisationName={data?.organization_name}
        adminName={adminName}
        adminEmail={currentUser?.email}
      />
    </div>
  );
};

export default OrgAdminOrganisationSection;
