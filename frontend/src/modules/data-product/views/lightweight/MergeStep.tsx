import React from 'react';
import { Database, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Input from '@/common/components/ui/Input/Input';

interface MergeStepProps {
  selectedProducts: Array<{ id: string; name: string }>;
  pipelineName: string;
  onPipelineNameChange: (name: string) => void;
  isMerging: boolean;
  errors: Record<string, string>;
}

/**
 * Step 1 of the merged-product wizard: shows the two-or-more data products
 * the user picked before opening the wizard, and names the merge pipeline.
 * Advancing past this step (see add-merged.tsx) actually calls the merge
 * API — by the time the Wire step opens, the pipeline is real, though its
 * output isn't connected yet (see WireStep).
 */
const MergeStep: React.FC<MergeStepProps> = ({
  selectedProducts,
  pipelineName,
  onPipelineNameChange,
  isMerging,
  errors,
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-[11.5px] font-semibold uppercase tracking-wide text-gray-400">
          {t('mergeDataProductModal.selectedDataProducts')}
        </p>
        <div>
          {selectedProducts.map((product, index) => (
            <div key={product.id}>
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border border-gray-200 bg-gray-50/50">
                <div className="w-7 h-7 rounded-md bg-white border border-gray-200 flex items-center justify-center shrink-0">
                  <Database className="w-3.5 h-3.5 text-gray-400" />
                </div>
                <p className="text-[13.5px] font-medium text-gray-800 truncate">
                  {product.name}
                </p>
              </div>
              {index < selectedProducts.length - 1 && (
                <div className="flex justify-start pl-[19px]">
                  <div className="w-px h-3 bg-gray-200" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-[13px] font-medium text-gray-700">
          {t('mergeDataProductModal.mergePipelineName')}
        </label>
        <Input
          value={pipelineName}
          onChange={(e) => onPipelineNameChange(e.target.value)}
          placeholder={t('mergeDataProductModal.enterPipelineName')}
          disabled={isMerging}
          error={errors.pipeline}
        />
      </div>

      {isMerging && (
        <div className="flex items-center gap-2 text-[13px] text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          {t('mergeDataProductModal.merging')}
        </div>
      )}
    </div>
  );
};

export default MergeStep;
