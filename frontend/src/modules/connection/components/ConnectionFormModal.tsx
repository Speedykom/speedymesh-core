import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Check,
  CheckCircle2,
  KeyRound,
  Plug,
  PlugZap,
  User,
  Users,
  Workflow,
} from 'lucide-react';
import { Status } from '@/common/components/ui/Status';
import Modal from '@/common/components/ui/Modal';
import { EntityModal } from '@/common/components/ui/EntityModal';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import CardButton from '@/common/components/ui/CardButton';
import SegmentedControl from '@/common/components/ui/SegmentedControl';
import { DraftBanner } from '@/common/components/ui/DraftBanner';
import { useFormDraft } from '@/common/hooks/use-form-draft';
import {
  useCreateConnectionMutation,
  useGetConnectionTypesQuery,
  useTestConnectionMutation,
  useTestDraftConnectionMutation,
  useUpdateConnectionMutation,
} from '../connection';
import {
  Connection,
  ConnectionField,
  ConnectionScope,
  ConnectionTeam,
  ConnectionTestResult,
  ConnectorType,
} from '../interface';
import {
  buildConnectionDraft,
  worthKeeping,
  type ConnectionDraft,
  healthOf,
  placeholderKeyFor,
  initialValues,
  missingFields,
  Values,
  valuesForFields,
  valuesToSend,
  visibleFields,
} from '../utils/fields';
import {
  hostOf,
  looksLikeAddress,
  testHintFor,
  tidyAddress,
} from '../utils/testHints';
import SourceMark from './SourceMark';
import { nextIsLocked } from '@/common/components/tour/windowLock';
import {
  useTourWindow,
  useTourWindowStep,
} from '@/common/components/tour/useTourWindow';

interface ConnectionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (connection: Connection) => void;
  /** Offered on the "saved" screen of a new connection, when the person may create pipelines. */
  onCreatePipeline?: (connection: Connection) => void;
  teams: ConnectionTeam[];
  /** Edit this connection; omit to create a new one. */
  connection?: Connection | null;
  /** Start a new connection of this type, skipping the type picker. */
  presetType?: string;
  /** Start a new connection like this one (a copy): same settings, but the secrets are asked again. */
  template?: Connection | null;
}

const CATEGORY_ORDER = ['health', 'database', 'api', 'files'];

type StepKey = 'source' | 'details' | 'review';

// What the person must have at hand: the always-required fields, in plain words.
const needsOf = (type: ConnectorType) => {
  const labels = type.fields
    .filter(
      (field) => field.required && field.kind !== 'select' && !field.showIf
    )
    .map((field) => field.label);
  return labels.length > 4 ? [...labels.slice(0, 4), '…'] : labels;
};

const apiMessage = (error: any, fallback: string) =>
  error?.data?.message || fallback;

/**
 * Create or edit a connection as a short guided flow:
 * 1. Source: what to connect to (skipped when editing, or when a type is given).
 * 2. Details: the name and what the source needs.
 * 3. Test and share: check that it works, and choose who can use it.
 */
export default function ConnectionFormModal({
  isOpen,
  onClose,
  onSaved,
  onCreatePipeline,
  teams,
  connection,
  presetType,
  template,
}: ConnectionFormModalProps) {
  const { t } = useTranslation();
  const { data: typeData } = useGetConnectionTypesQuery(undefined, {
    skip: !isOpen,
  });
  const types = useMemo(() => typeData?.types ?? [], [typeData]);

  const [typeKey, setTypeKey] = useState<string | null>(null);
  // The guided tour can show this window, or walk someone through it.
  const tourWindow = useTourWindow('add-data-source');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [values, setValues] = useState<Values>({});
  const [scope, setScope] = useState<ConnectionScope>('user');
  const [teamId, setTeamId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(
    null
  );
  const [testError, setTestError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [visited, setVisited] = useState<Set<number>>(new Set([0]));
  // Anything typed since the form opened. A new connection keeps it as a
  // draft, the way the other creation forms do, so nothing is lost by closing.
  const [dirty, setDirty] = useState(false);
  const draftsEnabled = !connection && !template;
  const { loadDraft, saveDraft, clearDraft } =
    useFormDraft<ConnectionDraft>('connection');
  const [pendingDraft, setPendingDraft] = useState<ConnectionDraft | null>(
    null
  );
  // Values restored from a draft, applied once the source's fields are known.
  const restoredValues = useRef<Values | null>(null);
  // The new connection, once saved: the window then says what to do next.
  const [saved, setSaved] = useState<Connection | null>(null);
  // Until the person edits the name, it follows the address they type.
  const [nameTouched, setNameTouched] = useState(false);
  // Saved secrets the person chose to replace (the others stay as saved).
  const [changingSecrets, setChangingSecrets] = useState<Set<string>>(
    new Set()
  );

  const [createConnection, { isLoading: creating }] =
    useCreateConnectionMutation();
  const [updateConnection, { isLoading: updating }] =
    useUpdateConnectionMutation();
  const [testDraft, { isLoading: testingDraft }] =
    useTestDraftConnectionMutation();
  const [testSaved, { isLoading: testingSaved }] = useTestConnectionMutation();

  const connector: ConnectorType | undefined = types.find(
    (type) => type.type === typeKey
  );

  // Editing, or starting from a given type, has no source step.
  const choosesSource = !connection && !presetType && !template;
  const stepKeys: StepKey[] = choosesSource
    ? ['source', 'details', 'review']
    : ['details', 'review'];
  const stepKey = stepKeys[stepIndex];
  const goTo = (index: number) => {
    setStepIndex(index);
    setVisited((current) => new Set(current).add(index));
  };
  const goToKey = (key: StepKey) => goTo(stepKeys.indexOf(key));

  // (Re)start the form whenever the dialog opens or the type changes.
  useEffect(() => {
    if (!isOpen) return;
    const like = connection ?? template;
    setTypeKey(like?.type ?? presetType ?? null);
    setName(
      connection?.name ??
        (template
          ? t('connections.form.copyName', { name: template.name })
          : '')
    );
    setDescription(like?.description ?? '');
    setScope(like?.scope ?? 'user');
    setTeamId(like?.teamId ?? null);
    setFieldErrors({});
    setTestResult(null);
    setTestError(null);
    setError(null);
    setStepIndex(0);
    setVisited(new Set([0]));
    setDirty(false);
    setSaved(null);
    // A copy keeps the name it was given.
    setNameTouched(!!template);
    setChangingSecrets(new Set());
    // Not re-run when the language changes: it would wipe what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, connection, presetType, template]);

  // A look-only tour goes through the steps of an empty form. The details and
  // the review only exist once a type of source is chosen, so it shows them
  // for the first type on offer. Nothing is saved: no draft is kept while the
  // tour shows the window (see persistDraft).
  useTourWindowStep('add-data-source', isOpen, (step) => {
    if (step > 0 && !typeKey && types[0]) setTypeKey(types[0].type);
    setStepIndex(step);
  });

  useEffect(() => {
    if (connector) {
      setValues({
        ...initialValues(connector.fields, (connection ?? template)?.config),
        ...(restoredValues.current ?? {}),
      });
      restoredValues.current = null;
    }
  }, [connector, connection, template]);

  // An earlier unfinished connection is offered when the window opens.
  useEffect(() => {
    setPendingDraft(isOpen && draftsEnabled ? loadDraft() : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, draftsEnabled]);

  // "DHIS2 - play.dhis2.org": the one thing the person has to invent, offered
  // from the address they are typing.
  const addressField = connector?.fields.find((field) => field.kind === 'url');
  const host = hostOf(addressField ? values[addressField.key] : undefined);
  const suggestedName = connector && host ? `${connector.label} - ${host}` : '';
  useEffect(() => {
    if (connection || template || nameTouched) return;
    setName(suggestedName);
  }, [suggestedName, nameTouched, connection, template]);

  const savedSecrets = connection?.secretsSet ?? [];
  const shown = connector ? visibleFields(connector.fields, values) : [];
  const missing = connector
    ? missingFields(connector.fields, values, savedSecrets)
    : [];
  const detailsValid =
    !!connector && name.trim().length > 0 && missing.length === 0;
  const canSubmit = detailsValid && (scope === 'user' || !!teamId);

  // Plain names of what is still missing, so a greyed-out Next explains itself.
  const stillNeeded = [
    ...(name.trim() ? [] : [t('connections.form.name')]),
    ...(connector
      ? connector.fields
          .filter((field) => missing.includes(field.key))
          .map((field) => field.label)
      : []),
  ];

  const isStepValid = (index: number) => {
    const key = stepKeys[index];
    if (key === 'source') return !!connector;
    if (key === 'details') return detailsValid;
    return canSubmit;
  };

  const setValue = (key: string, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: '' }));
    setTestResult(null);
    setTestError(null);
    setDirty(true);
  };

  const persistDraft = () => {
    if (tourWindow.shown) return;
    // While an earlier draft still waits for the person's choice, the blank
    // form under the banner must not replace it.
    if (!isOpen || !draftsEnabled || pendingDraft || saved || !dirty) return;
    const draft = buildConnectionDraft({
      typeKey,
      name,
      nameTouched,
      description,
      scope,
      teamId,
      values,
      fields: connector?.fields ?? [],
      stepIndex,
    });
    if (worthKeeping(draft)) saveDraft(draft);
  };

  // Autosave while typing, so a refresh or a crash loses nothing either.
  useEffect(() => {
    if (!isOpen || !draftsEnabled || pendingDraft || saved || !dirty) return;
    const id = setTimeout(persistDraft, 600);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isOpen,
    pendingDraft,
    dirty,
    typeKey,
    name,
    nameTouched,
    description,
    scope,
    teamId,
    values,
    stepIndex,
  ]);

  const requestClose = () => {
    persistDraft();
    onClose();
  };

  const continueDraft = () => {
    if (!pendingDraft) return;
    restoredValues.current = pendingDraft.values;
    setValues((current) => ({ ...current, ...pendingDraft.values }));
    setTypeKey(pendingDraft.typeKey);
    setName(pendingDraft.name);
    setNameTouched(pendingDraft.nameTouched);
    setDescription(pendingDraft.description);
    setScope(pendingDraft.scope);
    setTeamId(pendingDraft.teamId);
    const index = Math.min(pendingDraft.stepIndex, stepKeys.length - 1);
    setStepIndex(index);
    setVisited(new Set(Array.from({ length: index + 1 }, (_, i) => i)));
    setDirty(true);
    setPendingDraft(null);
  };

  const discardDraft = () => {
    clearDraft();
    setPendingDraft(null);
  };

  const pickType = (type: string) => {
    const picked = types.find((item) => item.type === type);
    // Anything typed for another source (a secret included) is dropped, so it
    // can neither be sent for this source nor end up in the saved draft.
    setValues((current) =>
      picked ? valuesForFields(current, picked.fields) : {}
    );
    setTypeKey(type);
    setDirty(true);
    goTo(1);
  };

  const runTest = async () => {
    if (!connector) return;
    setError(null);
    setTestError(null);
    setTestResult(null);
    const sent = valuesToSend(connector.fields, values);
    try {
      const result = connection
        ? await testSaved({ id: connection.id, values: sent }).unwrap()
        : await testDraft({ type: connector.type, values: sent }).unwrap();
      setTestResult(result);
    } catch (e: any) {
      if (e?.data?.fields) {
        setFieldErrors(e.data.fields);
        goToKey('details');
      }
      setTestError(apiMessage(e, t('connections.form.testFailed')));
    }
  };

  const submit = async () => {
    if (!connector) return;
    setError(null);
    const payload = {
      name: name.trim(),
      description: description.trim(),
      scope,
      teamId: scope === 'team' ? teamId : null,
      values: valuesToSend(connector.fields, values),
    };
    try {
      const result = connection
        ? await updateConnection({ id: connection.id, ...payload }).unwrap()
        : await createConnection({ ...payload, type: connector.type }).unwrap();
      setDirty(false);
      if (!connection) clearDraft();
      onSaved(result);
      if (connection) onClose();
      else setSaved(result);
    } catch (e: any) {
      if (e?.data?.fields) {
        setFieldErrors(e.data.fields);
        goToKey('details');
      }
      setError(apiMessage(e, t('connections.form.saveFailed')));
    }
  };

  const renderField = (field: ConnectionField, index: number) => {
    const common = {
      id: `connection-field-${field.key}`,
      label: field.label,
      required: field.required,
      hint: field.help || undefined,
      error: fieldErrors[field.key] || undefined,
    };
    if (field.kind === 'select') {
      return (
        <div key={field.key} className="flex flex-col gap-1.5">
          <label
            htmlFor={common.id}
            className="text-[13px] font-medium text-ink"
          >
            {field.label}
          </label>
          <Dropdown
            options={field.options}
            value={values[field.key] || null}
            onChange={(value) => setValue(field.key, value)}
            ariaLabel={field.label}
          />
        </div>
      );
    }
    const keepsSaved = field.secret && savedSecrets.includes(field.key);
    if (keepsSaved && !changingSecrets.has(field.key)) {
      return (
        <div key={field.key} className="flex flex-col gap-1.5">
          <span className="text-[13.5px] font-medium text-gray-700">
            {field.label}
          </span>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-1.5">
            <span className="text-[14px] tracking-widest text-gray-500">
              ••••••••
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setChangingSecrets((current) => new Set(current).add(field.key))
              }
              data-testid={`change-saved-${field.key}`}
            >
              {t('connections.form.changeSaved')}
            </Button>
          </div>
          <p className="text-[12px] text-tremor-content">
            {t('connections.form.savedHidden')}
          </p>
        </div>
      );
    }
    // A web address is tidied when the person leaves the field: spaces out,
    // https:// added, and a plain message if it still is not an address.
    const tidyOnBlur =
      field.kind === 'url'
        ? () => {
            const tidied = tidyAddress(values[field.key]);
            if (tidied !== (values[field.key] ?? ''))
              setValue(field.key, tidied);
            if (tidied && !looksLikeAddress(tidied)) {
              setFieldErrors((current) => ({
                ...current,
                [field.key]: t('connections.form.addressInvalid'),
              }));
            }
          }
        : undefined;
    return (
      <Input
        key={field.key}
        {...common}
        required={field.required && !keepsSaved}
        autoFocus={!connection && index === 0}
        type={
          field.kind === 'password'
            ? 'password'
            : field.kind === 'number'
              ? 'number'
              : 'text'
        }
        autoComplete={field.secret ? 'new-password' : 'off'}
        placeholder={
          keepsSaved
            ? t('connections.form.keepSaved')
            : field.placeholder ||
              (placeholderKeyFor(field.key)
                ? t(placeholderKeyFor(field.key) as string)
                : undefined)
        }
        value={values[field.key] ?? ''}
        onChange={(e) => setValue(field.key, e.target.value)}
        onBlur={tidyOnBlur}
      />
    );
  };

  // ── Step 1: the source ────────────────────────────────────────────────
  const sourceStep = (
    <div className="flex flex-col gap-5" data-testid="connection-source-list">
      {CATEGORY_ORDER.filter((category) =>
        types.some((type) => type.category === category)
      ).map((category) => (
        <div key={category} className="flex flex-col gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-tremor-content">
            {t(`connections.categories.${category}`)}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {types
              .filter((type) => type.category === category)
              .map((type) => (
                <CardButton
                  key={type.type}
                  selected={type.type === typeKey}
                  data-testid={`connection-type-${type.type}`}
                  onClick={() => pickType(type.type)}
                  className="flex items-start gap-3 p-3"
                >
                  <SourceMark type={type.type} />
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold text-ink">
                      {type.label}
                    </span>
                    <span className="block text-[12.5px] text-tremor-content leading-snug">
                      {type.description}
                    </span>
                    {needsOf(type).length > 0 && (
                      <span className="mt-1 block text-[12px] text-muted leading-snug">
                        {t('connections.flow.youllNeed', {
                          fields: needsOf(type).join(', '),
                        })}
                      </span>
                    )}
                  </span>
                </CardButton>
              ))}
          </div>
        </div>
      ))}
    </div>
  );

  // ── Step 2: the details ───────────────────────────────────────────────
  const detailsStep = connector && (
    <div
      className="flex flex-col gap-4"
      data-testid="connection-details"
      onKeyDown={(event) => {
        // Enter in a text field moves on, like pressing Next. Not while the
        // guide has Next locked: a field still has its own card to come.
        const target = event.target as HTMLElement;
        if (
          event.key === 'Enter' &&
          target.tagName === 'INPUT' &&
          detailsValid &&
          !nextIsLocked(target)
        ) {
          event.preventDefault();
          goToKey('review');
        }
      }}
    >
      <div className="flex items-center gap-3 rounded-[10px] bg-gray-50 px-3 py-2.5">
        <SourceMark type={connector.type} />
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-ink">
            {connector.label}
          </p>
          <p className="text-[12.5px] text-tremor-content">
            {connector.description}
          </p>
        </div>
      </div>

      {shown.map((field, index) => renderField(field, index))}
      <Input
        id="connection-name"
        data-testid="connection-name-input"
        label={t('connections.form.name')}
        required
        placeholder={t('connections.form.namePlaceholder')}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setNameTouched(true);
          setDirty(true);
        }}
        hint={
          !connection && !nameTouched && name
            ? t('connections.form.nameSuggested')
            : undefined
        }
        maxLength={120}
      />

      {stillNeeded.length > 0 && (
        <p
          className="text-[12.5px] text-tremor-content"
          data-testid="connection-still-needed"
        >
          {t('connections.form.stillNeeded', {
            fields: stillNeeded.join(', '),
          })}
        </p>
      )}
    </div>
  );

  // ── Step 3: test it and choose who can use it ─────────────────────────
  const scopeOptions = [
    { value: 'user', label: t('connections.scope.onlyMe') },
    ...teams.map((team) => ({
      value: `team:${team.id}`,
      label: t('connections.scope.teamNamed', { team: team.name }),
    })),
  ];
  const scopeValue = scope === 'team' && teamId ? `team:${teamId}` : 'user';
  // A team connection cannot be made personal (the backend refuses it).
  const lockedToTeam = connection?.scope === 'team';
  const chooseScope = (value: string) => {
    setDirty(true);
    if (value === 'user') {
      setScope('user');
      setTeamId(null);
    } else {
      setScope('team');
      setTeamId(value.slice('team:'.length));
    }
  };

  const testing = testingDraft || testingSaved;
  const failureMessage =
    testResult && !testResult.ok ? testResult.message : testError;
  const failure = !!failureMessage;
  // Where this connection stands: only what was just tested counts for a new
  // one, and what was last tested for one being edited.
  const chip: 'success' | 'failed' | 'unknown' = testResult
    ? testResult.ok
      ? 'success'
      : 'failed'
    : testError
      ? 'failed'
      : connection
        ? healthOf(connection.lastTest)
        : 'unknown';
  const failureHint = testHintFor(failureMessage ?? undefined);
  const segmentOptions = scopeOptions.map((option) => ({
    value: option.value,
    disabled: lockedToTeam && option.value === 'user',
    label: (
      <span className="inline-flex items-center gap-1.5">
        {option.value === 'user' ? (
          <User className="h-3.5 w-3.5" aria-hidden />
        ) : (
          <Users className="h-3.5 w-3.5" aria-hidden />
        )}
        {option.label}
      </span>
    ),
  }));
  const reviewStep = connector && (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3 rounded-xl border border-hairline bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <SourceMark type={connector.type} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold text-ink">
              {name.trim()}
            </p>
            <p className="text-[12.5px] text-tremor-content">
              {connector.label}
            </p>
          </div>
          <Status
            status={chip}
            label={t(
              chip === 'success'
                ? 'connections.status.connected'
                : chip === 'failed'
                  ? 'connections.status.failing'
                  : 'connections.status.notTested'
            )}
          />
          <Button
            variant="neutral"
            icon={PlugZap}
            onClick={runTest}
            loading={testing}
            disabled={!detailsValid}
            data-testid="connection-test-button"
          >
            {t('connections.actions.test')}
          </Button>
        </div>
        {testing ? (
          <div role="status" className="flex flex-col gap-1.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-hairline">
              <div className="h-full w-full animate-pulse rounded-full bg-primary/50" />
            </div>
            <p className="text-[12.5px] text-tremor-content">
              {t('connections.form.testing')}
            </p>
          </div>
        ) : testResult ? (
          <InlineAlert
            variant={testResult.ok ? 'success' : 'error'}
            message={testResult.message}
            data-testid="connection-test-result"
          />
        ) : testError ? (
          <InlineAlert variant="error" message={testError} />
        ) : (
          <p className="text-[12.5px] text-tremor-content">
            {t('connections.form.testHint')}
          </p>
        )}
        {failure && !testing && (
          <div className="flex flex-col gap-2 rounded-[10px] bg-gray-50 px-3 py-2.5">
            {failureHint && (
              <p className="text-[12.5px] text-ink">
                <span className="font-semibold">
                  {t('connections.form.tryTitle')}
                </span>{' '}
                {t(`connections.form.tryHints.${failureHint}`)}
              </p>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => goToKey('details')}
              className="self-start"
            >
              {t('connections.form.fixDetails')}
            </Button>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2" data-testid="connection-scope">
        <p className="text-[13px] font-medium text-ink">
          {t('connections.form.whoCanUse')}
        </p>
        {scopeOptions.length <= 3 ? (
          <SegmentedControl
            aria-label={t('connections.form.whoCanUse')}
            value={scopeValue}
            options={segmentOptions}
            onChange={chooseScope}
            className="self-start"
          />
        ) : (
          <Dropdown
            options={scopeOptions}
            value={scopeValue}
            onChange={chooseScope}
            ariaLabel={t('connections.form.whoCanUse')}
          />
        )}
        <p className="text-[12.5px] text-tremor-content">
          {scope === 'team'
            ? t('connections.form.teamHint')
            : t('connections.form.personalHint')}
        </p>
      </section>

      <Textarea
        id="connection-description"
        data-testid="connection-description-input"
        label={t('connections.form.description')}
        placeholder={t('connections.form.descriptionPlaceholder')}
        value={description}
        onChange={(e) => {
          setDescription(e.target.value);
          setDirty(true);
        }}
        rows={2}
      />
    </div>
  );

  const stepContent: Record<StepKey, React.ReactNode> = {
    source: sourceStep,
    details: detailsStep,
    review: reviewStep,
  };

  const stepMeta: Record<
    StepKey,
    {
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      title: string;
      subtitle: string;
    }
  > = {
    source: {
      label: t('connections.flow.source.label'),
      icon: Plug,
      title: t('connections.flow.source.title'),
      subtitle: t('connections.form.chooseTypeSubtitle'),
    },
    details: {
      label: t('connections.flow.details.label'),
      icon: KeyRound,
      title: t('connections.flow.details.title'),
      subtitle: t('connections.flow.details.subtitle'),
    },
    review: {
      label: t('connections.flow.review.label'),
      icon: CheckCircle2,
      title: t('connections.flow.review.title'),
      subtitle: t('connections.flow.review.subtitle'),
    },
  };

  const finish = (createPipeline: boolean) => {
    const created = saved;
    onClose();
    if (createPipeline && created && onCreatePipeline)
      onCreatePipeline(created);
  };

  if (saved) {
    const savedHint =
      saved.lastTest.ok === false ? testHintFor(saved.lastTest.message) : null;
    return (
      <Modal
        isOpen={isOpen}
        onClose={() => finish(false)}
        title={t('connections.flow.saved.title')}
        maxWidth="520px"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-50">
            <CheckCircle2 className="h-7 w-7 text-primary" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-ink">{saved.name}</p>
            <p className="text-[12.5px] text-tremor-content">
              {saved.typeLabel}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-3">
          {saved.lastTest.ok === true && (
            <InlineAlert variant="success" message={saved.lastTest.message} />
          )}
          {saved.lastTest.ok === false && (
            <>
              <InlineAlert variant="error" message={saved.lastTest.message} />
              <p className="text-[12.5px] text-ink">
                {t('connections.flow.saved.failing')}
                {savedHint && (
                  <>
                    {' '}
                    <span className="font-semibold">
                      {t('connections.form.tryTitle')}
                    </span>{' '}
                    {t(`connections.form.tryHints.${savedHint}`)}
                  </>
                )}
              </p>
            </>
          )}
          {saved.lastTest.ok === null && (
            <p className="text-[12.5px] text-tremor-content">
              {t('connections.flow.saved.untested')}
            </p>
          )}
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {onCreatePipeline && (
            <CardButton
              onClick={() => finish(true)}
              className="flex flex-col gap-1.5 p-4"
              data-testid="connection-saved-create-pipeline"
            >
              <Workflow className="h-5 w-5 text-primary" aria-hidden />
              <span className="text-[14px] font-semibold text-ink">
                {t('connections.flow.saved.createPipeline')}
              </span>
              <span className="text-[12.5px] text-tremor-content">
                {t('connections.flow.saved.createPipelineHint')}
              </span>
            </CardButton>
          )}
          <CardButton
            onClick={() => finish(false)}
            className="flex flex-col gap-1.5 p-4"
            data-testid="connection-saved-done"
          >
            <Check className="h-5 w-5 text-primary" aria-hidden />
            <span className="text-[14px] font-semibold text-ink">
              {t('connections.flow.saved.done')}
            </span>
            <span className="text-[12.5px] text-tremor-content">
              {t('connections.flow.saved.doneHint')}
            </span>
          </CardButton>
        </div>
      </Modal>
    );
  }

  return (
    <>
      <EntityModal
        isOpen={isOpen}
        onClose={requestClose}
        title={
          connection
            ? t('connections.form.editTitle', { name: connection.name })
            : t('connections.form.newTitle')
        }
        size="sm"
        steps={stepKeys.map((key) => stepMeta[key])}
        currentStep={stepIndex}
        visitedSteps={visited}
        isStepValid={isStepValid}
        onStepClick={goTo}
        onPrevious={() => goTo(Math.max(0, stepIndex - 1))}
        onNext={() => goTo(Math.min(stepKeys.length - 1, stepIndex + 1))}
        onSubmit={submit}
        cancelLabel={t('buttons.cancel')}
        previousLabel={t('buttons.back')}
        nextLabel={t('buttons.next')}
        submitLabel={
          connection
            ? t('connections.form.saveChanges')
            : t('connections.form.save')
        }
        isSubmitDisabled={!canSubmit}
        isSubmitting={creating || updating}
        error={error}
        data-testid="connection-form-modal"
        dockedForTour={tourWindow.docked}
        submitTestId="connection-save-button"
      >
        {pendingDraft && (
          <>
            <DraftBanner
              onContinue={continueDraft}
              onDiscard={discardDraft}
              testId="connection-draft-banner"
            />
            {pendingDraft.hadSecrets && (
              <p className="-mt-2 mb-4 text-[12.5px] text-tremor-content">
                {t('connections.form.draftPasswords')}
              </p>
            )}
          </>
        )}
        {stepContent[stepKey]}
      </EntityModal>
    </>
  );
}
