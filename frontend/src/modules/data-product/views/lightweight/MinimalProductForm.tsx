import React, { useState, useRef, useEffect } from 'react';
import { DatePicker, Select, SelectItem } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { Tag as TagIcon, X, Loader2, Plus } from 'lucide-react';
import type { Domain } from '../../interface';
import { useGetTagsQuery, useCreateTagMutation } from '../../data-product';
import { toast } from 'react-toastify';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';

interface MinimalProductFormProps {
  formData: {
    name: string;
    description: { purpose: string; limitations: string; usage: string };
    tags: string[];
    domain: string;
    scheduleInterval: string;
    scheduleDate: Date | undefined;
  };
  handleInputChange: (key: string, value: any) => void;
  errors: Record<string, string>;
  domains: Domain[];
  isNameChecking?: boolean;
  teamName?: string;
  isTeamsBusy?: boolean;
  teamsError?: boolean;
  onRetryTeam?: () => void;
}

const MinimalProductForm: React.FC<MinimalProductFormProps> = ({
  formData,
  handleInputChange,
  errors,
  domains,
  isNameChecking,
  teamName,
  isTeamsBusy,
  teamsError,
  onRetryTeam,
}) => {
  const { t } = useTranslation();

  const { data: tagsData, isLoading: isTagsLoading } = useGetTagsQuery();
  const allTags: Array<{ id: string; name: string }> =
    tagsData && Array.isArray(tagsData.tags) ? tagsData.tags : [];
  const [createTag] = useCreateTagMutation();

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

  const filteredTags = allTags.filter(
    (tag) =>
      tag.name.toLowerCase().includes(tagSearch.toLowerCase()) &&
      !formData.tags.includes(tag.id)
  );

  const exactMatch = allTags.some(
    (tg) => tg.name.toLowerCase() === tagSearch.toLowerCase()
  );

  return (
    <div className="space-y-5" data-testid="product-step">
      {/* Owning Team — resolved automatically, no picker (SPEED-821: never
          silently submit an empty team, and never leave a failed lookup
          stuck for the rest of this wizard session). */}
      <div className="space-y-1.5">
        <label className="block text-[13px] font-medium text-[#0B0B0B]">
          {t('dataProduct.add.team')} <span className="text-red-500">*</span>
        </label>
        <div className="flex items-center gap-2">
          <p
            data-testid="lw-team-status"
            data-state={
              isTeamsBusy
                ? 'loading'
                : teamsError
                  ? 'error'
                  : teamName
                    ? 'ready'
                    : 'missing'
            }
            aria-live="polite"
            className={`text-[13px] ${
              teamsError || (!isTeamsBusy && !teamName)
                ? 'text-red-500'
                : 'text-[#717171]'
            }`}
          >
            {isTeamsBusy
              ? t('common.loading')
              : teamsError
                ? t('dataProduct.add.failedToLoadTeams')
                : teamName || t('addLightweightProduct.errors.teamRequired')}
          </p>
          {teamsError && !isTeamsBusy && onRetryTeam && (
            <button
              type="button"
              onClick={onRetryTeam}
              data-testid="lw-team-retry"
              className="text-[13px] font-medium text-primary hover:underline"
            >
              {t('common.retry')}
            </button>
          )}
        </div>
        <p className="text-[12px] text-[#717171]">
          {t('dataProduct.add.teamInfo')}
        </p>
      </div>

      {/* Product Name */}
      <Input
        type="text"
        label={t('lightweightProduct.productStep.name')}
        required
        value={formData.name}
        onChange={(e) => handleInputChange('name', e.target.value)}
        placeholder={t('lightweightProduct.productStep.namePlaceholder')}
        error={errors.name}
        trailingIcon={
          isNameChecking && <Loader2 className="w-4 h-4 animate-spin" />
        }
        data-testid="product-name-input"
      />

      {/* Description */}
      <div className="space-y-3">
        <p className="text-[13px] font-medium text-[#0B0B0B]">
          {t('lightweightProduct.productStep.description')}{' '}
          <span className="text-red-500">*</span>
        </p>

        {(
          [
            {
              key: 'purpose' as const,
              errorKey: 'descriptionPurpose',
              label: t('dataContract.addDataContract.labels.purpose'),
              placeholder: t('dataProduct.add.descriptionPurposePlaceholder'),
              testId: 'product-description-purpose',
            },
            {
              key: 'limitations' as const,
              errorKey: 'descriptionLimitations',
              label: t('dataContract.addDataContract.labels.limitations'),
              placeholder: t(
                'dataProduct.add.descriptionLimitationsPlaceholder'
              ),
              testId: 'product-description-limitations',
            },
            {
              key: 'usage' as const,
              errorKey: 'descriptionUsage',
              label: t('dataContract.addDataContract.labels.usage'),
              placeholder: t('dataProduct.add.descriptionUsagePlaceholder'),
              testId: 'product-description-usage',
            },
          ] as const
        ).map((field) => (
          <Textarea
            key={field.key}
            label={field.label}
            required
            value={formData.description?.[field.key] || ''}
            onChange={(e) =>
              handleInputChange('description', {
                [field.key]: e.target.value,
              })
            }
            placeholder={field.placeholder}
            rows={field.key === 'purpose' ? 3 : 2}
            error={errors[field.errorKey]}
            data-testid={field.testId}
          />
        ))}
      </div>

      {/* Schedule Date + Interval — 2-col */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
            {t('lightweightProduct.productStep.scheduleDate')}{' '}
            <span className="text-red-500">*</span>
          </label>
          <DatePicker
            minDate={new Date()}
            value={formData.scheduleDate}
            onValueChange={(date) => handleInputChange('scheduleDate', date)}
            placeholder={t('createProduct.placeholderAddDate')}
            data-testid="product-schedule-date"
          />
          {errors.scheduleDate && (
            <p className="mt-1 text-[12px] text-red-500">
              {errors.scheduleDate}
            </p>
          )}
        </div>

        <div>
          <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
            {t('lightweightProduct.productStep.scheduleInterval')}{' '}
            <span className="text-red-500">*</span>
          </label>
          <Select
            value={formData.scheduleInterval || ''}
            onValueChange={(value) =>
              handleInputChange('scheduleInterval', value)
            }
            placeholder={t(
              'lightweightProduct.productStep.schedulePlaceholder'
            )}
            data-testid="product-schedule-interval"
          >
            <SelectItem value="@once">
              {t('schedule_intervals.once')}
            </SelectItem>
            <SelectItem value="@hourly">
              {t('schedule_intervals.hourly')}
            </SelectItem>
            <SelectItem value="@daily">
              {t('schedule_intervals.daily')}
            </SelectItem>
            <SelectItem value="@weekly">
              {t('schedule_intervals.weekly')}
            </SelectItem>
            <SelectItem value="@monthly">
              {t('schedule_intervals.monthly')}
            </SelectItem>
            <SelectItem value="@yearly">
              {t('schedule_intervals.yearly')}
            </SelectItem>
          </Select>
          {errors.scheduleInterval && (
            <p className="mt-1 text-[12px] text-red-500">
              {errors.scheduleInterval}
            </p>
          )}
        </div>
      </div>

      {/* Domain */}
      <div>
        <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
          {t('lightweightProduct.productStep.domain')}{' '}
          <span className="text-red-500">*</span>
        </label>
        <Select
          value={formData.domain || ''}
          onValueChange={(value) => handleInputChange('domain', value)}
          placeholder={t('lightweightProduct.productStep.domainPlaceholder')}
          data-testid="product-domain-select"
        >
          {(domains || []).map((d) => (
            <SelectItem key={d.id} value={d.id}>
              {d.name}
            </SelectItem>
          ))}
        </Select>
        {errors.domain && (
          <p className="mt-1 text-[12px] text-red-500">{errors.domain}</p>
        )}
      </div>

      {/* Tags combobox */}
      <div>
        <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
          {t('lightweightProduct.productStep.tags')}{' '}
          <span className="text-red-500">*</span>
        </label>

        {/* Selected tag pills */}
        {formData.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {formData.tags.map((tagId) => {
              const tagObj = allTags.find((tg) => tg.id === tagId);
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

        <div ref={tagDropdownRef} className="relative">
          <Input
            type="text"
            value={tagSearch}
            onChange={(e) => {
              setTagSearch(e.target.value);
              setTagDropdownOpen(true);
            }}
            onFocus={() => setTagDropdownOpen(true)}
            placeholder={t('lightweightProduct.productStep.tagsPlaceholder')}
            aria-invalid={!!errors.tags}
            aria-describedby={errors.tags ? 'tags-error' : undefined}
            data-testid="product-tags-multiselect"
          />

          {tagDropdownOpen && (
            <div className="absolute z-20 w-full mt-1 bg-white border border-[#EBE6E8] rounded-[8px] shadow-lg max-h-44 overflow-y-auto">
              {isTagsLoading ? (
                <div className="flex items-center justify-center px-3 py-3">
                  <Loader2 className="w-4 h-4 animate-spin text-[#56a09a]" />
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
                  {tagSearch.trim() && !exactMatch && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleTagCreate();
                      }}
                      disabled={isCreatingTag}
                      className="w-full text-left px-3 py-2 text-[13px] text-primary font-medium hover:bg-primary/5 transition-colors flex items-center gap-2 border-t border-[#EBE6E8]"
                    >
                      {isCreatingTag ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      {t('lightweightProduct.productStep.addNewTag')} &ldquo;
                      {tagSearch.trim()}&rdquo;
                    </button>
                  )}
                  {filteredTags.length === 0 && !tagSearch.trim() && (
                    <p className="px-3 py-2 text-[13px] text-[#717171]">
                      {t('lightweightProduct.productStep.tagsPlaceholder')}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        {errors.tags && (
          <p id="tags-error" className="mt-1 text-[12px] text-red-500">
            {errors.tags}
          </p>
        )}
      </div>
    </div>
  );
};

export default MinimalProductForm;
