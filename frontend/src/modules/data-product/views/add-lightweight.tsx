import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronRight, ChevronLeft, Zap, Check } from 'lucide-react';
import Modal from '../../../common/components/common/Modal';
import { useTranslation } from 'react-i18next';
import {
  useCheckDataProductNameQuery,
  useCreateLightweightDataProductMutation,
} from '../data-product';
import type {
  DataProductCreateUpdateRequest,
  Description,
  Team,
} from '../interface';
import { useCreateDataContractMutation } from '@/modules/data-contract/data-contract';
import type { TransformedDataContract } from '@/modules/data-contract/interface';
import { toast } from 'react-toastify';
import { useDebounce } from 'use-debounce';
import { useGetTagsQuery, useCreateTagMutation } from '../data-product';
import TagDialog from './TagDialog';
import { useGetCurrentUserTeamsQuery } from '@modules/user/user';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';
import { useCreateProcessMutation } from '@/modules/process/process';
import { useListDomainsQuery } from '../data-product';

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
  const { data: teamsList } = useGetCurrentUserTeamsQuery();
  const { data } = useGetTagsQuery();
  const tags = data && Array.isArray(data.tags) ? data.tags : [];
  const [createTag] = useCreateTagMutation();
  const [createDataContract] = useCreateDataContractMutation();
  const [createProcess] = useCreateProcessMutation();
  const [isTagDialogOpen, setIsTagDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [createdContractId, setCreatedContractId] = useState<string | null>(
    null
  );
  const [supersetRootUrl, setSupersetRootUrl] = useState<string | null>(null);
  const { data: domains } = useListDomainsQuery();

  // Form data for the lightweight product
  const initialState = {
    name: '',
    description: {
      purpose: '',
      limitations: '',
      usage: '',
    } as Description,
    teamData: { id: '', name: '' } as Team,
    organization: '',
    tags: [] as string[],
    domain: '',
    scheduleDate: undefined as Date | undefined,
    scheduleInterval: '',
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
      schema: [],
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
    setFormData((prev) => {
      if (key === 'teamData') {
        const selected = teamsList?.teams?.find((t: any) => t.id === value?.id);
        return {
          ...prev,
          teamData: value,
          organization: selected?.organization || prev.organization || '',
        };
      }

      if (key === 'description') {
        return { ...prev, description: { ...prev.description, ...value } };
      }

      return { ...prev, [key]: value };
    });

    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleOnClose = () => {
    setIsTagDialogOpen(false);
    setFormData(initialState);
    setCurrentPage(1);
    setErrors({});
    setCreatedContractId(null);
    setSupersetRootUrl(null);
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
    } else if (
      nameCheck &&
      (nameCheck.exists === true || nameCheck.valid === false)
    ) {
      newErrors.name =
        nameCheck.message ||
        t('addLightweightProduct.errors.nameAlreadyExists');
    }

    // lightweight: only purpose required
    if (!formData.description?.purpose?.trim()) {
      newErrors.description = t(
        'addLightweightProduct.errors.descriptionRequired'
      );
    }

    if (!formData.teamData.id) {
      newErrors.team = t('addLightweightProduct.errors.teamRequired');
    }

    if (!formData.organization?.trim()) {
      newErrors.organization = t(
        'addLightweightProduct.errors.organizationRequired'
      );
    }

    if (formData.tags.length === 0) {
      newErrors.tags = t('addLightweightProduct.errors.tagsRequired');
    }

    if (!formData.domain) {
      newErrors.domain = t('addLightweightProduct.errors.domainRequired');
    }

    if (!formData.scheduleDate) {
      newErrors.scheduleDate = t(
        'addLightweightProduct.errors.scheduleDateRequired'
      );
    }

    if (!formData.scheduleInterval) {
      newErrors.scheduleInterval = t(
        'addLightweightProduct.errors.scheduleIntervalRequired'
      );
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handlePageChange = async (pageNumber: number) => {
    // Validate current page before moving to the next
    let isValid = true;

    if (pageNumber > currentPage) {
      switch (currentPage) {
        case 1:
          isValid = validateStep1();
          break;
        case 2:
          isValid = validateStep2();
          if (isValid && pageNumber === 3) {
            // Create the data contract at the end of Step 2
            try {
              setIsSubmitting(true);
              const mapType = (t: string) => {
                const v = (t || '').toLowerCase();
                if (v === 'number' || v === 'integer' || v === 'int')
                  return 'integer';
                if (v === 'boolean' || v === 'bool') return 'boolean';
                if (v === 'date' || v === 'datetime' || v === 'timestamp')
                  return 'timestamp';
                return 'string';
              };

              const yamlSchema = {
                name: formData.contractData.name,
                physicalType: 'table',
                properties: (formData.contractData.schema || []).map(
                  (f: any) => ({
                    name: f.name,
                    logicalType: mapType(f.type),
                  })
                ),
                example: [],
                quality: [],
              };

              const contractPayload: Partial<TransformedDataContract> = {
                apiVersion: '1.0.0',
                kind: 'DataContract',
                name: formData.contractData.name,
                version: formData.contractData.version || '1.0.0',
                description: {
                  purpose: formData.description?.purpose ?? '',
                  limitations: '',
                  usage: '',
                },
                status: 'active',
                team: [],
                schema: yamlSchema as any,
                servers: [],
              };

              // Avoid duplicate creation if already created
              if (!createdContractId) {
                const created =
                  await createDataContract(contractPayload).unwrap();
                const id = (created as any)?.data?.id || (created as any)?.id;
                if (!id) throw new Error('Failed to create data contract');
                setCreatedContractId(id);
              }
            } catch (e: any) {
              const message =
                e?.data?.errors ||
                e?.data ||
                e?.message ||
                t('addLightweightProduct.error');
              toast.error(message);
              setIsSubmitting(false);
              return; // do not advance to step 3 on failure
            } finally {
              setIsSubmitting(false);
            }
          }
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
      // Use the created contract id from Step 2; fallback to creating now if missing
      let contractIdToUse = createdContractId;
      if (!contractIdToUse) {
        const mapType = (t: string) => {
          const v = (t || '').toLowerCase();
          if (v === 'number' || v === 'integer' || v === 'int')
            return 'integer';
          if (v === 'boolean' || v === 'bool') return 'boolean';
          if (v === 'date' || v === 'datetime' || v === 'timestamp')
            return 'timestamp';
          return 'string';
        };
        const yamlSchema = {
          name: formData.contractData.name,
          physicalType: 'table',
          properties: (formData.contractData.schema || []).map((f: any) => ({
            name: f.name,
            logicalType: mapType(f.type),
          })),
          example: [],
          quality: [],
        };
        const contractPayload: Partial<TransformedDataContract> = {
          apiVersion: '1.0.0',
          kind: 'DataContract',
          name: formData.contractData.name,
          version: formData.contractData.version || '1.0.0',
          description: {
            purpose: formData.description?.purpose ?? '',
            limitations: '',
            usage: '',
          },
          status: 'active',
          team: [],
          schema: yamlSchema as any,
          servers: [],
        };
        const created = await createDataContract(contractPayload).unwrap();
        contractIdToUse = (created as any)?.data?.id || (created as any)?.id;
        if (!contractIdToUse) throw new Error('Failed to create data contract');
        setCreatedContractId(contractIdToUse);
      }

      const teamPayload: Team = {
        id: formData.teamData.id,
        name: formData.teamData.name,
        members: [], // backend will append owner
      };
      // Create a lightweight data product with minimal required fields
      const lightweightProduct: DataProductCreateUpdateRequest = {
        name: formData.name,
        description: {
          purpose: formData.description?.purpose ?? '',
          limitations: '',
          usage: '',
        } as Description,
        team: teamPayload,
        organization: formData.organization,
        tags: formData.tags,
        domain: formData.domain,
        // Add pipeline data
        data_pipeline: formData.pipelineData.name, // Using name instead of id as the unique identifier
        // Send only the contract id expected by backend
        // Required fields with default values for lightweight products
        scheduleDate: formData.scheduleDate,
        scheduleInterval: formData.scheduleInterval || '@once',

        metadata: {},
        output_ports: [
          {
            dataContractId: contractIdToUse,
          },
        ],

        // defaults for fields not present in UI
        input_ports: {},
        consumers: 'default_consumer',
        access_type: 'public',
      };

      const payloadBody = {
        ...lightweightProduct,
        schedule_interval: lightweightProduct.scheduleInterval,
        schedule_date: lightweightProduct.scheduleDate
          ? lightweightProduct.scheduleDate.toISOString().split('T')[0]
          : undefined,
      } as any;

      delete payloadBody.scheduleInterval;
      delete payloadBody.scheduleDate;

      const creation = await createLightweightDataProduct(payloadBody).unwrap();

      const createdId = creation?.data_product?.id;
      if (!createdId) {
        throw new Error('Failed to retrieve created data product id');
      }

      // Create process chain
      try {
        const processPayload = {
          name: formData.name,
          id: formData.name,
          pipeline: formData.pipelineData.name,
          date: payloadBody.schedule_date,
          schedule_interval: payloadBody.schedule_interval,
          description: {
            purpose: formData.description?.purpose ?? '',
            limitations: '',
            usage: '',
          },
        };

        await createProcess(processPayload).unwrap();
      } catch (procErr: any) {
        const msg =
          procErr?.data?.message ||
          procErr?.data?.detail ||
          procErr?.message ||
          t('addLightweightProduct.errors.processError');

        toast.error(msg);
        return;
      }

      // store superset root for link in confirmation step
      setSupersetRootUrl(creation?.superset_root_url ?? null);

      toast.success(t('addLightweightProduct.success'));
      if (onCreationSuccess) onCreationSuccess();

      setCurrentPage(4);
    } catch (error: any) {
      const msg =
        error?.data?.message ||
        error?.data?.detail ||
        error?.message ||
        t('addLightweightProduct.error');
      toast.error(msg);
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
      <div className="flex flex-col h-full" data-testid="lightweight-modal">
        {/* Step indicator */}
        <div className="flex justify-between mb-6 px-6 pt-4">
          {[1, 2, 3, 4].map((step) => (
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
                    : step === 3
                      ? t('addLightweightProduct.step3Title')
                      : t('addLightweightProduct.step4Title')}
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
                data-testid="lw-step-1"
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
                data-testid="lw-step-2"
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
                data-testid="lw-step-3"
              >
                <MinimalProductForm
                  formData={formData as any}
                  handleInputChange={handleInputChange}
                  errors={errors}
                  teamsList={teamsList}
                  tags={tags}
                  domains={domains || []}
                  handleTagDialogOpen={handleTagDialogOpen}
                />
              </motion.div>
            )}

            {currentPage === 4 && (
              <motion.div
                key="step4"
                variants={stepVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                transition={{ duration: 0.3 }}
                data-testid="lw-step-4"
              >
                <div
                  className="p-4 bg-green-50 border border-green-200 rounded-lg"
                  data-testid="lw-confirm-step"
                >
                  <h3 className="text-green-700 font-semibold mb-2">
                    {t('addLightweightProduct.confirmStepTitle')}
                  </h3>
                  <p className="text-green-700 mb-3">
                    {t('addLightweightProduct.confirmStepMessage')}
                  </p>
                  {/* Summary details */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                    <div>
                      <div className="text-xs text-gray-500 mb-1">
                        {t('addLightweightProduct.labels.productName')}
                      </div>
                      <div className="text-sm text-gray-800">
                        {formData.name || '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-500 mb-1">
                        {t('addLightweightProduct.labels.pipelineName')}
                      </div>
                      <div className="text-sm text-gray-800">
                        {formData.pipelineData?.name || '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-500 mb-1">
                        {t('addLightweightProduct.labels.contractName')}
                      </div>
                      <div className="text-sm text-gray-800">
                        {formData.contractData?.name || '-'}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-gray-500 mb-1">
                        {t('addLightweightProduct.labels.scheduleDate')}
                      </div>
                      <div className="text-sm text-gray-800">
                        {formData.scheduleDate
                          ? formData.scheduleDate.toISOString().split('T')[0]
                          : '-'}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-gray-500 mb-1">
                        {t('addLightweightProduct.labels.scheduleInterval')}
                      </div>
                      <div className="text-sm text-gray-800">
                        {formData.scheduleInterval || '-'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleOnClose}
                      className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                      data-testid="wizard-close"
                    >
                      {t('common.close')}
                    </button>

                    {supersetRootUrl && (
                      <a
                        href={`${supersetRootUrl}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90"
                        data-testid="wizard-open-superset"
                      >
                        {t('addLightweightProduct.openInSupersetButton')}
                      </a>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Navigation buttons */}
        <div className="px-6 py-4 border-t border-gray-100 flex justify-between">
          {currentPage > 1 && currentPage !== 4 ? (
            <button
              onClick={() => handlePageChange(currentPage - 1)}
              className="flex items-center space-x-2 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
              data-testid="wizard-prev"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{t('pagination.prev')}</span>
            </button>
          ) : (
            <div />
          )}

          {currentPage < 3 && (
            <button
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={isSubmitting}
              className="flex items-center space-x-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
              data-testid="wizard-next"
            >
              {isSubmitting && currentPage === 2 ? (
                <>
                  <span>{t('addLightweightProduct.loading')}</span>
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
                  <span>{t('pagination.next')}</span>
                  <ChevronRight className="w-4 h-4" />
                </>
              )}
            </button>
          )}

          {currentPage === 3 && (
            <button
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="flex items-center space-x-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
              data-testid="wizard-publish"
            >
              {isSubmitting ? (
                <>
                  <span>{t('addLightweightProduct.loading')}</span>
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

          {currentPage === 4 && <div />}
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
