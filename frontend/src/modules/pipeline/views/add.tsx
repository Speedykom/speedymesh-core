import { useState } from 'react';
import Drawer from '@/common/components/common/Drawer';
import {
  Button,
  TextInput,
  Select,
  SelectItem,
  MultiSelect,
  MultiSelectItem,
  TabGroup,
  TabList,
  Tab,
  TabPanels,
  TabPanel,
} from '@tremor/react';
import { toast } from 'react-toastify';
import { useForm } from 'react-hook-form';
import {
  useCreatePipelineMutation,
  useUploadExternalFilesMutation,
  useLazyGetRessourcesQuery,
} from '../pipeline';
import { useTranslation } from 'react-i18next';
import { periods } from '@/common/utils/dhis2';
import type { Template, Period, Unit } from '../interface';
import CryptoJS from 'crypto-js';
import getConfig from 'next/config';
import { useDropzone } from 'react-dropzone';
import {
  LuX,
  LuUploadCloud,
  LuFileText,
  LuFile,
  LuTrash2,
} from 'react-icons/lu';

interface AddPipelineProps {
  state: boolean;
  onClose: () => void;
  template: Template;
  refetch: () => void;
}

export const AddPipeline = ({
  state,
  onClose,
  template,
  refetch,
}: AddPipelineProps) => {
  const [selectedTabIndex, setSelectedTabIndex] = useState(0);
  const [getRessources, { isLoading: resourcesIsLoading }] =
    useLazyGetRessourcesQuery();
  const { reset, handleSubmit } = useForm({
    mode: 'onChange',
  });
  const initialState = {
    name: '',
    description: '',
    urlName: '',
    userName: '',
    password: '',
    orgUnitLevel: '',
    period: '',
    dataElements: [] as string[],
  };
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [externalFiles, setExternalFiles] = useState<File[]>([]);
  const [, setConfigFiles] = useState<File[]>([]);
  const [allResourcesData, setAllResourcesData] = useState<{
    organisationUnitLevels: Unit[];
    dataElements: Unit[];
  }>({
    organisationUnitLevels: [],
    dataElements: [],
  });
  const [formData, setFormData] = useState(initialState);
  const [errors, setErrors] = useState({
    name: '',
    description: '',
    urlName: '',
    userName: '',
    password: '',
    orgUnitLevel: '',
    period: '',
    dataElements: '',
  });
  const [connexionErrors, setConnexionErrors] = useState({
    userName: '',
    password: '',
    urlName: '',
  });
  const [disabledFields, setDisabledFields] = useState(true);
  let condition = false;
  if (template) {
    condition =
      false;
  }
  const handleInputChange = (key: keyof typeof formData, value: any) => {
    setFormData((prevData) => ({
      ...prevData,
      [key]: value,
    }));
    setErrors((prevErrors) => ({
      ...prevErrors,
      [key]: value ? '' : prevErrors[key],
    }));
    if (key === 'userName' || key === 'password' || key === 'urlName') {
      setConnexionErrors((prevConnexionErrors) => ({
        ...prevConnexionErrors,
        [key]: value ? '' : prevConnexionErrors[key],
      }));
    }
  };
  const [addPipeline, { isLoading }] = useCreatePipelineMutation();
  const [uploadExternalFiles, { isLoading: isUploadingFiles }] =
    useUploadExternalFilesMutation();
  const { t } = useTranslation();
  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  // File upload configurations
  const { getRootProps: getMainRootProps, getInputProps: getMainInputProps } =
    useDropzone({
      onDrop: (files) => setUploadedFiles((prev) => [...prev, ...files]),
      accept: {
        'application/json': ['.json'],
        'application/xml': ['.xml'],
        'text/yaml': ['.yaml', '.yml'],
        'application/zip': ['.zip'],
        'application/x-tar': ['.tar'],
        'application/gzip': ['.gz'],
        'text/plain': ['.txt', '.py', '.js', '.ts', '.sh'],
        'application/octet-stream': ['.jar', '.war'],
      },
      maxSize: 100 * 1024 * 1024, // 100MB
    });

  const {
    getRootProps: getExternalRootProps,
    getInputProps: getExternalInputProps,
  } = useDropzone({
    onDrop: (files) => setExternalFiles((prev) => [...prev, ...files]),
    accept: {
      'text/csv': ['.csv'],
      'application/json': ['.json'],
      'application/xml': ['.xml'],
      'text/plain': ['.txt'],
      'application/vnd.ms-excel': ['.xls'],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': [
        '.xlsx',
      ],
      'application/sql': ['.sql'],
      'application/x-parquet': ['.parquet'],
    },
    maxSize: 500 * 1024 * 1024, // 500MB
  });

  useDropzone({
    onDrop: (files) => setConfigFiles((prev) => [...prev, ...files]),
    accept: {
      'application/json': ['.json'],
      'application/xml': ['.xml'],
      'text/plain': ['.txt'],
      'application/yaml': ['.yml', '.yaml'],
    },
    maxSize: 5 * 1024 * 1024, // 5MB
  });

  const removeFile = (index: number, isConfig: boolean = false) => {
    if (isConfig) {
      setConfigFiles((prev) => prev.filter((_, i) => i !== index));
    } else {
      setUploadedFiles((prev) => prev.filter((_, i) => i !== index));
    }
  };

  const removeExternalFile = (index: number) => {
    setExternalFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return (
      Number.parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
    );
  };
  const { publicRuntimeConfig } = getConfig();
  const encryptPassword = (password: string) => {
    try {
      const keyHex = publicRuntimeConfig.NEXT_PUBLIC_PASSWORD_HEX_KEY;
      const ivHex = publicRuntimeConfig.NEXT_PUBLIC_PASSWORD_IVHEX;
      const key = CryptoJS.enc.Hex.parse(keyHex);
      const iv = CryptoJS.enc.Hex.parse(ivHex);
      const encryptedPassword = CryptoJS.AES.encrypt(password, key, {
        iv: iv,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7,
      }).toString();
      return encryptedPassword;
    } catch (error) {
      toast.error('Error encrypting password', { position: 'top-right' });
      return;
    }
  };
  const validateConnexion = () => {
    let validConnexion = true;
    const newConnexionErrors = {
      userName: '',
      password: '',
      urlName: '',
    };
    if (!formData.urlName) {
      newConnexionErrors.urlName = t('urlRequiredConnexion');
      validConnexion = false;
    }
    if (!formData.userName) {
      newConnexionErrors.userName = t('userNameRequiredConnexion');
      validConnexion = false;
    } else if (!permittedCharactersRegex.test(formData.userName)) {
      newConnexionErrors.userName = t('unvalidUserName');
      validConnexion = false;
    }
    if (!formData.password) {
      newConnexionErrors.password = t('passwordRequiredConnexion');
      validConnexion = false;
    } else if (!permittedCharactersRegex.test(formData.password)) {
      newConnexionErrors.password = t('InvalidPassword');
      validConnexion = false;
    }
    setConnexionErrors(newConnexionErrors);
    return validConnexion;
  };
  const validateForm = () => {
    let valid = true;
    const newErrors: typeof errors = {
      name: '',
      description: '',
      urlName: '',
      userName: '',
      password: '',
      orgUnitLevel: '',
      period: '',
      dataElements: '',
    };
    if (!formData.name) {
      newErrors.name = t('pipelineNameRequired');
      valid = false;
    } else if (!permittedCharactersRegex.test(formData.name)) {
      newErrors.name = t('pipelineInvalidName');
      valid = false;
    }
    if (!formData.description) {
      newErrors.description = t('descriptionRequired');
      valid = false;
    }
    if (condition && selectedTabIndex == 1) {
      if (!formData.urlName) {
        newErrors.urlName = t('urlRequired');
        valid = false;
      }
      if (!formData.userName) {
        newErrors.userName = t('usernameRequired');
        valid = false;
      } else if (!permittedCharactersRegex.test(formData.userName)) {
        newErrors.userName = t('unvalidUserName');
        valid = false;
      }
      if (!formData.password) {
        newErrors.password = t('passwordRequired');
        valid = false;
      } else if (!permittedCharactersRegex.test(formData.password)) {
        newErrors.password = t('InvalidPassword');
        valid = false;
      }

      if (!formData.orgUnitLevel) {
        newErrors.orgUnitLevel = t('orgUnitLevelRequired');
        valid = false;
      }
      if (!formData.period) {
        newErrors.period = t('periodRequired');
        valid = false;
      }
      if (!formData.dataElements || formData.dataElements.length === 0) {
        newErrors.dataElements = t('dataElementsRequired');
        valid = false;
      }
    }
    setErrors(newErrors);
    return valid;
  };

  const onConnexion = async () => {
    const validResponse = validateConnexion();
    if (!validResponse) return;
    try {
      const encryptedPassword = encryptPassword(formData.password);
      const responseOrgUnitsLevels = await getRessources({
        resource: 'organisationUnitLevels',
        base_url: formData.urlName,
        username: formData.userName,
        password: encryptedPassword,
      }).unwrap();
      const responseDataElements = await getRessources({
        resource: 'dataElements',
        base_url: formData.urlName,
        username: formData.userName,
        password: encryptedPassword,
      }).unwrap();
      if (responseOrgUnitsLevels && responseDataElements) {
        toast.success('Connexion established', { position: 'top-right' });
        setAllResourcesData({
          organisationUnitLevels: responseOrgUnitsLevels.organisationUnitLevels,
          dataElements: responseDataElements.dataElements,
        });
        setDisabledFields(false);
        setConnexionErrors({
          userName: '',
          password: '',
          urlName: '',
        });
      }
    } catch (error) {
      toast.error('Connexion failed', { position: 'top-right' });
      setDisabledFields(true);
    }
  };
  const onFinish = async () => {
    const validResponse = validateForm();
    if (!validResponse) return;
    const encryptedPassword = encryptPassword(formData.password);
    const payload: any = {
      name: formData.name,
      description: formData.description,
      template: template.name,
    };
    if (condition) {
      Object.assign(payload, {
        urlName: formData.urlName,
        userName: formData.userName,
        password: encryptedPassword,
        orgUnitLevel: formData.orgUnitLevel,
        period: formData.period,
        dataElements: formData.dataElements,
      });
    }

    try {
      // First, create the pipeline
      const res: any = await addPipeline(payload);

      if (res.error) {
        if (
          res.error.message &&
          res.error.message.startsWith('A pipeline with the name') &&
          res.error.message.endsWith('already exists.')
        ) {
          toast.error('Pipeline with the same name exists', {
            position: 'top-right',
          });
        } else {
          toast.error(res.error.message || 'An unexpected error occurred', {
            position: 'top-right',
          });
        }
        return;
      }

      // Pipeline created successfully, now upload any files
      const allFiles = [...uploadedFiles, ...externalFiles];
      if (allFiles.length > 0) {
        toast.info(
          `Pipeline created! Uploading ${allFiles.length} file(s)...`,
          {
            position: 'top-right',
          }
        );

        // Upload each file
        const uploadPromises = allFiles.map(async (file) => {
          const formData = new FormData();
          formData.append('name', payload.name); // Use pipeline name
          formData.append(
            'description',
            `Uploaded with pipeline ${payload.name}`
          );
          formData.append('uploadedFile', file, file.name);

          return uploadExternalFiles(formData);
        });

        const uploadResults = await Promise.allSettled(uploadPromises);

        // Check results
        const failedUploads = uploadResults.filter(
          (result) =>
            result.status === 'rejected' ||
            (result.status === 'fulfilled' && (result.value as any).error)
        );

        if (failedUploads.length > 0) {
          toast.warning(
            `Pipeline created but ${failedUploads.length} file(s) failed to upload. You can upload them manually later.`,
            { position: 'top-right', autoClose: 6000 }
          );
        } else {
          toast.success(
            `Pipeline created successfully with ${allFiles.length} file(s) uploaded!`,
            { position: 'top-right' }
          );
        }
      } else {
        toast.success(t('pipelineCreatedSuccessfully'), {
          position: 'top-right',
        });
      }

      cancel();
      refetch();
    } catch (error) {
      toast.error('Failed to create pipeline', { position: 'top-right' });
    }
  };

  const cancel = () => {
    setFormData(initialState);
    setErrors({
      name: '',
      description: '',
      urlName: '',
      userName: '',
      password: '',
      orgUnitLevel: '',
      period: '',
      dataElements: '',
    });
    setConnexionErrors({
      userName: '',
      password: '',
      urlName: '',
    });
    setDisabledFields(true);
    setSelectedTabIndex(0);
    reset();
    onClose();
  };

  const footer = (
    <div className="flex flex-col sm:flex-row justify-start space-y-2 sm:space-y-0 sm:space-x-2 px-6 py-4 bg-gray-50 border-t border-gray-200">
      {/* Keep this stable element identifier. */}
      <Button
        data-testid="submit-button"
        type="submit"
        loading={isLoading || isUploadingFiles}
        disabled={isLoading}
        className="w-full sm:w-auto bg-primary hover:bg-primary/90 border-0 text-white font-medium px-6 py-2.5 rounded-lg transition-colors duration-200 shadow-sm"
        onClick={handleSubmit(onFinish)}
      >
        {t('submit')}
      </Button>
      {/* Keep this stable element identifier. */}
      <Button
        data-testid="cancel-button"
        onClick={cancel}
        className="w-full sm:w-auto bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 font-medium px-6 py-2.5 rounded-lg transition-colors duration-200"
      >
        {t('cancel')}
      </Button>
    </div>
  );

  const customHeader = (
    <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-white">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
          <LuFileText className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-gray-900">
            {t('addPipeline')}
          </h2>
          <p className="text-sm text-gray-500">Create a new data pipeline</p>
        </div>
      </div>
      <button
        onClick={cancel}
        className="p-2 hover:bg-gray-100 rounded-lg transition-colors duration-200 group"
      >
        <LuX className="w-5 h-5 text-gray-400 group-hover:text-gray-600" />
      </button>
    </div>
  );

  return (
    <Drawer
      title=""
      isOpen={state}
      onClose={cancel}
      placement="right"
      width={400}
      footer={footer}
      customHeader={customHeader}
    >
      {/* Keep this stable element identifier. */}
      <div className="p-6" data-testid="pipeline-form">
        {condition && (
          <TabGroup
            index={selectedTabIndex}
            onIndexChange={setSelectedTabIndex}
          >
            <TabList className="flex border border-gray-200 rounded-lg p-1 bg-gray-50 mb-6">
              <Tab className="flex-1 flex items-center justify-center px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 focus:outline-none rounded-md transition-colors duration-200 data-[selected]:bg-white data-[selected]:text-primary data-[selected]:shadow-sm">
                {t('simplePipeline')}
              </Tab>
              <Tab className="flex-1 flex items-center justify-center px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 focus:outline-none rounded-md transition-colors duration-200 data-[selected]:bg-white data-[selected]:text-primary data-[selected]:shadow-sm">
                {t('advancedPipeline')}
              </Tab>
            </TabList>
            <TabPanels>
              {/* Simple Pipeline Tab */}
              <TabPanel>
                <div className="space-y-6">
                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="name"
                    >
                      {t('name')} <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      type="text"
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.name}
                      placeholder={t('enterName')}
                      onChange={(e) =>
                        handleInputChange('name', e.target.value)
                      }
                    />
                    {errors.name && (
                      <p className="text-red-500 text-sm mt-1">{errors.name}</p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="template"
                    >
                      {t('template')} <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      id="template"
                      disabled
                      placeholder={template?.name}
                      className="w-full rounded-lg bg-gray-50 border-gray-200"
                    />
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="description"
                    >
                      Description <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      type="text"
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.description}
                      placeholder={t('descPlaceholder')}
                      onChange={(e) =>
                        handleInputChange('description', e.target.value)
                      }
                    />
                    {errors.description && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.description}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Upload Files
                    </label>
                    <div
                      {...getMainRootProps()}
                      className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-primary/50 transition-colors duration-200 bg-gray-50/50 cursor-pointer"
                    >
                      <input {...getMainInputProps()} />
                      <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mx-auto mb-3">
                        <LuUploadCloud className="w-6 h-6 text-primary" />
                      </div>
                      <p className="text-sm text-gray-600 mb-2">
                        <span className="font-medium text-primary">
                          Click to upload
                        </span>{' '}
                        or drag and drop
                      </p>
                      <p className="text-xs text-gray-500">
                        JSON, YAML, ZIP, TAR, Python, JS files up to 100MB
                      </p>
                    </div>

                    {uploadedFiles.length > 0 && (
                      <div className="mt-4 space-y-2">
                        <h4 className="text-sm font-medium text-gray-700">
                          Uploaded Files ({uploadedFiles.length})
                        </h4>
                        {uploadedFiles.map((file, index) => (
                          <div
                            key={index}
                            className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border"
                          >
                            <div className="flex items-center gap-3">
                              <LuFile className="w-4 h-4 text-gray-500" />
                              <div>
                                <p className="text-sm font-medium text-gray-900">
                                  {file.name}
                                </p>
                                <p className="text-xs text-gray-500">
                                  {formatFileSize(file.size)}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeFile(index)}
                              className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                            >
                              <LuTrash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </TabPanel>

              <TabPanel>
                <div className="space-y-6">
                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="name"
                    >
                      {t('name')} <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.name}
                      placeholder={t('enterName')}
                      onChange={(e) =>
                        handleInputChange('name', e.target.value)
                      }
                    />
                    {errors.name && (
                      <p className="text-red-500 text-sm mt-1">{errors.name}</p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="template"
                    >
                      {t('template')} <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      id="template"
                      disabled
                      placeholder={template?.name}
                      className="w-full rounded-lg bg-gray-50 border-gray-200"
                    />
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="description"
                    >
                      Description <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.description}
                      placeholder={t('descPlaceholder')}
                      onChange={(e) =>
                        handleInputChange('description', e.target.value)
                      }
                    />
                    {errors.description && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.description}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="urlName"
                    >
                      {t('urlName')} <span className="text-red-500">*</span>
                    </label>
                    {/* Keep this stable element identifier. */}
                    <TextInput
                      data-testid="pipeline-url-input"
                      type="text"
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.urlName}
                      placeholder={t('enterURL')}
                      onChange={(e) =>
                        handleInputChange('urlName', e.target.value)
                      }
                    />
                    {(errors.urlName || connexionErrors.urlName) && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.urlName || connexionErrors.urlName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="userName"
                    >
                      {t('user.username')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    {/* Keep this stable element identifier. */}
                    <TextInput
                      type="text"
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.userName}
                      placeholder={t('enterUserName')}
                      onChange={(e) =>
                        handleInputChange('userName', e.target.value)
                      }
                    />
                    {(errors.userName || connexionErrors.userName) && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.userName || connexionErrors.userName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="password"
                    >
                      {t('password')} <span className="text-red-500">*</span>
                    </label>
                    {/* Keep this stable element identifier. */}
                    <TextInput
                      type="password"
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.password}
                      placeholder={t('enterPassword')}
                      onChange={(e) =>
                        handleInputChange('password', e.target.value)
                      }
                    />
                    {(errors.password || connexionErrors.password) && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.password || connexionErrors.password}
                      </p>
                    )}
                  </div>

                  <div className="flex justify-center">
                    <Button
                      type="button"
                      loading={resourcesIsLoading}
                      disabled={resourcesIsLoading}
                      className="bg-primary hover:bg-primary/90 border-0 text-white font-medium px-8 py-2.5 rounded-lg transition-colors duration-200 shadow-sm"
                      onClick={onConnexion}
                    >
                      {resourcesIsLoading ? 'Connecting...' : 'Test Connection'}
                    </Button>
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="orgUnitLevel"
                    >
                      {t('orgUnitLevel')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <Select
                      disabled={disabledFields}
                      placeholder={t('selectOrgUnit')}
                      value={formData.orgUnitLevel}
                      onValueChange={(value) =>
                        handleInputChange('orgUnitLevel', value)
                      }
                      className="rounded-lg"
                    >
                      {allResourcesData?.organisationUnitLevels?.map(
                        (unit: Unit) => (
                          <SelectItem key={unit.id} value={unit.id}>
                            {t(unit.displayName)}
                          </SelectItem>
                        )
                      )}
                    </Select>
                    {errors.orgUnitLevel && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.orgUnitLevel}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="period"
                    >
                      {t('period')} <span className="text-red-500">*</span>
                    </label>
                    <Select
                      disabled={disabledFields}
                      placeholder={t('selectPeriod')}
                      value={formData.period}
                      onValueChange={(value) =>
                        handleInputChange('period', value)
                      }
                      className="rounded-lg"
                    >
                      {periods.map((period: Period) => (
                        <SelectItem key={period.value} value={period.value}>
                          {t(period.label)}
                        </SelectItem>
                      ))}
                    </Select>
                    {errors.period && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.period}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="dataElements"
                    >
                      {t('dataElements')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <MultiSelect
                      disabled={disabledFields}
                      placeholder={t('selectDataElements')}
                      value={formData.dataElements}
                      onValueChange={(value: any) =>
                        handleInputChange('dataElements', value)
                      }
                      className="w-full rounded-lg border-gray-300 shadow-sm focus:border-primary focus:ring-primary"
                    >
                      {allResourcesData?.dataElements?.map((unit: Unit) => (
                        <MultiSelectItem key={unit.id} value={unit.id}>
                          {t(unit.displayName)}
                        </MultiSelectItem>
                      ))}
                    </MultiSelect>
                    {errors.dataElements && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.dataElements}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Upload Configuration Files
                    </label>
                    <div
                      {...getMainRootProps()}
                      className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-primary/50 transition-colors duration-200 bg-gray-50/50 cursor-pointer"
                    >
                      <input {...getMainInputProps()} />
                      <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mx-auto mb-3">
                        <LuUploadCloud className="w-6 h-6 text-primary" />
                      </div>
                      <p className="text-sm text-gray-600 mb-2">
                        <span className="font-medium text-primary">
                          Click to upload
                        </span>{' '}
                        or drag and drop
                      </p>
                      <p className="text-xs text-gray-500">
                        JSON, YAML, XML, Config files up to 100MB
                      </p>
                    </div>

                    {uploadedFiles.length > 0 && (
                      <div className="mt-4 space-y-2">
                        <h4 className="text-sm font-medium text-gray-700">
                          Configuration Files ({uploadedFiles.length})
                        </h4>
                        {uploadedFiles.map((file, index) => (
                          <div
                            key={index}
                            className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border"
                          >
                            <div className="flex items-center gap-3">
                              <LuFile className="w-4 h-4 text-gray-500" />
                              <div>
                                <p className="text-sm font-medium text-gray-900">
                                  {file.name}
                                </p>
                                <p className="text-xs text-gray-500">
                                  {formatFileSize(file.size)}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeFile(index)}
                              className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                            >
                              <LuTrash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </TabPanel>
            </TabPanels>
          </TabGroup>
        )}

        {!condition && (
          <div className="space-y-6">
            <div>
              <label
                className="block text-sm font-medium text-gray-700 mb-2"
                htmlFor="name"
              >
                {t('name')} <span className="text-red-500">*</span>
              </label>
              <input
                data-testid="pipeline-name-input"
                type="text"
                className="mt-4 w-full rounded-md border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                value={formData.name}
                placeholder={t('enterName')}
                onChange={(e) => handleInputChange('name', e.target.value)}
              />
              {errors.name && (
                <p className="text-red-500 text-sm mt-1">{errors.name}</p>
              )}
            </div>

            <div>
              <label
                className="block text-sm font-medium text-gray-700 mb-2"
                htmlFor="template"
              >
                {t('template')} <span className="text-red-500">*</span>
              </label>
              <TextInput
                id="template"
                disabled
                placeholder={template?.name}
                className="w-full rounded-lg bg-gray-50 border-gray-200"
              />
            </div>

            <div>
              <label
                className="block text-sm font-medium text-gray-700 mb-2"
                htmlFor="description"
              >
                Description <span className="text-red-500">*</span>
              </label>
              <input
                data-testid="pipeline-description-input"
                type="text"
                className="mt-4 w-full rounded-md border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                value={formData.description}
                placeholder={t('descPlaceholder')}
                onChange={(e) =>
                  handleInputChange('description', e.target.value)
                }
              />
              {errors.description && (
                <p className="text-red-500 text-sm mt-1">
                  {errors.description}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Upload Files
              </label>
              <div
                {...getExternalRootProps()}
                className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-primary/50 transition-colors duration-200 bg-gray-50/50 cursor-pointer"
              >
                <input {...getExternalInputProps()} />
                <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mx-auto mb-3">
                  <LuUploadCloud className="w-6 h-6 text-primary" />
                </div>
                <p className="text-sm text-gray-600 mb-2">
                  <span className="font-medium text-primary">
                    Click to upload
                  </span>{' '}
                  or drag and drop
                </p>
                <p className="text-xs text-gray-500">
                  CSV, JSON, XML, Excel, SQL, Parquet up to 500MB
                </p>
              </div>

              {externalFiles.length > 0 && (
                <div className="mt-4 space-y-2">
                  <h4 className="text-sm font-medium text-gray-700">
                    Uploaded Files ({externalFiles.length})
                  </h4>
                  {externalFiles.map((file, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border"
                    >
                      <div className="flex items-center gap-3">
                        <LuFile className="w-4 h-4 text-gray-500" />
                        <div>
                          <p className="text-sm font-medium text-gray-900">
                            {file.name}
                          </p>
                          <p className="text-xs text-gray-500">
                            {formatFileSize(file.size)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeExternalFile(index)}
                        className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                      >
                        <LuTrash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Drawer>
  );
};
