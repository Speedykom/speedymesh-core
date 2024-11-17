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
}

export default function DifferenceViewer({
  dataProductId,
  objectName,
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
  const [latestVersion, secondLatestVersion] = sortedVersions;

  // Fetch YAML content for the latest two versions
  const { data: latestYamlResponse, isLoading: isLoadingLatest } =
    useGetDataProductYAMLVersionQuery(
      {
        objectName: objectName,
        versionId: latestVersion?.version_id,
        id: dataProductId,
      },
      { skip: !latestVersion }
    );

  const { data: secondLatestYamlResponse, isLoading: isLoadingSecondLatest } =
    useGetDataProductYAMLVersionQuery(
      {
        objectName: objectName,
        versionId: secondLatestVersion?.version_id,
        id: dataProductId,
      },
      { skip: !secondLatestVersion }
    );

  const latestYaml = latestYamlResponse
    ? yaml.dump(yaml.load(latestYamlResponse.yaml_content))
    : null;
  const secondLatestYaml = secondLatestYamlResponse
    ? yaml.dump(yaml.load(secondLatestYamlResponse.yaml_content))
    : null;

  // Render the diff and YAML views
  useEffect(() => {
    if (latestYaml && secondLatestYaml) {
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
      renderDiff('', secondLatestYaml, 'old-yaml-container', 'old file');
      renderDiff('', latestYaml, 'new-yaml-container', 'new file');
      renderDiff(
        secondLatestYaml,
        latestYaml,
        'diff-container',
        'Latest Changes',
        true
      );

      renderDiff('', secondLatestYaml, latestYaml, 'diff-container');
    }
  }, [latestYaml, secondLatestYaml]);

  if (isLoadingVersions || isLoadingLatest || isLoadingSecondLatest) {
    return <div>{t('dataProductHistory.loading')}</div>;
  }

  if (!latestVersion || !secondLatestVersion) {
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
