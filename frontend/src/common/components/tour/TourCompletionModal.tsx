import React from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import { CheckCircle2 } from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import type { RoleTour } from './tourRoles';

interface TourCompletionModalProps {
  /** The tour that was just completed: its recap and what it offers next. */
  tour: RoleTour;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Shown once when the *full* tour reaches its natural end — not on skip, and
 * not after a single page-scoped tour, both of which just close silently.
 * What it recaps and offers comes from the role's tour definition.
 */
const TourCompletionModal: React.FC<TourCompletionModalProps> = ({
  tour,
  isOpen,
  onClose,
}) => {
  const { t } = useTranslation();
  const router = useRouter();

  const { completion } = tour;
  const recapItems = completion.recap.map(({ icon, labelKey }) => ({
    icon,
    label: t(labelKey),
  }));

  const handleAction = () => {
    if (!completion.action) return;
    onClose();
    router.push(completion.action.href);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t(completion.titleKey)}
      subtitle={t(completion.subtitleKey)}
      maxWidth="420px"
      footer={
        <div className="flex flex-col gap-2 w-full">
          {completion.action && (
            <Button
              variant="primary"
              size="lg"
              icon={completion.action.icon}
              onClick={handleAction}
              className="w-full"
            >
              {t(completion.action.labelKey)}
            </Button>
          )}
          <Button
            variant="neutral"
            size="lg"
            onClick={onClose}
            className="w-full"
          >
            {t(completion.doneKey)}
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
