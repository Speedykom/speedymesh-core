import React, { useState, useRef, useEffect } from 'react';
import {
  TextInput,
  MultiSelect,
  MultiSelectItem,
  DatePicker,
  Select,
  SelectItem,
  Textarea,
} from '@tremor/react';

interface AddDataProductProps {
  isOpen: boolean;
  onClose: () => void;
}

const AddDataProduct: React.FC<AddDataProductProps> = ({ isOpen, onClose }) => {
  const [currentPage, setCurrentPage] = useState(1);
  const [editingRuleIndex, setEditingRuleIndex] = useState(-1);
  const [formData, setFormData] = useState({
    name: '',
    inputData: [] as string[],
    date: undefined as Date | undefined,
    scheduleInterval: '',
    accessRole: [] as string[],
    dataContract: [] as string[],
    description: '',
    dataFields: [{ name: 'Field 1', type: 'String', mandatory: false }],
    ruleTitle: '',
    ruleDescription: '',
    rules: [] as { title: string; description: string }[],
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
    rules: '',
    ruleTitle: '',
    ruleDescription: '',
    dataFields: '',
    editingIndex: '',
    newFieldName: '',
    newFieldType: '',
  });

  const sidebarRef = useRef<HTMLDivElement>(null);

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
          mandatory: false,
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
        mandatory: updatedFields[prevData.editingIndex].mandatory,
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

  const handleAddRule = () => {
    if (!formData.ruleTitle) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        ruleTitle: 'Rule title is required',
      }));
      return;
    }
    if (!formData.ruleDescription) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        ruleDescription: 'Rule description is required',
      }));
      return;
    }
    setFormData((prevData) => ({
      ...prevData,
      rules: [
        ...prevData.rules,
        { title: prevData.ruleTitle, description: prevData.ruleDescription },
      ],
      ruleTitle: '',
      ruleDescription: '',
    }));
    setErrors((prevErrors) => ({
      ...prevErrors,
      ruleTitle: '',
      ruleDescription: '',
    }));
  };

  const handleEditRule = (index: number) => {
    const rule = formData.rules[index];
    setFormData((prevData) => ({
      ...prevData,
      ruleTitle: rule.title,
      ruleDescription: rule.description,
    }));
    setEditingRuleIndex(index);
  };

  const handleSaveEditRule = () => {
    if (!formData.ruleTitle) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        ruleTitle: 'Rule title is required',
      }));
      return;
    }
    if (!formData.ruleDescription) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        ruleDescription: 'Rule description is required',
      }));
      return;
    }
    setFormData((prevData) => {
      const updatedRules = [...prevData.rules];
      updatedRules[editingRuleIndex] = {
        title: prevData.ruleTitle,
        description: prevData.ruleDescription,
      };
      return {
        ...prevData,
        rules: updatedRules,
        ruleTitle: '',
        ruleDescription: '',
      };
    });
    setEditingRuleIndex(-1);
    setErrors((prevErrors) => ({
      ...prevErrors,
      ruleTitle: '',
      ruleDescription: '',
    }));
  };

  const handleDeleteRule = (index: number) => {
    setFormData((prevData) => ({
      ...prevData,
      rules: prevData.rules.filter((_, i) => i !== index),
    }));
  };

  const handleCancelEditRule = () => {
    setFormData((prevData) => ({
      ...prevData,
      ruleTitle: '',
      ruleDescription: '',
    }));
    setEditingRuleIndex(-1);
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
      rules: '',
      ruleTitle: '',
      ruleDescription: '',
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

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        sidebarRef.current &&
        !sidebarRef.current.contains(event.target as Node)
      ) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-gray-500 bg-opacity-50 flex justify-end items-start z-50">
      <div
        ref={sidebarRef}
        className="bg-white w-80 md:w-[503px] p-6 h-screen overflow-y-auto relative flex flex-col"
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-500 hover:text-gray-800"
        >
          &times;
        </button>
        <h2 className="text-xl font-semibold">Add Data Product</h2>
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
                      <th className="p-1 border-b text-center">Mandatory</th>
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
                          <input
                            type="checkbox"
                            checked={field.mandatory}
                            onChange={(e) => {
                              const updatedFields = [...formData.dataFields];
                              updatedFields[index].mandatory = e.target.checked;
                              setFormData((prevData) => ({
                                ...prevData,
                                dataFields: updatedFields,
                              }));
                            }}
                          />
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
              {/* Rules Section */}
              <div className="mt-4 p-4 border border-gray-300 rounded-md shadow-md">
                {formData.rules.length > 0 && (
                  <div className="mb-4">
                    <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                      Added Rules
                    </h3>
                    <ul className="list-disc pl-5 space-y-2">
                      {formData.rules.map((rule, index) => (
                        <li key={index}>
                          <strong>{rule.title}</strong>: {rule.description}
                          <div className="mt-2 space-x-2">
                            {editingRuleIndex === index ? (
                              <>
                                <button
                                  onClick={handleSaveEditRule}
                                  className="text-blue-500 hover:text-blue-700"
                                >
                                  Save
                                </button>
                                <button
                                  onClick={handleCancelEditRule}
                                  className="text-gray-500 hover:text-gray-700"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  onClick={() => handleEditRule(index)}
                                  className="text-blue-500 hover:text-blue-700"
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() => handleDeleteRule(index)}
                                  className="text-red-500 hover:text-red-700"
                                >
                                  Delete
                                </button>
                              </>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Rule Title
                </h3>
                <TextInput
                  value={formData.ruleTitle}
                  onChange={(e) =>
                    handleInputChange('ruleTitle', e.target.value)
                  }
                  className="mt-1"
                />
                {errors.ruleTitle && (
                  <p className="text-red-500 text-sm">{errors.ruleTitle}</p>
                )}

                <h4 className="block text-blueGray-600 text-xs font-bold mt-4 mb-1">
                  Rule Description
                </h4>
                <Textarea
                  value={formData.ruleDescription}
                  onChange={(e) =>
                    handleInputChange('ruleDescription', e.target.value)
                  }
                  className="mt-1"
                  placeholder="Type rule description here..."
                />
                {errors.ruleDescription && (
                  <p className="text-red-500 text-sm">
                    {errors.ruleDescription}
                  </p>
                )}

                <button
                  onClick={handleAddRule}
                  className="bg-blue-500 text-white mt-4 px-4 py-2 rounded-md"
                >
                  Add Rule
                </button>
              </div>
            </>
          )}
        </div>

        {/* Page Controls */}
        <div className="mt-4 flex justify-between">
          <button
            onClick={() => handlePageChange(currentPage - 1)}
            disabled={currentPage === 1}
            className="bg-gray-200 text-gray-600 py-2 px-4 rounded-md disabled:opacity-50"
          >
            Previous
          </button>
          <button
            onClick={() => handlePageChange(currentPage + 1)}
            disabled={currentPage === 2}
            className="bg-blue-500 text-white py-2 px-4 rounded-md disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddDataProduct;
