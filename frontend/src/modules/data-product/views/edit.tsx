import React, { useState, useEffect, useRef } from 'react';
import { Select, SelectItem } from '@tremor/react';
import { FileText, Tag as TagIcon, Loader2, X } from 'lucide-react';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import { useTranslation } from 'react-i18next';
import {
  dataProductApi,
  useUpdateDataProductMutation,
  useGetTagsQuery,
  useListDomainsQuery,
  useCreateTagMutation,
} from '../data-product';
import type {
  DataProductCreateUpdateRequest,
  Description,
  Domain,
} from '../interface';
import { toast } from 'react-toastify';
import { useDispatch } from 'react-redux';

interface EditDataProductProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  formDataInput: Partial<DataProductCreateUpdateRequest>;
}

type Tag = { id: string; name: string };

const INPUT_CLS =
  'w-full h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors bg-white';

const TEXTAREA_CLS =
  'w-full px-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors resize-none bg-white';

const EditDataProduct: React.FC<EditDataProductProps> = ({
  isOpen,
  onClose,
  onSuccess,
  formDataInput,
}) => {
  const { t } = useTranslation();
  const dispatch = useDispatch();

  const { data: tagsData, isLoading: isTagsLoading } = useGetTagsQuery();
  const tags: Tag[] =
    tagsData && Array.isArray(tagsData.tags) ? tagsData.tags : [];
  const {
    data: domains,
    isLoading: isDomainsLoading,
    error: domainsError,
  } = useListDomainsQuery();

  const [updateDataProduct] = useUpdateDataProductMutation();
  const [createTag] = useCreateTagMutation();

  const dataProductAccessType = formDataInput.access_type;

  const [formData, setFormData] = useState({
    id: '',
    name: '',
    description: { purpose: '', limitations: '', usage: '' } as Description,
    access_type: '',
    domain: '',
    tags: [] as string[],
  });

  const [tagSearch, setTagSearch] = useState('');
  const [tagDropdownOpen, setTagDropdownOpen] = useState(false);
  const [isCreatingTag, setIsCreatingTag] = useState(false);
  const tagDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        tagDropdownRef.current &&
        !tagDropdownRef.current.contains(e.target as Node)
      ) {
        setTagDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    if (formDataInput) {
      setFormData({
        id: formDataInput.id || '',
        name: formDataInput.name || '',
        description: (formDataInput.description as Description) || {
          purpose: '',
          limitations: '',
          usage: '',
        },
        access_type: formDataInput.access_type || '',
        domain: formDataInput.domain || '',
        tags: Array.isArray(formDataInput.tags)
          ? formDataInput.tags.map((v: any) => String(v))
          : [],
      });
    }
  }, [isOpen, formDataInput]);

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    if (key === 'description') {
      setFormData((prev) => ({
        ...prev,
        description: { ...prev.description, ...value },
      }));
    } else {
      setFormData((prev) => ({ ...prev, [key]: value }));
    }
  };

  const handleTagSelect = (id: string) => {
    if (!formData.tags.includes(id)) {
      handleInputChange('tags', [...formData.tags, id]);
    }
    setTagSearch('');
    setTagDropdownOpen(false);
  };

  const handleTagRemove = (id: string) => {
    handleInputChange(
      'tags',
      formData.tags.filter((tagId) => tagId !== id)
    );
  };

  const handleTagCreate = async () => {
    if (!tagSearch.trim()) return;
    setIsCreatingTag(true);
    try {
      const newTag = await createTag({ name: tagSearch.trim() }).unwrap();
      if (newTag) handleInputChange('tags', [...formData.tags, newTag.id]);
      setTagSearch('');
      setTagDropdownOpen(false);
    } catch {
      toast.error(t('tagDialog.failedToCreate'));
    } finally {
      setIsCreatingTag(false);
    }
  };

  const filteredTags = tags.filter(
    (tag) =>
      tag.name.toLowerCase().includes(tagSearch.toLowerCase()) &&
      !formData.tags.includes(tag.id)
  );

  const isFormValid =
    !!(
      formData.description.purpose ||
      formData.description.limitations ||
      formData.description.usage
    ) && !!formData.domain;

  const handleClose = () => {
    setTagSearch('');
    setTagDropdownOpen(false);
    onClose();
  };

  const handleSubmit = async () => {
    try {
      const payload: Partial<DataProductCreateUpdateRequest> = {
        access_type:
          dataProductAccessType !== 'public'
            ? formData.access_type
            : formDataInput.access_type,
        description: formData.description,
        tags: formData.tags,
        domain: formData.domain,
      };

      const response: any = await updateDataProduct({
        id: formData.id,
        data: payload,
      });
      if (response.data) {
        handleClose();
        onSuccess?.();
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
        toast.error(
          response.error?.data?.message ||
            response.error?.message ||
            t('createProduct.editFailed'),
          { position: 'top-right' }
        );
      }
    } catch (error: any) {
      toast.error(
        error?.data?.message || error?.message || t('createProduct.editFailed'),
        { position: 'top-right' }
      );
    }
  };

  const STEPS: EntityModalStep[] = [
    {
      label: t('createProduct.editDataTitle'),
      icon: FileText,
      title: 'Edit Data Product',
      subtitle: 'Update the description, access type, domain, and tags.',
    },
  ];

  return (
    <EntityModal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('createProduct.editDataTitle')}
      subtitle={formData.name}
      steps={STEPS}
      currentStep={0}
      visitedSteps={new Set([0])}
      isStepValid={() => true}
      onStepClick={() => {}}
      onPrevious={() => {}}
      onNext={() => {}}
      onSubmit={handleSubmit}
      submitLabel={t('buttons.saveChanges')}
      cancelLabel={t('buttons.cancel')}
      isSubmitDisabled={!isFormValid}
      data-testid="dp-edit-panel"
      closeTestId="dp-edit-close"
      submitTestId="dp-edit-save"
      cancelTestId="dp-edit-cancel"
    >
      <div className="space-y-5">
        {/* Description */}
        <div className="space-y-4">
          <p className="text-[13px] font-medium text-[#0B0B0B]">
            {t('dataProduct.add.description')}{' '}
            <span className="text-red-500">*</span>
          </p>
          {(
            [
              {
                key: 'purpose' as const,
                label: t('dataContract.addDataContract.labels.purpose'),
                placeholder: t('dataProduct.add.descriptionPurposePlaceholder'),
              },
              {
                key: 'limitations' as const,
                label: t('dataContract.addDataContract.labels.limitations'),
                placeholder: t(
                  'dataProduct.add.descriptionLimitationsPlaceholder'
                ),
              },
              {
                key: 'usage' as const,
                label: t('dataContract.addDataContract.labels.usage'),
                placeholder: t('dataProduct.add.descriptionUsagePlaceholder'),
              },
            ] as const
          ).map((field) => (
            <div key={field.key}>
              <label className="block text-[12px] font-medium text-[#717171] mb-1">
                {field.label}
              </label>
              <textarea
                value={formData.description[field.key]}
                onChange={(e) =>
                  handleInputChange('description', {
                    [field.key]: e.target.value,
                  })
                }
                placeholder={field.placeholder}
                rows={3}
                className={TEXTAREA_CLS}
              />
            </div>
          ))}
        </div>

        {/* Access Type */}
        {dataProductAccessType !== 'public' && (
          <div>
            <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
              {t('dataProduct.add.accessType')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-2">
              {(
                [
                  'public',
                  'teamonly',
                  ...(dataProductAccessType !== 'teamonly' ? ['private'] : []),
                ] as string[]
              ).map((type) => {
                const labels: Record<string, string> = {
                  public: t('accessType.public'),
                  private: t('accessType.private'),
                  teamonly: t('accessType.teamOnly'),
                };
                const isSelected = formData.access_type === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleInputChange('access_type', type)}
                    className={`flex-1 h-[38px] rounded-[8px] text-[13px] font-medium border transition-colors ${
                      isSelected
                        ? 'bg-primary/10 text-primary border-primary'
                        : 'bg-white text-[#717171] border-[#EBE6E8] hover:border-primary hover:text-primary'
                    }`}
                  >
                    {labels[type]}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Domain */}
        <div>
          <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
            {t('dataProduct.add.domain')}{' '}
            <span className="text-red-500">*</span>
          </label>
          {isDomainsLoading ? (
            <p className="text-[13px] text-[#717171]">{t('common.loading')}</p>
          ) : domainsError ? (
            <p className="text-[13px] text-red-500">
              {t('dataProduct.add.failedToLoadDomains')}
            </p>
          ) : (
            <Select
              value={formData.domain}
              onValueChange={(value) => handleInputChange('domain', value)}
              placeholder={t('dataProduct.add.selectDomain')}
            >
              {domains?.map((domain: Domain) => (
                <SelectItem key={domain.id} value={domain.id}>
                  {domain.name}
                </SelectItem>
              ))}
            </Select>
          )}
        </div>

        {/* Tags combobox */}
        <div>
          <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
            {t('dataProduct.add.tags')}
          </label>
          <div ref={tagDropdownRef} className="relative">
            {formData.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {formData.tags.map((tagId) => {
                  const tagObj = tags.find((tg) => tg.id === tagId);
                  return (
                    <span
                      key={tagId}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-primary/10 text-primary rounded-full text-[12px] font-medium"
                    >
                      <TagIcon className="w-3 h-3" />
                      {tagObj?.name ?? tagId}
                      <button
                        type="button"
                        onClick={() => handleTagRemove(tagId)}
                        className="hover:text-red-500 transition-colors ml-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <input
              type="text"
              value={tagSearch}
              onChange={(e) => {
                setTagSearch(e.target.value);
                setTagDropdownOpen(true);
              }}
              onFocus={() => setTagDropdownOpen(true)}
              placeholder="Search or create a tag..."
              className={INPUT_CLS}
            />

            {tagDropdownOpen && (
              <div className="absolute z-10 w-full mt-1 bg-white border border-[#EBE6E8] rounded-[8px] shadow-lg max-h-44 overflow-y-auto">
                {isTagsLoading ? (
                  <div className="flex items-center gap-2 px-3 py-2 text-[13px] text-[#717171]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Loading tags...
                  </div>
                ) : (
                  <>
                    {filteredTags.map((tag) => (
                      <button
                        key={tag.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleTagSelect(tag.id);
                        }}
                        className="w-full text-left px-3 py-2 text-[13px] text-[#0B0B0B] hover:bg-primary/5 transition-colors flex items-center gap-2"
                      >
                        <TagIcon className="w-3.5 h-3.5 text-primary" />
                        {tag.name}
                      </button>
                    ))}
                    {tagSearch.trim() &&
                      !tags.some(
                        (tg) =>
                          tg.name.toLowerCase() === tagSearch.toLowerCase()
                      ) && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleTagCreate();
                          }}
                          disabled={isCreatingTag}
                          className="w-full text-left px-3 py-2 text-[13px] text-primary font-medium hover:bg-primary/5 transition-colors flex items-center gap-2"
                        >
                          {isCreatingTag ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <TagIcon className="w-3.5 h-3.5" />
                          )}
                          Create &ldquo;{tagSearch.trim()}&rdquo;
                        </button>
                      )}
                    {filteredTags.length === 0 && !tagSearch.trim() && (
                      <p className="px-3 py-2 text-[13px] text-[#717171]">
                        No tags available
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </EntityModal>
  );
};

export default EditDataProduct;
