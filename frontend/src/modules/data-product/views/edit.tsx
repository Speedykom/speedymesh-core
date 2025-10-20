/* eslint-disable @typescript-eslint/no-unused-vars */
import React, { useState, useRef, useEffect } from 'react';
import {
  TextInput,
  Select,
  SelectItem,
  MultiSelect,
  MultiSelectItem,
  Textarea,
  Button,
} from '@tremor/react';
import Drawer from '../../../common/components/common/Drawer';
import { useTranslation } from 'react-i18next';
import SelectDataContract from '@/common/components/DataContractForm/SelectDataContract';
import CreateContractStep from '@/common/components/DataContractForm/CreateDataContract';
import {
  dataProductApi,
  useUpdateDataProductMutation,
  useGetTagsQuery,
  useListDomainsQuery,
  useCreateTagMutation,
} from '../data-product';
import {
  DataProductCreateUpdateRequest,
  Description,
  Domain,
  Team,
} from '../interface';
import { toast } from 'react-toastify';
import { useDispatch } from 'react-redux';
import TagDialog from './TagDialog';

interface EditDataProductProps {
  isOpen: boolean;
  onClose: () => void;
  formDataInput: Partial<DataProductCreateUpdateRequest>;
}

type Tag = {
  id: string;
  name: string;
};

const EditDataProduct: React.FC<EditDataProductProps> = ({
  isOpen,
  onClose,
  formDataInput,
}) => {
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const [updateDataProduct] = useUpdateDataProductMutation();

  // Fetch tags and allow tag creation
  const { data = [], isLoading: isTagsLoading } = useGetTagsQuery();
  const tags: Tag[] = data && Array.isArray(data.tags) ? data.tags : [];
  const {
    data: domains,
    isLoading: isDomainsLoading,
    error: domainsError,
  } = useListDomainsQuery();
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

  const [formData, setFormData] = useState({
    id: '',
    name: '',
    description: {
      purpose: '',
      limitations: '',
      usage: '',
    } as Description,
    access_type: '',
    teamData: { id: '', name: '' } as Team,
    organization: '',
    input_ports: [] as string[],
    scheduleDate: undefined as Date | undefined,
    scheduleInterval: '',
    domain: '',
    tags: [] as string[],
  });

  const handleOnClose = () => {
    setCurrentPage(1);
    setSelectedContractId('');
    onClose();
  };

  const [errors, setErrors] = useState({
    id: '',
    name: '',
    input_ports: '',
    scheduleDate: '',
    scheduleInterval: '',
    dataContract: '',
    access_type: '',
    description: '',
    tags: '',
    domain: '',
  });

  const [callout, setCallout] = useState({ index: -1, valid: false });
  const calloutRef = useRef<HTMLDivElement | null>(null);
  const dataProductAccessType = formDataInput.access_type;
  useEffect(() => {
    if (formDataInput) {
      setFormData((prevFormData: typeof formData) => ({
        ...prevFormData,
        id: formDataInput.id || '',
        name: formDataInput.name || '',
        description: (formDataInput.description as Description) || {
          purpose: '',
          limitations: '',
          usage: '',
        },
        input_ports: formDataInput.input_ports || [],
        scheduleDate: formDataInput.scheduleDate || undefined,
        scheduleInterval: formDataInput.scheduleInterval || '',
        access_type: formDataInput.access_type || '',
        tags: formDataInput.metadata || [],
        domain: formDataInput.domain || '',
        teamData: {
          id: formDataInput.team_id || '',
          name: formDataInput.team || '',
        },
        organization: formDataInput.organization || '',
      }));
    }
  }, [isOpen, formDataInput]);

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    if (key === 'description') {
      setFormData((prevData) => ({
        ...prevData,
        description: {
          ...prevData.description,
          ...value,
        },
      }));
    } else {
      setFormData((prevData) => ({
        ...prevData,
        [key]: value,
      }));
    }
    setErrors((prevErrors: any) => ({
      ...prevErrors,
      [key]: value ? '' : prevErrors[key],
    }));
  };

  const validatePage1 = () => {
    let valid = true;
    const newErrors: typeof errors = {
      id: '',
      name: '',
      input_ports: '',
      scheduleDate: '',
      scheduleInterval: '',
      dataContract: '',
      // accessRole: '',
      //dataContract: '',
      access_type: '',
      description: '',
      tags: '',
      domain: '',
    };

    if (!formData.name) {
      newErrors.name = t('errors.nameRequired');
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
    try {
      const newDataProduct: Partial<DataProductCreateUpdateRequest> = {
        access_type:
          dataProductAccessType !== 'public'
            ? formData.access_type
            : formDataInput.access_type,
        description: formData.description,
        input_ports: [
          {
            source: 'Operational System A',
          },
        ],
        metadata: formData.tags,
        tags: formData.tags,
        consumers: 'healthcare_providers',
        data_pipeline: formDataInput.data_pipeline,
        audit_trail:
          'https://minio.example.com/bucket_name/audit_trails/healthcare_analytics_audit.json',
        organization: formData.organization,
        team: formData.teamData.name,
        team_id: formData.teamData.id,
        domain: formData.domain,
        output_ports: [
          { dataContractId: selectedContractId ? selectedContractId : '' },
        ],
      };

      updateDataProduct({ id: formData.id, data: newDataProduct })
        .then((response: any) => {
          if (response.data) {
            toast.success('Data Product modified!', {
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
            dispatch(
              dataProductApi.util.updateQueryData(
                'listDataProducts',
                undefined,
                (draft: any) => {
                  Object.assign(draft, response);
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

  if (isTagsLoading) {
    return <div>Loading tags...</div>;
  }

  return (
    <Drawer
      createContractIndex={currentPage}
      isOpen={isOpen}
      onClose={handleOnClose}
      title={t('createProduct.editDataTitle')}
      placement="right"
      footer={
        <div className="mt-4 flex justify-between px-4 py-2 bg-white border-t border-gray-200">
          {currentPage === 1 && (
            <div className="w-full flex">
              <div className="ml-auto flex gap-2">
                {/* <Button
                  className="px-7 font-normal h-8"
                  onClick={() => handlePageChange(currentPage + 1)}
                >
                  {t('dataProduct.add.nextButton')}
                </Button> */}
                <Button className="px-7 font-normal h-8" onClick={handleSubmit}>
                  {t('createProduct.fin')}
                </Button>
              </div>
            </div>
          )}
          {/* This code handles the second page of the edit form for the data product related to the data-contract field, which will be removed for now.  */}
          {/* {currentPage === 2 && (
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
          )} */}
          {currentPage === 51 && (
            <div className="w-full flex">
              <div className="ml-auto flex gap-2">
                <Button
                  className="px-7 font-normal h-8"
                  onClick={() => handlePageChange(4)}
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
                  {t('createProduct.editDataDesc')}
                </p>
              </div>
              <div className="space-y-2">
                <div className="mt-8 space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('dataProduct.add.name')}
                    <span className="text-red-500">
                      {t('dataProduct.add.starIndicator')}
                    </span>
                  </h3>
                  <TextInput
                    className="bg-gray-100 cursor-not-allowed opacity-80"
                    value={formData.name}
                    placeholder={t('dataProduct.add.name')}
                    readOnly
                  />
                  {errors.name && (
                    <p className="text-red-500 text-xs mt-1">{errors.name}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('dataProduct.add.description')}
                    <span className="text-red-500">
                      {t('dataProduct.add.starIndicator')}
                    </span>
                  </h3>

                  {/* Purpose */}
                  <Textarea
                    value={formData.description.purpose}
                    onChange={(e) =>
                      handleInputChange('description', {
                        purpose: e.target.value,
                      })
                    }
                    className="resize-none"
                    placeholder={t(
                      'dataProduct.add.descriptionPurposePlaceholder'
                    )}
                  />
                  {errors.description && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.description}
                    </p>
                  )}

                  {/* Limitations */}
                  <Textarea
                    value={formData.description.limitations}
                    onChange={(e) =>
                      handleInputChange('description', {
                        limitations: e.target.value,
                      })
                    }
                    className="resize-none"
                    placeholder={t(
                      'dataProduct.add.descriptionLimitationsPlaceholder'
                    )}
                  />

                  {/* Usage */}
                  <Textarea
                    value={formData.description.usage}
                    onChange={(e) =>
                      handleInputChange('description', {
                        usage: e.target.value,
                      })
                    }
                    className="resize-none"
                    placeholder={t(
                      'dataProduct.add.descriptionUsagePlaceholder'
                    )}
                  />
                </div>
                {dataProductAccessType !== 'public' && (
                  <div className="space-y-2">
                    <h3 className="font-medium text-sm text-gray-600">
                      {t('dataProduct.add.accessType')}
                      <span className="text-red-500">
                        {t('dataProduct.add.starIndicator')}
                      </span>
                    </h3>
                    <Select
                      value={formData.access_type}
                      onValueChange={(value) =>
                        handleInputChange('access_type', value)
                      }
                    >
                      <SelectItem value="public">
                        {t('accessType.public')}
                      </SelectItem>
                      {dataProductAccessType !== 'teamonly' && (
                        <SelectItem value="private">
                          {t('accessType.private')}
                        </SelectItem>
                      )}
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
                )}
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600">
                    {t('dataProduct.add.domain')}
                    <span className="text-red-500">
                      {t('dataProduct.add.starIndicator')}
                    </span>
                  </h3>
                  {isDomainsLoading ? (
                    <p>{t('common.loading')}</p>
                  ) : domainsError ? (
                    <p className="text-red-500">
                      {t('dataProduct.add.failedToLoadDomains')}
                    </p>
                  ) : (
                    <Select
                      value={formData.domain}
                      onValueChange={(value) =>
                        handleInputChange('domain', value)
                      }
                      placeholder={t('dataProduct.add.selectDomain')}
                    >
                      {domains?.map((domain: Domain) => (
                        <SelectItem key={domain.id} value={domain.id}>
                          {domain.name}
                        </SelectItem>
                      ))}
                    </Select>
                  )}
                  {errors.domain && (
                    <p className="text-red-500 text-xs mt-1">{errors.domain}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <h3 className="font-medium text-sm text-gray-600 flex items-center justify-between">
                    {t('dataProduct.add.tags')}
                    <Button
                      variant="light"
                      className="text-sm"
                      onClick={handleTagDialogOpen}
                    >
                      <span>{t('dataProduct.add.addNewTag')}</span>
                    </Button>
                  </h3>
                  <MultiSelect
                    value={formData.tags}
                    onValueChange={(values) =>
                      handleInputChange('tags', values)
                    }
                  >
                    {tags.map((tag) => (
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
          {/* {currentPage === 2 && (
            <SelectDataContract
              selectedContractId={selectedContractId}
              setSelectedContractId={setSelectedContractId}
              setCurrentPage={setCurrentPage}
            />
          )}
          {currentPage === 51 && <CreateContractStep />} */}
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
export default EditDataProduct;
