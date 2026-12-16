import { useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useDebounce } from 'use-debounce';
import { MultiSelect, MultiSelectItem } from '@tremor/react';
import {
  FilePlus,
  BarChart3,
  FileText,
  Table2,
  Heart,
  Globe,
  Database,
  LayoutGrid,
  Shield,
  AlignJustify,
  Code2,
  Building2,
  Workflow,
  Info,
  Settings,
  FileDown,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { DraftBanner } from '@/common/components/ui/DraftBanner';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import {
  useCreatePipelineMutation,
  useGetAllTemplatesQuery,
  useGetRessourcesMutation,
  useCheckPipelineNameQuery,
} from '../pipeline';
import { useCohisIntegration } from '@/hooks/useCohisIntegration';
import { useFormDraft } from '@/common/hooks/use-form-draft';
import {
  useTourWindow,
  useTourWindowStep,
} from '@/common/components/tour/useTourWindow';
import {
  buildPipelineDraftSnapshot,
  type PipelineDraft,
} from '../utils/build-pipeline-draft';
import { CohisConnectionForm } from '@/components/cohis/CohisConnectionForm';
import { branding } from '@/common/config/branding';
import { periods } from '@/common/utils/dhis2';
import type { Template, Period, Unit } from '../interface';
import TestRunPanel from '../components/TestRunPanel';
import Button from '@/common/components/ui/Button';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Link from 'next/link';
import { useListConnectionsQuery } from '@/modules/connection/connection';
import FhirSourceForm, {
  FHIR_NO_CONNECTION,
  FhirSource,
  fhirSourceIsValid,
  initialFhirSource,
} from '@/modules/connection/components/FhirSourceForm';
import { serializeColumns } from '@/modules/connection/utils/fhirColumns';
import ApiSourceForm, {
  API_NO_CONNECTION,
  ApiSource,
  apiSourceIsValid,
  initialApiSource,
} from '@/modules/connection/components/ApiSourceForm';
import {
  encodeQuerySpaces,
  serializeApiColumns,
} from '@/modules/connection/utils/apiSource';
import WebFileSourceForm, {
  FILE_NO_CONNECTION,
  FileSource,
  fileSourceIsValid,
  initialFileSource,
} from '@/modules/connection/components/WebFileSourceForm';
import { serializeFileColumns } from '@/modules/connection/utils/webFile';
import type { Connection } from '@/modules/connection/interface';
import {
  groupTemplates,
  isDhis2Template,
  offeredDhis2Template,
} from '../utils/templateGroups';

type TemplateConfig = {
  Icon: LucideIcon;
  bg: string;
  color: string;
  description: string;
};

const getTemplateConfig = (
  name: string,
  t: (key: string) => string
): TemplateConfig => {
  const lower = name.toLowerCase();
  if (lower.includes('blank'))
    return {
      Icon: FilePlus,
      bg: '#f3f4f6',
      color: '#6b7280',
      description: t('pipelineTemplates.blank'),
    };
  if (lower.includes('dhis2'))
    return {
      Icon: BarChart3,
      bg: '#fff7ed',
      color: '#f97316',
      description: t('pipelineTemplates.dhis2'),
    };
  if (lower.includes('adhmat'))
    return {
      Icon: Shield,
      bg: '#ecfeff',
      color: '#0891b2',
      description: t('pipelineTemplates.adhmat'),
    };
  if (lower.includes('web-address'))
    return {
      Icon: FileDown,
      bg: '#ecfdf5',
      color: '#059669',
      description: t('pipelineTemplates.webAddress'),
    };
  if (lower.includes('csv'))
    return {
      Icon: FileText,
      bg: '#eff6ff',
      color: '#3b82f6',
      description: t('pipelineTemplates.csv'),
    };
  if (lower.includes('excel'))
    return {
      Icon: Table2,
      bg: '#f0fdf4',
      color: '#22c55e',
      description: t('pipelineTemplates.excel'),
    };
  if (lower.includes('fhir'))
    return {
      Icon: Heart,
      bg: '#fdf4ff',
      color: '#a855f7',
      description: t('pipelineTemplates.fhir'),
    };
  if (lower.includes('json'))
    return {
      Icon: Code2,
      bg: '#f5f3ff',
      color: '#8b5cf6',
      description: t('pipelineTemplates.json'),
    };
  if (lower.includes('api'))
    return {
      Icon: Globe,
      bg: '#ecfdf5',
      color: '#10b981',
      description: t('pipelineTemplates.api'),
    };
  if (lower.includes('postgresql') || lower.includes('postgres'))
    return {
      Icon: Database,
      bg: '#f0f9ff',
      color: '#0ea5e9',
      description: t('pipelineTemplates.postgres'),
    };
  if (lower.includes('sheet'))
    return {
      Icon: LayoutGrid,
      bg: '#f0fdf4',
      color: '#22c55e',
      description: t('pipelineTemplates.googleSheets'),
    };
  if (lower.includes('sormas'))
    return {
      Icon: Shield,
      bg: '#fff1f2',
      color: '#f43f5e',
      description: t('pipelineTemplates.sormas'),
    };
  if (lower.includes('parquet'))
    return {
      Icon: AlignJustify,
      bg: '#fffbeb',
      color: '#f59e0b',
      description: t('pipelineTemplates.parquet'),
    };
  if (lower.includes('xml'))
    return {
      Icon: Code2,
      bg: '#eff6ff',
      color: '#3b82f6',
      description: t('pipelineTemplates.xml'),
    };
  if (lower.includes('cohis'))
    return {
      Icon: Building2,
      bg: '#fff1f2',
      color: '#f43f5e',
      description: t('pipelineTemplates.cohis'),
    };
  return {
    Icon: Workflow,
    bg: '#eff6ff',
    color: '#3b82f6',
    description: t('pipelineTemplates.custom'),
  };
};

interface CreatePipelineModalProps {
  isOpen: boolean;
  onClose: () => void;
  refetch: () => void;
  onSuccess?: () => void;
  /** Start from this saved connection: its template is chosen and the
   * template step is skipped. */
  initialConnection?: Connection;
}

// The template that reads each connection type (DHIS2: offeredDhis2Template).
const TEMPLATE_FOR_CONNECTION: Record<string, string> = {
  adhmat: 'Reading-Data-From-ADHMAT.hpl',
  fhir: 'Reading-Data-From-FHIR-Server.hpl',
  rest_api: 'Reading-Data-From-API.hpl',
  web_file: 'Reading-CSV-From-Web-Address.hpl',
};

// The connection picker's "type the credentials by hand" choice.
const MANUAL_CONNECTION = 'manual';

const initialFormState = {
  name: '',
  description: '',
  urlName: '',
  userName: '',
  password: '',
  orgUnitLevel: '',
  period: '',
  dataElements: [] as string[],
};

const initialErrors = {
  name: '',
  description: '',
  urlName: '',
  userName: '',
  password: '',
  orgUnitLevel: '',
  period: '',
  dataElements: '',
};

export const CreatePipelineModal = ({
  isOpen,
  onClose,
  refetch,
  onSuccess,
  initialConnection,
}: CreatePipelineModalProps) => {
  const { t } = useTranslation();

  // Step 0: template selection
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<
    Template | undefined
  >();
  const { data: templates } = useGetAllTemplatesQuery(searchQuery);
  const [showMoreTemplates, setShowMoreTemplates] = useState(false);

  // Step 1: pipeline form
  const { reset, handleSubmit } = useForm({ mode: 'onChange' });
  const [formData, setFormData] = useState(initialFormState);
  const [errors, setErrors] = useState(initialErrors);
  const [connexionErrors, setConnexionErrors] = useState({
    userName: '',
    password: '',
    urlName: '',
  });
  const [disabledFields, setDisabledFields] = useState(true);
  const [allResourcesData, setAllResourcesData] = useState<{
    organisationUnitLevels: Unit[];
    dataElements: Unit[];
  }>({ organisationUnitLevels: [], dataElements: [] });
  const [getRessources, { isLoading: resourcesIsLoading }] =
    useGetRessourcesMutation();
  // A saved DHIS2 connection (connection module) in place of typed
  // credentials. null = not chosen yet, MANUAL = type them by hand.
  const [connectionId, setConnectionId] = useState<string | null>(null);
  const [addPipeline, { isLoading }] = useCreatePipelineMutation();

  // Submit-time errors (integration validation, create failures) surface through
  // EntityModal's shared `error` banner prop. The DHIS2 "Test Connection"
  // result is a separate, non-error-only outcome (it can also succeed) that
  // stays local to this step, so it gets its own InlineAlert rendered
  // directly in the connection form instead.
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [connectionAlert, setConnectionAlert] = useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);

  // COHIS
  const {
    isConnecting: cohisConnecting,
    isConnected: cohisConnected,
    datasets: cohisDatasets,
    validationErrors: cohisValidationErrors,
    testConnection: testCohisConnection,
    reset: resetCohisConnection,
  } = useCohisIntegration();
  const [cohisConfig, setCohisConfig] = useState({ token: '' });
  const [selectedCohisDatasets, setSelectedCohisDatasets] = useState<string[]>(
    []
  );

  // Stepper
  const [currentStep, setCurrentStep] = useState(0);
  // The guided tour can show this window, or walk someone through it.
  const tourWindow = useTourWindow('create-pipeline');
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));

  useEffect(() => {
    setVisitedSteps((prev) => {
      const next = new Set(prev);
      next.add(currentStep);
      return next;
    });
  }, [currentStep]);

  const { loadDraft, saveDraft, clearDraft } =
    useFormDraft<PipelineDraft>('pipeline');
  const [pendingDraft, setPendingDraft] = useState<PipelineDraft | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setPendingDraft(null);
      return;
    }
    setPendingDraft(loadDraft());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const continueDraft = () => {
    if (!pendingDraft) return;
    setFormData(pendingDraft.formData);
    // A draft from before the DHIS2 rename gets the DHIS2 template this
    // server offers now.
    const saved = pendingDraft.selectedTemplate;
    setSelectedTemplate(
      saved && !saved.own && isDhis2Template(saved.name)
        ? (offeredDhis2Template(templates?.data || []) ?? saved)
        : saved
    );
    setCohisConfig(pendingDraft.cohisConfig);
    setSelectedCohisDatasets(pendingDraft.selectedCohisDatasets);
    setCurrentStep(pendingDraft.currentStep);
    setVisitedSteps(
      new Set(Array.from({ length: pendingDraft.currentStep + 1 }, (_, i) => i))
    );
    setPendingDraft(null);
  };

  const discardDraft = () => {
    clearDraft();
    setPendingDraft(null);
  };

  const isDHIS2 = isDhis2Template(selectedTemplate?.name);

  const isFHIR = selectedTemplate?.name === 'Reading-Data-From-FHIR-Server.hpl';
  const isAPI = selectedTemplate?.name === 'Reading-Data-From-API.hpl';
  const isADHMAT = selectedTemplate?.name === 'Reading-Data-From-ADHMAT.hpl';
  const isWebFile =
    selectedTemplate?.name === 'Reading-CSV-From-Web-Address.hpl';
  const { data: connectionData } = useListConnectionsQuery(undefined, {
    skip: !isOpen || !(isDHIS2 || isFHIR || isAPI || isADHMAT || isWebFile),
  });
  const dhis2Connections = (connectionData?.connections ?? []).filter(
    (c) => c.type === 'dhis2'
  );
  const fhirConnections = (connectionData?.connections ?? []).filter(
    (c) => c.type === 'fhir'
  );
  const adhmatConnections = (connectionData?.connections ?? []).filter(
    (c) => c.type === 'adhmat'
  );
  const [adhmatConnectionId, setAdhmatConnectionId] = useState<string | null>(
    null
  );
  const adhmatConnection = adhmatConnections.find(
    (connection) => connection.id === adhmatConnectionId
  );
  useEffect(() => {
    if (!isADHMAT || adhmatConnectionId !== null || !connectionData) return;
    setAdhmatConnectionId(adhmatConnections[0]?.id ?? '');
  }, [isADHMAT, adhmatConnectionId, connectionData]); // eslint-disable-line react-hooks/exhaustive-deps
  // The FHIR template's source: a saved FHIR connection and what to read.
  const [fhirSource, setFhirSource] = useState<FhirSource>(initialFhirSource);
  const fhirFromConnection =
    isFHIR &&
    !!fhirSource.connectionId &&
    fhirSource.connectionId !== FHIR_NO_CONNECTION;
  useEffect(() => {
    if (!isFHIR || fhirSource.connectionId !== null || !connectionData) return;
    setFhirSource((current) => ({
      ...current,
      connectionId: fhirConnections[0]?.id ?? FHIR_NO_CONNECTION,
    }));
  }, [isFHIR, fhirSource.connectionId, connectionData]); // eslint-disable-line react-hooks/exhaustive-deps
  // The REST API template's source, the same way.
  const apiConnections = (connectionData?.connections ?? []).filter(
    (c) => c.type === 'rest_api'
  );
  const [apiSource, setApiSource] = useState<ApiSource>(initialApiSource);
  const apiFromConnection =
    isAPI &&
    !!apiSource.connectionId &&
    apiSource.connectionId !== API_NO_CONNECTION;
  useEffect(() => {
    if (!isAPI || apiSource.connectionId !== null || !connectionData) return;
    setApiSource((current) => ({
      ...current,
      connectionId: apiConnections[0]?.id ?? API_NO_CONNECTION,
    }));
  }, [isAPI, apiSource.connectionId, connectionData]); // eslint-disable-line react-hooks/exhaustive-deps
  // The web CSV template's source, the same way.
  const fileConnections = (connectionData?.connections ?? []).filter(
    (c) => c.type === 'web_file'
  );
  const [fileSource, setFileSource] = useState<FileSource>(initialFileSource);
  const fileFromConnection =
    isWebFile &&
    !!fileSource.connectionId &&
    fileSource.connectionId !== FILE_NO_CONNECTION;
  useEffect(() => {
    if (!isWebFile || fileSource.connectionId !== null || !connectionData)
      return;
    setFileSource((current) => ({
      ...current,
      connectionId: fileConnections[0]?.id ?? FILE_NO_CONNECTION,
    }));
  }, [isWebFile, fileSource.connectionId, connectionData]); // eslint-disable-line react-hooks/exhaustive-deps

  // Started from a connection card: choose the connection's template, pick
  // the connection in its source form and go straight to the details step.
  // Applied once per opening; a saved draft is not offered then.
  const startedFrom = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen) {
      startedFrom.current = null;
      return;
    }
    if (!initialConnection || startedFrom.current === initialConnection.id) {
      return;
    }
    const offered = templates?.data || [];
    const template =
      initialConnection.type === 'dhis2'
        ? offeredDhis2Template(offered)
        : offered.find(
            (tmpl) =>
              tmpl.name === TEMPLATE_FOR_CONNECTION[initialConnection.type]
          );
    if (!template) return;
    startedFrom.current = initialConnection.id;
    const id = initialConnection.id;
    setSelectedTemplate(template);
    if (initialConnection.type === 'dhis2') setConnectionId(id);
    if (initialConnection.type === 'adhmat') setAdhmatConnectionId(id);
    if (initialConnection.type === 'fhir')
      setFhirSource((current) => ({ ...current, connectionId: id }));
    if (initialConnection.type === 'rest_api')
      setApiSource((current) => ({ ...current, connectionId: id }));
    if (initialConnection.type === 'web_file')
      setFileSource((current) => ({ ...current, connectionId: id }));
    setPendingDraft(null);
    setCurrentStep(1);
  }, [isOpen, initialConnection, templates]);
  // Start from the first saved connection when there is one: picking it is
  // the whole point of saving it.
  useEffect(() => {
    if (!isDHIS2 || connectionId !== null || !connectionData) return;
    setConnectionId(dhis2Connections[0]?.id ?? MANUAL_CONNECTION);
  }, [isDHIS2, connectionId, connectionData]); // eslint-disable-line react-hooks/exhaustive-deps
  const isCohis =
    branding.features.cohis &&
    (selectedTemplate?.name?.toLowerCase().includes('cohis') ?? false);

  const STEPS: EntityModalStep[] = [
    {
      label: t('dataPipelines.addDataBtn'),
      icon: Workflow,
      title: t('dataPipelines.addDataBtn'),
      subtitle: t('dataPipelines.addPipelineNote'),
    },
    {
      label: t('pipeline.actions.addPipeline'),
      icon: Settings,
      title: t('pipeline.actions.addPipeline'),
      subtitle: t('dataPipelines.pipelineNameNote'),
    },
  ];

  const isStepValid = (step: number) => {
    if (step === 0) return !!selectedTemplate;
    return true;
  };

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: value ? '' : prev[key] }));
    if (key === 'userName' || key === 'password' || key === 'urlName') {
      setConnexionErrors((prev) => ({
        ...prev,
        [key]: value ? '' : prev[key],
      }));
    }
  };

  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  // Live availability check as the user types the name, same hook and
  // pattern add-lightweight.tsx already uses for its inline pipeline name.
  // Catches a duplicate name on step 0 itself instead of only at final
  // submit (which is the last step — showing the result there would mean
  // jumping the wizard back just to make the message visible).
  const [debouncedName] = useDebounce(formData.name, 300);
  const { data: nameCheck, isFetching: isNameChecking } =
    useCheckPipelineNameQuery(debouncedName, {
      skip: !debouncedName || !permittedCharactersRegex.test(debouncedName),
    });
  // Guard against stale RTK Query cache: only trust the result once the
  // debounce has caught up to the current input (avoids a false positive
  // flashing during the 300ms typing window).
  const nameHasError =
    debouncedName === formData.name &&
    !isNameChecking &&
    !!(nameCheck && (nameCheck.exists || nameCheck.valid === false));

  useEffect(() => {
    if (nameHasError) {
      setErrors((prev) => ({
        ...prev,
        name: t('pipeline.validation.pipelineAlreadyExists'),
      }));
    }
  }, [nameHasError, t]);

  const savedConnection =
    connectionId && connectionId !== MANUAL_CONNECTION
      ? dhis2Connections.find((c) => c.id === connectionId)
      : undefined;

  const validateConnexion = () => {
    if (savedConnection) return true;
    let valid = true;
    const newErrors = { userName: '', password: '', urlName: '' };
    if (!formData.urlName) {
      newErrors.urlName = t('pipeline.add.connection.urlRequiredConnection');
      valid = false;
    }
    if (!formData.userName) {
      newErrors.userName = t(
        'pipeline.add.connection.userNameRequiredConnection'
      );
      valid = false;
    } else if (!permittedCharactersRegex.test(formData.userName)) {
      newErrors.userName = t('pipeline.validation.invalidUserName');
      valid = false;
    }
    if (!formData.password) {
      newErrors.password = t(
        'pipeline.add.connection.passwordRequiredConnection'
      );
      valid = false;
    } else if (!permittedCharactersRegex.test(formData.password)) {
      newErrors.password = t('pipeline.validation.InvalidPassword');
      valid = false;
    }
    setConnexionErrors(newErrors);
    return valid;
  };

  const validateForm = () => {
    let valid = true;
    const newErrors: typeof errors = { ...initialErrors };
    if (!formData.name) {
      newErrors.name = t('pipeline.validation.pipelineNameRequired');
      valid = false;
    } else if (!permittedCharactersRegex.test(formData.name)) {
      newErrors.name = t('pipeline.validation.pipelineInvalidName');
      valid = false;
    } else if (nameHasError) {
      newErrors.name = t('pipeline.validation.pipelineAlreadyExists');
      valid = false;
    }
    if (!formData.description) {
      newErrors.description = t('pipeline.validation.descriptionRequired');
      valid = false;
    }
    if (isADHMAT && !adhmatConnection) {
      setSubmitError(t('pipeline.validation.adhmatConnectionRequired'));
      valid = false;
    }
    if (isDHIS2 && !savedConnection) {
      if (!formData.urlName) {
        newErrors.urlName = t('pipeline.validation.urlRequired');
        valid = false;
      }
      if (!formData.userName) {
        newErrors.userName = t('pipeline.validation.usernameRequired');
        valid = false;
      } else if (!permittedCharactersRegex.test(formData.userName)) {
        newErrors.userName = t('pipeline.validation.invalidUserName');
        valid = false;
      }
      if (!formData.password) {
        newErrors.password = t('pipeline.validation.passwordRequired');
        valid = false;
      } else if (!permittedCharactersRegex.test(formData.password)) {
        newErrors.password = t('pipeline.validation.InvalidPassword');
        valid = false;
      }
    }
    if (isDHIS2) {
      if (!formData.orgUnitLevel) {
        newErrors.orgUnitLevel = t('pipeline.validation.orgUnitLevelRequired');
        valid = false;
      }
      if (!formData.period) {
        newErrors.period = t('pipeline.validation.periodRequired');
        valid = false;
      }
      if (!formData.dataElements || formData.dataElements.length === 0) {
        newErrors.dataElements = t('pipeline.validation.dataElementsRequired');
        valid = false;
      }
    }
    if (isCohis) {
      if (!cohisConnected) {
        setSubmitError(
          t(
            'cohisIntegration.connectionRequired',
            'Please establish COHIS connection first'
          )
        );
        valid = false;
      }
      if (selectedCohisDatasets.length === 0) {
        setSubmitError(
          t(
            'cohisIntegration.datasetRequired',
            'Please select at least one dataset'
          )
        );
        valid = false;
      }
    }
    setErrors(newErrors);
    return valid;
  };

  const onConnexion = async () => {
    if (!validateConnexion()) return;
    setConnectionAlert(null);
    const credentials = savedConnection
      ? { connection_id: savedConnection.id }
      : {
          base_url: formData.urlName,
          username: formData.userName,
          password: formData.password,
        };
    try {
      const [responseOrgUnits, responseDataElements] = await Promise.all([
        getRessources({
          resource: 'organisationUnitLevels',
          ...credentials,
        }).unwrap(),
        getRessources({ resource: 'dataElements', ...credentials }).unwrap(),
      ]);
      if (responseOrgUnits && responseDataElements) {
        setConnectionAlert({
          variant: 'success',
          message: t('pipeline.add.pipelineCreatedSuccessfully'),
        });
        setAllResourcesData({
          organisationUnitLevels: responseOrgUnits.organisationUnitLevels,
          dataElements: responseDataElements.dataElements,
        });
        setDisabledFields(false);
        setConnexionErrors({ userName: '', password: '', urlName: '' });
      }
    } catch {
      setConnectionAlert({
        variant: 'error',
        message: t('pipeline.toast.pipelineSaveError'),
      });
      setDisabledFields(true);
    }
  };

  const resetAll = () => {
    setSearchQuery('');
    setSelectedTemplate(undefined);
    setFormData(initialFormState);
    setErrors(initialErrors);
    setConnexionErrors({ userName: '', password: '', urlName: '' });
    setDisabledFields(true);
    setCohisConfig({ token: '' });
    setSelectedCohisDatasets([]);
    resetCohisConnection();
    reset();
    setCurrentStep(0);
    setVisitedSteps(new Set([0]));
    setSubmitError(null);
    setConnectionAlert(null);
    setConnectionId(null);
    setAdhmatConnectionId(null);
    setFhirSource(initialFhirSource());
    setApiSource(initialApiSource());
    setFileSource(initialFileSource());
  };

  const hasDraftContent = () =>
    !!(
      formData.name ||
      formData.description ||
      formData.urlName ||
      formData.userName ||
      formData.password ||
      formData.orgUnitLevel ||
      formData.period ||
      formData.dataElements.length ||
      selectedTemplate ||
      cohisConfig.token ||
      selectedCohisDatasets.length
    );

  const persistDraft = () => {
    // A look-only tour shows an empty form: it must neither save nor clear a
    // draft someone left.
    if (tourWindow.shown) return;
    if (hasDraftContent()) {
      saveDraft(
        buildPipelineDraftSnapshot({
          formData,
          selectedTemplate,
          cohisConfig,
          selectedCohisDatasets,
          currentStep,
        })
      );
    } else {
      clearDraft();
    }
  };

  // Autosave the draft while the form is open, so in-progress input survives
  // a browser refresh/crash rather than only an explicit close. Skipped while
  // a previous draft is still awaiting the user's continue/discard choice, so
  // it isn't clobbered by the still-blank form underneath the banner.
  useEffect(() => {
    if (!isOpen || pendingDraft) return;
    const id = setTimeout(persistDraft, 600);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isOpen,
    pendingDraft,
    formData,
    selectedTemplate,
    cohisConfig,
    selectedCohisDatasets,
    currentStep,
  ]);

  useTourWindowStep('create-pipeline', isOpen, setCurrentStep);

  const handleClose = () => {
    if (!pendingDraft) persistDraft();
    resetAll();
    onClose();
  };

  // The source fields Create sends for the chosen template; the test run
  // sends the same, so it runs exactly the pipeline Create would save.
  const sourceFields = (): Record<string, unknown> => {
    if (isADHMAT && adhmatConnection) {
      return { connectionId: adhmatConnection.id };
    } else if (fileFromConnection) {
      return {
        connectionId: fileSource.connectionId,
        fileDelimiter: fileSource.delimiter,
        fileColumns: serializeFileColumns(fileSource.columns),
      };
    } else if (apiFromConnection) {
      return {
        connectionId: apiSource.connectionId,
        apiPath: apiSource.path.trim(),
        apiQuery: encodeQuerySpaces(apiSource.query),
        apiRowsPath: apiSource.rowsPath.trim(),
        apiPaging: apiSource.paging,
        apiNextPath:
          apiSource.paging === 'next_link' ? apiSource.nextPath.trim() : '',
        apiPageParam: apiSource.pageParam.trim(),
        apiSizeParam: apiSource.sizeParam.trim(),
        apiPageSize: apiSource.pageSize.trim(),
        apiPageStart: apiSource.pageStart.trim(),
        apiColumns: serializeApiColumns(apiSource.columns),
      };
    } else if (fhirFromConnection) {
      return {
        connectionId: fhirSource.connectionId,
        fhirResource: fhirSource.resource,
        fhirSearch: fhirSource.search.trim(),
        fhirColumns: serializeColumns(fhirSource.columns),
      };
    } else if (isDHIS2 && savedConnection) {
      return {
        connectionId: savedConnection.id,
        orgUnitLevel: formData.orgUnitLevel,
        period: formData.period,
        dataElements: formData.dataElements,
      };
    } else if (isDHIS2) {
      return {
        urlName: formData.urlName,
        userName: formData.userName,
        password: formData.password,
        orgUnitLevel: formData.orgUnitLevel,
        period: formData.period,
        dataElements: formData.dataElements,
      };
    } else if (isCohis) {
      return {
        cohisToken: cohisConfig.token,
        cohisDatasets: selectedCohisDatasets,
        cohisDataset:
          selectedCohisDatasets.length > 0
            ? selectedCohisDatasets[0]
            : undefined,
      };
    }
    return {};
  };

  // A test run reads through a saved connection, so it needs one and
  // settings the backend would accept.
  const testable =
    (isADHMAT && !!adhmatConnection) ||
    (fileFromConnection && fileSourceIsValid(fileSource)) ||
    (apiFromConnection && apiSourceIsValid(apiSource)) ||
    (fhirFromConnection && fhirSourceIsValid(fhirSource)) ||
    (isDHIS2 &&
      !!savedConnection &&
      formData.dataElements.length > 0 &&
      !!formData.period &&
      !!formData.orgUnitLevel);
  const testRequest =
    testable && selectedTemplate
      ? { template: selectedTemplate.name, ...sourceFields() }
      : null;

  const onFinish = () => {
    setSubmitError(null);
    if (!validateForm()) return;
    const payload: any = {
      name: formData.name,
      description: formData.description,
      template: selectedTemplate!.name,
      ...sourceFields(),
    };
    addPipeline(payload).then((res: any) => {
      if (res.error) {
        // The live check above (nameHasError, gated in validateForm) is
        // what normally catches a duplicate name, right under the field as
        // the user types it on step 0 — this is only reached if the name
        // became taken in the moment between that check and submit, so a
        // plain banner is fine for this rare race rather than jumping the
        // wizard back to a field the user already filled in correctly.
        const message = res.error.data?.message || res.error.message;
        setSubmitError(message || t('addTeamSidebar.errors.unexpectedError'));
        return;
      }
      clearDraft();
      resetAll();
      onClose();
      refetch();
      onSuccess?.();
    });
  };

  const templateList = (templates?.data || []).filter(
    (tmpl) =>
      branding.features.cohis || !tmpl.name.toLowerCase().includes('cohis')
  );

  // Shown by kind: sources first, legacy templates folded away.
  const templateGroups = groupTemplates(templateList);

  const renderTemplateCard = (tmpl: Template) => {
    const { Icon, bg, color, description } = getTemplateConfig(tmpl.name, t);
    const isSelected = selectedTemplate?.name === tmpl.name;
    return (
      <button
        key={tmpl.name}
        data-testid="template-card"
        onClick={() => setSelectedTemplate(tmpl)}
        className={`flex flex-col items-center gap-3 p-5 rounded-[8px] border transition-all cursor-pointer ${
          isSelected
            ? 'border-primary bg-primary/10 shadow-sm'
            : 'border-hairline bg-white hover:border-primary/50 hover:bg-gray-50'
        }`}
      >
        <div
          className="w-14 h-14 rounded-[12px] flex items-center justify-center shrink-0"
          style={{ backgroundColor: isSelected ? '#dcfce7' : bg }}
        >
          <Icon
            className="w-7 h-7"
            style={{
              color: isSelected ? 'rgb(var(--color-primary))' : color,
            }}
          />
        </div>
        <div className="flex flex-col items-center gap-1 w-full">
          <p className="text-[13px] font-semibold text-ink text-center leading-4 break-all line-clamp-2">
            {tmpl.name}
          </p>
          <p className="text-[12px] text-muted text-center leading-4">
            {description}
          </p>
        </div>
      </button>
    );
  };

  const labelClass = 'block text-[13px] font-medium text-ink mb-1.5';
  const errorClass = 'text-red-500 text-[12px] mt-1';

  const selectedTemplateBox = selectedTemplate && (
    <div className="bg-primary/5 border border-primary/20 rounded-[8px] p-4">
      <p className="text-[12px] text-muted mb-1">
        {t('dataPipelines.selectedTemplate')}
      </p>
      <p className="text-[13px] font-medium text-ink">
        {selectedTemplate.name}
      </p>
    </div>
  );

  const nameField = (
    <Input
      data-testid="pipeline-name-input"
      type="text"
      label={t('pipeline.add.name')}
      required
      value={formData.name}
      placeholder={t('pipeline.add.enterName')}
      onChange={(e) => handleInputChange('name', e.target.value)}
      error={errors.name}
    />
  );

  const descriptionField = (
    <Textarea
      data-testid="pipeline-description-input"
      label={t('pipeline.add.description')}
      required
      rows={4}
      value={formData.description}
      placeholder={t('pipeline.add.descPlaceholder')}
      onChange={(e) => handleInputChange('description', e.target.value)}
      error={errors.description}
    />
  );

  return (
    <EntityModal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('pipeline.actions.createPipeline')}
      steps={STEPS}
      currentStep={currentStep}
      visitedSteps={visitedSteps}
      isStepValid={isStepValid}
      onStepClick={(step) => {
        setSubmitError(null);
        setCurrentStep(step);
      }}
      onPrevious={() => {
        setSubmitError(null);
        setCurrentStep((p) => Math.max(0, p - 1));
      }}
      onNext={() => {
        setSubmitError(null);
        setCurrentStep((p) => Math.min(STEPS.length - 1, p + 1));
      }}
      onSubmit={() => handleSubmit(onFinish)()}
      error={submitError}
      nextLabel={t('buttons.next')}
      submitLabel={t('pipeline.actions.createPipeline')}
      cancelLabel={t('buttons.cancel')}
      isSubmitDisabled={
        nameHasError ||
        (isCohis && (!cohisConnected || selectedCohisDatasets.length === 0)) ||
        (isADHMAT && !adhmatConnection) ||
        (isFHIR && !fhirSourceIsValid(fhirSource)) ||
        (isAPI && !apiSourceIsValid(apiSource)) ||
        (isWebFile && !fileSourceIsValid(fileSource))
      }
      isSubmitting={isLoading}
      closeTestId="pipeline-close"
      data-testid="pipeline-create-panel"
      dockedForTour={tourWindow.docked}
      nextTestId="continue-button"
      cancelTestId="cancel-button"
      submitTestId="submit-button"
    >
      {pendingDraft && (
        <DraftBanner
          onContinue={continueDraft}
          onDiscard={discardDraft}
          testId="pipeline-draft-banner"
        />
      )}

      {/* ── Step 0: Template selection ── */}
      {currentStep === 0 && (
        <div
          data-testid="template-selection-modal"
          className="flex flex-col gap-4"
        >
          {/* Note bar */}
          <div className="flex items-center gap-2 px-4 py-2.5 bg-primary/5 border border-primary/20 rounded-[8px]">
            <Info className="w-4 h-4 text-primary shrink-0" />
            <p className="text-[13px] text-primary leading-5">
              {t('dataPipelines.addPipelineNote')}
            </p>
          </div>

          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            data-testid="pipeline-template-search"
            placeholder={t('dataPipelines.searchForTemplate')}
          />

          {/* Template grid */}
          <div
            className="grid grid-cols-2 gap-3 overflow-y-auto"
            style={{ maxHeight: '340px' }}
            data-testid="template-grid"
          >
            {templateList.length === 0 && (
              <div className="col-span-2 flex flex-col items-center justify-center py-10 text-muted">
                <Workflow className="w-10 h-10 mb-3 opacity-40" />
                <p className="text-[13px]">
                  {t('dataPipelines.searchForTemplate')}
                </p>
              </div>
            )}
            {templateGroups.map(({ group, templates: inGroup }) => {
              const collapsed =
                group === 'more' && !showMoreTemplates && !searchQuery;
              return (
                <div
                  key={group}
                  className="col-span-2 flex flex-col gap-2"
                  data-testid={`template-group-${group}`}
                >
                  {group === 'more' ? (
                    <button
                      type="button"
                      onClick={() => setShowMoreTemplates((open) => !open)}
                      aria-expanded={!collapsed}
                      className="self-start text-[12px] font-semibold uppercase tracking-wide text-muted hover:text-ink"
                    >
                      {collapsed ? '▸' : '▾'}{' '}
                      {t('dataPipelines.templateGroups.more', {
                        number: inGroup.length,
                      })}
                    </button>
                  ) : (
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">
                      {t(`dataPipelines.templateGroups.${group}`)}
                    </p>
                  )}
                  {!collapsed && (
                    <div className="grid grid-cols-2 gap-3">
                      {inGroup.map((tmpl) => renderTemplateCard(tmpl))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Step 1: Pipeline form ── */}
      {currentStep === 1 && (
        <div data-testid="pipeline-form" className="flex flex-col gap-4">
          {/* Note bar */}
          <div className="flex items-center gap-2 px-4 py-2.5 bg-primary/5 border border-primary/20 rounded-[8px]">
            <Info className="w-4 h-4 text-primary shrink-0" />
            <p className="text-[13px] text-primary leading-5">
              {t('dataPipelines.pipelineNameNote')}
            </p>
          </div>

          {/* Simple form */}
          {!isDHIS2 &&
            !isCohis &&
            !isFHIR &&
            !isAPI &&
            !isADHMAT &&
            !isWebFile && (
              <div className="flex flex-col gap-4">
                {selectedTemplateBox}
                {nameField}
                {descriptionField}
              </div>
            )}

          {/* ADHMAT always reads through a saved connection. */}
          {isADHMAT && (
            <div className="flex flex-col gap-4">
              {selectedTemplateBox}
              {nameField}
              {descriptionField}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-3">
                  <label className={labelClass}>
                    {t('connections.picker.label')}
                  </label>
                  <Link
                    href="/pipelines?tab=connections"
                    className="text-[13px] font-medium text-primary hover:underline"
                  >
                    {t('connections.picker.manage')}
                  </Link>
                </div>
                <Dropdown
                  data-testid="adhmat-connection-select"
                  placeholder={t('connections.picker.placeholder')}
                  value={adhmatConnectionId ?? ''}
                  onChange={(value: string) => setAdhmatConnectionId(value)}
                  options={adhmatConnections.map((connection) => ({
                    value: connection.id,
                    label: connection.name,
                    description: connection.summary,
                  }))}
                  emptyMessage={t('connections.picker.noneYet')}
                />
                {adhmatConnection && (
                  <p className="text-[12.5px] text-tremor-content">
                    {t('connections.picker.usingSaved', {
                      name: adhmatConnection.name,
                    })}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* FHIR: a saved connection and what to read from it */}
          {isFHIR && (
            <div
              className="flex flex-col gap-4 overflow-y-auto"
              style={{ maxHeight: '460px' }}
            >
              {selectedTemplateBox}
              {nameField}
              {descriptionField}
              <FhirSourceForm
                connections={fhirConnections}
                value={fhirSource}
                onChange={setFhirSource}
              />
            </div>
          )}

          {/* REST API: a saved connection and what to read from it */}
          {isAPI && (
            <div
              className="flex flex-col gap-4 overflow-y-auto"
              style={{ maxHeight: '460px' }}
            >
              {selectedTemplateBox}
              {nameField}
              {descriptionField}
              <ApiSourceForm
                connections={apiConnections}
                value={apiSource}
                onChange={setApiSource}
              />
            </div>
          )}

          {/* CSV at a web address: a saved connection and its columns */}
          {isWebFile && (
            <div
              className="flex flex-col gap-4 overflow-y-auto"
              style={{ maxHeight: '460px' }}
            >
              {selectedTemplateBox}
              {nameField}
              {descriptionField}
              <WebFileSourceForm
                connections={fileConnections}
                value={fileSource}
                onChange={setFileSource}
              />
            </div>
          )}

          {/* DHIS2 form */}
          {isDHIS2 && (
            <div
              className="flex flex-col gap-4 overflow-y-auto"
              style={{ maxHeight: '460px' }}
            >
              {selectedTemplateBox}
              {nameField}
              {descriptionField}

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-3">
                  <label className={labelClass}>
                    {t('connections.picker.label')}
                  </label>
                  <Link
                    href="/pipelines?tab=connections"
                    className="text-[13px] font-medium text-primary hover:underline"
                  >
                    {t('connections.picker.manage')}
                  </Link>
                </div>
                <Dropdown
                  data-testid="pipeline-connection-select"
                  placeholder={t('connections.picker.placeholder')}
                  value={connectionId}
                  onChange={(value: string) => {
                    setConnectionId(value);
                    setDisabledFields(true);
                    setConnectionAlert(null);
                    setAllResourcesData({
                      organisationUnitLevels: [],
                      dataElements: [],
                    });
                  }}
                  options={[
                    ...dhis2Connections.map((c) => ({
                      value: c.id,
                      label: c.name,
                      description: c.summary,
                    })),
                    {
                      value: MANUAL_CONNECTION,
                      label: t('connections.picker.none'),
                    },
                  ]}
                  emptyMessage={t('connections.picker.noneYet')}
                />
                {savedConnection && (
                  <p className="text-[12.5px] text-tremor-content">
                    {t('connections.picker.usingSaved', {
                      name: savedConnection.name,
                    })}
                  </p>
                )}
              </div>

              {!savedConnection && (
                <>
                  <Input
                    data-testid="pipeline-url-input"
                    type="text"
                    label={t('pipeline.add.urlName')}
                    required
                    value={formData.urlName}
                    placeholder={t('pipeline.add.enterURL')}
                    onChange={(e) =>
                      handleInputChange('urlName', e.target.value)
                    }
                    error={errors.urlName || connexionErrors.urlName}
                  />

                  <Input
                    type="text"
                    label={t('user.username')}
                    required
                    value={formData.userName}
                    placeholder={t('user.enterUserName')}
                    onChange={(e) =>
                      handleInputChange('userName', e.target.value)
                    }
                    error={errors.userName || connexionErrors.userName}
                  />

                  <Input
                    type="password"
                    label={t('user.password')}
                    required
                    value={formData.password}
                    placeholder={t('user.enterPassword')}
                    onChange={(e) =>
                      handleInputChange('password', e.target.value)
                    }
                    error={errors.password || connexionErrors.password}
                  />
                </>
              )}

              <div className="flex justify-center">
                <Button
                  type="button"
                  size="lg"
                  loading={resourcesIsLoading}
                  onClick={onConnexion}
                >
                  {resourcesIsLoading
                    ? t('shared.connecting')
                    : t('shared.testConnection')}
                </Button>
              </div>

              {connectionAlert && (
                <InlineAlert
                  variant={connectionAlert.variant}
                  message={connectionAlert.message}
                  onDismiss={() => setConnectionAlert(null)}
                />
              )}

              <div>
                <label className={labelClass}>
                  {t('pipeline.add.orgUnitLevel')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <Dropdown
                  disabled={disabledFields}
                  placeholder={t('pipeline.add.selectOrgUnit')}
                  value={formData.orgUnitLevel || null}
                  onChange={(value) => handleInputChange('orgUnitLevel', value)}
                  options={allResourcesData.organisationUnitLevels.map(
                    (unit: Unit) => ({
                      value: unit.id,
                      label: t(unit.displayName),
                    })
                  )}
                />
                {errors.orgUnitLevel && (
                  <p className={errorClass}>{errors.orgUnitLevel}</p>
                )}
              </div>

              <div>
                <label className={labelClass}>
                  {t('pipeline.add.period')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <Dropdown
                  disabled={disabledFields}
                  placeholder={t('pipeline.add.selectPeriod')}
                  value={formData.period || null}
                  onChange={(value) => handleInputChange('period', value)}
                  options={periods.map((period: Period) => ({
                    value: period.value,
                    label: t(period.label),
                  }))}
                />
                {errors.period && <p className={errorClass}>{errors.period}</p>}
              </div>

              <div>
                <label className={labelClass}>
                  {t('pipeline.add.dataElements')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <MultiSelect
                  disabled={disabledFields}
                  placeholder={t('pipeline.add.selectDataElements')}
                  value={formData.dataElements}
                  onValueChange={(value: any) =>
                    handleInputChange('dataElements', value)
                  }
                  className="w-full rounded-lg border-gray-300 shadow-sm focus:border-primary focus:ring-primary"
                >
                  {allResourcesData.dataElements.map((unit: Unit) => (
                    <MultiSelectItem key={unit.id} value={unit.id}>
                      {t(unit.displayName)}
                    </MultiSelectItem>
                  ))}
                </MultiSelect>
                {errors.dataElements && (
                  <p className={errorClass}>{errors.dataElements}</p>
                )}
              </div>
            </div>
          )}

          {/* COHIS form */}
          {isCohis && (
            <div
              className="flex flex-col gap-4 overflow-y-auto"
              style={{ maxHeight: '380px' }}
            >
              {selectedTemplateBox}
              {nameField}
              {descriptionField}
              <div className="border-t border-gray-200 pt-4">
                <CohisConnectionForm
                  config={cohisConfig}
                  onConfigChange={setCohisConfig}
                  onTestConnection={async () => {
                    await testCohisConnection(cohisConfig);
                  }}
                  isConnecting={cohisConnecting}
                  isConnected={cohisConnected}
                  validationErrors={cohisValidationErrors}
                  datasets={cohisDatasets}
                  selectedDatasets={selectedCohisDatasets}
                  onDatasetSelect={setSelectedCohisDatasets}
                />
              </div>
            </div>
          )}

          {(isDHIS2 || isFHIR || isAPI || isWebFile) && (
            <div className="border-t border-tremor-border pt-4">
              <TestRunPanel request={testRequest} />
            </div>
          )}
        </div>
      )}
    </EntityModal>
  );
};
