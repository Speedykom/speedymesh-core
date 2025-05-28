/* eslint-disable @typescript-eslint/no-unused-vars */
import React, { useState, useRef, useEffect } from 'react';
import {
  TextInput,
  MultiSelect,
  MultiSelectItem,
  DatePicker,
  Select,
  SelectItem,
  Textarea,
  Button,
  SearchSelectItem,
  SearchSelect,
} from '@tremor/react';
import Drawer from '../../../common/components/common/Drawer';
import { useTranslation } from 'react-i18next';
import SelectDataContract from '@/common/components/DataContractForm/SelectDataContract';
import CreateContractStep from '@/common/components/DataContractForm/CreateDataContract';
import {
  dataProductApi,
  useCheckDataProductNameQuery,
  useCreateDataProductMutation,
} from '../data-product';
import { useCreateProcessMutation } from '@modules/process/process';
import { DataProductCreateUpdateRequest, Team } from '../interface';
import { toast } from 'react-toastify';
import { useDispatch } from 'react-redux';
import { useDebounce } from 'use-debounce';
import { useGetAllPipelinesQuery } from './../../pipeline/pipeline';
import { Controller, useForm } from 'react-hook-form';
import { PipelineList } from '@/modules/pipeline/interface';
import { useGetCurrentUserTeamsQuery, userApi } from '@modules/user/user';
import { useGetTagsQuery, useCreateTagMutation } from '../data-product';
import TagDialog from './TagDialog';

interface AddDataProductProps {
  isOpen: boolean;
  onClose: () => void;
  pipelineList: PipelineList | undefined;
}

type Tag = {
  id: string;
  name: string;
};

const AddDataProduct: React.FC<AddDataProductProps> = ({
  isOpen,
  onClose,
  pipelineList,
}) => {
  const { data, isLoading: isTagsLoading } = useGetTagsQuery();
  // Extract tags as an array of {id, name}
  const tags: Tag[] = data && Array.isArray(data.tags) ? data.tags : [];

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
    description: '',
    input_ports: [] as string[],
    dataContractId: '',
    data_pipeline: '',
    scheduleDate: undefined as Date | undefined,
    scheduleInterval: '',
    access_type: '',
    teamData: { id: '', name: '' } as Team,
    dataContract: {
      schema: 'schema_v1',
      expected_format: 'CSV',
      ingestion_method: 'file drop',
      location: '/data/incoming/system_a/',
    },
    dataFields: [{ name: 'Field 1', type: 'String', valid: false }],
    editingIndex: -1,
    newFieldName: '',
    newFieldType: 'String',
    tags: [] as string[],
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
    dataFields: '',
    editingIndex: '',
    newFieldName: '',
    newFieldType: '',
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
    setFormData((prevData) => ({
      ...prevData,
      [key]: value,
    }));
    setErrors((prevErrors) => ({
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

  const handleAddNewInput = () => {
    if (!formData.newFieldName) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        name: t('errors.fieldNameRequired'),
      }));
      return;
    }
    if (!formData.newFieldType) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        type: t('errors.fieldTypeRequired'),
      }));
      return;
    }
    setFormData((prevData) => ({
      ...prevData,
      dataFields: [
        ...prevData.dataFields,
        {
          name: prevData.newFieldName,
          type: prevData.newFieldType,
          valid: false,
        },
      ],
      newFieldName: '',
      newFieldType: 'String',
    }));
    setErrors((prevErrors) => ({
      ...prevErrors,
      name: '',
      type: '',
    }));
  };

  const handleEditField = (index: number) => {
    const field = formData.dataFields[index];
    setFormData((prevData) => ({
      ...prevData,
      editingIndex: index,
      newFieldName: field.name,
      newFieldType: field.type,
    }));
  };

  const handleSaveEdit = () => {
    if (!formData.newFieldName) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        newFieldName: t('errors.fieldNameRequired'),
      }));
      return;
    }
    if (!formData.newFieldType) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        newFieldType: t('errors.fieldTypeRequired'),
      }));
      return;
    }
    setFormData((prevData) => {
      const updatedFields = [...prevData.dataFields];
      updatedFields[prevData.editingIndex] = {
        name: prevData.newFieldName,
        type: prevData.newFieldType,
        valid: updatedFields[prevData.editingIndex].valid,
      };
      return {
        ...prevData,
        dataFields: updatedFields,
        editingIndex: -1,
        newFieldName: '',
        newFieldType: 'String',
      };
    });
    setErrors((prevErrors) => ({
      ...prevErrors,
      newFieldName: '',
      newFieldType: '',
    }));
  };

  const handleDeleteField = (index: number) => {
    setFormData((prevData) => ({
      ...prevData,
      dataFields: prevData.dataFields.filter((_, i) => i !== index),
    }));
  };

  const handleCancelEdit = () => {
    setFormData((prevData) => ({
      ...prevData,
      editingIndex: -1,
      newFieldName: '',
      newFieldType: 'String',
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
      dataFields: '',
      editingIndex: '',
      newFieldName: '',
      newFieldType: '',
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
    if (!formData.dataContract) {
      newErrors.dataContract = t('errors.dataContractRequired');
      valid = false;
    }
    if (!formData.description) {
      newErrors.description = t('errors.descriptionRequired');
      valid = false;
    }
    if (formData.tags.length === 0) {
      newErrors.tags = t('errors.tagsRequired');
      valid = false;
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
        description: formData.description,
        input_ports: [
          {
            source: 'Operational System A',
          },
        ],
        scheduleDate: formattedScheduleDate,
        scheduleInterval: formData.scheduleInterval,
        data: formData.dataFields,
        owner_id: 'owner_id',
        quality_metrics: {
          accuracy: 99.8,
          completeness: 98.5,
          timeliness: 97.0,
        },
        metadata: formData.tags,
        tags: formData.tags, // Sending tag names
        usage_guidelines: 'Use for healthcare analytics and reporting.',
        consumers: 'healthcare_providers',
        data_pipeline: formData.data_pipeline,
        audit_trail:
          'https://minio.example.com/bucket_name/audit_trails/healthcare_analytics_audit.json',
        organization: 'Tunisia',
        team: formData.teamData.name,
        team_id: formData.teamData.id,
        domain: 'Human Health',
        access_type: formData.access_type,
        discovery_port: {
          metadata: {
            description: 'Analytics data for the healthcare sector.',
            tags: ['healthcare', 'analytics', 'public health'],
            schema: {
              fields: [
                { name: 'patient_id', type: 'string' },
                { name: 'age', type: 'integer' },
                { name: 'conditions', type: 'array' },
              ],
            },
          },
          documentation: 'https://docs.example.com/healthcare_analytics',
          accessibility: 'Open to healthcare providers',
        },
        output_ports: [
          {
            dataContractId: selectedContractId ? selectedContractId : '',
          },
        ],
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
        toast.success(t('addDataProduct.success'), {
          position: 'top-right',
          autoClose: 5000,
          hideProgressBar: false,
          closeOnClick: true,
          pauseOnHover: true,
          draggable: true,
          progress: undefined,
          theme: 'light',
        });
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
    return <div>Loading tags...</div>;
  }

  return (
    <Drawer
      createContractIndex={currentPage}
      isOpen={isOpen}
      onClose={handleOnClose}
      title={t('createProduct.addDataTitle')}
      placement="right"
      footer={
        <div className="mt-4 flex justify-between px-4 py-2 bg-white border-t border-gray-200">
          {currentPage === 1 && (
            <div className="w-full flex">
              <div className="ml-auto flex gap-2">
                <Button
                  className="px-7 font-normal h-8"
                  onClick={() => handlePageChange(currentPage + 1)}
                >
                  {t('addDataProduct.nextButton')}
                </Button>
              </div>
            </div>
          )}
          {currentPage === 2 && (
            <div className="w-full flex">
              <div className="ml-auto flex gap-2">
                <Button
                  className="px-7 font-normal h-8"
                  onClick={() => handlePageChange(currentPage - 1)}
                >
                  {t('createProduct.prev')}
                </Button>
                <Button
                  className="px-7 font-normal h-8"
                  disabled={!selectedContractId}
                  onClick={handleSubmit}
                >
                  {t('createProduct.fin')}
                </Button>
              </div>
            </div>
          )}
          {currentPage === 31 && (
            <div className="w-full flex">
              <div className="ml-auto flex gap-2">
                <Button
                  className="px-7 font-normal h-8"
                  onClick={() => handlePageChange(2)}
                >
                  {t('createProduct.prev')}
                </Button>
                <Button className="px-7 font-normal h-8" onClick={handleSubmit}>
                  {t('createProduct.fin')}
                </Button>
              </div>
            </div>
          )}
        </div>
      }
    >
      <div className="w-96 px-3">
        <div className="flex-grow">
          {currentPage === 1 && (
            <>
              <div className="top-6 space-y-2">
                <p className="text-gray-500">
                  {t('createProduct.addDataDesc')}
                </p>
              </div>
              <div className="space-y-2">
                {/* Name Field */}
                <div className="mt-8 space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.name')}
                    <span className="text-red-500">
                      {t('addDataProduct.starIndicator')}
                    </span>
                  </h3>
                  <TextInput
                    value={formData.name}
                    placeholder={t('addDataProduct.name')}
                    onChange={(e: { target: { value: any } }) => {
                      handleInputChange('name', e.target.value);
                      setNameError('');
                    }}
                    error={!!errors.name || !!nameError}
                    className={errors.name || nameError ? 'border-red-500' : ''}
                  />
                  {(errors.name || nameError) && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.name || nameError}
                    </p>
                  )}
                </div>
                {/* Schedule Date */}
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.scheduleDate')}
                    <span className="text-red-500">
                      {t('addDataProduct.starIndicator')}
                    </span>
                  </h3>
                  <DatePicker
                    minDate={new Date()}
                    value={formData.scheduleDate}
                    onValueChange={handleScheduleDateChange}
                    placeholder={t('createProduct.placeholderAddDate')}
                  />
                  {errors.scheduleDate && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.scheduleDate}
                    </p>
                  )}
                </div>

                {/* Schedule Interval */}
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.scheduleInterval')}
                    <span className="text-red-500">
                      {t('addDataProduct.starIndicator')}
                    </span>
                  </h3>
                  <Select
                    placeholder={t('createProduct.placeholderAddType')}
                    value={formData.scheduleInterval}
                    onValueChange={(value) =>
                      handleInputChange('scheduleInterval', value)
                    }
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
                    <p className="text-red-500 text-xs mt-1">
                      {errors.scheduleInterval}
                    </p>
                  )}
                </div>

                {/* Pipelines */}
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.inputData')} (Pipelines)
                    <span className="text-red-500">
                      {t('addDataProduct.starIndicator')}
                    </span>
                  </h3>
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
                    <p className="text-red-500 text-xs mt-1">
                      {errors.data_pipeline}
                    </p>
                  )}
                </div>

                {/* Access Type */}
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.accessType')}
                    <span className="text-red-500">
                      {t('addDataProduct.starIndicator')}
                    </span>
                  </h3>
                  <Select
                    value={formData.access_type}
                    onValueChange={(value) => {
                      handleInputChange('access_type', value);
                      if (value === 'private') {
                        handleInputChange('teamData', { id: '', name: '' });
                      }
                    }}
                    placeholder={t('createProduct.placeholderSelect')}
                  >
                    <SelectItem value="public">
                      {t('accessType.public')}
                    </SelectItem>
                    <SelectItem value="private">
                      {t('accessType.private')}
                    </SelectItem>
                    <SelectItem value="teamonly">
                      {t('accessType.teamOnly')}
                    </SelectItem>
                  </Select>
                  {errors.access_type && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.access_type}
                    </p>
                  )}
                </div>

                {/* Team */}
                {formData.access_type !== 'private' && (
                  <div className="space-y-2">
                    <h3 className="font-medium text-sm text-accent">
                      {t('addDataProduct.team')}
                      <span className="text-red-500">
                        {t('addDataProduct.starIndicator')}
                      </span>
                    </h3>
                    <Controller
                      name="team"
                      control={control}
                      defaultValue={''}
                      render={({ field: { onChange, value, ...field } }) => {
                        const getSelectedTeam = (teamId: string | undefined) =>
                          teamsList?.teams?.find((team) => team.id === teamId);

                        const selectedTeam = getSelectedTeam(value?.id);
                        return (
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
                                formData.teamData = teamData;
                              }
                            }}
                            placeholder={t(
                              'addDataProduct.searchAndSelectTeam'
                            )}
                          >
                            {teamsList?.teams?.map((team) => (
                              <SearchSelectItem key={team.id} value={team.id}>
                                {team.name}
                              </SearchSelectItem>
                            ))}
                          </SearchSelect>
                        );
                      }}
                    />
                    {errors.teamData && (
                      <p className="text-red-500 text-xs mt-1">
                        {errors.teamData}
                      </p>
                    )}
                  </div>
                )}
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.description')}
                    <span className="text-red-500">
                      {t('addDataProduct.starIndicator')}
                    </span>
                  </h3>
                  <Textarea
                    value={formData.description}
                    onChange={(e) =>
                      handleInputChange('description', e.target.value)
                    }
                    className="resize-none"
                    placeholder={t('addDataProduct.descriptionPlaceholder')}
                  />
                  {errors.description && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.description}
                    </p>
                  )}
                </div>

                {/* Tags - Add "Add New Tag" button */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-medium text-sm text-gray-600">
                      {t('addDataProduct.tags')}
                      <span className="text-red-500">
                        {t('addDataProduct.starIndicator')}
                      </span>
                    </h3>
                    <Button
                      variant="light"
                      className="text-sm"
                      onClick={handleTagDialogOpen}
                    >
                      {t('addDataProduct.addNewTag')}
                    </Button>
                  </div>
                  <MultiSelect
                    value={formData.tags}
                    onValueChange={(values) =>
                      handleInputChange('tags', values)
                    }
                    placeholder={t('createProduct.placeholderSelect')}
                  >
                    {tags.map((tag: Tag) => (
                      <MultiSelectItem key={tag.id} value={tag.id}>
                        {tag.name}
                      </MultiSelectItem>
                    ))}
                  </MultiSelect>

                  {errors.tags && (
                    <p className="text-red-500 text-xs mt-1">{errors.tags}</p>
                  )}
                </div>
              </div>
            </>
          )}
          {currentPage === 2 && (
            <SelectDataContract
              selectedContractId={selectedContractId}
              setSelectedContractId={setSelectedContractId}
              setCurrentPage={setCurrentPage}
            />
          )}
          {currentPage === 31 && <CreateContractStep />}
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
