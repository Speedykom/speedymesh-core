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

  if (!isOpen) return null;

  const handlePageChange = (pageNumber: number) => {
    setCurrentPage(pageNumber);
  };

  const handleAddNewInput = () => {};

  const handleAddRule = () => {};

  const handleCancelRule = () => {};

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
                <TextInput className="mt-2" />
              </div>
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Input Data
                </h3>
                <MultiSelect className="mt-2">
                  <MultiSelectItem value="1">Option 1</MultiSelectItem>
                  <MultiSelectItem value="2">Option 2</MultiSelectItem>
                  <MultiSelectItem value="3">Option 3</MultiSelectItem>
                </MultiSelect>
              </div>
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Date
                </h3>
                <DatePicker className="mt-2" />
              </div>
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Schedule Interval
                </h3>
                <Select className="mt-2">
                  <SelectItem value="1">Option One</SelectItem>
                  <SelectItem value="2">Option Two</SelectItem>
                  <SelectItem value="3">Option Three</SelectItem>
                </Select>
              </div>
              <div className="mt-4">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Access Role
                </h3>
                <MultiSelect className="mt-2">
                  <MultiSelectItem value="1">Role 1</MultiSelectItem>
                  <MultiSelectItem value="2">Role 2</MultiSelectItem>
                  <MultiSelectItem value="3">Role 3</MultiSelectItem>
                </MultiSelect>
              </div>
              <div className="mt-6">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Data Contract
                </h3>
                <MultiSelect className="mt-2">
                  <MultiSelectItem value="1">Contract 1</MultiSelectItem>
                  <MultiSelectItem value="2">Contract 2</MultiSelectItem>
                  <MultiSelectItem value="3">Contract 3</MultiSelectItem>
                </MultiSelect>
              </div>
              <div className="mt-6">
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  Description
                </h3>
                <Textarea className="mt-2" placeholder="Type here..." />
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
                    <tr>
                      <td className="p-1 border-b text-center">Field 1</td>
                      <td className="p-1 border-b text-center">String</td>
                      <td className="p-1 border-b text-center">
                        <input type="checkbox" className="mx-auto" />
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
                  <TextInput className="mt-2" />
                </div>
                <div className="mt-4">
                  <h4 className="block text-blueGray-600 text-xs font-bold mb-2">
                    Description
                  </h4>
                  <Textarea className="mt-2" placeholder="Type here..." />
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
