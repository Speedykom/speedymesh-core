import React, { useEffect } from 'react';
import {
  Diff2HtmlUI,
  Diff2HtmlUIConfig,
} from 'diff2html/lib/ui/js/diff2html-ui';
import * as JsDiff from 'diff';
import 'diff2html/bundles/css/diff2html.min.css';
import { useTranslation } from 'react-i18next';

export default function DifferenceViewer() {
  const { t } = useTranslation();
  const oldYaml = `data_product:
    id: 1
    name: Covid-19 Deaths
    status: New
    country: USA
    number_of_consumers: 1500
    update_date: 2024-08-12
    access: Public
  
    description: >
      Data product to daily retrieve the covid-19 data from the DHIS2 System in Sudan
  
    access_role: moh_sudan_role
    owner: MoH Sudan
    data_pipeline: covid-pipline
    schedule_interval: "@daily"
    next_execution: "2024-07-01T00:00:00"
  
    tags:
      - dhis2
      - covid-19
      - sudan
  
    total_consumers: 
      total: 10
      direct: 2
  
    data_contract:
      checks_failed: 2
  
    input_ports:
      - name: Input 1-2
        type: S3 Bucket
        description: Covid Number of deaths
        id: 1212
        location: covid.cases
  `;

  const newYaml = `data_product:
    id: 999
    name: Covid-19 Deaths
    status: New
    country: USA
    number_of_consumers: 1500
    update_date: 2025-08-12
    access: Public
  
    description: >
      Data product to daily retrieve the covid-19 data from the DHIS2 System in Sudan
  
    access_role: moh_sudan_role
    owner: MoH Sudan
    data_pipeline: covid-pipline
    schedule_interval: "@daily"
    next_execution: "2024-07-01T00:00:00"
  
    tags:
      - dhis2
      - covid-19
  
    total_consumers: 
      total: 10
      direct: 2
  
    data_contract:
      checks_failed: 2
  
    input_ports:
      - name: Input 1-2
        type: S3 Bucket
        description: Covid Number of deaths
        id: 1212
        location: covid.cases
  `;

  useEffect(() => {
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

    renderDiff('', oldYaml, 'old-yaml-container', 'old file');
    renderDiff('', newYaml, 'new-yaml-container', 'new file');
    renderDiff(oldYaml, newYaml, 'diff-container', 'Latest Changes', true);
  }, [newYaml, oldYaml]);

  return (
    <div className="container mx-auto p-4">
      <div>
        <div className="my-3">
          <h2 className="text-xl">Diff</h2>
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
