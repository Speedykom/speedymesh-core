import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, PlugZap } from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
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
  initialValues,
  missingFields,
  Values,
  valuesToSend,
  visibleFields,
} from '../utils/fields';
import SourceMark from './SourceMark';

interface ConnectionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (connection: Connection) => void;
  teams: ConnectionTeam[];
  /** Edit this connection; omit to create a new one. */
  connection?: Connection | null;
  /** Start a new connection of this type, skipping the type picker. */
  presetType?: string;
}

const CATEGORY_ORDER = ['health', 'database', 'api', 'files'];

const apiMessage = (error: any, fallback: string) =>
  error?.data?.message || fallback;

export default function ConnectionFormModal({
  isOpen,
  onClose,
  onSaved,
  teams,
  connection,
  presetType,
}: ConnectionFormModalProps) {
  const { t } = useTranslation();
  const { data: typeData } = useGetConnectionTypesQuery(undefined, {
    skip: !isOpen,
  });
  const types = useMemo(() => typeData?.types ?? [], [typeData]);

  const [typeKey, setTypeKey] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [values, setValues] = useState<Values>({});
  const [scope, setScope] = useState<ConnectionScope>('user');
  const [teamId, setTeamId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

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

  // (Re)start the form whenever the dialog opens or the type changes.
  useEffect(() => {
    if (!isOpen) return;
    setTypeKey(connection?.type ?? presetType ?? null);
    setName(connection?.name ?? '');
    setDescription(connection?.description ?? '');
    setScope(connection?.scope ?? 'user');
    setTeamId(connection?.teamId ?? null);
    setFieldErrors({});
    setTestResult(null);
    setError(null);
  }, [isOpen, connection, presetType]);

  useEffect(() => {
    if (connector)
      setValues(initialValues(connector.fields, connection?.config));
  }, [connector, connection]);

  const savedSecrets = connection?.secretsSet ?? [];
  const shown = connector ? visibleFields(connector.fields, values) : [];
  const missing = connector
    ? missingFields(connector.fields, values, savedSecrets)
    : [];
  const canSubmit =
    !!connector &&
    name.trim().length > 0 &&
    missing.length === 0 &&
    (scope === 'user' || !!teamId);

  const setValue = (key: string, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: '' }));
    setTestResult(null);
  };

  const runTest = async () => {
    if (!connector) return;
    setError(null);
    setTestResult(null);
    const sent = valuesToSend(connector.fields, values);
    try {
      const result = connection
        ? await testSaved({ id: connection.id, values: sent }).unwrap()
        : await testDraft({ type: connector.type, values: sent }).unwrap();
      setTestResult(result);
    } catch (e: any) {
      if (e?.data?.fields) setFieldErrors(e.data.fields);
      setError(apiMessage(e, t('connections.form.testFailed')));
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
      const saved = connection
        ? await updateConnection({ id: connection.id, ...payload }).unwrap()
        : await createConnection({ ...payload, type: connector.type }).unwrap();
      onSaved(saved);
    } catch (e: any) {
      if (e?.data?.fields) setFieldErrors(e.data.fields);
      setError(apiMessage(e, t('connections.form.saveFailed')));
    }
  };

  const renderField = (field: ConnectionField) => {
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
    return (
      <Input
        key={field.key}
        {...common}
        required={field.required && !keepsSaved}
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
            : field.placeholder || undefined
        }
        value={values[field.key] ?? ''}
        onChange={(e) => setValue(field.key, e.target.value)}
      />
    );
  };

  const typePicker = (
    <div className="flex flex-col gap-5">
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
                <button
                  key={type.type}
                  type="button"
                  data-testid={`connection-type-${type.type}`}
                  onClick={() => setTypeKey(type.type)}
                  className="flex items-start gap-3 rounded-[10px] border border-tremor-border p-3 text-left transition-colors hover:border-primary hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <SourceMark type={type.type} />
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold text-ink">
                      {type.label}
                    </span>
                    <span className="block text-[12.5px] text-tremor-content leading-snug">
                      {type.description}
                    </span>
                  </span>
                </button>
              ))}
          </div>
        </div>
      ))}
    </div>
  );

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

  const form = connector && (
    <div className="flex flex-col gap-4">
      {!connection && !presetType && (
        <button
          type="button"
          onClick={() => setTypeKey(null)}
          className="flex items-center gap-1.5 self-start text-[13px] font-medium text-primary hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('connections.form.otherType')}
        </button>
      )}
      <div className="flex items-center gap-3">
        <SourceMark type={connector.type} />
        <div>
          <p className="text-[15px] font-semibold text-ink">
            {connector.label}
          </p>
          <p className="text-[12.5px] text-tremor-content">
            {connector.description}
          </p>
        </div>
      </div>

      <Input
        id="connection-name"
        label={t('connections.form.name')}
        required
        placeholder={t('connections.form.namePlaceholder')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={120}
      />
      <Textarea
        id="connection-description"
        label={t('connections.form.description')}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        rows={2}
      />

      {shown.map(renderField)}

      <div className="flex flex-col gap-2">
        <p className="text-[13px] font-medium text-ink">
          {t('connections.form.whoCanUse')}
        </p>
        <div className="flex flex-wrap gap-2" role="radiogroup">
          {scopeOptions.map((option) => {
            const selected = option.value === scopeValue;
            const disabled = lockedToTeam && option.value === 'user';
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={disabled}
                onClick={() => {
                  if (option.value === 'user') {
                    setScope('user');
                    setTeamId(null);
                  } else {
                    setScope('team');
                    setTeamId(option.value.slice('team:'.length));
                  }
                }}
                className={[
                  'rounded-[8px] border px-3 py-1.5 text-[13px] transition-colors',
                  selected
                    ? 'border-primary bg-primary-50 font-semibold text-primary'
                    : 'border-tremor-border text-ink hover:border-primary/50',
                  disabled ? 'cursor-not-allowed opacity-50' : '',
                ].join(' ')}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <p className="text-[12.5px] text-tremor-content">
          {scope === 'team'
            ? t('connections.form.teamHint')
            : t('connections.form.personalHint')}
        </p>
      </div>

      {testResult && (
        <InlineAlert
          variant={testResult.ok ? 'success' : 'error'}
          message={testResult.message}
          data-testid="connection-test-result"
        />
      )}
      {error && <InlineAlert variant="error" message={error} />}
    </div>
  );

  const footer = connector ? (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      <Button
        variant="neutral"
        icon={PlugZap}
        onClick={runTest}
        loading={testingDraft || testingSaved}
        disabled={missing.length > 0}
        data-testid="connection-test-button"
      >
        {t('connections.actions.test')}
      </Button>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('buttons.cancel')}
        </Button>
        <Button
          variant="primary"
          onClick={submit}
          loading={creating || updating}
          disabled={!canSubmit}
          data-testid="connection-save-button"
        >
          {connection
            ? t('connections.form.saveChanges')
            : t('connections.form.save')}
        </Button>
      </div>
    </div>
  ) : undefined;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        connection
          ? t('connections.form.editTitle', { name: connection.name })
          : t('connections.form.newTitle')
      }
      subtitle={
        connector ? undefined : t('connections.form.chooseTypeSubtitle')
      }
      maxWidth="640px"
      footer={footer}
    >
      {connector ? form : typePicker}
    </Modal>
  );
}
