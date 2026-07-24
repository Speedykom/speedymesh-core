import React from 'react';
import { useTranslation } from 'react-i18next';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { useGetUserRolesQuery } from '@/modules/user/user';
import PersonalInformationSection from '@/common/components/Profile/PersonalInformationSection';
import ChangePasswordSection from '@/common/components/Profile/ChangePasswordSection';
import TeamOrganisationSection from '@/common/components/Profile/TeamOrganisationSection';
import TeamMembersSection from '@/common/components/Profile/TeamMembersSection';
import OrgAdminOrganisationSection from '@/common/components/Profile/OrgAdminOrganisationSection';

/**
 * Shared page frame (heading + centred container) so every role's profile
 * looks consistent while composing its own set of sections.
 */
const ProfileShell = ({ children }: { children: React.ReactNode }) => {
  const { t } = useTranslation();
  return (
    <div className="max-w-4xl mx-auto py-8 px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">
          {t('user.profile.title')}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          {t('user.profile.subtitle')}
        </p>
      </div>
      {children}
    </div>
  );
};

/**
 * Standard user profile. Team admins share this same view for now: personal
 * info, password, plus their team/organisation context and members.
 */
const StandardUserProfile = () => (
  <ProfileShell>
    <PersonalInformationSection />
    <ChangePasswordSection />
    <TeamOrganisationSection />
    <TeamMembersSection />
  </ProfileShell>
);

/**
 * Super admin profile: account settings only (no team/organisation context).
 */
const SuperAdminProfile = () => (
  <ProfileShell>
    <PersonalInformationSection />
    <ChangePasswordSection />
  </ProfileShell>
);

/**
 * Organisation admin profile: account settings plus the organisation they
 * administer (no team members table).
 */
const OrgAdminProfile = () => (
  <ProfileShell>
    <PersonalInformationSection />
    <ChangePasswordSection />
    <OrgAdminOrganisationSection />
  </ProfileShell>
);

export default function ProfileLayout() {
  const { t } = useTranslation();
  const { data: rolesData, isLoading: rolesLoading } = useGetUserRolesQuery();

  const renderByRole = () => {
    if (rolesLoading) {
      return (
        <div className="flex items-center justify-center h-full py-24">
          <p className="text-gray-500">{t('common.loading')}</p>
        </div>
      );
    }

    const roles: string[] = rolesData?.roles ?? [];
    // Highest-privilege role wins when a user holds several.
    if (roles.includes('super_admin')) return <SuperAdminProfile />;
    if (roles.includes('organization_admin')) return <OrgAdminProfile />;
    // Team admins reuse the standard user profile for now.
    if (roles.includes('team_admin')) return <StandardUserProfile />;
    if (roles.includes('standard_user')) return <StandardUserProfile />;

    return <Unauthorized />;
  };

  return (
    <Layout>
      <TopBar route="" />
      {renderByRole()}
    </Layout>
  );
}
