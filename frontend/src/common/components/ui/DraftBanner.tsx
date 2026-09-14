import { FileClock } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface DraftBannerProps {
  onContinue: () => void;
  onDiscard: () => void;
  testId?: string;
}

export const DraftBanner = ({
  onContinue,
  onDiscard,
  testId,
}: DraftBannerProps) => {
  const { t } = useTranslation();

  return (
    <div
      data-testid={testId}
      className="flex items-center justify-between gap-3 px-4 py-3 mb-4 bg-primary/5 border border-primary/20 rounded-[8px]"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <FileClock className="w-4 h-4 text-primary shrink-0" />
        <p className="text-[13px] text-[#0B0B0B] leading-5">
          {t('common.draftFoundMessage')}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onDiscard}
          data-testid={testId ? `${testId}-discard` : undefined}
          className="h-[30px] px-3 text-[13px] text-[#717171] hover:text-[#0B0B0B] transition-colors"
        >
          {t('common.startNew')}
        </button>
        <button
          type="button"
          onClick={onContinue}
          data-testid={testId ? `${testId}-continue` : undefined}
          className="h-[30px] px-3.5 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[13px] font-medium transition-colors"
        >
          {t('common.continueDraft')}
        </button>
      </div>
    </div>
  );
};
