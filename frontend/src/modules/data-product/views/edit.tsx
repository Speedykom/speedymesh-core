import React, { useState, useEffect, useRef } from 'react';
import ReactDom from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Select, SelectItem } from '@tremor/react';
import { FileText, X, Tag as TagIcon, Loader2 } from 'lucide-react';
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
  'w-full h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white';

const TEXTAREA_CLS =
  'w-full px-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors resize-none bg-white';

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

  if (!isOpen) return null;

  return ReactDom.createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col overflow-hidden"
            style={{ maxHeight: '90vh' }}
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#EBE6E8]">
              <div className="flex flex-col gap-1.5">
                <h2 className="text-[16px] font-semibold text-[#0B0B0B]">
                  {t('createProduct.editDataTitle')}
                </h2>
                <div className="flex items-center gap-2">
                  <span className="text-[12px] font-medium text-[#717171]">
                    Data Product :
                  </span>
                  <span className="inline-flex items-center px-2.5 py-1 bg-[#56A09A]/10 text-[#56A09A] rounded-full text-[12px] font-semibold max-w-xs truncate">
                    {formData.name}
                  </span>
                </div>
              </div>
              <button
                onClick={handleClose}
                className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
              >
                <X className="w-5 h-5 text-[#717171]" />
              </button>
            </div>

            {/* Step context header */}
            <div className="flex items-center gap-3 px-6 py-3 border-b border-[#EBE6E8]">
              <div className="w-9 h-9 rounded-[8px] bg-[#56A09A]/10 flex items-center justify-center flex-shrink-0">
                <FileText className="w-[18px] h-[18px] text-[#56A09A]" />
              </div>
              <div>
                <p className="text-[14px] font-semibold text-[#0B0B0B] leading-5">
                  Edit Data Product
                </p>
                <p className="text-[12px] text-[#717171] leading-4 mt-0.5">
                  Update the description, access type, domain, and tags.
                </p>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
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
                      placeholder: t(
                        'dataProduct.add.descriptionPurposePlaceholder'
                      ),
                    },
                    {
                      key: 'limitations' as const,
                      label: t(
                        'dataContract.addDataContract.labels.limitations'
                      ),
                      placeholder: t(
                        'dataProduct.add.descriptionLimitationsPlaceholder'
                      ),
                    },
                    {
                      key: 'usage' as const,
                      label: t('dataContract.addDataContract.labels.usage'),
                      placeholder: t(
                        'dataProduct.add.descriptionUsagePlaceholder'
                      ),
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
                        ...(dataProductAccessType !== 'teamonly'
                          ? ['private']
                          : []),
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
                              ? 'bg-[#56A09A]/10 text-[#56A09A] border-[#56A09A]'
                              : 'bg-white text-[#717171] border-[#EBE6E8] hover:border-[#56A09A] hover:text-[#56A09A]'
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
                  <p className="text-[13px] text-[#717171]">
                    {t('common.loading')}
                  </p>
                ) : domainsError ? (
                  <p className="text-[13px] text-red-500">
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
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#56A09A]/10 text-[#56A09A] rounded-full text-[12px] font-medium"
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
                              className="w-full text-left px-3 py-2 text-[13px] text-[#0B0B0B] hover:bg-[#56A09A]/5 transition-colors flex items-center gap-2"
                            >
                              <TagIcon className="w-3.5 h-3.5 text-[#56A09A]" />
                              {tag.name}
                            </button>
                          ))}
                          {tagSearch.trim() &&
                            !tags.some(
                              (tg) =>
                                tg.name.toLowerCase() ===
                                tagSearch.toLowerCase()
                            ) && (
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleTagCreate();
                                }}
                                disabled={isCreatingTag}
                                className="w-full text-left px-3 py-2 text-[13px] text-[#56A09A] font-medium hover:bg-[#56A09A]/5 transition-colors flex items-center gap-2"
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

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-[#EBE6E8] bg-[#FAFAFA]">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-[13px] font-medium text-[#717171] bg-white border border-[#EBE6E8] rounded-[8px] hover:border-[#0B0B0B]/20 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!isFormValid}
                className={`px-5 py-2 text-[13px] font-medium rounded-[8px] transition-colors ${
                  isFormValid
                    ? 'bg-[#56A09A] text-white hover:bg-[#4a8f89]'
                    : 'bg-[#EBE6E8] text-[#717171] cursor-not-allowed'
                }`}
              >
                Save Changes
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

export default EditDataProduct;
