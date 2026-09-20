import React, { useState } from 'react';
import ReactDom from 'react-dom';
import {
  CheckCircle2,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { HopUI } from '@/modules/pipeline/views/HopUI';

interface WireStepProps {
  pipelineName: string;
  isWired: boolean;
  isChecking: boolean;
  hasChecked: boolean;
  checkText: string | null;
  onCheck: () => void;
}

/**
 * Step 2 of the merged-product wizard. `generate_hop_pipeline` (backend)
 * builds the merge pipeline's inputs and output transform but never connects
 * them — the join/merge logic is a user decision the generator can't make
 * for them (SPEED-1118 review, zbidi/#1184). This step embeds the Hop editor
 * (same `HopUI` component the standalone pipeline page uses, in its
 * `embedded` mode) so the user wires it up without leaving the wizard, then
 * re-runs `check_pipeline_validity` so the wizard can't move on to a
 * Contract built against a pipeline that won't ever produce output.
 *
 * The wizard's modal is sized for short forms, not a drag-and-drop canvas —
 * cramping Hop's editor into it makes hops fiddly to draw. "Expand" pops the
 * editor into a near-fullscreen portal (rendered on `document.body`, not
 * inside the modal, since framer-motion's transform on the modal would trap
 * a `position: fixed` child within its own bounds) so there's real room to
 * work, without leaving the wizard flow the way a new tab would.
 *
 * The actual check call, its result, and the "has this pipeline actually
 * been re-verified since this step was last entered" state all live in the
 * parent (add-merged.tsx) rather than here now — a stored `wired` flag that
 * this component only reset on its own mount could not tell the wizard
 * whether the pipeline was disconnected and Next clicked without ever
 * leaving the step. The parent's `onNext` for this step re-runs the same
 * check this component's own button does, immediately before advancing, so
 * "wired" always reflects the pipeline's state right now rather than the
 * result of whichever click happened to run last (SPEED-1147 review,
 * zbidi/#1220).
 */
const WireStep: React.FC<WireStepProps> = ({
  pipelineName,
  isWired,
  isChecking,
  hasChecked,
  checkText,
  onCheck,
}) => {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);

  // Reused in both the compact toolbar and the expanded portal's header.
  const checkButton = (
    <button
      type="button"
      onClick={onCheck}
      disabled={isChecking}
      className="inline-flex items-center gap-2 h-9 px-3.5 rounded-md bg-primary hover:bg-primary-hover text-white text-[13px] font-medium transition-colors disabled:opacity-60"
    >
      {isChecking ? (
        <Loader2 className="w-4 h-4 animate-spin" />
      ) : (
        <RefreshCw className="w-4 h-4" />
      )}
      {t('mergeDataProductModal.wire.checkNow')}
    </button>
  );

  const checkStatusMessage = hasChecked && (
    <div className="px-3 py-2 bg-gray-50 border-t border-gray-200">
      {isWired ? (
        <div className="flex items-center gap-1.5 text-[13px] text-primary">
          <CheckCircle2 className="w-4 h-4" />
          {t('mergeDataProductModal.wire.connected')}
        </div>
      ) : (
        <p className="text-[13px] text-red-600">
          {checkText === 'OutputTransformNotConnected'
            ? t('mergeDataProductModal.wire.notConnected')
            : t('mergeDataProductModal.wire.checkFailed')}
        </p>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-gray-200 bg-gray-50/50 p-4 space-y-2">
        <p className="text-[13.5px] font-medium text-gray-800">
          {t('mergeDataProductModal.wire.title')}
        </p>
        <p className="text-[13px] text-gray-500 leading-5">
          {t('mergeDataProductModal.wire.description')}
        </p>
        <ol className="text-[13px] text-gray-600 leading-6 list-decimal list-inside space-y-0.5 pt-1">
          <li>{t('mergeDataProductModal.wire.step1')}</li>
          <li>{t('mergeDataProductModal.wire.step2')}</li>
          <li>{t('mergeDataProductModal.wire.step3')}</li>
        </ol>
      </div>

      <div className="rounded-lg border border-gray-200 overflow-hidden">
        <div className="flex items-center justify-end gap-2 px-3 py-2 bg-gray-50 border-b border-gray-200">
          {checkButton}
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            title={t('mergeDataProductModal.wire.expand')}
            aria-label={t('mergeDataProductModal.wire.expand')}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-md text-gray-600 hover:text-gray-900 hover:bg-gray-100 text-[13px] font-medium transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
            {t('mergeDataProductModal.wire.expand')}
          </button>
        </div>
        <HopUI name={pipelineName} embedded embeddedHeight={360} />

        {checkStatusMessage}
      </div>

      {isExpanded &&
        typeof document !== 'undefined' &&
        ReactDom.createPortal(
          <div className="fixed inset-4 z-[10001] bg-white rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200">
              <p className="text-[13.5px] font-medium text-gray-800">
                {t('mergeDataProductModal.wire.title')}
              </p>
              <div className="flex items-center gap-2">
                {checkButton}
                <button
                  type="button"
                  onClick={() => setIsExpanded(false)}
                  className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-gray-200 bg-white hover:border-gray-300 text-[13px] font-medium text-gray-800 transition-colors"
                >
                  <Minimize2 className="w-4 h-4" />
                  {t('mergeDataProductModal.wire.collapse')}
                </button>
              </div>
            </div>
            {checkStatusMessage}
            <div className="flex-1 overflow-y-auto p-5">
              <div className="rounded-lg border border-gray-200 overflow-hidden h-full">
                <HopUI
                  name={pipelineName}
                  embedded
                  embeddedHeight="calc(100vh - 260px)"
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default WireStep;
