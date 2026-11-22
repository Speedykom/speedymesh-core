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
import Textarea from '@/common/components/ui/Textarea/Textarea';
import {
  CUSTOM_PURPOSE_MAX_LENGTH,
  OTHER_PURPOSE,
  PURPOSES_EN,
  PURPOSES_FR,
  resolvePurpose,
} from '@/modules/data-product/utils/access-purposes';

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
  const [customPurpose, setCustomPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [requestedProduct, setRequestedProduct] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  // The server answers 404 when the product no longer exists or the user can no
  // longer see it (SPEED-1961): it was deleted after the list was loaded, or the
  // user left the team of a team-only product. Sending again cannot succeed, so
  // the submit button stays off.
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (product) {
      setConsumerChoice(isStandardUser ? 'SINGLE_USER' : 'TEAM');
      setSelectedTeam('');
      setSelectedPurpose('');
      setCustomPurpose('');
    }
    // Clear any stale success state from a previous, now-closed or
    // now-different, request so a late-resolving request can't pop it back up.
    setRequestedProduct(null);
    setFormError('');
    setUnavailable(false);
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

  const purpose = resolvePurpose(selectedPurpose, customPurpose);

  const handleSubmit = async () => {
    setFormError('');
    if (!product || !purpose) {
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
        purpose,
        ...(consumerChoice === 'TEAM' && selectedTeam
          ? {
              selected_team: selectedTeam,
              selected_team_name: selectedTeamObj?.name || '',
            }
          : {}),
      }).unwrap();
      setRequestedProduct(product.name);
      onSuccess?.();
    } catch (error) {
      if ((error as { status?: unknown } | undefined)?.status === 404) {
        setUnavailable(true);
        setFormError(t('dataCatalog.requestAccessModal.unavailableMessage'));
      } else {
        setFormError(t('dataCatalog.requestAccessModal.errorMessage'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const purposes = i18n.language === 'fr' ? PURPOSES_FR : PURPOSES_EN;
  const purposeOptions = [
    ...purposes.map((p) => ({ label: p, value: p })),
    {
      label: t('dataCatalog.requestAccessModal.purposeOther'),
      value: OTHER_PURPOSE,
      pinned: true,
    },
  ];

  // The selected value is the label itself, so a language switch with the
  // dialog open would leave a label that is no longer in the list. Carry the
  // selection over to the same purpose in the new language.
  useEffect(() => {
    setSelectedPurpose((current) => {
      for (const list of [PURPOSES_EN, PURPOSES_FR]) {
        const index = list.indexOf(current);
        if (index >= 0) return purposes[index];
      }
      return current;
    });
  }, [purposes]);

  const canSubmit =
    !unavailable && !!purpose && !(consumerChoice === 'TEAM' && !selectedTeam);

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
            value={selectedPurpose || null}
            onChange={setSelectedPurpose}
            placeholder={t('dataCatalog.requestAccessModal.purposePlaceholder')}
            searchable
            searchPlaceholder={t(
              'dataCatalog.requestAccessModal.purposeSearchPlaceholder'
            )}
            options={purposeOptions}
            ariaLabel={t('dataCatalog.requestAccessModal.purposeLabel')}
            data-testid="request-access-purpose"
          />
          {selectedPurpose === OTHER_PURPOSE && (
            <Textarea
              value={customPurpose}
              onChange={(e) => setCustomPurpose(e.target.value)}
              placeholder={t(
                'dataCatalog.requestAccessModal.purposeOtherPlaceholder'
              )}
              aria-label={t(
                'dataCatalog.requestAccessModal.purposeOtherPlaceholder'
              )}
              maxLength={CUSTOM_PURPOSE_MAX_LENGTH}
              showCharCount
              autoFocus
              className="pt-1"
              data-testid="request-access-purpose-other"
            />
          )}
          {!purpose && (
            <p className="text-[12px] text-gray-500">
              {selectedPurpose === OTHER_PURPOSE
                ? t('dataCatalog.requestAccessModal.purposeOtherRequiredHint')
                : t('dataCatalog.requestAccessModal.purposeRequiredHint')}
            </p>
          )}
        </div>

        {formError && (
          <InlineAlert
            variant="error"
            message={formError}
            onDismiss={unavailable ? undefined : () => setFormError('')}
            data-testid="request-access-modal-error"
          />
        )}
      </div>
    </Modal>
  );
}
