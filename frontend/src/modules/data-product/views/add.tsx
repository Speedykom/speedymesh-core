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
} from '@tremor/react';
import { FaCheckCircle } from 'react-icons/fa';
import { TiWarning } from 'react-icons/ti';
import { GoX } from 'react-icons/go';
import Drawer from '../../../common/components/common/Drawer';

interface AddDataProductProps {
  isOpen: boolean;
  onClose: () => void;
}

const AddDataProduct: React.FC<AddDataProductProps> = ({ isOpen, onClose }) => {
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

  const handleDateChange = (date: Date | undefined) => {
    setFormData((prevData) => ({
      ...prevData,
      date,
    }));
    setErrors((prevErrors) => ({
      ...prevErrors,
      date: date ? '' : 'Date is required',
    }));
  };

  const handleAddNewInput = () => {
    if (!formData.newFieldName) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        name: 'Field name is required',
      }));
      return;
    }
    if (!formData.newFieldType) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        type: 'Field type is required',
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
        newFieldName: 'Field name is required',
      }));
      return;
    }
    if (!formData.newFieldType) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        newFieldType: 'Field type is required',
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
      newErrors.name = 'Name is required';
      valid = false;
    }
    if (formData.inputData.length === 0) {
      newErrors.inputData = 'At least one input data is required';
      valid = false;
    }
    if (!formData.date) {
      newErrors.date = 'Date is required';
      valid = false;
    }
    if (!formData.scheduleInterval) {
      newErrors.scheduleInterval = 'Schedule Interval is required';
      valid = false;
    }
    if (formData.accessRole.length === 0) {
      newErrors.accessRole = 'At least one access role is required';
      valid = false;
    }
    if (formData.dataContract.length === 0) {
      newErrors.dataContract = 'At least one data contract is required';
      valid = false;
    }
    if (!formData.description) {
      newErrors.description = 'Description is required';
      valid = false;
    }
    if (formData.tags.length === 0) {
      newErrors.tags = 'At least one tag is required';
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

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      //className="relative z-10"
      title="Add Data Product"
      width={400}
      placement="right"
      footer={
        <div className="mt-4 flex justify-between px-4 py-2 bg-white border-t border-gray-200">
          {currentPage === 1 && (
            <button
              onClick={() => handlePageChange(currentPage + 1)}
              className="bg-blue-500 text-white py-2 px-4 rounded-md"
            >
              Next
            </button>
          )}

          {currentPage === 2 && (
            <>
              <button
                onClick={() => handlePageChange(currentPage - 1)}
                className="bg-gray-200 text-gray-600 py-2 px-4 rounded-md"
              >
                Previous
              </button>
              <button
                //onClick={handleAddDataProduct}
                className="bg-blue-500 text-white py-2 px-4 rounded-md"
              >
                Add Data Product
              </button>
            </>
          )}
        </div>
      }
    >
      <div className="w-96 px-3">
        <p className="text-gray-600 mt-2">
          Fill in the details to add a new data product.
        </p>

        {/* Page Content */}
        <div className="flex-grow">
          {currentPage === 1 && (
            <>
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Name
                </h3>
                <TextInput
                  value={formData.name}
                  onChange={(e) => handleInputChange('name', e.target.value)}
                  className="mt-2"
                />
                {errors.name && (
                  <p className="text-red-500 text-xs mt-1">{errors.name}</p>
                )}
              </div>
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Input Data
                </h3>
                <MultiSelect
                  value={formData.inputData}
                  onValueChange={(values) =>
                    handleInputChange('inputData', values)
                  }
                  className="mt-2"
                >
                  <MultiSelectItem value="1">Option 1</MultiSelectItem>
                  <MultiSelectItem value="2">Option 2</MultiSelectItem>
                  <MultiSelectItem value="3">Option 3</MultiSelectItem>
                </MultiSelect>
                {errors.inputData && (
                  <p className="text-red-500 text-xs mt-1">
                    {errors.inputData}
                  </p>
                )}
              </div>
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Date
                </h3>
                <DatePicker
                  value={formData.date}
                  onValueChange={handleDateChange}
                  className="mt-2"
                />
                {errors.date && (
                  <p className="text-red-500 text-xs mt-1">{errors.date}</p>
                )}
              </div>
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Schedule Interval
                </h3>
                <Select
                  value={formData.scheduleInterval}
                  onValueChange={(value) =>
                    handleInputChange('scheduleInterval', value)
                  }
                  className="mt-2"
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
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Access Role
                </h3>
                <MultiSelect
                  value={formData.accessRole}
                  onValueChange={(values) =>
                    handleInputChange('accessRole', values)
                  }
                  className="mt-2"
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
              <div className="mt-6">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Data Contract
                </h3>
                <MultiSelect
                  value={formData.dataContract}
                  onValueChange={(values) =>
                    handleInputChange('dataContract', values)
                  }
                  className="mt-2"
                >
                  <MultiSelectItem value="1">Contract 1</MultiSelectItem>
                  <MultiSelectItem value="2">Contract 2</MultiSelectItem>
                  <MultiSelectItem value="3">Contract 3</MultiSelectItem>
                </MultiSelect>
                {errors.dataContract && (
                  <p className="text-red-500 text-xs mt-1">
                    {errors.dataContract}
                  </p>
                )}
              </div>
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Description
                </h3>
                <Textarea
                  value={formData.description}
                  onChange={(e) =>
                    handleInputChange('description', e.target.value)
                  }
                  className="mt-2 resize-none"
                  placeholder="Type here..."
                />
                {errors.description && (
                  <p className="text-red-500 text-xs mt-1">
                    {errors.description}
                  </p>
                )}
              </div>
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Tags
                </h3>
                <MultiSelect
                  value={formData.tags}
                  onValueChange={(values) => handleInputChange('tags', values)}
                  className="mt-2"
                >
                  <MultiSelectItem value="Tag1">Tag 1</MultiSelectItem>
                  <MultiSelectItem value="Tag2">Tag 2</MultiSelectItem>
                  <MultiSelectItem value="Tag3">Tag 3</MultiSelectItem>
                </MultiSelect>
                {errors.tags && (
                  <p className="text-red-500 text-xs mt-1">{errors.tags}</p>
                )}
              </div>
            </>
          )}
          {currentPage === 2 && (
            <>
              <div className="mt-6 p-4 border border-gray-300 rounded-md shadow-md">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Data Fields
                </h3>
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="text-xs">
                      <th className="p-1 border-b text-center">Field Name</th>
                      <th className="p-1 border-b text-center">Type</th>
                      <th className="p-1 border-b text-center">
                        Validity Check
                      </th>
                      <th className="p-1 border-b text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {formData.dataFields.map((field, index) => (
                      <tr key={index} className="text-sm">
                        <td className="p-1 border-b text-center">
                          {field.name}
                        </td>
                        <td className="p-1 border-b text-center">
                          {field.type}
                        </td>
                        <td className="p-1 border-b text-center">
                          <div className="flex items-center justify-center">
                            {field.valid ? (
                              <FaCheckCircle
                                className="text-green-500 cursor-pointer"
                                onClick={() => handleIconClick(index, true)}
                              />
                            ) : (
                              <TiWarning
                                className="text-red-500 cursor-pointer"
                                onClick={() => handleIconClick(index, false)}
                              />
                            )}
                          </div>
                        </td>
                        <td className="p-1 border-b text-center space-x-2">
                          <button
                            onClick={() => handleEditField(index)}
                            className="text-blue-500 hover:text-blue-700"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteField(index)}
                            className="text-red-500 hover:text-red-700"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {callout.index !== -1 && (
                  <Card
                    className="fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-50"
                    style={{ width: '300px', left: 'calc(50% + 75px)' }}
                  >
                      <GoX
                        onClick={handleDismissCallout}
                        className="absolute top-2 right-2 text-gray-600 cursor-pointer"
                        size={15}
                      />

                      <Callout
                        className="mt-8"
                        title={callout.valid ? 'Valid' : 'Invalid'}
                        color={callout.valid ? 'green' : 'red'}
                      >
                        {callout.valid
                          ? 'This field is valid.'
                          : 'This field is invalid.'}
                      </Callout>
                  </Card>
                )}

                <div className="mt-4">
                  <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                    New Field Name
                  </h3>
                  <TextInput
                    value={formData.newFieldName}
                    onChange={(e) =>
                      handleInputChange('newFieldName', e.target.value)
                    }
                    className="mt-2"
                  />
                  {errors.newFieldName && (
                    <p className="text-red-500 text-sm">
                      {errors.newFieldName}
                    </p>
                  )}
                </div>

                <div className="mt-4">
                  <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                    New Field Type
                  </h3>
                  <Select
                    value={formData.newFieldType}
                    onValueChange={(value) =>
                      handleInputChange('newFieldType', value)
                    }
                    className="mt-2"
                  >
                    <SelectItem value="String">String</SelectItem>
                    <SelectItem value="Number">Number</SelectItem>
                    <SelectItem value="Boolean">Boolean</SelectItem>
                  </Select>
                  {errors.newFieldType && (
                    <p className="text-red-500 text-sm">
                      {errors.newFieldType}
                    </p>
                  )}
                </div>

                {formData.editingIndex !== -1 ? (
                  <>
                    <button
                      onClick={handleSaveEdit}
                      className="bg-blue-500 text-white mt-4 px-4 py-2 rounded-md"
                    >
                      Save Edit
                    </button>
                    <button
                      onClick={handleCancelEdit}
                      className="bg-gray-500 text-white mt-4 px-4 py-2 ml-2 rounded-md"
                    >
                      Cancel Edit
                    </button>
                  </>
                ) : (
                  <button
                    onClick={handleAddNewInput}
                    className="bg-blue-500 text-white mt-4 px-4 py-2 rounded-md"
                  >
                    Add New Input
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Drawer>
  );
};
export default AddDataProduct;
