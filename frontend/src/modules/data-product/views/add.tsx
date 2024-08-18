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
    editingIndex: -1,
    newFieldName: '',
    newFieldType: 'String',
  });

  const sidebarRef = useRef<HTMLDivElement>(null);

  const handlePageChange = (pageNumber: number) => {
    setCurrentPage(pageNumber);
  };

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    setFormData((prevData) => ({
      ...prevData,
      [key]: value,
    }));
  };

  const handleDateChange = (date: Date | undefined) => {
    setFormData((prevData) => ({
      ...prevData,
      date,
    }));
  };

  const handleAddNewInput = () => {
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
    setFormData((prevData) => ({
      ...prevData,
      ruleTitle: '',
      ruleDescription: '',
    }));
  };

  // Close sidebar when clicking outside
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
                  className="mt-2"
                  placeholder="Type here..."
                />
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
                      <tr key={index} className="text-xs">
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
                            onChange={(e) =>
                              setFormData((prevData) => {
                                const updatedFields = [...prevData.dataFields];
                                updatedFields[index].mandatory =
                                  e.target.checked;
                                return {
                                  ...prevData,
                                  dataFields: updatedFields,
                                };
                              })
                            }
                            className="cursor-pointer"
                          />
                        </td>
                        <td className="p-1 border-b text-center">
                          <button
                            className="text-blue-500 hover:underline text-xs mx-1"
                            onClick={() => handleEditField(index)}
                          >
                            Edit
                          </button>
                          <button
                            className="text-red-500 hover:underline text-xs mx-1"
                            onClick={() => handleDeleteField(index)}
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
                    New Field
                  </h3>
                  <div className="flex flex-col md:flex-row gap-2 items-center mt-2">
                    <TextInput
                      value={formData.newFieldName}
                      onChange={(e) =>
                        handleInputChange('newFieldName', e.target.value)
                      }
                      className="mt-2"
                      placeholder="Field Name"
                    />
                    <Select
                      value={formData.newFieldType}
                      onValueChange={(value) =>
                        handleInputChange('newFieldType', value)
                      }
                      className="mt-2"
                    >
                      <SelectItem value="String">String</SelectItem>
                      <SelectItem value="Number">Number</SelectItem>
                      <SelectItem value="Date">Date</SelectItem>
                    </Select>
                  </div>
                  {formData.editingIndex === -1 ? (
                    <button
                      onClick={handleAddNewInput}
                      className="mt-2 text-xs text-white bg-blue-500 px-4 py-2 rounded-md hover:bg-blue-600"
                    >
                      Add Field
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={handleSaveEdit}
                        className="mt-2 text-xs text-white bg-blue-500 px-4 py-2 rounded-md hover:bg-blue-600"
                      >
                        Save Edit
                      </button>
                      <button
                        onClick={handleCancelEdit}
                        className="mt-2 text-xs text-gray-700 border border-gray-500 px-4 py-2 rounded-md hover:bg-gray-200"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="mt-6 p-4 border border-gray-300 rounded-md shadow-md">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Rules
                </h3>
                <div className="mb-4">
                  <TextInput
                    value={formData.ruleTitle}
                    onChange={(e) =>
                      handleInputChange('ruleTitle', e.target.value)
                    }
                    className="mt-2"
                    placeholder="Rule Title"
                  />
                </div>
                <div className="mb-4">
                  <Textarea
                    value={formData.ruleDescription}
                    onChange={(e) =>
                      handleInputChange('ruleDescription', e.target.value)
                    }
                    className="mt-2"
                    placeholder="Rule Description"
                  />
                </div>
                <button
                  onClick={handleAddRule}
                  className="text-xs text-white bg-blue-500 px-4 py-2 rounded-md hover:bg-blue-600"
                >
                  Add Rule
                </button>
              </div>
            </>
          )}
        </div>

        {/* Pagination */}
        <div className="mt-6 flex justify-between">
          <button
            onClick={() => handlePageChange(currentPage - 1)}
            disabled={currentPage === 1}
            className={`text-xs text-white bg-blue-500 px-4 py-2 rounded-md hover:bg-blue-600 ${
              currentPage === 1 ? 'cursor-not-allowed opacity-50' : ''
            }`}
          >
            Previous
          </button>
          <button
            onClick={() => handlePageChange(currentPage + 1)}
            disabled={currentPage === 2}
            className={`text-xs text-white bg-blue-500 px-4 py-2 rounded-md hover:bg-blue-600 ${
              currentPage === 2 ? 'cursor-not-allowed opacity-50' : ''
            }`}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddDataProduct;
