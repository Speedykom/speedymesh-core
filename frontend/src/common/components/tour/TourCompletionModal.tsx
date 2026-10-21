import React from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import {
  CheckCircle2,
  LayoutDashboard,
  Users,
  Building2,
  UserPlus,
} from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';

interface TourCompletionModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Shown once when the *full* tour (dashboard → accounts → organizations)
 * reaches its natural end — not on skip, and not after a single page-scoped
 * tour, both of which just close silently.
 */
const TourCompletionModal: React.FC<TourCompletionModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { t } = useTranslation();
  const router = useRouter();

  const recapItems = [
    {
      icon: LayoutDashboard,
      label: t('superAdminTour.completion.recapDashboard'),
    },
    { icon: Users, label: t('superAdminTour.completion.recapAccounts') },
    {
      icon: Building2,
      label: t('superAdminTour.completion.recapOrganizations'),
    },
  ];

  const handleInviteFirstUser = () => {
    onClose();
    router.push('/accounts?openInvite=1');
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('superAdminTour.completion.title')}
      subtitle={t('superAdminTour.completion.subtitle')}
      maxWidth="420px"
      footer={
        <div className="flex flex-col gap-2 w-full">
          <Button
            variant="primary"
            size="lg"
            icon={UserPlus}
            onClick={handleInviteFirstUser}
            className="w-full"
          >
            {t('superAdminTour.completion.inviteFirstUser')}
          </Button>
          <Button
            variant="neutral"
            size="lg"
            onClick={onClose}
            className="w-full"
          >
            {t('superAdminTour.completion.done')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col items-center text-center gap-4 py-2">
        <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
          <CheckCircle2 className="w-7 h-7 text-primary" />
        </div>
        <div className="w-full space-y-2">
          {recapItems.map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg border border-hairline bg-gray-50/60 text-left"
            >
              <Icon className="w-4 h-4 text-primary shrink-0" />
              <span className="text-[13px] font-medium text-ink">{label}</span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
};

export default TourCompletionModal;
