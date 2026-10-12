import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Users, User } from 'lucide-react';
import { useGetCurrentUserTeamsQuery } from '@/modules/user/user';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { useRequestAccessMutation } from '@/modules/data-product/data-product';
import { DataProduct } from '@/modules/data-product/interface';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';

const PURPOSES_EN = [
  'Research',
  'Data Integration (combine this data with other data products)',
  'Model Training',
  'Reporting',
  'Quality Assurance',
  'Market Research',
  'Educational Use',
  'Innovation Projects',
];

const PURPOSES_FR = [
  'Recherche',
  "Intégration de données (combiner ces données avec d'autres produits de données)",
  'Formation de modèles',
  'Rapports',
  'Assurance qualité',
  'Études de marché',
  'Utilisation éducative',
  "Projets d'innovation",
];

export function RequestAccessModal({
  product,
  onClose,
  onSuccess,
}: {
  product: Pick<DataProduct, 'id' | 'name'> | null;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { data: teamsData } = useGetCurrentUserTeamsQuery();
  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const isStandardUser = roleData?.user_data.role === 'standard_user';
  const [requestAccess] = useRequestAccessMutation();

  const [consumerChoice, setConsumerChoice] = useState<'SINGLE_USER' | 'TEAM'>(
    'SINGLE_USER'
  );
  const [selectedTeam, setSelectedTeam] = useState('');
  const [selectedPurpose, setSelectedPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [requestedProduct, setRequestedProduct] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (product) {
      setConsumerChoice(isStandardUser ? 'SINGLE_USER' : 'TEAM');
      setSelectedTeam('');
      setSelectedPurpose('');
    }
    // Clear any stale success state from a previous, now-closed or
    // now-different, request so a late-resolving request can't pop it back up.
    setRequestedProduct(null);
    setFormError('');
  }, [product, isStandardUser]);

  useEffect(() => {
    if (
      !isStandardUser &&
      consumerChoice === 'TEAM' &&
      teamsData?.teams?.length
    ) {
      setSelectedTeam(teamsData.teams[0].id);
    }
  }, [isStandardUser, consumerChoice, teamsData]);

  const handleSubmit = async () => {
    setFormError('');
    if (!product || !selectedPurpose) {
      setFormError(t('dataCatalog.requestAccessModal.errorMessage'));
      return;
    }
    if (consumerChoice === 'TEAM' && !selectedTeam) {
      setFormError(t('dataCatalog.requestAccessModal.errorMessage'));
      return;
    }
    setSubmitting(true);
    try {
      const selectedTeamObj = teamsData?.teams?.find(
        (t) => t.id === selectedTeam
      );
      await requestAccess({
        id: product.id,
        access_scope: consumerChoice,
        purpose: selectedPurpose,
        ...(consumerChoice === 'TEAM' && selectedTeam
          ? {
              selected_team: selectedTeam,
              selected_team_name: selectedTeamObj?.name || '',
            }
          : {}),
      }).unwrap();
      setRequestedProduct(product.name);
      onSuccess?.();
    } catch {
      setFormError(t('dataCatalog.requestAccessModal.errorMessage'));
    } finally {
      setSubmitting(false);
    }
  };

  const purposes = i18n.language === 'fr' ? PURPOSES_FR : PURPOSES_EN;

  const canSubmit =
    !!selectedPurpose && !(consumerChoice === 'TEAM' && !selectedTeam);

  if (requestedProduct && product) {
    return (
      <ConfirmationModal
        variant="success"
        solidIcon
        title={t('dataCatalog.requestAccessModal.successTitle')}
        message={t('dataCatalog.requestAccessModal.successMessage')}
        detail={requestedProduct}
        confirmLabel={t('buttons.close')}
        onClose={() => {
          setRequestedProduct(null);
          onClose();
        }}
      />
    );
  }

  if (!product) return null;

  return (
    <Modal
      isOpen={!!product}
      onClose={onClose}
      title={t('dataCatalog.requestAccessModal.title')}
      subtitle={`${t('dataCatalog.requestAccessModal.subtitle')} ${product.name}`}
      footer={
        <>
          <Button variant="neutral" size="lg" onClick={onClose}>
            {t('buttons.cancel')}
          </Button>
          <Button
            variant="primary"
            size="lg"
            loading={submitting}
            disabled={!canSubmit}
            onClick={handleSubmit}
          >
            {t('dataCatalog.requestAccessModal.submitButton')}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Scope — hidden for standard users */}
        {!isStandardUser && (
          <div className="space-y-2">
            <p className="text-[14px] font-medium text-gray-700">
              {t('dataCatalog.requestAccessModal.scopeLabel')}
            </p>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  {
                    value: 'TEAM' as const,
                    Icon: Users,
                    label: t('dataCatalog.requestAccessModal.scopeTeam'),
                    sub: t('dataCatalog.requestAccessModal.scopeTeamDesc'),
                  },
                  {
                    value: 'SINGLE_USER' as const,
                    Icon: User,
                    label: t('dataCatalog.requestAccessModal.scopePersonal'),
                    sub: t('dataCatalog.requestAccessModal.scopePersonalDesc'),
                  },
                ] as const
              ).map(({ value, Icon, label, sub }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setConsumerChoice(value)}
                  className={`flex items-start gap-3 p-4 rounded-[10px] border-2 text-left transition-all duration-150 ${
                    consumerChoice === value
                      ? 'border-primary bg-primary/5'
                      : 'border-hairline bg-white hover:border-primary/40 hover:bg-neutral-50'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex-shrink-0 w-8 h-8 rounded-[8px] flex items-center justify-center ${
                      consumerChoice === value
                        ? 'bg-primary/15 text-primary'
                        : 'bg-gray-100 text-muted'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <p
                      className={`text-[13px] font-semibold leading-5 ${
                        consumerChoice === value ? 'text-primary' : 'text-ink'
                      }`}
                    >
                      {label}
                    </p>
                    <p className="text-[11px] text-muted leading-4 mt-0.5">
                      {sub}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Purpose */}
        <div className="space-y-1">
          <p className="text-[14px] font-medium text-gray-700">
            {t('dataCatalog.requestAccessModal.purposeLabel')}
          </p>
          <Dropdown
            value={selectedPurpose}
            onChange={setSelectedPurpose}
            placeholder={t('dataCatalog.requestAccessModal.purposePlaceholder')}
            options={purposes.map((p) => ({ label: p, value: p }))}
          />
          {!selectedPurpose && (
            <p className="text-[12px] text-gray-500">
              {t('dataCatalog.requestAccessModal.purposeRequiredHint')}
            </p>
          )}
        </div>

        {formError && (
          <InlineAlert
            variant="error"
            message={formError}
            onDismiss={() => setFormError('')}
            data-testid="request-access-modal-error"
          />
        )}
      </div>
    </Modal>
  );
}
