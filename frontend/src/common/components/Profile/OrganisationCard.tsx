import React from 'react';
import { useTranslation } from 'react-i18next';
import { Building, Mail, Shield } from 'lucide-react';

interface OrganisationCardProps {
  organisationName?: string;
  adminName?: string;
  adminEmail?: string;
}

/**
 * Presentational "Organisation" card. Data-source agnostic so it can be reused
 * by any profile: the team admin view resolves the org via its team, while the
 * org admin view resolves it from the org-admin teams endpoint + current user.
 */
const OrganisationCard = ({
  organisationName,
  adminName,
  adminEmail,
}: OrganisationCardProps) => {
  const { t } = useTranslation();

  return (
    <div className="border border-gray-200 rounded-lg p-6 bg-white">
      <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
        <Building className="w-4 h-4 text-primary" />
        {t('user.profile.organisation')}
      </h2>
      <div className="mb-4">
        <p className="text-xs text-gray-500 mb-0.5">
          {t('user.profile.organisationName')}
        </p>
        <p className="text-sm font-semibold text-gray-900">
          {organisationName ?? '—'}
        </p>
      </div>
      {adminName && (
        <div>
          <p className="text-xs text-gray-500 mb-2">
            {t('user.profile.organisationAdmin')}
          </p>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center text-white flex-shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-900">{adminName}</p>
              {adminEmail && (
                <p className="text-xs text-gray-400 flex items-center gap-1">
                  <Mail className="w-3 h-3" />
                  {adminEmail}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OrganisationCard;
