import type React from 'react';
import { useState, useEffect } from 'react';
import Modal from 'react-modal';
import { Users, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRequestAccessMutation } from '@/modules/data-product/data-product';
import { accessRequestApi } from '@/modules/access-request/access-request';
import { useDispatch } from 'react-redux';
import { useRouter } from 'next/router';
import { useGetCurrentUserTeamsQuery } from '@modules/user/user';
import { motion } from 'framer-motion';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Button from '@/common/components/ui/Button';
import InlineAlert, {
  type InlineAlertVariant,
} from '@/common/components/ui/InlineAlert/InlineAlert';

interface AccessManagementDataProductDialogProps {
  isAccessManagementDialogOpen: boolean;
  setIsAccessManagementDialogOpen: React.Dispatch<
    React.SetStateAction<boolean>
  >;
  isTeamAdmin: boolean;
  requestInfo: { name?: string; team?: { name: string } | null };
}

type ConsumerChoice = 'TEAM' | 'SINGLE_USER';

const PurposesFR: Array<string> = [
  'Recherche',
  "Intégration de données (combiner ces données avec d'autres produits de données)",
  'Formation de modèles',
  'Rapports',
  'Assurance qualité',
  'Études de marché',
  'Utilisation éducative',
  "Projets d'innovation",
];
const PurposesEN: Array<string> = [
  'Research',
  'Data Integration (combine this data with other data products)',
  'Model Training',
  'Reporting',
  'Quality Assurance',
  'Market Research',
  'Educational Use',
  'Innovation Projects',
];

export default function AccessManagementDataProductDialog({
  isAccessManagementDialogOpen,
  setIsAccessManagementDialogOpen,
  isTeamAdmin,
  requestInfo,
}: AccessManagementDataProductDialogProps) {
  const [selectedTeam, setSelectedTeam] = useState<string>('');
  const [selectedPurpose, setSelectedPurpose] = useState<string>('');
  const [accessRequested, setAccessRequested] = useState(false);
  const [alert, setAlert] = useState<{
    variant: InlineAlertVariant;
    message: string;
  } | null>(null);

  const [requestAccess] = useRequestAccessMutation();
  const dispatch = useDispatch();
  const router = useRouter();
  const { data: teamsList } = useGetCurrentUserTeamsQuery();
  const { id } = router.query;

  type ToastType = 'success' | 'error' | 'info' | 'warn';
  const TOAST_TYPE_TO_VARIANT: Record<ToastType, InlineAlertVariant> = {
    success: 'success',
    error: 'error',
    info: 'info',
    warn: 'warning',
  };
  const showToast = (type: ToastType, message: string) => {
    setAlert({ variant: TOAST_TYPE_TO_VARIANT[type], message });
  };

  const handleRequestAccess = async () => {
    setAlert(null);
    try {
      if (!selectedPurpose || (consumerChoice === 'TEAM' && !selectedTeam)) {
        showToast('error', t('accessManagement.missingFields'));
        return;
      }
      const access_scope = consumerChoice === 'TEAM' ? 'TEAM' : 'SINGLE_USER';
      const selectedTeamObj = teamsList?.teams.find(
        (team) => team.id === selectedTeam
      );
      const selectedTeamName = selectedTeamObj?.name || '';
      const requestData = {
        id: id as string,
        access_scope,
        purpose: selectedPurpose,
        ...(consumerChoice === 'TEAM' &&
          selectedTeam && {
            selected_team: selectedTeam,
            selected_team_name: selectedTeamName,
          }),
      };
      await requestAccess(requestData).unwrap();
      dispatch(accessRequestApi.util.invalidateTags(['AccessRequest']));
      setAccessRequested(true);
      setIsAccessManagementDialogOpen(false);
    } catch (error: any) {
      if (error?.message === 'Access request already exists.') {
        showToast('warn', t('accessManagement.alreadyExists'));
      } else {
        showToast('error', t('accessManagement.requestFailed'));
      }
    }
  };

  function closeModal() {
    setIsAccessManagementDialogOpen(false);
    setAlert(null);
  }

  const { t, i18n } = useTranslation();
  const [consumerChoice, setConsumerChoice] = useState<ConsumerChoice>(
    isTeamAdmin ? 'TEAM' : 'SINGLE_USER'
  );

  useEffect(() => {
    if (isTeamAdmin && consumerChoice === 'TEAM' && teamsList?.teams?.length) {
      setSelectedTeam(teamsList.teams[0].id);
    }
  }, [isTeamAdmin, consumerChoice, teamsList]);

  // Values are kept as string literals to stay compatible with the
  // ConsumerChoice type. Data catalog uses the same pattern.
  const options = [
    ...(isTeamAdmin
      ? [
          {
            value: 'TEAM' as const,
            Icon: Users,
            label: t('accessManagement.team'),
            sub: t('accessManagement.teamDesc'),
          },
        ]
      : []),
    {
      value: 'SINGLE_USER' as const,
      Icon: User,
      label: t('accessManagement.user'),
      sub: t('accessManagement.dataProductDesc'),
    },
  ];

  if (accessRequested) {
    return (
      <ConfirmationModal
        variant="success"
        solidIcon
        title={t('accessManagement.successTitle')}
        message={t('accessManagement.successNotif')}
        confirmLabel={t('buttons.close')}
        onClose={() => setAccessRequested(false)}
      />
    );
  }

  return (
    <Modal
      isOpen={isAccessManagementDialogOpen}
      appElement={document.getElementById('__next') || undefined}
      onRequestClose={closeModal}
      contentLabel="Access Management Modal"
      className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50"
      overlayClassName="fixed inset-0 bg-black bg-opacity-50 z-[10000]"
      closeTimeoutMS={300}
      aria-labelledby="modal-title"
      aria-describedby="modal-description"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.2 }}
        className="bg-white p-6 relative top-7 rounded-lg shadow-xl w-[950px] max-w-[90vw] md:max-w-[800px] lg:max-w-[950px]"
      >
        <div className="space-y-6">
          {alert && (
            <InlineAlert
              variant={alert.variant}
              message={alert.message}
              onDismiss={() => setAlert(null)}
              data-testid="access-management-dialog-alert"
            />
          )}
          <div className="space-y-2">
            <h1 className="text-3xl font-bold text-gray-900">
              {t('accessManagement.requestAccessH')}
            </h1>
            <div className="text-sm text-gray-600">
              <p>
                {t('accessManagement.requestAccessDesc1')}
                <span className="text-blue-600 font-bold">
                  {requestInfo.name}
                </span>
              </p>
              <p>
                {t('accessManagement.requestAccessDesc3')}
                <span className="text-blue-600 font-bold">
                  {requestInfo.team?.name || ''}
                </span>
                {t('accessManagement.requestAccessDesc4')}
              </p>
            </div>

            {/* Consumer type selector — only shown when there's a real choice */}
            {isTeamAdmin && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-medium text-ink">
                    {t('accessManagement.consumer')}
                  </p>
                  <p className="text-[12px] text-gray-400">
                    {t('accessManagement.required')}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {options.map(({ value, Icon, label, sub }) => (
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
                            consumerChoice === value
                              ? 'text-primary'
                              : 'text-ink'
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

                {/* Auto-selected team pill — shown when team admin picks Team */}
                {consumerChoice === 'TEAM' && teamsList?.teams?.[0] && (
                  <div className="flex items-center gap-2 px-3.5 py-2.5 bg-primary/5 border border-primary/20 rounded-lg">
                    <Users className="w-4 h-4 text-primary flex-shrink-0" />
                    <span className="text-[13px] font-medium text-primary">
                      {teamsList.teams[0].name}
                    </span>
                    <span className="text-[11px] text-gray-400 ml-auto">
                      {t('accessManagement.teamHit')}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Purpose */}
            <div className="space-y-2">
              <div className="flex flex-row justify-between items-center">
                <p className="text-gray-700 text-sm font-medium">
                  {t('accessManagement.purpose')}
                </p>
                <p className="text-gray-700 text-sm font-medium">
                  {t('accessManagement.required')}
                </p>
              </div>
              <div>
                <Dropdown
                  value={selectedPurpose || null}
                  onChange={setSelectedPurpose}
                  placeholder={t('accessManagement.purposePlaceholder')}
                  options={(i18n.language === 'fr'
                    ? PurposesFR
                    : PurposesEN
                  ).map((purpose) => ({ label: purpose, value: purpose }))}
                />
                <p className="text-gray-500 text-xs py-1">
                  {t('accessManagement.purposePlaceholder')}
                </p>
              </div>
            </div>
          </div>
        </div>
        <div className="py-4 flex justify-end space-x-3">
          <Button variant="neutral" onClick={closeModal}>
            {t('buttons.cancel')}
          </Button>
          <Button variant="primary" onClick={handleRequestAccess}>
            {t('accessManagement.applyButton')}
          </Button>
        </div>
      </motion.div>
    </Modal>
  );
}
