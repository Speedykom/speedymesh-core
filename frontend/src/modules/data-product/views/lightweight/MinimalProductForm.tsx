import React from 'react';
import { motion } from 'framer-motion';
import {
  TextInput,
  MultiSelect,
  MultiSelectItem,
  DatePicker,
  Select,
  SelectItem,
  Textarea,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import {
  Database,
  TagIcon,
  Plus,
  Zap,
  Users,
  Calendar,
  Clock,
  Globe,
} from 'lucide-react';
import type { Domain, Team } from '../../interface';

interface MinimalProductFormProps {
  formData: {
    name: string;
    description: { purpose: string; limitations: string; usage: string };
    teamData: Team;
    tags: string[];
    domain: string;
    scheduleInterval: string;
    scheduleDate: Date | undefined;
  };
  handleInputChange: (key: string, value: any) => void;
  errors: Record<string, string>;
  teamsList: any;
  tags: Array<{ id: string; name: string }>;
  domains: Domain[];
  isDomainsLoading?: boolean;
  handleTagDialogOpen: () => void;
}

const MinimalProductForm: React.FC<MinimalProductFormProps> = ({
  formData,
  handleInputChange,
  errors,
  teamsList,
  tags,
  domains,
  isDomainsLoading,
  handleTagDialogOpen,
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-6" data-testid="product-step">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <div className="mb-6">
          <h2 className="text-xl font-semibold text-gray-800 mb-2 flex items-center">
            <Zap className="w-5 h-5 text-yellow-500 mr-2" />
            {t('lightweightProduct.productStep.title')}
          </h2>
          <p className="text-gray-600">
            {t('lightweightProduct.productStep.description')}
          </p>
        </div>

        <div className="space-y-6">
          {/* Name */}
          <motion.div
            className="space-y-2"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <div className="flex items-center space-x-2">
              <Database className="w-4 h-4 text-primary-600" />
              <h3 className="font-medium text-sm text-gray-700">
                {t('lightweightProduct.productStep.name')}
                <span className="text-red-500 ml-1">*</span>
              </h3>
            </div>
            <TextInput
              placeholder={t('lightweightProduct.productStep.namePlaceholder')}
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              className="transition-all duration-200 hover:border-primary-300"
              data-testid="product-name-input"
            />
            {errors.name && (
              <motion.p
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-red-500 text-xs"
              >
                {errors.name}
              </motion.p>
            )}
          </motion.div>

          {/* Description (purpose only UI) */}
          <motion.div
            className="space-y-3"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
          >
            <div className="flex items-center space-x-2">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="w-4 h-4 text-primary-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 6h16M4 12h16m-7 6h7"
                />
              </svg>
              <h3 className="font-medium text-sm text-gray-700">
                {t('lightweightProduct.productStep.description')}
                <span className="text-red-500 ml-1">*</span>
              </h3>
            </div>

            <Textarea
              placeholder={t('dataProduct.add.descriptionPurposePlaceholder')}
              value={formData.description?.purpose || ''}
              onChange={(e) =>
                handleInputChange('description', {
                  purpose: e.target.value,
                  limitations: formData.description?.limitations ?? '',
                  usage: formData.description?.usage ?? '',
                })
              }
              className="transition-all duration-200 hover:border-primary-300"
              rows={2}
              data-testid="product-description-purpose"
            />

            {errors.description && (
              <motion.p
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-red-500 text-xs"
              >
                {errors.description}
              </motion.p>
            )}
          </motion.div>

          {/* Schedule Date */}
          <motion.div
            className="space-y-2"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <div className="flex items-center space-x-2">
              <Calendar className="w-4 h-4 text-primary-600" />
              <h3 className="font-medium text-sm text-gray-700">
                {t('lightweightProduct.productStep.scheduleDate')}
                <span className="text-red-500 ml-1">*</span>
              </h3>
            </div>

            <DatePicker
              minDate={new Date()}
              value={formData.scheduleDate}
              onValueChange={(date) => handleInputChange('scheduleDate', date)}
              placeholder={t('createProduct.placeholderAddDate')}
              className="transition-all duration-200 hover:border-primary-300"
              data-testid="product-schedule-date"
            />

            {errors.scheduleDate && (
              <motion.p
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-red-500 text-xs"
              >
                {errors.scheduleDate}
              </motion.p>
            )}
          </motion.div>

          {/* Schedule Interval */}
          <motion.div
            className="space-y-2"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 }}
          >
            <div className="flex items-center space-x-2">
              <Clock className="w-4 h-4 text-primary-600" />
              <h3 className="font-medium text-sm text-gray-700">
                {t('lightweightProduct.productStep.scheduleInterval')}
                <span className="text-red-500 ml-1">*</span>
              </h3>
            </div>
            <Select
              value={formData.scheduleInterval || ''}
              onValueChange={(value) =>
                handleInputChange('scheduleInterval', value)
              }
              placeholder={t(
                'lightweightProduct.productStep.schedulePlaceholder'
              )}
              className="transition-all duration-200 hover:border-primary-300"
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
              <motion.p
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-red-500 text-xs"
              >
                {errors.scheduleInterval}
              </motion.p>
            )}
          </motion.div>

          {/* Domain */}
          <motion.div
            className="space-y-2"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
          >
            <div className="flex items-center space-x-2">
              <Globe className="w-4 h-4 text-primary-600" />
              <h3 className="font-medium text-sm text-gray-700">
                {t('lightweightProduct.productStep.domain')}
                <span className="text-red-500 ml-1">*</span>
              </h3>
            </div>

            <Select
              value={formData.domain || ''}
              onValueChange={(value) => handleInputChange('domain', value)}
              placeholder={t(
                'lightweightProduct.productStep.domainPlaceholder'
              )}
              className="transition-all duration-200 hover:border-primary-300"
              data-testid="product-domain-select"
              disabled={!!isDomainsLoading}
            >
              {(domains || []).map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </Select>

            {errors.domain && (
              <motion.p
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-red-500 text-xs"
              >
                {errors.domain}
              </motion.p>
            )}
          </motion.div>

          {/* Team */}
          <motion.div
            className="space-y-2"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.45 }}
          >
            <div className="flex items-center space-x-2">
              <Users className="w-4 h-4 text-primary-600" />
              <h3 className="font-medium text-sm text-gray-700">
                {t('lightweightProduct.productStep.team')}
                <span className="text-red-500 ml-1">*</span>
              </h3>
            </div>
            <Select
              value={formData.teamData.id}
              onValueChange={(value) => {
                const selectedTeam = teamsList?.teams.find(
                  (team: Team) => team.id === value
                );
                handleInputChange(
                  'teamData',
                  selectedTeam || { id: '', name: '' }
                );
              }}
              placeholder={t('lightweightProduct.productStep.teamPlaceholder')}
              className="transition-all duration-200 hover:border-primary-300"
              data-testid="product-team-select"
            >
              {teamsList?.teams.map((team: Team) => (
                <SelectItem key={team.id} value={team.id}>
                  {team.name}
                </SelectItem>
              ))}
            </Select>
            {errors.team && (
              <motion.p
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-red-500 text-xs"
              >
                {errors.team}
              </motion.p>
            )}
          </motion.div>

          {/* Tags */}
          <motion.div
            className="space-y-2"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <TagIcon className="w-4 h-4 text-primary-600" />
                <h3 className="font-medium text-sm text-gray-700">
                  {t('lightweightProduct.productStep.tags')}
                  <span className="text-red-500 ml-1">*</span>
                </h3>
              </div>
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="flex items-center space-x-1 px-3 py-1 text-xs bg-primary-100 text-primary-700 rounded-full hover:bg-primary-200 transition-colors duration-200"
                onClick={handleTagDialogOpen}
                data-testid="product-add-tag"
              >
                <Plus className="w-3 h-3" />
                <span>{t('lightweightProduct.productStep.addNewTag')}</span>
              </motion.button>
            </div>
            <MultiSelect
              value={formData.tags}
              onValueChange={(values) => handleInputChange('tags', values)}
              placeholder={t('lightweightProduct.productStep.tagsPlaceholder')}
              className="transition-all duration-200 hover:border-primary-300"
              data-testid="product-tags-multiselect"
            >
              {tags.map((tag) => (
                <MultiSelectItem key={tag.id} value={tag.id}>
                  {tag.name}
                </MultiSelectItem>
              ))}
            </MultiSelect>
            {errors.tags && (
              <motion.p
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-red-500 text-xs"
              >
                {errors.tags}
              </motion.p>
            )}
          </motion.div>
        </div>

        <div className="mt-6 bg-yellow-50 border border-yellow-200 rounded-lg p-4">
          <div className="flex items-start">
            <div className="flex-shrink-0">
              <Zap className="h-5 w-5 text-yellow-400" />
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-yellow-800">
                {t('lightweightProduct.productStep.tipTitle')}
              </h3>
              <div className="mt-2 text-sm text-yellow-700">
                <p>{t('lightweightProduct.productStep.tipDescription')}</p>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default MinimalProductForm;
