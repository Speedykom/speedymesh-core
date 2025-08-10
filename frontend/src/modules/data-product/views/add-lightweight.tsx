import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronRight, ChevronLeft, Zap, Check } from 'lucide-react';
import Modal from '../../../common/components/common/Modal';
import { useTranslation } from 'react-i18next';
import {
  useCheckDataProductNameQuery,
  useCreateLightweightDataProductMutation,
} from '../data-product';
import { useCreateProcessMutation } from '@modules/process/process';
import type { DataProductCreateUpdateRequest, Team } from '../interface';
import { toast } from 'react-toastify';
import { useDebounce } from 'use-debounce';
import { useGetTagsQuery, useCreateTagMutation } from '../data-product';
import TagDialog from './TagDialog';
import { useGetCurrentUserTeamsQuery } from '@modules/user/user';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';

// Step components
import HopPipelineEditor from './lightweight/HopPipelineEditor';
import MinimalContractForm from './lightweight/MinimalContractForm';
import MinimalProductForm from './lightweight/MinimalProductForm';

interface AddLightweightProductProps {
  isOpen: boolean;
  onClose: () => void;
  pipelineList: PaginatedResponse<PipelineData> | undefined;
  onCreationSuccess?: () => void;
}

const AddLightweightProduct: React.FC<AddLightweightProductProps> = ({
  isOpen,
  onClose,
  pipelineList,
  onCreationSuccess,
}) => {
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const [createLightweightDataProduct] =
    useCreateLightweightDataProductMutation();
  const [createProcess] = useCreateProcessMutation();
  const { data: teamsList } = useGetCurrentUserTeamsQuery();
  const { data } = useGetTagsQuery();
  const tags = data && Array.isArray(data.tags) ? data.tags : [];
  const [createTag] = useCreateTagMutation();
  const [isTagDialogOpen, setIsTagDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Form data for the lightweight product
  const initialState = {
    name: '',
    description: '',
    domain: '',
    teamData: { id: '', name: '' } as Team,
    tags: [] as string[],
    // Pipeline data (Step 1)
    pipelineData: {
      name: '',
      path: '',
      saved: false,
    },
    // Contract data (Step 2)
    contractData: {
      name: '',
      version: '1.0.0',
      schema: [{ name: 'Field 1', type: 'String' }],
    },
  };

  const [formData, setFormData] = useState(initialState);
  const [debouncedName] = useDebounce(formData.name, 300);
  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  const { data: nameCheck } = useCheckDataProductNameQuery(debouncedName, {
    skip: !debouncedName || !permittedCharactersRegex.test(debouncedName),
  });

  const handleTagDialogOpen = () => setIsTagDialogOpen(true);
  const handleTagDialogClose = () => setIsTagDialogOpen(false);

  const handleNewTagCreate = async (newTagName: string) => {
    try {
      const newTag = await createTag({ name: newTagName }).unwrap();
      if (newTag) {
        handleInputChange('tags', [...formData.tags, newTag.id]);
      }
    } catch (error) {
      toast.error(t('tagDialog.failedToCreate'));
    }
  };

  const handleInputChange = (key: string, value: any) => {
    setFormData((prev) => ({
      ...prev,
      [key]: value,
    }));

    // Clear error for this field if it exists
    if (errors[key]) {
      setErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors[key];
        return newErrors;
      });
    }
  };

  const handleOnClose = () => {
    setFormData(initialState);
    setCurrentPage(1);
    setErrors({});
    onClose();
  };

  // Validation for each step
  const validateStep1 = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.pipelineData.name) {
      newErrors.pipeline = t('addLightweightProduct.errors.pipelineRequired');
    } else if (!formData.pipelineData.saved) {
      newErrors.pipeline = t('addLightweightProduct.errors.pipelineNotSaved');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateStep2 = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.contractData.name) {
      newErrors.contractName = t(
        'addLightweightProduct.errors.contractNameRequired'
      );
    }

    if (
      !formData.contractData.schema ||
      formData.contractData.schema.length === 0
    ) {
      newErrors.schema = t('addLightweightProduct.errors.schemaRequired');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateStep3 = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.name) {
      newErrors.name = t('addLightweightProduct.errors.nameRequired');
    } else if (nameCheck && !nameCheck.valid) {
      newErrors.name = nameCheck.message;
    }

    if (!formData.description) {
      newErrors.description = t(
        'addLightweightProduct.errors.descriptionRequired'
      );
    }

    if (!formData.domain) {
      newErrors.domain = t('addLightweightProduct.errors.domainRequired');
    }

    if (!formData.teamData.id) {
      newErrors.team = t('addLightweightProduct.errors.teamRequired');
    }

    if (formData.tags.length === 0) {
      newErrors.tags = t('addLightweightProduct.errors.tagsRequired');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handlePageChange = (pageNumber: number) => {
    // Validate current page before moving to the next
    let isValid = true;

    if (pageNumber > currentPage) {
      switch (currentPage) {
        case 1:
          isValid = validateStep1();
          break;
        case 2:
          isValid = validateStep2();
          break;
        default:
          isValid = true;
      }
    }

    if (isValid) {
      setCurrentPage(pageNumber);
    }
  };

  const handleSubmit = async () => {
    if (!validateStep3()) {
      return;
    }

    setIsSubmitting(true);

    try {
      // Create a lightweight data product with minimal required fields
      const lightweightProduct: DataProductCreateUpdateRequest = {
        name: formData.name,
        description: formData.description,
        domain: formData.domain,
        team: formData.teamData.id,
        team_id: formData.teamData.id,
        tags: formData.tags,
        // Add lightweight flag
        is_lightweight: true,
        // Add pipeline data
        data_pipeline: formData.pipelineData.name, // Using name instead of id as the unique identifier
        // Add contract data
        data_contract: {
          name: formData.contractData.name,
          version: formData.contractData.version,
          schema: formData.contractData.schema,
        },
        // Required fields with default values for lightweight products
        owner_id: '', // Will be set by backend
        data: {},
        scheduleDate: undefined,
        scheduleInterval: '',
        quality_metrics: {},
        metadata: {},
        usage_guidelines: '',
        output_ports: {},
        input_ports: {},
        discovery_port: {},
        consumers: '',
        audit_trail: '',
        organization: '',
        access_type: 'public',
      };

      // Create the lightweight data product
      const response =
        await createLightweightDataProduct(lightweightProduct).unwrap();

      // Trigger the Airflow DAG
      if (response && response.id) {
        await createProcess({
          id: response.id, // Using id instead of dataproduct_id
          name: `lightweight_pipeline_${response.id}`,
          pipeline: 'lightweight_pipeline',
          schedule_interval: '',
          description: `Lightweight pipeline process for data product ${formData.name}`,
        }).unwrap();

        toast.success(t('addLightweightProduct.success'));

        // Redirect to Superset (this would be implemented in the backend)
        // For now, we'll just close the drawer and refresh
        if (onCreationSuccess) {
          onCreationSuccess();
        }

        handleOnClose();
      }
    } catch (error) {
      // Log error through toast notification
      toast.error(t('addLightweightProduct.error'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Animation variants
  const stepVariants = {
    hidden: { opacity: 0, x: 50 },
    visible: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -50 },
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleOnClose}
      width="800px"
      title={
        <div className="flex items-center space-x-2">
          <Zap className="w-5 h-5 text-yellow-500" />
          <span>{t('addLightweightProduct.title')}</span>
        </div>
      }
    >
      <div className="flex flex-col h-full">
        {/* Step indicator */}
        <div className="flex justify-between mb-6 px-6 pt-4">
          {[1, 2, 3].map((step) => (
            <div
              key={step}
              className="flex flex-col items-center"
              onClick={() => step < currentPage && handlePageChange(step)}
            >
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center mb-2 ${
                  currentPage === step
                    ? 'bg-primary text-white'
                    : currentPage > step
                      ? 'bg-green-100 text-green-600 cursor-pointer'
                      : 'bg-gray-100 text-gray-400'
                }`}
              >
                {currentPage > step ? (
                  <Check className="w-5 h-5" />
                ) : (
                  <span>{step}</span>
                )}
              </div>
              <span
                className={`text-xs ${
                  currentPage === step
                    ? 'text-primary font-medium'
                    : currentPage > step
                      ? 'text-green-600'
                      : 'text-gray-400'
                }`}
              >
                {step === 1
                  ? t('addLightweightProduct.step1Title')
                  : step === 2
                    ? t('addLightweightProduct.step2Title')
                    : t('addLightweightProduct.step3Title')}
              </span>
            </div>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-6">
          <AnimatePresence mode="wait">
            {currentPage === 1 && (
              <motion.div
                key="step1"
                variants={stepVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                transition={{ duration: 0.3 }}
              >
                <HopPipelineEditor
                  pipelineList={pipelineList}
                  onChange={(pipelineData) => {
                    handleInputChange('pipelineData', {
                      ...formData.pipelineData,
                      ...pipelineData,
                    });
                  }}
                  onNext={() => handlePageChange(2)}
                  errors={errors}
                  initialPipelineName={formData.pipelineData.name}
                />
              </motion.div>
            )}

            {currentPage === 2 && (
              <motion.div
                key="step2"
                variants={stepVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                transition={{ duration: 0.3 }}
              >
                <MinimalContractForm
                  contractData={formData.contractData}
                  onChange={(contractData) =>
                    handleInputChange('contractData', contractData)
                  }
                  errors={errors}
                />
              </motion.div>
            )}

            {currentPage === 3 && (
              <motion.div
                key="step3"
                variants={stepVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                transition={{ duration: 0.3 }}
              >
                <MinimalProductForm
                  formData={formData}
                  handleInputChange={handleInputChange}
                  errors={errors}
                  teamsList={teamsList}
                  tags={tags}
                  handleTagDialogOpen={handleTagDialogOpen}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Navigation buttons */}
        <div className="px-6 py-4 border-t border-gray-100 flex justify-between">
          {currentPage > 1 ? (
            <button
              onClick={() => handlePageChange(currentPage - 1)}
              className="flex items-center space-x-2 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{t('common.back')}</span>
            </button>
          ) : (
            <div></div>
          )}

          {currentPage < 3 ? (
            <button
              onClick={() => handlePageChange(currentPage + 1)}
              className="flex items-center space-x-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90"
            >
              <span>{t('common.next')}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="flex items-center space-x-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <span>{t('common.publishing')}</span>
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{
                      duration: 1,
                      repeat: Infinity,
                      ease: 'linear',
                    }}
                  >
                    <Zap className="w-4 h-4" />
                  </motion.div>
                </>
              ) : (
                <>
                  <span>{t('addLightweightProduct.publish')}</span>
                  <Zap className="w-4 h-4" />
                </>
              )}
            </button>
          )}
        </div>

        {isTagDialogOpen && (
          <TagDialog
            isOpen={isTagDialogOpen}
            onClose={handleTagDialogClose}
            onCreate={handleNewTagCreate}
          />
        )}
      </div>
    </Modal>
  );
};

export default AddLightweightProduct;
