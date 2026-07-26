import React, { useState, useEffect } from 'react';
import {
  TextInput,
  Select,
  SelectItem,
  MultiSelect,
  MultiSelectItem,
  Textarea,
  Button,
} from '@tremor/react';
import Drawer from '../../../common/components/ui/Drawer';
import { useTranslation } from 'react-i18next';
import {
  useUpdateDataProductMutation,
  useGetTagsQuery,
  useListDomainsQuery,
  useCreateTagMutation,
} from '../data-product';
import {
  DataProductCreateUpdateRequest,
  Description,
  Domain,
} from '../interface';
import { toast } from 'react-toastify';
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
  const [updateDataProduct] = useUpdateDataProductMutation();

  // Fetch tags and allow tag creation
  const { data = { tags: [] }, isLoading: isTagsLoading } = useGetTagsQuery();
  const tags: Tag[] = Array.isArray(data.tags) ? data.tags : [];

  const {
    data: domains,
    isLoading: isDomainsLoading,
    error: domainsError,
  } = useListDomainsQuery();
  const [createTag] = useCreateTagMutation();
  const [isTagDialogOpen, setIsTagDialogOpen] = useState(false);
  const handleTagDialogOpen = () => setIsTagDialogOpen(true);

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
    domain: '',
    tags: [] as string[],
  });

  const handleOnClose = () => {
    onClose();
  };

  const [errors, setErrors] = useState({
    access_type: '',
    description: '',
    tags: '',
    domain: '',
  });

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
        access_type: formDataInput.access_type || '',
        tags: Array.isArray(formDataInput.tags)
          ? formDataInput.tags.map((v: any) =>
              typeof v === 'object' && v !== null ? String(v.id ?? v) : String(v)
            )
          : [],
        domain: formDataInput.domain || '',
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

  const handleSubmit = () => {
    try {
      const newDataProduct: Partial<DataProductCreateUpdateRequest> = {
        access_type:
          dataProductAccessType !== 'public'
            ? formData.access_type
            : formDataInput.access_type,
        description: formData.description,
        tags: formData.tags,
        domain: formData.domain,
      };

      updateDataProduct({ id: formData.id, data: newDataProduct })
        .then((response: any) => {
          if (response.data) {
            toast.success(t('createProduct.editSuccess'), { position: 'top-right' });
            handleOnClose();
          } else {
            toast.error(
              (response as any).error?.data?.message ||
              (response as any).error?.message ||
              t('createProduct.editFailed'),
              { position: 'top-right' }
            );
          }
        })
        .catch((error: any) => {
          toast.error(
            error?.data?.message || error?.message || t('createProduct.editFailed'),
            { position: 'top-right' }
          );
        });
    } catch (err) {
      toast.error(t('createProduct.editFailed'), { position: 'top-right' });
    }
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={handleOnClose}
      title={t('createProduct.editDataTitle')}
      placement="right"
      footer={
        <div className="mt-4 flex justify-end px-4 py-2 bg-white border-t border-gray-200">
          <Button className="px-7 font-normal h-8" onClick={handleSubmit}>
            {t('createProduct.fin')}
          </Button>
        </div>
      }
    >
      <div className="w-96 px-3">
        <div className="flex-grow">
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
                  {isTagsLoading ? (
                    <div className="h-9 flex items-center text-sm text-gray-400">
                      {t('common.loading')}
                    </div>
                  ) : (
                    <MultiSelect
                      value={formData.tags}
                      onValueChange={(values) =>
                        handleInputChange('tags', values)
                      }
                    >
                      {tags.map((tag) => (
                        <MultiSelectItem
                          key={String(tag.id)}
                          value={String(tag.id)}
                        >
                          {tag.name}
                        </MultiSelectItem>
                      ))}
                    </MultiSelect>
                  )}

                  {errors.tags && (
                    <p className="text-red-500 text-xs mt-1">{errors.tags}</p>
                  )}
                </div>
              </div>
          </div>
        </div>
      {isTagDialogOpen && (
        <TagDialog
          isOpen={isTagDialogOpen}
          onClose={() => setIsTagDialogOpen(false)}
          onCreate={handleNewTagCreate}
        />
      )}
    </Drawer>
  );
};
export default EditDataProduct;
