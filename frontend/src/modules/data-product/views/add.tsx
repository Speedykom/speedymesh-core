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
  Callout,
  Card,
  Button,
  SearchSelectItem,
  SearchSelect,
} from '@tremor/react';
import Drawer from '../../../common/components/common/Drawer';
import { useTranslation } from 'react-i18next';
import SelectDataContract from '@/common/components/DataContractForm/SelectDataContract';
import CreateContractStep from '@/common/components/DataContractForm/CreateDataContract';
import { dataProductApi, useCreateDataProductMutation } from '../data-product';
import { useCreateProcessMutation } from '@modules/process/process';
import { DataProductCreateUpdateRequest } from '../interface';
import { toast } from 'react-toastify';
import { useDispatch } from 'react-redux';
import { useGetAllPipelinesQuery } from './../../pipeline/pipeline';
import { Controller, useForm } from 'react-hook-form';
import { PipelineList } from '@/modules/pipeline/interface';

interface AddDataProductProps {
  isOpen: boolean;
  onClose: () => void;
  pipelineList: PipelineList | undefined;
}

const AddDataProduct: React.FC<AddDataProductProps> = ({
  isOpen,
  onClose,
  pipelineList,
}) => {
  const { register, control, setValue } = useForm({
    mode: 'onChange',
  });

  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const [createDataProduct, { isLoading, isSuccess, isError, error }] =
    useCreateDataProductMutation();
  const [createProcess] = useCreateProcessMutation();
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    input_ports: [] as string[],
    dataContractId: '',
    data_pipeline: '',
    scheduleDate: undefined as Date | undefined,
    scheduleInterval: '',
    access_type: '',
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
  });
  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;
  const [pipelines, setPipelines] = useState<string[]>([]);
  const [errors, setErrors] = useState({
    name: '',
    input_ports: '',
    dataContractId: '',
    data_pipeline: '',
    scheduleDate: '',
    scheduleInterval: '',
    access_type: '',
    dataContract: '',
    description: '',
    tags: '',
    dataFields: '',
    editingIndex: '',
    newFieldName: '',
    newFieldType: '',
  });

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

  // useEffect(() => {
  //   const handlepiplines = data ? setPipelines(data) : 'wait';
  // });
  const handleScheduleDateChange = (scheduleDate: Date | undefined) => {
    setFormData((prevData) => ({
      ...prevData,
      scheduleDate,
    }));
    setErrors((prevErrors) => ({
      ...prevErrors,
      scheduleDate: scheduleDate ? '' : t('errors.dateRequired'),
    }));
  };
  // useEffect(() => {
  //   const handlepiplines = data ? setPipelines(data) : 'wait';
  // });
  const handleDateChange = (date: Date | undefined) => {
    const handleScheduleDateChange = (scheduleDate: Date | undefined) => {
      setFormData((prevData) => ({
        ...prevData,
        scheduleDate,
      }));
      setErrors((prevErrors) => ({
        ...prevErrors,
        scheduleDate: scheduleDate ? '' : t('errors.dateRequired'),
      }));
    };

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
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
>>>>>>> 55e8e4a (fix conflict)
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
<<<<<<< HEAD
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

  const handleIconClick = (index: number, valid: boolean) => {
    setCallout({
      index,
      valid,
    });
  };

  const handleDismissCallout = () => {
    setCallout({ index: -1, valid: false });
  };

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
      dataContract: '',
      description: '',
      tags: '',
      dataFields: '',
      editingIndex: '',
      newFieldName: '',
      newFieldType: '',
    };

    if (!formData.name) {
      newErrors.name = t('errors.nameRequired');
      valid = false;
    } else if (!permittedCharactersRegex.test(formData.name)) {
      newErrors.name = t('errors.invalidDataProductName');
      valid = false;
    }
    //     if (formData.input_ports.length === 0) {
    //       newErrors.input_ports = t('errors.inputDataRequired');
    //       valid = false;
    //     }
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

  const handleSubmit = () => {
    formData.scheduleDate?.setHours(12, 0, 0);
    try {
      const newDataProduct: DataProductCreateUpdateRequest = {
        name: formData.name,
        description: formData.description,
        input_ports: [
          {
            source: 'Operational System A',
            datacontract: selectedContractId ? selectedContractId : '',
          },
        ],
        scheduleDate: formData.scheduleDate?.toISOString().split('T')[0],
        scheduleInterval: formData.scheduleInterval,
        data: formData.dataFields,
        owner_id: 'owner_id',
        quality_metrics: {
          accuracy: 99.8,
          completeness: 98.5,
          timeliness: 97.0,
        },
        metadata: formData.tags,
        usage_guidelines: 'Use for healthcare analytics and reporting.',
        consumers: 'healthcare_providers',

        data_pipeline: formData.data_pipeline,

        audit_trail:
          'https://minio.example.com/bucket_name/audit_trails/healthcare_analytics_audit.json',
        organization: 'Tunisia',
        team: 'Ministers of Health', // We shouldn't send this next time, since it is automatically added in the backend
        domain: 'Human Health',
        access_type: formData.access_type,
        discovery_port: {
          metadata: {
            description: 'Analytics data for the healthcare sector.',
            tags: ['healthcare', 'analytics', 'public health'],
            schema: {
              fields: [
                {
                  name: 'patient_id',
                  type: 'string',
                },
                {
                  name: 'age',
                  type: 'integer',
                },
                {
                  name: 'conditions',
                  type: 'array',
                },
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
      Promise.all([
        createDataProduct(newDataProduct),
        createProcess(newProcess),
      ])
        .then(([dataProductResponse, processResponse]) => {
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
            onClose();
            dispatch(
              dataProductApi.util.updateQueryData(
                'listDataProducts',
                undefined,
                (draft: any) => {
                  draft.push(dataProductResponse);
                }
              )
            );
          } else {
            toast.error(dataProductResponse.error.message, {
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
        })
        .catch((error: any) => {
          toast.error(error.message, {
            position: 'top-right',
            autoClose: 5000,
            hideProgressBar: false,
            closeOnClick: true,
            pauseOnHover: true,
            draggable: true,
            progress: undefined,
            theme: 'light',
          });
        });
    } catch (err) {
      toast.error('Error', {
        position: 'top-right',
        autoClose: 5000,
        hideProgressBar: false,
        closeOnClick: true,
        pauseOnHover: true,
        draggable: true,
        progress: undefined,
        theme: 'light',
=======
      }));
    };

    const handleIconClick = (index: number, valid: boolean) => {
      setCallout({
        index,
        valid,
>>>>>>> 55e8e4a (fix conflict)
      });
    };

<<<<<<< HEAD
  return (
    <Drawer
      createContractIndex={currentPage}
      isOpen={isOpen}
      onClose={onClose}
      //className="relative z-10"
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
                  disabled={selectedContractId == '' ? true : false}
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
                <div className="mt-8 space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.name')}
                  </h3>
                  <TextInput
                    value={formData.name}
                    placeholder={t('addDataProduct.name')}
                    onChange={(e) => handleInputChange('name', e.target.value)}
                  />
                  {errors.name && (
                    <p className="text-red-500 text-xs mt-1">{errors.name}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.scheduleDate')}
                  </h3>
                  <DatePicker
                    minDate={new Date()}
                    value={formData.scheduleDate}
                    onValueChange={handleScheduleDateChange}
                  />
                  {errors.scheduleDate && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.scheduleDate}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.scheduleInterval')}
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
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-accent">
                    {t('InputData (Pipelines)')}
                  </h3>
                  <MultiSelect
                    value={formData.inputData}
                    onValueChange={(values) =>
                      handleInputChange('inputData', values)
                    }
                    placeholder={t('Select Pipelines')}
                  >
                    {pipelines?.map((pipeline, index) => (
                      <MultiSelectItem key={index} value={pipeline}>
                        {pipeline}
                      </MultiSelectItem>
                    ))}
                  </MultiSelect>
                  {errors.inputData && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.inputData}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.accessType')}
                  </h3>
                  <Select
                    value={formData.access_type}
                    onValueChange={(values) =>
                      handleInputChange('access_type', values)
                    }
                  >
                    <SelectItem value="public">
                      {t('accessType.public')}
                    </SelectItem>
                    <SelectItem value="private">
                      {t('accessType.private')}
                    </SelectItem>
                  </Select>
                  {errors.access_type && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.access_type}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.description')}
                  </h3>
                  <Textarea
                    value={formData.description}
                    onChange={(e) =>
                      handleInputChange('description', e.target.value)
                    }
                    className=" resize-none"
                    placeholder={t('addDataProduct.descriptionPlaceholder')}
                  />
                  {errors.description && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.description}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.tags')}
                  </h3>
                  <MultiSelect
                    value={formData.tags}
                    onValueChange={(values) =>
                      handleInputChange('tags', values)
                    }
                  >
                    <MultiSelectItem value="Tag1">Tag 1</MultiSelectItem>
                    <MultiSelectItem value="Tag2">Tag 2</MultiSelectItem>
                    <MultiSelectItem value="Tag3">Tag 3</MultiSelectItem>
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
=======
    const handleDismissCallout = () => {
      setCallout({ index: -1, valid: false });
    };

    const validatePage1 = () => {
      let valid = true;
      const newErrors: typeof errors = {
        name: '',
        input_ports: '',
        scheduleDate: '',
        scheduleInterval: '',
        accessRole: '',
        dataContract: '',
        description: '',
        tags: '',
        dataFields: '',
        editingIndex: '',
        newFieldName: '',
        newFieldType: '',
      };

      if (!formData.name) {
        newErrors.name = t('errors.nameRequired');
        valid = false;
      }
      // if (formData.input_ports.length === 0) {
      //   newErrors.input_ports = t('errors.inputDataRequired');
      //   valid = false;
      // }
      if (!formData.scheduleDate) {
        newErrors.scheduleDate = t('errors.dateRequired');
        valid = false;
      }
      if (!formData.scheduleInterval) {
        newErrors.scheduleInterval = t('errors.scheduleIntervalRequired');
        valid = false;
      }
      if (formData.accessRole.length === 0) {
        newErrors.accessRole = t('errors.accessRoleRequired');
        valid = false;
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
      if (pageNumber === 3 && !validatePage1()) return;
      setCurrentPage(pageNumber);
    };

    const handleClickOutside = (event: MouseEvent) => {
      if (
        calloutRef.current &&
        !calloutRef.current.contains(event.target as Node) &&
        !document
          .querySelector('.tremor-drawer')
          ?.contains(event.target as Node)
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
    const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
    const dispatch = useDispatch();

    const handleSubmit = () => {
      try {
        const newDataProduct: DataProductCreateUpdateRequest = {
          name: formData.name,
          description: formData.description,
          input_ports: [
            {
              source: 'Operational System A',
              dataContract: formData.dataContract,
            },
          ],
          scheduleDate: formData.scheduleDate,
          scheduleInterval: formData.scheduleInterval,
          data: formData.dataFields,
          owner_id: 'owner_id',
          quality_metrics: {
            accuracy: 99.8,
            completeness: 98.5,
            timeliness: 97.0,
          },
          metadata: formData.tags,
          usage_guidelines: 'Use for healthcare analytics and reporting.',
          consumers: 'healthcare_providers',
          data_pipeline: 'ETL_pipeline_1',
          audit_trail:
            'https://minio.example.com/bucket_name/audit_trails/healthcare_analytics_audit.json',
          organization: 'Tunisia',
          team: 'Ministers of Health',
          domain: 'Human Health',
          discovery_port: {
            metadata: {
              description: 'Analytics data for the healthcare sector.',
              tags: ['healthcare', 'analytics', 'public health'],
              schema: {
                fields: [
                  {
                    name: 'patient_id',
                    type: 'string',
                  },
                  {
                    name: 'age',
                    type: 'integer',
                  },
                  {
                    name: 'conditions',
                    type: 'array',
                  },
                ],
              },
            },
            documentation: 'https://docs.example.com/healthcare_analytics',
            accessibility: 'Open to healthcare providers',
          },
          output_ports: [outputPortFormData],
        };

        createDataProduct(newDataProduct)
          .then((response: any) => {
            if (response.data) {
              toast.success('Data Product Created Successfully!', {
                position: 'top-right',
                autoClose: 5000,
                hideProgressBar: false,
                closeOnClick: true,
                pauseOnHover: true,
                draggable: true,
                progress: undefined,
                theme: 'light',
              });
              onClose();
              dispatch(
                dataProductApi.util.updateQueryData(
                  'listDataProducts',
                  undefined,
                  (draft: any) => {
                    draft.push(response);
                  }
                )
              );
            } else {
              toast.error(response.error.message, {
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
          })
          .catch((error: any) => {
            toast.error(error.message, {
              position: 'top-right',
              autoClose: 5000,
              hideProgressBar: false,
              closeOnClick: true,
              pauseOnHover: true,
              draggable: true,
              progress: undefined,
              theme: 'light',
            });
          });
      } catch (err) {
        toast.error('Error', {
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
    };

    return (
      <Drawer
        createContractIndex={currentPage}
        isOpen={isOpen}
        onClose={onClose}
        //className="relative z-10"
        title=""
        placement="right"
        footer={
          <div className="mt-4 flex justify-between px-4 py-2 bg-white border-t border-gray-200">
            {currentPage === 1 && (
              <div className="w-full flex">
                <div className="ml-auto flex gap-2">
                  <Button
                    className="px-7 font-normal h-8"
                    onClick={() => handlePageChange(currentPage + 2)}
                  >
                    {t('addDataProduct.nextButton')}
                  </Button>
                </div>
              </div>
            )}
            {currentPage === 3 && (
              <div className="w-full flex">
                <div className="ml-auto flex gap-2">
                  <Button
                    className="px-7 font-normal h-8"
                    onClick={() => handlePageChange(currentPage - 2)}
                  >
                    {t('createProduct.prev')}
                  </Button>
                  <Button
                    className="px-7 font-normal h-8"
                    onClick={() => setCurrentPage(currentPage + 1)}
                  >
                    {t('createProduct.cont')}
                  </Button>
                </div>
              </div>
            )}
            {currentPage === 4 && (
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
                    disabled={selectedIndex == null ? true : false}
                    onClick={handleSubmit}
                  >
                    {t('createProduct.fin')}
                  </Button>
                </div>
              </div>
            )}
            {currentPage === 51 && (
              <div className="w-full flex">
                <div className="ml-auto flex gap-2">
                  <Button
                    className="px-7 font-normal h-8"
                    onClick={() => handlePageChange(4)}
                  >
                    {t('createProduct.prev')}
                  </Button>
                  <Button
                    className="px-7 font-normal h-8"
                    onClick={handleSubmit}
                  >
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
                <div className="absolute top-6 space-y-2">
                  <h1 className="font-semibold text-lg">
                    {t('createProduct.addDataTitle')}
                  </h1>
                  <p className="text-gray-500">
                    {t('createProduct.addDataDesc')}
                  </p>
                </div>
                <div className="space-y-2">
                  <div className="mt-14 space-y-2">
                    <h3 className="font-medium text-sm text-gray-600">
                      {t('addDataProduct.name')}
                    </h3>
                    <TextInput
                      value={formData.name}
                      onChange={(e) =>
                        handleInputChange('name', e.target.value)
                      }
                    />
                    {errors.name && (
                      <p className="text-red-500 text-xs mt-1">{errors.name}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-medium text-sm text-gray-600">
                      {t('addDataProduct.scheduleDate')}
                    </h3>
                    <DatePicker
                      value={formData.scheduleDate}
                      onValueChange={handleScheduleDateChange}
                    />
                    {errors.scheduleDate && (
                      <p className="text-red-500 text-xs mt-1">
                        {errors.scheduleDate}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-medium text-sm text-gray-600">
                      {t('addDataProduct.scheduleInterval')}
                    </h3>
                    <Select
                      placeholder={t('createProduct.placeholderAddType')}
                      value={formData.scheduleInterval}
                      onValueChange={(value) =>
                        handleInputChange('scheduleInterval', value)
                      }
                    >
                      <SelectItem value="once">Once</SelectItem>
                      <SelectItem value="hourly">Hourly</SelectItem>
                      <SelectItem value="daily">Daily</SelectItem>
                    </Select>
                    {errors.scheduleInterval && (
                      <p className="text-red-500 text-xs mt-1">
                        {errors.scheduleInterval}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-medium text-sm text-accent">
                      {t('InputData (Pipelines)')}
                    </h3>
                    <MultiSelect
                      value={formData.input_ports}
                      onValueChange={(values) =>
                        handleInputChange('input_ports', values)
                      }
                      placeholder={t('Select Pipelines')}
                    >
                      {pipelines?.map((pipeline, index) => (
                        <MultiSelectItem key={index} value={pipeline}>
                          {pipeline}
                        </MultiSelectItem>
                      ))}
                    </MultiSelect>
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-medium text-sm text-gray-600">
                      {t('addDataProduct.accessRole')}
                    </h3>
                    <MultiSelect
                      value={formData.accessRole}
                      onValueChange={(values) =>
                        handleInputChange('accessRole', values)
                      }
                    >
                      <MultiSelectItem value="1">Role 1</MultiSelectItem>
                      <MultiSelectItem value="2">Role 2</MultiSelectItem>
                      <MultiSelectItem value="3">Role 3</MultiSelectItem>
                    </MultiSelect>
                    {errors.accessRole && (
                      <p className="text-red-500 text-xs mt-1">
                        {errors.accessRole}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-medium text-sm text-gray-600">
                      {t('addDataProduct.description')}
                    </h3>
                    <Textarea
                      value={formData.description}
                      onChange={(e) =>
                        handleInputChange('description', e.target.value)
                      }
                      className=" resize-none"
                      placeholder={t('addDataProduct.descriptionPlaceholder')}
                    />
                    {errors.description && (
                      <p className="text-red-500 text-xs mt-1">
                        {errors.description}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-medium text-sm text-gray-600">
                      {t('addDataProduct.tags')}
                    </h3>
                    <MultiSelect
                      value={formData.tags}
                      onValueChange={(values) =>
                        handleInputChange('tags', values)
                      }
                    >
                      <MultiSelectItem value="Tag1">Tag 1</MultiSelectItem>
                      <MultiSelectItem value="Tag2">Tag 2</MultiSelectItem>
                      <MultiSelectItem value="Tag3">Tag 3</MultiSelectItem>
                    </MultiSelect>
                    {errors.tags && (
                      <p className="text-red-500 text-xs mt-1">{errors.tags}</p>
                    )}
                  </div>
                </div>
              </>
            )}
            {currentPage === 3 && (
              <OutputPortForm
                formData={outputPortFormData}
                onFormDataChange={handleOutputPortFormDataChange}
              />
            )}
            {currentPage === 4 && (
              <SelectDataContract
                selectedIndex={selectedIndex}
                setSelectedIndex={setSelectedIndex}
                setCurrentPage={setCurrentPage}
              />
            )}
            {currentPage === 51 && <CreateContractStep />}
          </div>
        </div>
      </Drawer>
    );
  };
};
export default AddDataProduct;
