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
  useListDataProductYAMLVersionsQuery,
  useGetDataProductYAMLVersionQuery,
} from '@/modules/data-product/data-product';
import { DataProductVersion } from '@/modules/data-product/interface';

interface DifferenceViewerProps {
  dataProductId: string;
  objectName: string;
  versionId: string;
}

export default function DifferenceViewer({
  dataProductId,
  objectName,
  versionId,
}: DifferenceViewerProps) {
  const { t } = useTranslation();
  const { data, isLoading: isLoadingVersions } =
    useListDataProductYAMLVersionsQuery({
      id: dataProductId,
      objectName: objectName,
    });

  const versions = data?.versions || [];

  const sortedVersions = versions
    .slice()
    .sort(
      (a: DataProductVersion, b: DataProductVersion) =>
        new Date(b.last_modified).getTime() -
        new Date(a.last_modified).getTime()
    );

  const currentVersionIndex = sortedVersions.findIndex(
    (v: DataProductVersion) => v.version_id === versionId
  );
  const previousVersion = sortedVersions[currentVersionIndex + 1];

  const { data: currentYamlResponse, isLoading: isLoadingCurrent } =
    useGetDataProductYAMLVersionQuery(
      {
        objectName,
        versionId,
        id: dataProductId,
      },
      { skip: !versionId }
    );

  const { data: previousYamlResponse, isLoading: isLoadingPrevious } =
    useGetDataProductYAMLVersionQuery(
      {
        objectName,
        versionId: previousVersion?.version_id,
        id: dataProductId,
      },
      { skip: !previousVersion }
    );

  const currentYaml = currentYamlResponse
    ? yaml.dump(yaml.load(currentYamlResponse.yaml_content))
    : null;

  const previousYaml = previousYamlResponse
    ? yaml.dump(yaml.load(previousYamlResponse.yaml_content))
    : null;

  // Render the diff and YAML views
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
    return <div>{t('dataProductHistory.loading')}</div>;
  }

  if (!previousVersion) {
    return <div>{t('dataProductHistory.noVersions')}</div>;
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
      </div>
    </div>
  );
}
