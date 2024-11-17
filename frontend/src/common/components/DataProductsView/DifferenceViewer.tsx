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
      { objectName, versionId: latestVersion?.version_id, dataProductId },
      { skip: !latestVersion }
    );

  const { data: secondLatestYamlResponse, isLoading: isLoadingSecondLatest } =
    useGetDataProductYAMLVersionQuery(
      { objectName, versionId: secondLatestVersion?.version_id, dataProductId },
      { skip: !secondLatestVersion }
    );

  const latestYaml = latestYamlResponse
    ? yaml.load(latestYamlResponse.yaml_content)
    : null;
  const secondLatestYaml = secondLatestYamlResponse
    ? yaml.load(secondLatestYamlResponse.yaml_content)
    : null;

  // Render the diff
  useEffect(() => {
    if (latestYaml && secondLatestYaml) {
      const renderDiff = (
        oldContent: string,
        newContent: string,
        targetId: string
      ) => {
        const diffResult = JsDiff.createTwoFilesPatch(
          'old',
          'new',
          oldContent,
          newContent
        );
        const targetElement = document.getElementById(targetId);

        if (targetElement) {
          const configuration: Diff2HtmlUIConfig = {
            drawFileList: false,
            fileContentToggle: false,
            outputFormat: 'line-by-line',
            synchronisedScroll: true,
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

      renderDiff(
        JSON.stringify(secondLatestYaml, null, 2),
        JSON.stringify(latestYaml, null, 2),
        'diff-container'
      );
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
      <h2 className="text-xl mb-4">
        {t('dataProductHistory.yamlDifferenceViewer')}
      </h2>
      <div
        id="diff-container"
        className="bg-white border rounded shadow-sm"
      ></div>
    </div>
  );
}
