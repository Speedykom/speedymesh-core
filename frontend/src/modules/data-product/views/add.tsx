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
} from '@tremor/react';
import { FaCheckCircle } from 'react-icons/fa';
import { TiWarning } from 'react-icons/ti';
import { GoX } from 'react-icons/go';
import Drawer from '../../../common/components/common/Drawer';
import { useTranslation } from 'react-i18next';
import OutputPortForm from '@/common/components/DataContractForm/AddOutputPort';
import SelectDataContract from '@/common/components/DataContractForm/SelectDataContract';
import CreateContractStep from '@/common/components/DataContractForm/CreateDataContract';
import { PipelineData } from '@/modules/pipeline/interface';

interface AddDataProductProps {
  isOpen: boolean;
  onClose: () => void;
  data: string[] | undefined;
}

const AddDataProduct: React.FC<AddDataProductProps> = ({
  isOpen,
  onClose,
  data,
}) => {
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const [formData, setFormData] = useState({
    name: '',
    inputData: [] as string[],
    date: undefined as Date | undefined,
    scheduleInterval: '',
    accessRole: [] as string[],
    dataContract: [] as string[],
    description: '',
    dataFields: [{ name: 'Field 1', type: 'String', valid: false }],
    editingIndex: -1,
    newFieldName: '',
    newFieldType: 'String',
    tags: [] as string[],
  });
  const [pipelines, setPipelines] = useState<string[]>([]);
  const [errors, setErrors] = useState({
    name: '',
    inputData: '',
    date: '',
    scheduleInterval: '',
    accessRole: '',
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
  useEffect(() => {
    const handlepiplines = data ? setPipelines(data) : 'wait';
  });
  const handleDateChange = (date: Date | undefined) => {
    setFormData((prevData) => ({
      ...prevData,
      date,
    }));
    setErrors((prevErrors) => ({
      ...prevErrors,
      date: date ? '' : t('errors.dateRequired'),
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
      inputData: '',
      date: '',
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
    if (formData.inputData.length === 0) {
      newErrors.inputData = t('errors.inputDataRequired');
      valid = false;
    }
    if (!formData.date) {
      newErrors.date = t('errors.dateRequired');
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
    if (formData.dataContract.length === 0) {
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
    // console.log(currentPage);
    // if (pageNumber === 2 && !validatePage1()) return;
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
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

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
                  onClick={onClose}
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
                <Button className="px-7 font-normal h-8" onClick={onClose}>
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
                    onChange={(e) => handleInputChange('name', e.target.value)}
                  />
                  {errors.name && (
                    <p className="text-red-500 text-xs mt-1">{errors.name}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('addDataProduct.date')}
                  </h3>
                  <DatePicker
                    value={formData.date}
                    onValueChange={handleDateChange}
                  />
                  {errors.date && (
                    <p className="text-red-500 text-xs mt-1">{errors.date}</p>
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
                    <SelectItem value="1">Option One</SelectItem>
                    <SelectItem value="2">Option Two</SelectItem>
                    <SelectItem value="3">Option Three</SelectItem>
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
          {currentPage === 3 && <OutputPortForm />}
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
export default AddDataProduct;
