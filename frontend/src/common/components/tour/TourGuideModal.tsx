import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import { useDispatch } from 'react-redux';
import {
  Compass,
  Loader2,
  MessageCircleQuestion,
  Route,
  Send,
} from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import { useAskTourAssistantMutation } from '@/modules/admin/admin';
import {
  startTour,
  type TourGroup,
  type TourTask,
} from '@/common/redux/TourSlice';
import {
  groupForPath,
  pathOfGroup,
  stepTitleKey,
  type TourSuggestion,
} from './tourRoles';
import { useRoleTour } from './useRoleTour';
import { homeLayout } from './homeLayout';

interface PendingMatch {
  group: TourGroup;
  stepIndex: number;
  task: TourTask | null;
}

interface TourGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * The single entry point to the product guide: the basic tour (this page or
 * the full flow) or a free-text question ("how do I invite a user?").
 *
 * For a question, the backend matches it against the tour's real steps and
 * either returns the exact (group, stepIndex) to jump to, or a short
 * explanation that nothing fits. We never invent a destination client-side:
 * only a `matched: true` response ever starts a tour. A step tagged with a
 * `task` starts the tour interactive, so the admin types into the real
 * spotlighted fields.
 */
const TourGuideModal: React.FC<TourGuideModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const router = useRouter();
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  // A matched answer waits here for the admin's confirmation instead of
  // yanking them to another page the moment the backend responds.
  const [pendingMatch, setPendingMatch] = useState<PendingMatch | null>(null);
  const [noMatch, setNoMatch] = useState(false);
  const [askTourAssistant, { isLoading }] = useAskTourAssistantMutation();
  // The tour of the person's role: its pages, its suggested questions and the
  // titles the assistant's answers are built from.
  const tour = useRoleTour();

  const currentGroup = groupForPath(tour, router.pathname, homeLayout());

  const handleClose = () => {
    setQuestion('');
    setReply(null);
    setPendingMatch(null);
    setNoMatch(false);
    onClose();
  };

  const handleThisPage = () => {
    if (!currentGroup) return;
    handleClose();
    dispatch(startTour({ group: currentGroup, scope: 'page' }));
  };

  const handleFullTour = async () => {
    if (!tour) return;
    handleClose();
    const firstGroup = tour.groups[0];
    const firstPath = pathOfGroup(tour, firstGroup);
    if (firstPath && router.pathname !== firstPath) {
      await router.push(firstPath);
    }
    dispatch(startTour({ group: firstGroup, scope: 'full' }));
  };

  const ask = async (text: string) => {
    const trimmed = text.trim();
    if (!tour || !trimmed || isLoading) return;
    setReply(null);
    setPendingMatch(null);
    setNoMatch(false);

    try {
      const result = await askTourAssistant({ question: trimmed }).unwrap();
      // The assistant only says which step answers the question. The sentence
      // is built here, from the translations, so it follows the language of
      // the interface.
      const titleKey =
        result.matched && result.group && result.stepIndex !== null
          ? stepTitleKey(tour, result.group as TourGroup, result.stepIndex)
          : null;
      if (titleKey && result.group && result.stepIndex !== null) {
        setPendingMatch({
          group: result.group as TourGroup,
          stepIndex: result.stepIndex,
          task: result.task,
        });
        setReply(t('tourGuide.replyMatched', { title: t(titleKey) }));
      } else {
        setNoMatch(true);
        setReply(t('tourGuide.replyNoMatch'));
      }
    } catch {
      setReply(t('tourGuide.error'));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    ask(question);
  };

  const handleSuggestion = (suggestion: TourSuggestion) => {
    setQuestion(suggestion.question);
    ask(suggestion.question);
  };

  const handleShowMe = async () => {
    if (!tour || !pendingMatch) return;
    const { group, stepIndex, task } = pendingMatch;
    handleClose();
    const groupPath = pathOfGroup(tour, group);
    if (groupPath && router.pathname !== groupPath) {
      await router.push(groupPath);
    }
    dispatch(
      startTour({
        group,
        scope: 'page',
        entryIndex: stepIndex,
        task,
        single: true,
      })
    );
  };

  // A role without a tour has nothing to ask about or to start.
  if (!tour) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('tourGuide.title')}
      subtitle={t('tourGuide.subtitle')}
      maxWidth="520px"
    >
      <div className="flex flex-col gap-5">
        {/* Only a role whose tour the assistant knows can ask it something;
            the others are offered the tour itself. */}
        {tour.hasAssistant && (
          <section className="flex flex-col gap-3">
            <form onSubmit={handleSubmit} className="relative">
              <MessageCircleQuestion className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={t('tourGuide.placeholder')}
                disabled={isLoading}
                autoFocus
                data-testid="tour-assistant-input"
                className="w-full h-11 pl-10 pr-12 rounded-xl border border-gray-200 text-sm text-gray-900 placeholder-gray-400 bg-white outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!question.trim() || isLoading}
                aria-label={t('tourGuide.ask')}
                data-testid="tour-assistant-submit"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg bg-primary text-white flex items-center justify-center transition-opacity hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </form>

            {reply ? (
              <div
                data-testid="tour-assistant-reply"
                aria-live="polite"
                className="flex items-center justify-between gap-3 rounded-xl bg-primary/5 px-4 py-3"
              >
                <p className="text-[13.5px] text-gray-700 leading-5">{reply}</p>
                {pendingMatch && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={handleShowMe}
                    data-testid="tour-assistant-show-me"
                    className="shrink-0"
                  >
                    {t('tourGuide.showMe')}
                  </Button>
                )}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-gray-400">
                {noMatch
                  ? t('tourGuide.noMatchSuggestions')
                  : t('tourGuide.suggestionsLabel')}
              </span>
              {tour.suggestions.map((suggestion) => (
                <button
                  key={suggestion.labelKey}
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleSuggestion(suggestion)}
                  data-testid={`tour-suggestion-${suggestion.labelKey}`}
                  className="px-2.5 py-1 rounded-full bg-gray-100 text-[12px] text-gray-600 transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50"
                >
                  {t(`tourGuide.suggestions.${suggestion.labelKey}`)}
                </button>
              ))}
            </div>
          </section>
        )}

        <section
          className={`flex flex-col gap-2 ${tour.hasAssistant ? 'border-t border-gray-100 pt-4' : ''}`}
        >
          {tour.hasAssistant && (
            <p className="text-[12px] font-medium uppercase tracking-wide text-gray-400">
              {t('tourGuide.or')}
            </p>
          )}
          <button
            type="button"
            data-testid="tour-scope-this-page"
            disabled={!currentGroup}
            onClick={handleThisPage}
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent"
          >
            <span className="w-8 h-8 shrink-0 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Compass className="w-4 h-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-[13.5px] font-semibold text-gray-900">
                {t('tourGuide.thisPage')}
              </span>
              <span className="block text-[12px] text-gray-500 leading-4">
                {currentGroup
                  ? t('tourGuide.thisPageDescription')
                  : t(tour.guide.thisPageUnavailableKey)}
              </span>
            </span>
          </button>
          <button
            type="button"
            data-testid="tour-scope-full-tour"
            onClick={handleFullTour}
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-gray-50"
          >
            <span className="w-8 h-8 shrink-0 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Route className="w-4 h-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-[13.5px] font-semibold text-gray-900">
                {t('tourGuide.fullTour')}
              </span>
              <span className="block text-[12px] text-gray-500 leading-4">
                {t(tour.guide.fullTourDescriptionKey)}
              </span>
            </span>
          </button>
        </section>
      </div>
    </Modal>
  );
};

export default TourGuideModal;
