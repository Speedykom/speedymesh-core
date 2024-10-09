import React, { useState } from 'react';
import Drawer from '@/common/components/common/Drawer';
import {
  Button,
  MultiSelect,
  MultiSelectItem,
  Select,
  SelectItem,
  Textarea,
  TextInput,
} from '@tremor/react';
import { useForm } from 'react-hook-form';
import { Slide, toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import { useCreateDataContractMutation } from '../data-contract';

interface AddDataContractProps {
  panelState: boolean;
  closePanel: () => void;
}

export const AddDataContract = ({
  panelState,
  closePanel,
}: AddDataContractProps) => {
  const { handleSubmit } = useForm({ mode: 'onChange' });
  const { t } = useTranslation();
  const [createDataContract] = useCreateDataContractMutation();

  const [currentPage, setCurrentPage] = useState(1);
  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [editingRuleIndex, setEditingRuleIndex] = useState(-1);
  const [formData, setFormData] = useState({
    name: '',
    version: '',
    owners: [] as string[],
    description: '',
    email: '',
    dataFields: [] as { name: string; type: string; mandatory: boolean }[],
    ruleTitle: '',
    ruleDescription: '',
    rules: [] as { title: string; description: string }[],
    editingIndex: -1,
    newFieldName: '',
    newFieldType: 'String',
  });

  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  const owners: string[] = ['User1', 'User2', 'User3'];

  const handleInputChange = (
    key: keyof typeof formData,
    value: any,
    fieldLabel?: string
  ) => {
    setFormData((prevData) => ({
      ...prevData,
      [key]: value,
    }));

    if (!fieldLabel) {
      fieldLabel = key;
    }

    // Handle emails
    if (key == 'email') {
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (emailPattern.test(value)) {
        setErrors((prevErrors) => {
          // Remove this key from the errors
          delete prevErrors[key];
          return { ...prevErrors };
        });
      } else {
        setErrors((prevErrors) => ({
          ...prevErrors,
          [key]: `${t('dataContract.createDataContract.' + fieldLabel)} ${t(
            'dataContract.createDataContract.isRequired'
          )}`,
        }));
      }
    }

    // If value is type of string and empty, set error
    if (typeof value == typeof '' && value.trim() === '') {
      setErrors((prevErrors) => ({
        ...prevErrors,
        [key]: `${t('dataContract.createDataContract.' + fieldLabel)} ${t(
          'dataContract.createDataContract.isRequired'
        )}`,
      }));
    } else if (typeof value == typeof [] && value.length === 0) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        [key]: `${t('dataContract.createDataContract.' + fieldLabel)} ${t(
          'dataContract.createDataContract.isRequired'
        )}`,
      }));
    } else {
      setErrors((prevErrors) => {
        // Remove this key from the errors
        delete prevErrors[key];
        return { ...prevErrors };
      });
    }
  };

  const handleAddNewInput = () => {
    if (!formData.newFieldName) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        newFieldName: `${t(
          'dataContract.createDataContract.dataFields.name'
        )} ${t('dataContract.createDataContract.isRequired')}`,
      }));
      return;
    }
    if (!formData.newFieldType) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        type: `${t('dataContract.createDataContract.dataFields.name')} ${t(
          'dataContract.createDataContract.isRequired'
        )}`,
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
      newFieldName: '',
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
        newFieldName: `${t(
          'dataContract.createDataContract.dataFields.name'
        )} ${t('dataContract.createDataContract.isRequired')}`,
      }));
      return;
    }
    if (!formData.newFieldType) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        newFieldType: `${t(
          'dataContract.createDataContract.dataFields.type'
        )} ${t('dataContract.createDataContract.isRequired')}`,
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
        ruleTitle: `${t('dataContract.createDataContract.rules.ruleTitle')} ${t(
          'dataContract.createDataContract.isRequired'
        )}`,
      }));
      if (!formData.ruleDescription) {
        setErrors((prevErrors) => ({
          ...prevErrors,
          ruleDescription: `${t(
            'dataContract.createDataContract.rules.ruleDescription'
          )} ${t('dataContract.createDataContract.isRequired')}`,
        }));
      }
      return;
    }
    if (!formData.ruleDescription) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        ruleDescription: `${t(
          'dataContract.createDataContract.rules.ruleDescription'
        )} ${t('dataContract.createDataContract.isRequired')}`,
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
        ruleTitle: `${t('dataContract.createDataContract.rules.ruleTitle')} ${t(
          'dataContract.createDataContract.isRequired'
        )}`,
      }));
      return;
    }
    if (!formData.ruleDescription) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        ruleDescription: `${t(
          'dataContract.createDataContract.rules.ruleDescription'
        )} ${t('dataContract.createDataContract.isRequired')}`,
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

    // For each formData element of page 1 run the handleInputChange() function
    const firstPageFormDatas = {
      name: 'dataContractNameLabel',
      version: 'dataContractVersionLabel',
      owners: 'dataContractOwnerLabel',
      description: 'dataContractDescriptionLabel',
      email: 'dataContractEmailLabel',
    };
    Object.entries(firstPageFormDatas).forEach(([key, fieldLabel]) => {
      const value: any = formData[key as keyof typeof formData];
      // Handle emails
      if (key == 'email') {
        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (emailPattern.test(value)) {
          setErrors((prevErrors) => {
            // Remove this key from the errors
            delete prevErrors[key];
            return { ...prevErrors };
          });
        } else {
          setErrors((prevErrors) => ({
            ...prevErrors,
            [key]: `${t('dataContract.createDataContract.' + fieldLabel)} ${t(
              'dataContract.createDataContract.isRequired'
            )}`,
          }));
        }
      }

      // If value is type of string and empty, set error
      if (typeof value == typeof '' && value.trim() === '') {
        setErrors((prevErrors) => ({
          ...prevErrors,
          [key]: `${t('dataContract.createDataContract.' + fieldLabel)} ${t(
            'dataContract.createDataContract.isRequired'
          )}`,
        }));
        valid = false;
      } else if (typeof value == typeof [] && value.length === 0) {
        setErrors((prevErrors) => ({
          ...prevErrors,
          [key]: `${t('dataContract.createDataContract.' + fieldLabel)} ${t(
            'dataContract.createDataContract.isRequired'
          )}`,
        }));
        valid = false;
      } else {
        setErrors((prevErrors) => {
          // Remove this key from the errors
          delete prevErrors[key];
          return { ...prevErrors };
        });
      }
    });

    return valid;
  };

  const handlePageChange = (pageNumber: number) => {
    if (pageNumber === 2 && !validatePage1()) return;
    setCurrentPage(pageNumber);
  };

  return (
    <Drawer
      title={t('dataContract.createDataContract.drawerTitle')}
      isOpen={panelState}
      onClose={closePanel}
      placement="right"
      width={350}
      footer={
        <div className="space-x-2 p-2">
          {currentPage === 1 && (
            <div className="flex justify-between px-4 py-2 bg-white">
              <Button
                className="bg-slate-400 hover:bg-slate-600 border-0 text-white py-2 px-4 rounded-md disabled:opacity-50"
                onClick={closePanel}
              >
                {t('dataContract.createDataContract.cancelButton')}
              </Button>
              <Button
                className="bg-green-500 hover:bg-green-800 border-0 text-white py-2 px-4 rounded-md disabled:opacity-50"
                onClick={() => handlePageChange(currentPage + 1)}
              >
                {t('dataContract.createDataContract.nextButton')}
              </Button>
            </div>
          )}
          {currentPage === 2 && (
            <div className="flex justify-between px-4 py-2 bg-white">
              <Button
                className="bg-slate-400 hover:bg-slate-600 border-0 text-white py-2 px-4 rounded-md disabled:opacity-50"
                onClick={() => handlePageChange(currentPage - 1)}
              >
                {t('dataContract.createDataContract.previousButton')}
              </Button>
              <Button
                className="bg-green-500 hover:bg-green-800 border-0 text-white py-2 px-4 rounded-md disabled:opacity-50"
                disabled={!!errors.dataContractName}
                onClick={handleSubmit(async (values) => {
                  if (!permittedCharactersRegex.test(values.dataContractName)) {
                    toast.error(
                      t('dataContract.createDataContract.invalidContractName')
                    );
                    return;
                  }
                  await createDataContract(formData).unwrap();
                  toast.info(t('Data Contract Successfuly created'), {
                    position: 'bottom-left',
                    autoClose: 3500,
                    hideProgressBar: true,
                    closeOnClick: true,
                    pauseOnHover: true,
                    draggable: false,
                    progress: undefined,
                    theme: 'colored',
                    transition: Slide,
                  });
                  setTimeout(() => {
                    window.location.reload();
                  }, 4000);
                })}
              >
                {t('dataContract.createDataContract.submitButton')}{' '}
              </Button>
            </div>
          )}
        </div>
      }
    >
      <div className="w-96 px-3">
        <div className="flex flex-col space-y-5">
          {currentPage === 1 && (
            <>
              {/* Name */}
              <div className="flex flex-col space-y-1">
                <label>
                  {t('dataContract.createDataContract.dataContractNameLabel')}
                </label>
                <TextInput
                  value={formData.name}
                  onChange={(e) =>
                    handleInputChange(
                      'name',
                      e.target.value,
                      'dataContractNameLabel'
                    )
                  }
                  type="text"
                  className={`w-full h-12 ${
                    errors.name ? 'border border-red-600' : ''
                  }`}
                  placeholder={t(
                    'dataContract.createDataContract.dataContractNameLabel'
                  )}
                />
                {errors.name && (
                  <span className="text-red-500 text-sm">{errors.name}</span>
                )}
              </div>

              {/* Version */}
              <div className="flex flex-col space-y-1">
                <label>
                  {t(
                    'dataContract.createDataContract.dataContractVersionLabel'
                  )}
                </label>
                <TextInput
                  value={formData.version}
                  onChange={(e) =>
                    handleInputChange(
                      'version',
                      e.target.value,
                      'dataContractVersionLabel'
                    )
                  }
                  type="text"
                  className={`w-full h-12 ${
                    errors.version ? 'border border-red-600' : ''
                  }`}
                  placeholder={t(
                    'dataContract.createDataContract.dataContractVersionLabel'
                  )}
                />
                {errors.version && (
                  <span className="text-red-500 text-sm">{errors.version}</span>
                )}
              </div>

              {/* Description */}
              <div className="flex flex-col space-y-1">
                <label>
                  {t(
                    'dataContract.createDataContract.dataContractDescriptionLabel'
                  )}
                </label>
                <Textarea
                  value={formData.description}
                  onChange={(e) =>
                    handleInputChange(
                      'description',
                      e.target.value,
                      'dataContractDescriptionLabel'
                    )
                  }
                  maxLength={100}
                  className={`w-full h-12 resize-none ${
                    errors.description ? 'border border-red-600' : ''
                  }`}
                  placeholder={t(
                    'dataContract.createDataContract.dataContractDescriptionLabel'
                  )}
                />
                {errors.description && (
                  <span className="text-red-500 text-sm">
                    {errors.description}
                  </span>
                )}
              </div>

              {/* Select Owners options */}
              <div className="flex flex-col space-y-1">
                <label>
                  {t('dataContract.createDataContract.dataContractOwnerLabel')}
                </label>
                <MultiSelect
                  value={formData.owners}
                  onValueChange={(values) =>
                    handleInputChange(
                      'owners',
                      values,
                      'dataContractOwnerLabel'
                    )
                  }
                  className={`mt-2 ${
                    errors.owners ? 'border border-red-600' : ''
                  }`}
                  placeholder={t(
                    'dataContract.createDataContract.dataContractOwnerLabel'
                  )}
                >
                  {owners.map((owner) => (
                    <MultiSelectItem key={owner} value={owner}>
                      {owner}
                    </MultiSelectItem>
                  ))}
                </MultiSelect>
                {errors.owners && (
                  <span className="text-red-500 text-sm">{errors.owners}</span>
                )}
              </div>

              {/* Email */}
              <div className="flex flex-col space-y-1">
                <label>
                  {t('dataContract.createDataContract.dataContractEmailLabel')}
                </label>
                <TextInput
                  value={formData.email}
                  onChange={(e) =>
                    handleInputChange(
                      'email',
                      e.target.value,
                      'dataContractEmailLabel'
                    )
                  }
                  type="text"
                  className={`w-full h-12 ${
                    errors.email ? 'border border-red-600' : ''
                  }`}
                  placeholder={t(
                    'dataContract.createDataContract.dataContractEmailLabel'
                  )}
                />
                {errors.email && (
                  <span className="text-red-500 text-sm">{errors.email}</span>
                )}
              </div>
            </>
          )}

          {currentPage === 2 && (
            <>
              {/* Data Fields */}
              <div className="flex flex-col space-y-1">
                <label>
                  {t(
                    'dataContract.createDataContract.dataContractDataFieldsLabel'
                  )}
                </label>
                <div className="mt-4 p-4 border border-gray-300 rounded-md shadow-md">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="text-xs">
                        <th className="p-1 border-b text-center">
                          {t('dataContract.createDataContract.dataFields.name')}
                        </th>
                        <th className="p-1 border-b text-center">
                          {t('dataContract.createDataContract.dataFields.type')}
                        </th>
                        <th className="p-1 border-b text-center">
                          {t(
                            'dataContract.createDataContract.dataFields.mandatory'
                          )}
                        </th>
                        <th className="p-1 border-b text-center">
                          {t(
                            'dataContract.createDataContract.dataFields.actions'
                          )}
                        </th>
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
                                updatedFields[index].mandatory =
                                  e.target.checked;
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
                              {t(
                                'dataContract.createDataContract.rules.editRuleButton'
                              )}
                            </button>
                            <button
                              onClick={() => handleDeleteField(index)}
                              className="text-red-500 hover:text-red-700"
                            >
                              {t(
                                'dataContract.createDataContract.rules.deleteRuleButton'
                              )}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="mt-4">
                    <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                      {t(
                        'dataContract.createDataContract.dataFields.newFieldName'
                      )}
                    </h3>
                    <TextInput
                      value={formData.newFieldName}
                      onChange={(e) =>
                        handleInputChange(
                          'newFieldName',
                          e.target.value,
                          'dataFields.newFieldName'
                        )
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
                      {t(
                        'dataContract.createDataContract.dataFields.newFieldType'
                      )}
                    </h3>
                    <Select
                      value={formData.newFieldType}
                      onValueChange={(value) =>
                        handleInputChange(
                          'newFieldType',
                          value,
                          'dataFields.newFieldType'
                        )
                      }
                      className="mt-2"
                    >
                      <SelectItem value="String">
                        {t('dataContract.createDataContract.dataFields.String')}
                      </SelectItem>
                      <SelectItem value="Number">
                        {t('dataContract.createDataContract.dataFields.Number')}
                      </SelectItem>
                      <SelectItem value="Boolean">
                        {t(
                          'dataContract.createDataContract.dataFields.Boolean'
                        )}
                      </SelectItem>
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
                        {t(
                          'dataContract.createDataContract.rules.editRuleButton'
                        )}
                      </button>
                      <button
                        onClick={handleCancelEdit}
                        className="bg-gray-500 text-white mt-4 px-4 py-2 ml-2 rounded-md"
                      >
                        {t(
                          'dataContract.createDataContract.rules.cancelRuleButton'
                        )}
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={handleAddNewInput}
                      className="bg-green-500 hover:bg-green-800 border-0 text-white py-2 px-4 rounded-md disabled:opacity-50 mt-4"
                    >
                      {t(
                        'dataContract.createDataContract.dataFields.addNewInput'
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Rules Section */}
              <div className="flex flex-col space-y-1">
                <label>
                  {t(
                    'dataContract.createDataContract.dataContractTermsAndRulesLabel'
                  )}
                </label>
                <div className="mt-4 p-4 border border-gray-300 rounded-md shadow-md">
                  {formData.rules.length > 0 && (
                    <div className="mb-4">
                      <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                        {t('dataContract.createDataContract.rules.addedRules')}
                      </h3>
                      <ul className="list-disc pl-5 space-y-2 break-words">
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
                                    {t(
                                      'dataContract.createDataContract.rules.saveRuleButton'
                                    )}
                                  </button>
                                  <button
                                    onClick={handleCancelEditRule}
                                    className="text-gray-500 hover:text-gray-700"
                                  >
                                    {t(
                                      'dataContract.createDataContract.rules.cancelRuleButton'
                                    )}
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    onClick={() => handleEditRule(index)}
                                    className="text-blue-500 hover:text-blue-700"
                                  >
                                    {t(
                                      'dataContract.createDataContract.rules.editRuleButton'
                                    )}
                                  </button>
                                  <button
                                    onClick={() => handleDeleteRule(index)}
                                    className="text-red-500 hover:text-red-700"
                                  >
                                    {t(
                                      'dataContract.createDataContract.rules.deleteRuleButton'
                                    )}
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
                    {t('dataContract.createDataContract.rules.ruleTitle')}
                  </h3>
                  <TextInput
                    value={formData.ruleTitle}
                    onChange={(e) =>
                      handleInputChange(
                        'ruleTitle',
                        e.target.value,
                        'rules.ruleTitle'
                      )
                    }
                    className="mt-1"
                  />
                  {errors.ruleTitle && (
                    <p className="text-red-500 text-sm">{errors.ruleTitle}</p>
                  )}

                  <h4 className="block text-blueGray-600 text-xs font-bold mt-4 mb-1">
                    {t('dataContract.createDataContract.rules.ruleDescription')}
                  </h4>
                  <Textarea
                    value={formData.ruleDescription}
                    onChange={(e) =>
                      handleInputChange(
                        'ruleDescription',
                        e.target.value,
                        'rules.ruleDescription'
                      )
                    }
                    maxLength={100}
                    className="mt-1 h-12 resize-none"
                    placeholder={t(
                      'dataContract.createDataContract.rules.ruleDescriptionPlaceholder'
                    )}
                  />
                  {errors.ruleDescription && (
                    <p className="text-red-500 text-sm">
                      {errors.ruleDescription}
                    </p>
                  )}

                  <button
                    onClick={handleAddRule}
                    className="bg-green-500 hover:bg-green-800 border-0 text-white py-2 px-4 rounded-md disabled:opacity-50 mt-4"
                  >
                    {t('dataContract.createDataContract.rules.addRuleButton')}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </Drawer>
  );
};
