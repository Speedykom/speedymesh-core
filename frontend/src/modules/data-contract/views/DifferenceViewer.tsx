import React, { useEffect } from 'react';
import {
  Diff2HtmlUI,
  Diff2HtmlUIConfig,
} from 'diff2html/lib/ui/js/diff2html-ui';
import * as JsDiff from 'diff';
import * as yaml from 'js-yaml';
import 'diff2html/bundles/css/diff2html.min.css';
import { useTranslation } from 'react-i18next';
import {
  useListDataContractVersionsQuery,
  useGetDataContractYAMLVersionQuery,
} from '@/modules/data-contract/data-contract';
import { Version } from '@/modules/data-contract/interface';
import { RollbackButton } from '../components/RollbackButton';
import { useGetDataContractQuery } from '../data-contract';

interface DifferenceViewerProps {
  contractId: string;
  objectName: string;
  versionId: string;
  isOwner: boolean;
}

export default function DifferenceViewer({
  contractId,
  objectName,
  versionId,
  isOwner,
}: DifferenceViewerProps) {
  const { t } = useTranslation();

  const { data: contractData } = useGetDataContractQuery(contractId);
  const { data, isLoading: isLoadingVersions } =
    useListDataContractVersionsQuery(objectName || '');

  const versions = data?.versions || [];

  const sortedVersions = versions
    .slice()
    .sort(
      (a: Version, b: Version) =>
        new Date(b.last_modified).getTime() -
        new Date(a.last_modified).getTime()
    );

  const currentVersionIndex = sortedVersions.findIndex(
    (v: Version) => v.version_id === versionId
  );
  const previousVersion = sortedVersions[currentVersionIndex + 1];

  const { data: currentYamlResponse, isLoading: isLoadingCurrent } =
    useGetDataContractYAMLVersionQuery(
      {
        objectName,
        versionId,
        id: contractId,
      },
      { skip: !versionId }
    );

  const { data: previousYamlResponse, isLoading: isLoadingPrevious } =
    useGetDataContractYAMLVersionQuery(
      {
        objectName,
        versionId: previousVersion?.version_id,
        id: contractId,
      },
      { skip: !previousVersion }
    );

  const currentYaml = currentYamlResponse
    ? yaml.dump(yaml.load(currentYamlResponse.yaml_content))
    : null;

  const previousYaml = previousYamlResponse
    ? yaml.dump(yaml.load(previousYamlResponse.yaml_content))
    : null;

  useEffect(() => {
    if (currentYaml && previousYaml) {
      const renderDiff = (
        oldContent: string,
        newContent: string,
        targetId: string,
        filename: string,
        hideFileList = true
      ) => {
        const diffResult = JsDiff.createTwoFilesPatch(
          filename,
          filename,
          oldContent,
          newContent
        );
        const targetElement = document.getElementById(targetId);

        if (targetElement) {
          const configuration: Diff2HtmlUIConfig = {
            drawFileList: !hideFileList,
            fileListToggle: false,
            fileListStartVisible: false,
            fileContentToggle: false,
            matching: 'lines',
            outputFormat: 'line-by-line',
            synchronisedScroll: true,
            highlight: true,
            renderNothingWhenEmpty: false,
          };

          const diff2htmlUi = new Diff2HtmlUI(
            targetElement,
            diffResult,
            configuration
          );
          diff2htmlUi.draw();
          diff2htmlUi.highlightCode();
        }
      };
      renderDiff('', previousYaml, 'old-yaml-container', 'Old File');
      renderDiff('', currentYaml, 'new-yaml-container', 'New File');
      renderDiff(previousYaml, currentYaml, 'diff-container', 'Latest Changes');
    }
  }, [currentYaml, previousYaml]);

  if (isLoadingVersions || isLoadingCurrent || isLoadingPrevious) {
    return <div>{t('dataContractHistory.loading')}</div>;
  }

  if (!previousVersion) {
    return <div>{t('dataContractHistory.noVersions')}</div>;
  }

  return (
    <div className="container mx-auto p-4">
      <div>
        <div className="my-3">
          <h2 className="text-xl">{t('differenceViewer.changes')}</h2>
          <p>{t('differenceViewer.diffLabel')}</p>
        </div>
        <div
          id="diff-container"
          className="bg-white border rounded shadow-sm"
        ></div>
      </div>
      <div className="space-y-6">
        <div>
          <div className="mt-7 mb-1">
            <h2 className="text-xl">{t('differenceViewer.target')}</h2>
            <p>{t('differenceViewer.targetLabel')}</p>
          </div>
          <div
            id="new-yaml-container"
            className="bg-white border rounded shadow-sm"
          ></div>
        </div>
        <div>
          <div className="mt-7 mb-1">
            <h2 className="text-xl">{t('differenceViewer.source')}</h2>
            <p>{t('differenceViewer.sourceLabel')}</p>
          </div>
          <div
            id="old-yaml-container"
            className="bg-white border rounded shadow-sm"
          ></div>
        </div>
        {contractData && isOwner && (
          <div
            id="rollback-section"
            className="mt-6 p-4 border border-amber-100 bg-amber-50 rounded-lg"
          >
            <h3 className="text-lg font-medium text-amber-800 mb-2">
              {t('dataContract.rollback.sectionTitle')}
            </h3>
            <p className="text-sm text-amber-700 mb-4">
              {t('dataContract.rollback.sectionDescription')}
            </p>
            <RollbackButton
              contractId={contractId}
              versionId={versionId}
              contractName={contractData.name}
            />
          </div>
        )}
      </div>
    </div>
  );
}
