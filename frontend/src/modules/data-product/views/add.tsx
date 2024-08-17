import React, { useState } from 'react';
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
    dataFields: [
      { name: 'Field 1', type: 'String', mandatory: false },
      // Add more fields as needed
    ],
    ruleTitle: '',
    ruleDescription: '',
  });

  if (!isOpen) return null;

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
    const newField = { name: '', type: 'String', mandatory: false };
    setFormData((prevData) => ({
      ...prevData,
      dataFields: [...prevData.dataFields, newField],
    }));
  };

  const handleAddRule = () => {
    // Implement your logic for adding a rule here
    // You can use a debugger or other methods instead of console.log if needed
    // console.log('Rule Added:', formData.ruleTitle, formData.ruleDescription);
    setFormData((prevData) => ({
      ...prevData,
      ruleTitle: '',
      ruleDescription: '',
    }));
  };

  const handleCancelRule = () => {
    setFormData((prevData) => ({
      ...prevData,
      ruleTitle: '',
      ruleDescription: '',
    }));
  };

  return (
    <div className="fixed inset-0 bg-gray-500 bg-opacity-50 flex justify-end items-start z-50">
      <div className="bg-white w-80 md:w-[503px] p-6 h-screen overflow-y-auto relative flex flex-col">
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
              <div className="mt-6">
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
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Data Fields
                </h3>
                <table className="w-full mt-2 border border-gray-300 text-sm">
                  <thead>
                    <tr className="bg-gray-100">
                      <th className="p-1 border-b text-center">Name</th>
                      <th className="p-1 border-b text-center">Type</th>
                      <th className="p-1 border-b text-center">Mandatory</th>
                      <th className="p-1 border-b text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {formData.dataFields.map((field, index) => (
                      <tr key={index}>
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
                            onChange={() =>
                              setFormData((prevData) => {
                                const updatedFields = [...prevData.dataFields];
                                updatedFields[index].mandatory =
                                  !updatedFields[index].mandatory;
                                return {
                                  ...prevData,
                                  dataFields: updatedFields,
                                };
                              })
                            }
                            className="mx-auto"
                          />
                        </td>
                        <td className="p-1 border-b text-center">
                          <button className="bg-blue-500 text-white px-2 py-1 rounded-md text-xs font-semibold">
                            Edit
                          </button>
                          <button className="bg-red-500 text-white px-2 py-1 rounded-md text-xs font-semibold ml-2">
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-4 flex justify-end">
                  <button
                    onClick={handleAddNewInput}
                    className="bg-green-500 text-white px-4 py-2 rounded-md font-semibold"
                  >
                    Add a new input
                  </button>
                </div>
              </div>

              <div className="mt-6 p-4 border border-gray-300 rounded-md shadow-md">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Rules
                </h3>
                <div className="mt-4">
                  <h4 className="block text-blueGray-600 text-xs font-bold mb-2">
                    Title
                  </h4>
                  <TextInput
                    value={formData.ruleTitle}
                    onChange={(e) =>
                      handleInputChange('ruleTitle', e.target.value)
                    }
                    className="mt-2"
                  />
                </div>
                <div className="mt-4">
                  <h4 className="block text-blueGray-600 text-xs font-bold mb-2">
                    Description
                  </h4>
                  <Textarea
                    value={formData.ruleDescription}
                    onChange={(e) =>
                      handleInputChange('ruleDescription', e.target.value)
                    }
                    className="mt-2"
                    placeholder="Type here..."
                  />
                </div>
                <div className="mt-4 flex justify-end">
                  <button
                    onClick={handleCancelRule}
                    className="bg-gray-500 text-white px-4 py-2 rounded-md font-semibold mr-2"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleAddRule}
                    className="bg-blue-500 text-white px-4 py-2 rounded-md font-semibold"
                  >
                    Add Rule
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="mt-4 flex justify-between sticky bottom-0 bg-white p-4 shadow-inner">
          <button
            onClick={() => handlePageChange(1)}
            disabled={currentPage === 1}
            className="px-3 py-1 border border-gray-300 rounded-md"
          >
            Previous
          </button>
          <span className="flex items-center">
            <button
              onClick={() => handlePageChange(1)}
              className={`px-3 py-1 border border-gray-300 rounded-md ${
                currentPage === 1 ? 'bg-blue-500 text-white' : 'text-blue-500'
              }`}
            >
              1
            </button>
            <button
              onClick={() => handlePageChange(2)}
              className={`px-3 py-1 border border-gray-300 rounded-md ${
                currentPage === 2 ? 'bg-blue-500 text-white' : 'text-blue-500'
              }`}
            >
              2
            </button>
          </span>
          <button
            onClick={() => handlePageChange(2)}
            disabled={currentPage === 2}
            className="px-3 py-1 border border-gray-300 rounded-md"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddDataProduct;
