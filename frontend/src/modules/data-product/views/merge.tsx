/* eslint-disable @typescript-eslint/no-unused-vars */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import MergeDataProductModal from '../components/DataProductsView/MergeDialog';
import { toast, Slide } from 'react-toastify';
import { useMergePipelineMutation } from '@/modules/pipeline/pipeline';
import getConfig from 'next/config';
import secureLocalStorage from 'react-secure-storage';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { errorMetadata, logger } from '@/common/utils/logger';

interface MergeDataProductProps {
  selectedProducts: any[];
  isMergeButtonDisabled: boolean;
  handleOpenModal: () => void;
  isModalOpen: boolean;
  handleCloseModal: () => void;
}

const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

const MergeDataProduct: React.FC<MergeDataProductProps> = ({
  selectedProducts,
  isMergeButtonDisabled,
  handleOpenModal,
  isModalOpen,
  handleCloseModal,
}) => {
  const { t } = useTranslation();
  const [mergePipeline, { isLoading: isMerging }] = useMergePipelineMutation();
  const [pipelineName, setPipelineName] = useState('');
  const [pipelineNameError, setPipelineNameError] = useState<string | null>(
    null
  );
  const [mergedPipeline, setMergedPipeline] = useState<string | null>(null);

  const validatePipelineName = (name: string) => {
    if (!name.trim()) {
      return t('dataProductMerge.errors.pipelineRequired');
    }
    if (!permittedCharactersRegex.test(name)) {
      return t('dataProductMerge.errors.invalidCharacters');
    }
    return null;
  };

  const handlePipelineNameChange = (newName: string) => {
    setPipelineName(newName);
    setPipelineNameError(validatePipelineName(newName));
  };

  const showToast = (type: 'success' | 'error', message: string) => {
    toast[type](message, {
      position: 'bottom-right',
      autoClose: 2000,
      hideProgressBar: true,
      closeOnClick: true,
      pauseOnHover: true,
      draggable: false,
      progress: undefined,
      theme: 'colored',
      transition: Slide,
    });
  };

  const resetMergeState = () => {
    setPipelineName('');
    setPipelineNameError(null);
  };

  const handleMerge = async () => {
    const nameError = validatePipelineName(pipelineName);
    if (nameError) {
      setPipelineNameError(nameError);
      showToast('error', nameError);
      return;
    }

    try {
      const { publicRuntimeConfig } = getConfig();
      const tokens = secureLocalStorage.getItem('tokens') as {
        accessToken: string;
      };

      // Fetch schema for each product
      const productsWithSchema = await Promise.all(
        selectedProducts.map(async (p) => {
          try {
            const resp = await fetch(
              `${publicRuntimeConfig.NEXT_PUBLIC_BASE_URL}/api/process/datasource/${encodeURIComponent(p.name)}/`,
              { headers: { Authorization: `Bearer ${tokens.accessToken}` } }
            );
            let schema = {};
            if (resp.ok) {
              const data = await resp.json();
              schema = {
                dimensions: data?.last_segment?.dimensions || [],
                measures: data?.last_segment?.measures || [],
              };
            }
            return { name: p.name, schema };
          } catch {
            return { name: p.name, schema: {} };
          }
        })
      );

      const response = await mergePipeline({
        name: pipelineName,
        dataProducts: productsWithSchema,
      });

      if (
        'error' in response &&
        'status' in response.error &&
        response.error.status === 409
      ) {
        showToast(
          'error',
          t('dataProductMerge.errors.alreadyExists') ||
            `Pipeline "${pipelineName}" already exists`
        );
        return;
      }

      if ('data' in response && response.data.status === 'Success') {
        setMergedPipeline(pipelineName);
      } else {
        showToast('error', t('dataProductMerge.errors.mergeFailed'));
      }
    } catch (error) {
      logger.error('Data product merge failed', errorMetadata(error));
      showToast('error', t('dataProductMerge.errors.mergeFailed'));
    }
  };

  const handleCloseMergeModal = () => {
    resetMergeState();
    handleCloseModal();
  };

  return (
    <div className="p-6 relative">
      <MergeDataProductModal
        isOpen={isModalOpen}
        onClose={handleCloseMergeModal}
        selectedDataProducts={selectedProducts}
        handleMerge={handleMerge}
        isMerging={isMerging}
        pipelineName={pipelineName}
        setPipelineName={handlePipelineNameChange}
        isPipelineNameValid={!pipelineNameError}
      />
      {mergedPipeline && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('dataProductMerge.success.title')}
          message={t('dataProductMerge.success.pipelineCreated')}
          detail={mergedPipeline}
          confirmLabel={t('buttons.continue')}
          onConfirm={() => {
            window.location.href = `/pipelines/${mergedPipeline}`;
          }}
          onClose={() => setMergedPipeline(null)}
        />
      )}
    </div>
  );
};

export default MergeDataProduct;
