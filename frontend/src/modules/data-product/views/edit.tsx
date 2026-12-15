import React, { useState, useEffect, useRef } from 'react';
import Input from '@/common/components/ui/Input/Input';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import {
  AlertTriangle,
  FileText,
  Shield,
  Tag as TagIcon,
  Loader2,
  X,
} from 'lucide-react';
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
import { useDispatch } from 'react-redux';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import AccessTypeSelector from '../components/AccessTypeSelector';
import {
  parseAccessType,
  widensAccess,
  type AccessType,
} from '../utils/access-type';
import { canOfferPreview, previewSetting } from '../utils/preview';

interface EditDataProductProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  formDataInput: Partial<DataProductCreateUpdateRequest>;
}

type Tag = { id: string; name: string };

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
    enable_preview: false,
    domain: '',
    tags: [] as string[],
  });

  const [tagSearch, setTagSearch] = useState('');
  const [tagDropdownOpen, setTagDropdownOpen] = useState(false);
  const [isCreatingTag, setIsCreatingTag] = useState(false);
  const [updatedProduct, setUpdatedProduct] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  // The wider access type waiting for the user's confirmation before it is saved.
  const [pendingAccess, setPendingAccess] = useState<AccessType | null>(null);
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
        enable_preview: previewSetting(
          formDataInput.access_type,
          formDataInput.enable_preview
        ),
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
      if (newTag && !formData.tags.includes(newTag.id))
        handleInputChange('tags', [...formData.tags, newTag.id]);
      setTagSearch('');
      setTagDropdownOpen(false);
    } catch {
      setFormError(t('tagDialog.failedToCreate'));
    } finally {
      setIsCreatingTag(false);
    }
  };

  const filteredTags = tags.filter(
    (tag) =>
      tag.name.toLowerCase().includes(tagSearch.toLowerCase()) &&
      !formData.tags.includes(tag.id)
  );

  const alreadyAddedTag = tags.find(
    (tag) =>
      tag.name.toLowerCase() === tagSearch.trim().toLowerCase() &&
      formData.tags.includes(tag.id)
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
    setFormError('');
    onClose();
  };

  const currentAccess = parseAccessType(dataProductAccessType);

  // Making a product visible to more people cannot be undone, so that save asks
  // first. The form stays as typed behind the question.
  const handleSubmit = async () => {
    const nextAccess = parseAccessType(formData.access_type);
    if (nextAccess && widensAccess(currentAccess, nextAccess)) {
      setPendingAccess(nextAccess);
      return;
    }
    await saveChanges();
  };

  const saveChanges = async () => {
    setFormError('');
    try {
      // The server refuses anything but the three access types, so a product
      // from before it checked (blank or unknown) is saved without the field
      // until someone picks one, instead of failing on a value they never touched.
      const payload: Partial<DataProductCreateUpdateRequest> = {
        access_type:
          parseAccessType(
            dataProductAccessType !== 'public'
              ? formData.access_type
              : formDataInput.access_type
          ) ?? undefined,
        description: formData.description,
        tags: formData.tags,
        domain: formData.domain,
        enable_preview: previewSetting(
          formData.access_type,
          formData.enable_preview
        ),
      };

      const response: any = await updateDataProduct({
        id: formData.id,
        data: payload,
      });
      if (response.data) {
        setUpdatedProduct(formData.name || formData.id);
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
        setFormError(
          response.error?.data?.message ||
            response.error?.message ||
            t('createProduct.editFailed')
        );
      }
    } catch (error: any) {
      setFormError(
        error?.data?.message || error?.message || t('createProduct.editFailed')
      );
    }
  };

  if (updatedProduct) {
    return (
      <ConfirmationModal
        variant="success"
        solidIcon
        title={t('createProduct.editSuccessTitle')}
        message={t('createProduct.editSuccess')}
        detail={updatedProduct}
        confirmLabel={t('buttons.close')}
        onClose={() => {
          setUpdatedProduct(null);
          handleClose();
        }}
      />
    );
  }

  const STEPS: EntityModalStep[] = [
    {
      label: t('createProduct.editDataTitle'),
      icon: FileText,
      title: t('createProduct.editDataTitle'),
      subtitle: t('createProduct.editDataSubtitle'),
    },
  ];

  const editModal = (
    <EntityModal
      isOpen={isOpen && !pendingAccess}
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
      error={formError}
      data-testid="dp-edit-panel"
      closeTestId="dp-edit-close"
      submitTestId="dp-edit-save"
      cancelTestId="dp-edit-cancel"
    >
      <div className="space-y-5">
        {/* Description */}
        <div className="space-y-4">
          <p className="text-[13px] font-medium text-ink">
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
            <Textarea
              key={field.key}
              label={field.label}
              value={formData.description[field.key]}
              onChange={(e) =>
                handleInputChange('description', {
                  [field.key]: e.target.value,
                })
              }
              placeholder={field.placeholder}
            />
          ))}
        </div>

        {/* Access Type */}
        <div>
          <label className="block text-[13px] font-medium text-ink mb-1.5">
            {t('dataProduct.add.visibility')}{' '}
            <span className="text-red-500">*</span>
          </label>
          <AccessTypeSelector
            current={currentAccess}
            value={formData.access_type}
            onChange={(type) =>
              setFormData((prev) => ({
                ...prev,
                access_type: type,
                enable_preview: previewSetting(type, prev.enable_preview),
              }))
            }
          />
        </div>

        {/* Enable Preview (public only) */}
        {canOfferPreview(formData.access_type) && (
          <div>
            <label className="flex items-center justify-between p-3 border border-hairline rounded-[8px] cursor-pointer hover:bg-gray-50">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-primary" />
                <span className="text-[13px] font-medium text-ink">
                  {t('addDataProduct.enablePreview')}
                </span>
              </div>
              <input
                type="checkbox"
                data-testid="dp-enable-preview"
                aria-label={t('addDataProduct.enablePreview')}
                checked={formData.enable_preview}
                onChange={(e) =>
                  handleInputChange('enable_preview', e.target.checked)
                }
                className="w-4 h-4 accent-primary"
              />
            </label>
            <p className="text-[12px] text-muted mt-1.5">
              {t('addDataProduct.enablePreviewHelp')}
            </p>
          </div>
        )}

        {/* Domain */}
        <div>
          <label className="block text-[13px] font-medium text-ink mb-1.5">
            {t('dataProduct.add.domain')}{' '}
            <span className="text-red-500">*</span>
          </label>
          {isDomainsLoading ? (
            <p className="text-[13px] text-muted">{t('common.loading')}</p>
          ) : domainsError ? (
            <p className="text-[13px] text-red-500">
              {t('dataProduct.add.failedToLoadDomains')}
            </p>
          ) : (
            <Dropdown
              value={formData.domain || null}
              onChange={(value) => handleInputChange('domain', value)}
              placeholder={t('dataProduct.add.selectDomain')}
              options={(domains ?? []).map((domain: Domain) => ({
                value: domain.id,
                label: domain.name,
              }))}
            />
          )}
        </div>

        {/* Tags combobox */}
        <div>
          <label className="block text-[13px] font-medium text-ink mb-1.5">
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

            <Input
              type="text"
              value={tagSearch}
              onChange={(e) => {
                setTagSearch(e.target.value);
                setTagDropdownOpen(true);
              }}
              onFocus={() => setTagDropdownOpen(true)}
              placeholder={t('createProduct.tagSearchPlaceholder')}
            />

            {/* Opens above the field, so the popup footer cannot cover it. */}
            {tagDropdownOpen && (
              <div className="absolute z-10 w-full bottom-full mb-1 bg-white border border-hairline rounded-[8px] shadow-lg max-h-44 overflow-y-auto">
                {isTagsLoading ? (
                  <div className="flex items-center gap-2 px-3 py-2 text-[13px] text-muted">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {t('tagDialog.loadingTags')}
                  </div>
                ) : (
                  <>
                    {alreadyAddedTag && (
                      <p
                        data-testid="dp-tag-already-added"
                        className="px-3 py-2 text-[12px] text-muted"
                      >
                        {t('tagDialog.alreadyAdded', {
                          name: alreadyAddedTag.name,
                        })}
                      </p>
                    )}
                    {filteredTags.map((tag) => (
                      <button
                        key={tag.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleTagSelect(tag.id);
                        }}
                        className="w-full text-left px-3 py-2 text-[13px] text-ink hover:bg-primary/5 transition-colors flex items-center gap-2"
                      >
                        <TagIcon className="w-3.5 h-3.5 text-primary" />
                        {tag.name}
                      </button>
                    ))}
                    {tagSearch.trim() &&
                      !tags.some(
                        (tg) =>
                          tg.name.toLowerCase() ===
                          tagSearch.trim().toLowerCase()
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
                          {t('tagDialog.createTag', { name: tagSearch.trim() })}
                        </button>
                      )}
                    {filteredTags.length === 0 && !tagSearch.trim() && (
                      <p className="px-3 py-2 text-[13px] text-muted">
                        {t('tagDialog.noTagsAvailable')}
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

  return (
    <>
      {editModal}
      {pendingAccess && (
        <ConfirmationModal
          variant={pendingAccess === 'public' ? 'danger' : 'warning'}
          icon={<AlertTriangle className="w-6 h-6" strokeWidth={2.2} />}
          title={
            pendingAccess === 'public'
              ? t('dataProduct.edit.accessType.confirm.public.title')
              : t('dataProduct.edit.accessType.confirm.teamOnly.title')
          }
          message={
            pendingAccess === 'public'
              ? t('dataProduct.edit.accessType.confirm.public.message', {
                  name: formData.name,
                })
              : t('dataProduct.edit.accessType.confirm.teamOnly.message', {
                  name: formData.name,
                })
          }
          warning={
            pendingAccess === 'public'
              ? t('dataProduct.edit.accessType.confirm.public.warning')
              : undefined
          }
          confirmLabel={
            pendingAccess === 'public'
              ? t('dataProduct.edit.accessType.confirm.public.confirm')
              : t('dataProduct.edit.accessType.confirm.teamOnly.confirm')
          }
          cancelLabel={t('buttons.cancel')}
          onConfirm={async () => {
            setPendingAccess(null);
            await saveChanges();
          }}
          onClose={() => setPendingAccess(null)}
        />
      )}
    </>
  );
};

export default EditDataProduct;
