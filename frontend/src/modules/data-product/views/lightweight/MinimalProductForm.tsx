import React from 'react';
import { motion } from 'framer-motion';
import {
  TextInput,
  MultiSelect,
  MultiSelectItem,
  Select,
  SelectItem,
  Textarea,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { Database, TagIcon, Plus, Zap, Users } from 'lucide-react';
import type { Team } from '../../interface';

interface MinimalProductFormProps {
  formData: {
    name: string;
    description: { purpose: string; limitations: string; usage: string };
    teamData: Team;
    tags: string[];
    scheduleInterval?: string;
  };
  handleInputChange: (key: string, value: any) => void;
  errors: Record<string, string>;
  teamsList: any;
  tags: Array<{ id: string; name: string }>;
  handleTagDialogOpen: () => void;
}

const MinimalProductForm: React.FC<MinimalProductFormProps> = ({
  formData,
  handleInputChange,
  errors,
  teamsList,
  tags,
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

          <motion.div
            className="space-y-2"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <div className="flex items-center space-x-2">
              <Database className="w-4 h-4 text-primary-600" />
              <h3 className="font-medium text-sm text-gray-700">
                {t('lightweightProduct.productStep.scheduleInterval')}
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
              <SelectItem value="@once">@once</SelectItem>
              <SelectItem value="@hourly">@hourly</SelectItem>
              <SelectItem value="@daily">@daily</SelectItem>
              <SelectItem value="@weekly">@weekly</SelectItem>
              <SelectItem value="@monthly">@monthly</SelectItem>
            </Select>
          </motion.div>

          <motion.div
            className="space-y-2"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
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

          <motion.div
            className="space-y-3"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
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
            <div className="space-y-1">
              <Textarea
                placeholder={t('dataProduct.add.descriptionPurposePlaceholder')}
                value={formData.description?.purpose || ''}
                onChange={(e) =>
                  handleInputChange('description', {
                    ...formData.description,
                    purpose: e.target.value,
                  })
                }
                className="transition-all duration-200 hover:border-primary-300"
                rows={1}
                data-testid="product-description-purpose"
              />
            </div>

            <div className="space-y-1">
              <Textarea
                placeholder={t(
                  'dataProduct.add.descriptionLimitationsPlaceholder'
                )}
                value={formData.description?.limitations || ''}
                onChange={(e) =>
                  handleInputChange('description', {
                    ...formData.description,
                    limitations: e.target.value,
                  })
                }
                className="transition-all duration-200 hover:border-primary-300"
                rows={1}
                data-testid="product-description-limitations"
              />
            </div>

            <div className="space-y-1">
              <Textarea
                placeholder={t('dataProduct.add.descriptionUsagePlaceholder')}
                value={formData.description?.usage || ''}
                onChange={(e) =>
                  handleInputChange('description', {
                    ...formData.description,
                    usage: e.target.value,
                  })
                }
                className="transition-all duration-200 hover:border-primary-300"
                rows={1}
                data-testid="product-description-usage"
              />
            </div>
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

          <motion.div
            className="space-y-2"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6 }}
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
