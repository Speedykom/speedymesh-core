/* eslint-disable @typescript-eslint/no-unused-vars */
import type React from 'react';
import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  TextInput,
  MultiSelect,
  MultiSelectItem,
  DatePicker,
  Select,
  SelectItem,
  Textarea,
  SearchSelectItem,
  SearchSelect,
} from '@tremor/react';
import {
  ChevronRight,
  ChevronLeft,
  Calendar,
  Clock,
  Database,
  Users,
  Lock,
  Globe,
  Shield,
  FileText,
  TagIcon,
  Plus,
  Check,
  Search,
  Sparkles,
  Zap,
  Target,
  Building,
} from 'lucide-react';
import Drawer from '../../../common/components/common/Drawer';
import { useTranslation } from 'react-i18next';
import {
  dataProductApi,
  useCheckDataProductNameQuery,
  useCreateDataProductMutation,
} from '../data-product';
import { useCreateProcessMutation } from '@modules/process/process';
import type {
  DataProductCreateUpdateRequest,
  Description,
  Domain,
  Team,
} from '../interface';
import { toast } from 'react-toastify';
import { useDispatch } from 'react-redux';
import { useDebounce } from 'use-debounce';
import { Controller, useForm } from 'react-hook-form';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';
import { useGetCurrentUserTeamsQuery, userApi } from '@modules/user/user';
import {
  useGetTagsQuery,
  useCreateTagMutation,
  useListDomainsQuery,
} from '../data-product';
import TagDialog from './TagDialog';
import SelectDataContract from '@/common/components/DataContractForm/SelectDataContract';
import CreateContractStep from '@/common/components/DataContractForm/CreateDataContract';

interface AddDataProductProps {
  isOpen: boolean;
  onClose: () => void;
  pipelineList: PaginatedResponse<PipelineData> | undefined;
  onCreationSuccess?: () => void;
}

type Tag = {
  id: string;
  name: string;
};

const AddDataProduct: React.FC<AddDataProductProps> = ({
  isOpen,
  onClose,
  pipelineList,
  onCreationSuccess,
}) => {
  const { data, isLoading: isTagsLoading } = useGetTagsQuery();
  const tags = data && Array.isArray(data.tags) ? data.tags : [];
  const {
    data: domains,
    isLoading: isDomainsLoading,
    error: domainsError,
  } = useListDomainsQuery();
  const [createTag] = useCreateTagMutation();
  const [isTagDialogOpen, setIsTagDialogOpen] = useState(false);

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

  const { control, reset } = useForm({
    mode: 'onChange',
  });

  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const [createDataProduct] = useCreateDataProductMutation();
  const [createProcess] = useCreateProcessMutation();
  const { data: teamsList } = useGetCurrentUserTeamsQuery();
  const initialState = {
    name: '',
    description: {
      purpose: '',
      limitations: '',
      usage: '',
    } as Description,
    input_ports: [] as string[],
    dataContractId: '',
    data_pipeline: '',
    scheduleDate: undefined as Date | undefined,
    scheduleInterval: '',
    access_type: '',
    teamData: { id: '', name: '' } as Team,
    organization: '',
    domain: '',
    tags: [] as string[],
    enable_preview: false,
  };

  const [formData, setFormData] = useState(initialState);
  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;
  const [nameError, setNameError] = useState('');
  const [debouncedName] = useDebounce(formData.name, 300);

  const { data: nameCheck } = useCheckDataProductNameQuery(debouncedName, {
    skip: !debouncedName || !permittedCharactersRegex.test(debouncedName),
  });

  const handleOnClose = () => {
    setFormData(initialState);
    reset();
    setSelectedContractId('');
    setCurrentPage(1);
    onClose();
  };

  const [errors, setErrors] = useState({
    name: '',
    input_ports: '',
    dataContractId: '',
    data_pipeline: '',
    scheduleDate: '',
    scheduleInterval: '',
    access_type: '',
    teamData: '',
    dataContract: '',
    description: '',
    tags: '',
    domain: '',
  });

  useEffect(() => {
    if (!formData.name) {
      setNameError('');
      return;
    }
    if (!permittedCharactersRegex.test(formData.name)) {
      setNameError(t('errors.invalidDataProductName'));
      return;
    }
    if (nameCheck) {
      if (!nameCheck.valid) {
        setNameError(t('errors.invalidDataProductName'));
      } else if (nameCheck.exists) {
        setNameError(t('errors.nameExists'));
      } else {
        setNameError('');
      }
    }
  }, [nameCheck, formData.name, t]);

  const [callout, setCallout] = useState({ index: -1, valid: false });
  const calloutRef = useRef<HTMLDivElement | null>(null);

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    if (key === 'teamData') {
      const selectedTeam = teamsList?.teams?.find(
        (team) => team.id === value.id
      );
      setFormData((prevData) => ({
        ...prevData,
        teamData: value,
        organization: selectedTeam?.organization || '',
      }));
    } else if (key === 'description') {
      setFormData((prevData) => ({
        ...prevData,
        description: {
          ...prevData.description,
          ...value,
        },
      }));
    } else {
      setFormData((prevData) => ({
        ...prevData,
        [key]: value,
      }));
    }
    setErrors((prevErrors: any) => ({
      ...prevErrors,
      [key]: value ? '' : prevErrors[key],
    }));
  };

  const handleScheduleDateChange = (scheduleDate: Date | undefined) => {
    setFormData((prevData) => ({
      ...prevData,
      scheduleDate: scheduleDate,
    }));
    setErrors((prevErrors) => ({
      ...prevErrors,
      scheduleDate: scheduleDate ? '' : t('errors.dateRequired'),
    }));
  };

  const handleClickOutside = (event: MouseEvent) => {
    if (
      calloutRef.current &&
      !calloutRef.current.contains(event.target as Node) &&
      !document.querySelector('.tremor-drawer')?.contains(event.target as Node)
    ) {
      setCallout({ index: -1, valid: false });
    }
  };

  useEffect(() => {
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const [selectedContractId, setSelectedContractId] = useState<string | null>(
    ''
  );
  const dispatch = useDispatch();

  const validatePage1 = () => {
    let valid = true;
    const newErrors: typeof errors = {
      name: '',
      input_ports: '',
      dataContractId: '',
      data_pipeline: '',
      scheduleDate: '',
      scheduleInterval: '',
      access_type: '',
      teamData: '',
      dataContract: '',
      description: '',
      tags: '',
      domain: '',
    };

    newErrors.name = '';
    setNameError('');
    if (!formData.name) {
      newErrors.name = t('errors.nameRequired');
      valid = false;
    } else if (!permittedCharactersRegex.test(formData.name)) {
      newErrors.name = t('errors.invalidDataProductName');
      valid = false;
    } else if (nameCheck?.exists || !nameCheck?.valid) {
      newErrors.name = nameError;
      valid = false;
    }

    if (!formData.data_pipeline) {
      newErrors.data_pipeline = t('errors.inputDataRequired');
      valid = false;
    }

    if (!formData.scheduleDate) {
      newErrors.scheduleDate = t('errors.dateRequired');
      valid = false;
    }

    if (!formData.scheduleInterval) {
      newErrors.scheduleInterval = t('errors.scheduleIntervalRequired');
      valid = false;
    }

    if (formData.access_type.length === 0) {
      newErrors.access_type = t('errors.accessTypeRequired');
      valid = false;
    }

    if (formData.access_type !== 'private') {
      if (formData.teamData.id === '' || formData.teamData.name === '') {
        newErrors.teamData = t('errors.teamRequired');
        valid = false;
      }
    }

    if (
      !formData.description.purpose &&
      !formData.description.limitations &&
      !formData.description.usage
    ) {
      newErrors.description = t('errors.descriptionRequired');
      valid = false;
    }

    if (!formData.domain) {
      newErrors.domain = t('errors.domainRequired');
      valid = false;
    }

    if (formData.tags.length === 0) {
      newErrors.tags = t('errors.tagsRequired');
      valid = false;
    }

    if (valid == false) {
      toast.error(t('errors.RequiredFields'));
    }
    setErrors(newErrors);
    return valid;
  };

  const handlePageChange = (pageNumber: number) => {
    if (pageNumber === 2 && !validatePage1()) return;
    setCurrentPage(pageNumber);
  };

  const handleSubmit = async () => {
    if (
      !permittedCharactersRegex.test(formData.name) ||
      (nameCheck && !nameCheck.valid)
    ) {
      toast.error(t('errors.invalidDataProductName'));
      return;
    }

    if (nameCheck?.exists) {
      toast.error(t('errors.nameExists'));
      return;
    }

    try {
      const formattedScheduleDate = formData.scheduleDate || undefined;
      const newDataProduct: DataProductCreateUpdateRequest = {
        name: formData.name,
        api_version: '1.0.0',
        kind: 'DataProduct',
        description: formData.description,
        input_ports: [
          {
            source: 'Operational System A',
          },
        ],
        scheduleDate: formattedScheduleDate,
        scheduleInterval: formData.scheduleInterval,
        owner_id: '', // Will be set by backend
        metadata: formData.tags,
        tags: formData.tags,
        consumers: 'healthcare_providers',
        data_pipeline: formData.data_pipeline,
        audit_trail:
          'https://minio.example.com/bucket_name/audit_trails/healthcare_analytics_audit.json',
        organization: formData.organization,
        team: formData.teamData.name,
        team_id: formData.teamData.id,
        domain: formData.domain,
        access_type: formData.access_type,
        output_ports: [
          {
            dataContractId: selectedContractId ? selectedContractId : '',
          },
        ],
        enable_preview: formData.enable_preview,
      };

      const newProcess = {
        name: formData.name,
        id: formData.name,
        pipeline: formData.data_pipeline,
        date: formData.scheduleDate?.toISOString().split('T')[0],
        schedule_interval: formData.scheduleInterval,
        description: formData.description,
      };

      const [dataProductResponse, processResponse] = await Promise.all([
        createDataProduct(newDataProduct),
        createProcess(newProcess),
      ]);

      if (dataProductResponse.data && processResponse) {
        toast.success(t('dataProduct.add.success'), {
          position: 'top-right',
          autoClose: 5000,
          hideProgressBar: false,
          closeOnClick: true,
          pauseOnHover: true,
          draggable: true,
          progress: undefined,
          theme: 'light',
        });

        if (onCreationSuccess) {
          onCreationSuccess();
        }
        handleOnClose();
        await dispatch(
          dataProductApi.endpoints.listDataProducts.initiate({ page: 1 })
        ).unwrap();
        await (dispatch as any)(
          userApi.endpoints.getUserRoles.initiate(undefined, {
            forceRefetch: true,
          })
        ).unwrap();
      } else {
        toast.error(
          dataProductResponse.error?.message || 'Error creating data product',
          {
            position: 'top-right',
            autoClose: 5000,
            hideProgressBar: false,
            closeOnClick: true,
            pauseOnHover: true,
            draggable: true,
            progress: undefined,
            theme: 'light',
          }
        );
      }
    } catch (error: any) {
      if (error.status === 409) {
        setNameError(t('errors.nameExists'));
        toast.error(t('errors.nameExists'));
      } else {
        toast.error(error.message || 'Error', {
          position: 'top-right',
          autoClose: 5000,
          hideProgressBar: false,
          closeOnClick: true,
          pauseOnHover: true,
          draggable: true,
          progress: undefined,
          theme: 'light',
        });
      }
    }
  };

  if (isTagsLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{
            duration: 1,
            repeat: Number.POSITIVE_INFINITY,
            ease: 'linear',
          }}
          className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full"
        />
      </div>
    );
  }

  const stepVariants = {
    hidden: { opacity: 0, x: 50 },
    visible: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -50 },
  };

  const steps = [
    { number: 1, icon: Target },
    { number: 2, icon: Search },
    { number: 3, icon: Sparkles },
  ];

  return (
    <Drawer
      createContractIndex={currentPage}
      isOpen={isOpen}
      onClose={handleOnClose}
      title={
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-primary-100 rounded-lg">
            <Zap className="w-5 h-5 text-primary-600" />
          </div>
          <span className="text-xl font-semibold text-gray-900">
            {t('createProduct.addDataTitle')}
          </span>
        </div>
      }
      placement="right"
      footer={
        <motion.div
          className="flex justify-between px-4 py-3 bg-gradient-to-r from-primary-50 to-primary-100 border-t border-primary-200"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
        >
          {currentPage === 1 && (
            <div className="w-full flex">
              <div className="ml-auto flex gap-2">
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="px-4 py-2 bg-primary-600 text-white rounded-lg font-medium hover:bg-primary-700 transition-colors duration-200 flex items-center space-x-2 text-sm"
                  onClick={() => handlePageChange(currentPage + 1)}
                >
                  <span>{t('dataProduct.add.nextButton')}</span>
                  <ChevronRight className="w-4 h-4" />
                </motion.button>
              </div>
            </div>
          )}
          {currentPage === 2 && (
            <div className="w-full flex">
              <div className="ml-auto flex gap-2">
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg font-medium hover:bg-gray-200 transition-colors duration-200 flex items-center space-x-2 text-sm"
                  onClick={() => handlePageChange(currentPage - 1)}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{t('createProduct.prev')}</span>
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="px-4 py-2 bg-primary-600 text-white rounded-lg font-medium hover:bg-primary-700 transition-colors duration-200 flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                  disabled={!selectedContractId}
                  onClick={handleSubmit}
                >
                  <Check className="w-4 h-4" />
                  <span>{t('createProduct.fin')}</span>
                </motion.button>
              </div>
            </div>
          )}
          {currentPage === 31 && (
            <div className="w-full flex">
              <div className="ml-auto flex gap-2">
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg font-medium hover:bg-gray-200 transition-colors duration-200 flex items-center space-x-2 text-sm"
                  onClick={() => handlePageChange(2)}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{t('createProduct.prev')}</span>
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="px-4 py-2 bg-primary-600 text-white rounded-lg font-medium hover:bg-primary-700 transition-colors duration-200 flex items-center space-x-2 text-sm"
                  onClick={handleSubmit}
                >
                  <Check className="w-4 h-4" />
                  <span>{t('createProduct.fin')}</span>
                </motion.button>
              </div>
            </div>
          )}
        </motion.div>
      }
    >
      <div className="h-full flex flex-col">
        <div className="flex-shrink-0 px-4">
          <motion.div
            className="mb-4"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <div className="flex items-center justify-center space-x-2">
              {steps.map((step, index) => {
                const Icon = step.icon;
                const isActive = currentPage === step.number;
                const isCompleted = currentPage > step.number;

                return (
                  <div key={step.number} className="flex items-center">
                    <motion.div
                      className={`flex items-center justify-center w-8 h-8 rounded-full border-2 transition-all duration-300 ${
                        isActive
                          ? 'bg-primary-600 border-primary-600 text-white'
                          : isCompleted
                            ? 'bg-primary-100 border-primary-600 text-primary-600'
                            : 'bg-gray-100 border-gray-300 text-gray-400'
                      }`}
                      whileHover={{ scale: 1.05 }}
                      animate={isActive ? { scale: [1, 1.05, 1] } : {}}
                      transition={{ duration: 0.3 }}
                    >
                      {isCompleted ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <Icon className="w-4 h-4" />
                      )}
                    </motion.div>

                    {index < steps.length - 1 && (
                      <div
                        className={`w-8 h-0.5 mx-1 transition-colors duration-300 ${
                          isCompleted ? 'bg-primary-600' : 'bg-gray-300'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
            <div className="text-center mt-2">
              <span className="text-xs text-gray-500">
                Step {currentPage} of {steps.length}
              </span>
            </div>
          </motion.div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-4">
          <AnimatePresence mode="wait">
            {currentPage === 1 && (
              <motion.div
                key="step1"
                variants={stepVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                transition={{ duration: 0.3 }}
                className="space-y-4"
              >
                <motion.div
                  className="text-center py-4 bg-gradient-to-r from-primary-50 to-primary-100 rounded-xl"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.1 }}
                >
                  <h2 className="text-base font-semibold text-primary-900 mb-1">
                    Let's Create Something Amazing! ✨
                  </h2>
                  <p className="text-primary-700 text-xs px-2">
                    {t('createProduct.addDataDesc')}
                  </p>
                </motion.div>

                <div className="space-y-4">
                  <motion.div
                    className="space-y-2"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 }}
                  >
                    <div className="flex items-center space-x-2">
                      <FileText className="w-4 h-4 text-primary-600" />
                      <h3 className="font-medium text-sm text-gray-700">
                        {t('dataProduct.add.name')}
                        <span className="text-red-500 ml-1">*</span>
                      </h3>
                    </div>
                    <div className="relative">
                      <TextInput
                        value={formData.name}
                        placeholder={t('dataProduct.add.name')}
                        onChange={(e: { target: { value: any } }) => {
                          handleInputChange('name', e.target.value);
                          setNameError('');
                        }}
                        error={!!errors.name || !!nameError}
                        className={`transition-all duration-200 ${
                          errors.name || nameError
                            ? 'border-red-300 focus:border-red-500'
                            : 'border-gray-200 focus:border-primary-500'
                        }`}
                      />
                      {formData.name && !errors.name && !nameError && (
                        <motion.div
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          className="absolute right-3 top-1/2 transform -translate-y-1/2"
                        >
                          <Check className="w-4 h-4 text-green-500" />
                        </motion.div>
                      )}
                    </div>
                    {(errors.name || nameError) && (
                      <motion.p
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-red-500 text-xs"
                      >
                        {errors.name || nameError}
                      </motion.p>
                    )}
                  </motion.div>

                  <motion.div
                    className="space-y-2"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.8 }}
                  >
                    <div className="flex items-center space-x-2">
                      <FileText className="w-4 h-4 text-primary-600" />
                      <h3 className="font-medium text-sm text-gray-700">
                        {t('dataProduct.add.description')}
                        <span className="text-red-500 ml-1">*</span>
                      </h3>
                    </div>
                    {/* Purpose */}
                    <Textarea
                      value={formData.description.purpose}
                      onChange={(e) =>
                        handleInputChange('description', {
                          purpose: e.target.value,
                        })
                      }
                      className="resize-none transition-all duration-200 hover:border-primary-300 focus:border-primary-500"
                      placeholder={t(
                        'dataProduct.add.descriptionPurposePlaceholder'
                      )}
                      rows={2}
                    />
                    {errors.description && (
                      <motion.p
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-red-500 text-xs"
                      >
                        {errors.description}
                      </motion.p>
                    )}
                    {/* Limitations */}
                    <Textarea
                      value={formData.description.limitations}
                      onChange={(e) =>
                        handleInputChange('description', {
                          limitations: e.target.value,
                        })
                      }
                      className="resize-none transition-all duration-200 hover:border-primary-300 focus:border-primary-500"
                      placeholder={t(
                        'dataProduct.add.descriptionLimitationsPlaceholder'
                      )}
                      rows={2}
                    />
                    {/* Usage */}
                    <Textarea
                      value={formData.description.usage}
                      onChange={(e) =>
                        handleInputChange('description', {
                          usage: e.target.value,
                        })
                      }
                      className="resize-none transition-all duration-200 hover:border-primary-300 focus:border-primary-500"
                      placeholder={t(
                        'dataProduct.add.descriptionUsagePlaceholder'
                      )}
                      rows={2}
                    />

                    {errors.description && (
                      <motion.p
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-red-500 text-xs"
                      >
                        {errors.description}
                      </motion.p>
                    )}
                  </motion.div>

                  {/* Schedule Date */}
                  <motion.div
                    className="space-y-2"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.3 }}
                  >
                    <div className="flex items-center space-x-2">
                      <Calendar className="w-4 h-4 text-primary-600" />
                      <h3 className="font-medium text-sm text-gray-700">
                        {t('dataProduct.add.scheduleDate')}
                        <span className="text-red-500 ml-1">*</span>
                      </h3>
                    </div>
                    <DatePicker
                      minDate={new Date()}
                      value={formData.scheduleDate}
                      onValueChange={handleScheduleDateChange}
                      placeholder={t('createProduct.placeholderAddDate')}
                      className="transition-all duration-200 hover:border-primary-300"
                    />
                    {errors.scheduleDate && (
                      <motion.p
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-red-500 text-xs"
                      >
                        {errors.scheduleDate}
                      </motion.p>
                    )}
                  </motion.div>

                  {/* Schedule Interval */}
                  <motion.div
                    className="space-y-2"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.4 }}
                  >
                    <div className="flex items-center space-x-2">
                      <Clock className="w-4 h-4 text-primary-600" />
                      <h3 className="font-medium text-sm text-gray-700">
                        {t('dataProduct.add.scheduleInterval')}
                        <span className="text-red-500 ml-1">*</span>
                      </h3>
                    </div>
                    <Select
                      placeholder={t('createProduct.placeholderAddType')}
                      value={formData.scheduleInterval}
                      onValueChange={(value) =>
                        handleInputChange('scheduleInterval', value)
                      }
                      className="transition-all duration-200 hover:border-primary-300"
                    >
                      <SelectItem value="@once">
                        {t('schedule_intervals.once')}
                      </SelectItem>
                      <SelectItem value="@hourly">
                        {t('schedule_intervals.hourly')}
                      </SelectItem>
                      <SelectItem value="@daily">
                        {t('schedule_intervals.daily')}
                      </SelectItem>
                      <SelectItem value="@weekly">
                        {t('schedule_intervals.weekly')}
                      </SelectItem>
                      <SelectItem value="@monthly">
                        {t('schedule_intervals.monthly')}
                      </SelectItem>
                      <SelectItem value="@yearly">
                        {t('schedule_intervals.yearly')}
                      </SelectItem>
                    </Select>
                    {errors.scheduleInterval && (
                      <motion.p
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-red-500 text-xs"
                      >
                        {errors.scheduleInterval}
                      </motion.p>
                    )}
                  </motion.div>

                  {/* Pipelines */}
                  <motion.div
                    className="space-y-2"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.5 }}
                  >
                    <div className="flex items-center space-x-2">
                      <Database className="w-4 h-4 text-primary-600" />
                      <h3 className="font-medium text-sm text-gray-700">
                        {t('dataProduct.add.inputData')} (Pipelines)
                        <span className="text-red-500 ml-1">*</span>
                      </h3>
                    </div>
                    <Controller
                      name="data_pipeline"
                      control={control}
                      defaultValue=""
                      render={({ field: { onChange, value, ...field } }) => (
                        <SearchSelect
                          {...field}
                          value={value}
                          onChange={(selectedPipeline) => {
                            const pipelineName =
                              selectedPipeline as unknown as string;
                            onChange(pipelineName);
                            handleInputChange('data_pipeline', pipelineName);
                          }}
                          placeholder={t('addProcess.pipelineTemplateLabel')}
                          className="transition-all duration-200 hover:border-primary-300"
                        >
                          {pipelineList?.data
                            .filter(
                              (pipeline) => pipeline.check_status === 'success'
                            )
                            .map((pipeline) => (
                              <SearchSelectItem
                                key={pipeline.name}
                                value={pipeline.name}
                              >
                                {pipeline.name}
                              </SearchSelectItem>
                            ))}
                        </SearchSelect>
                      )}
                    />
                    {errors.data_pipeline && (
                      <motion.p
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-red-500 text-xs"
                      >
                        {errors.data_pipeline}
                      </motion.p>
                    )}
                  </motion.div>

                  {/* Access Type */}
                  <motion.div
                    className="space-y-2"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.6 }}
                  >
                    <div className="flex items-center space-x-2">
                      {formData.access_type === 'public' ? (
                        <Globe className="w-4 h-4 text-primary-600" />
                      ) : formData.access_type === 'private' ? (
                        <Lock className="w-4 h-4 text-primary-600" />
                      ) : (
                        <Shield className="w-4 h-4 text-primary-600" />
                      )}
                      <h3 className="font-medium text-sm text-gray-700">
                        {t('dataProduct.add.accessType')}
                        <span className="text-red-500 ml-1">*</span>
                      </h3>
                    </div>
                    <Select
                      value={formData.access_type}
                      onValueChange={(value) => {
                        handleInputChange('access_type', value);
                        if (value === 'private') {
                          handleInputChange('teamData', { id: '', name: '' });
                        }
                        // Ensure preview is only enabled for public access
                        if (value !== 'public' && formData.enable_preview) {
                          handleInputChange('enable_preview', false);
                        }
                      }}
                      placeholder={t('createProduct.placeholderSelect')}
                      className="transition-all duration-200 hover:border-primary-300"
                    >
                      <SelectItem value="public">
                        <div className="flex items-center space-x-2">
                          <Globe className="w-4 h-4" />
                          <span>{t('accessType.public')}</span>
                        </div>
                      </SelectItem>
                      <SelectItem value="private">
                        <div className="flex items-center space-x-2">
                          <Lock className="w-4 h-4" />
                          <span>{t('accessType.private')}</span>
                        </div>
                      </SelectItem>
                      <SelectItem value="teamonly">
                        <div className="flex items-center space-x-2">
                          <Shield className="w-4 h-4" />
                          <span>{t('accessType.teamOnly')}</span>
                        </div>
                      </SelectItem>
                    </Select>
                    {errors.access_type && (
                      <motion.p
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-red-500 text-xs"
                      >
                        {errors.access_type}
                      </motion.p>
                    )}
                  </motion.div>

                  {/* Enable Preview Toggle - only visible for public */}
                  {formData.access_type === 'public' && (
                    <motion.div
                      className="space-y-2 mt-2"
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.65 }}
                    >
                      <label className="flex items-center justify-between p-3 border rounded-lg cursor-pointer">
                        <div className="flex items-center space-x-2">
                          <Shield className="w-4 h-4 text-primary-600" />
                          <span className="font-medium text-sm text-gray-700">
                            {t('addDataProduct.enablePreview')}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          aria-label={t('addDataProduct.enablePreview')}
                          checked={formData.enable_preview}
                          onChange={(e) =>
                            handleInputChange(
                              'enable_preview',
                              e.target.checked
                            )
                          }
                          className="w-5 h-5"
                        />
                      </label>
                      <p className="text-xs text-gray-500">
                        {t('addDataProduct.enablePreviewHelp')}
                      </p>
                    </motion.div>
                  )}

                  {/* Domain Selection */}
                  <motion.div
                    className="space-y-2"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.7 }}
                  >
                    <div className="flex items-center space-x-2">
                      <Globe className="w-4 h-4 text-primary-600" />
                      <h3 className="font-medium text-sm text-gray-700">
                        {t('dataProduct.add.domain')}
                        <span className="text-red-500 ml-1">*</span>
                      </h3>
                    </div>
                    {isDomainsLoading ? (
                      <p>{t('common.loading')}</p>
                    ) : domainsError ? (
                      <p className="text-red-500">
                        {t('dataProduct.add.failedToLoadDomains')}
                      </p>
                    ) : (
                      <Select
                        value={formData.domain}
                        onValueChange={(value) =>
                          handleInputChange('domain', value)
                        }
                        placeholder={t('dataProduct.add.selectDomain')}
                        className="transition-all duration-200 hover:border-primary-300"
                      >
                        {domains?.map((domain: Domain) => (
                          <SelectItem key={domain.id} value={domain.id}>
                            {domain.name}
                          </SelectItem>
                        ))}
                      </Select>
                    )}
                    {errors.domain && (
                      <motion.p
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-red-500 text-xs"
                      >
                        {errors.domain}
                      </motion.p>
                    )}
                  </motion.div>

                  {/* Team */}
                  {formData.access_type !== 'private' && (
                    <motion.div
                      className="space-y-2"
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.7 }}
                    >
                      <div className="flex items-center space-x-2">
                        <Users className="w-4 h-4 text-primary-600" />
                        <h3 className="font-medium text-sm text-gray-700">
                          {t('dataProduct.add.team')}
                          <span className="text-red-500 ml-1">*</span>
                        </h3>
                      </div>
                      <Controller
                        name="team"
                        control={control}
                        defaultValue={''}
                        render={({ field: { onChange, value, ...field } }) => {
                          const getSelectedTeam = (
                            teamId: string | undefined
                          ) =>
                            teamsList?.teams?.find(
                              (team) => team.id === teamId
                            );
                          const selectedTeam = getSelectedTeam(value?.id);
                          return (
                            <>
                              <SearchSelect
                                {...field}
                                value={selectedTeam ? selectedTeam.id : ''}
                                onChange={(selectedTeamId) => {
                                  const teamId =
                                    selectedTeamId as unknown as string;
                                  const selectedTeam = getSelectedTeam(teamId);
                                  if (selectedTeam) {
                                    const teamData = {
                                      id: selectedTeam.id,
                                      name: selectedTeam.name,
                                    };
                                    onChange(teamData);
                                    handleInputChange('teamData', teamData);
                                    handleInputChange(
                                      'organization',
                                      selectedTeam.organization
                                    );
                                    formData.teamData = teamData;
                                  }
                                }}
                                placeholder={t(
                                  'dataProduct.add.searchAndSelectTeam'
                                )}
                                className="transition-all duration-200 hover:border-primary-300"
                              >
                                {teamsList?.teams?.map((team) => (
                                  <SearchSelectItem
                                    key={team.id}
                                    value={team.id}
                                  >
                                    {team.name}
                                  </SearchSelectItem>
                                ))}
                              </SearchSelect>
                              {formData.organization && (
                                <motion.div
                                  className="flex items-center space-x-2 mt-2"
                                  initial={{ opacity: 0, y: 20 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ delay: 0.2 }}
                                >
                                  <Building className="w-4 h-4 text-primary-600" />
                                  <h3 className="font-medium text-sm text-gray-700">
                                    {t('dataProduct.add.organization')}:
                                  </h3>
                                  <p className="text-sm text-gray-600">
                                    {formData.organization}
                                  </p>
                                </motion.div>
                              )}
                            </>
                          );
                        }}
                      />
                      {errors.teamData && (
                        <motion.p
                          initial={{ opacity: 0, y: -10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="text-red-500 text-xs"
                        >
                          {errors.teamData}
                        </motion.p>
                      )}
                    </motion.div>
                  )}

                  <motion.div
                    className="space-y-2"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.9 }}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <TagIcon className="w-4 h-4 text-primary-600" />
                        <h3 className="font-medium text-sm text-gray-700">
                          {t('dataProduct.add.tags')}
                          <span className="text-red-500 ml-1">*</span>
                        </h3>
                      </div>
                      <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        className="flex items-center space-x-1 px-3 py-1 text-xs bg-primary-100 text-primary-700 rounded-full hover:bg-primary-200 transition-colors duration-200"
                        onClick={handleTagDialogOpen}
                      >
                        <Plus className="w-3 h-3" />
                        <span>{t('dataProduct.add.addNewTag')}</span>
                      </motion.button>
                    </div>
                    <MultiSelect
                      value={formData.tags}
                      onValueChange={(values) =>
                        handleInputChange('tags', values)
                      }
                      placeholder={t('createProduct.placeholderSelect')}
                      className="transition-all duration-200 hover:border-primary-300"
                    >
                      {tags.map((tag: { id: string; name: string }) => (
                        <MultiSelectItem key={tag.id} value={tag.id}>
                          {tag.name}
                        </MultiSelectItem>
                      ))}
                    </MultiSelect>
                    {errors.tags && (
                      <motion.p
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-red-500 text-xs"
                      >
                        {errors.tags}
                      </motion.p>
                    )}
                  </motion.div>
                </div>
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
                <SelectDataContract
                  selectedContractId={selectedContractId}
                  setSelectedContractId={setSelectedContractId}
                  setCurrentPage={setCurrentPage}
                />
              </motion.div>
            )}

            {currentPage === 31 && (
              <motion.div
                key="step3"
                variants={stepVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                transition={{ duration: 0.3 }}
              >
                <CreateContractStep />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {isTagDialogOpen && (
        <TagDialog
          isOpen={isTagDialogOpen}
          onClose={handleTagDialogClose}
          onCreate={handleNewTagCreate}
        />
      )}
    </Drawer>
  );
};

export default AddDataProduct;
