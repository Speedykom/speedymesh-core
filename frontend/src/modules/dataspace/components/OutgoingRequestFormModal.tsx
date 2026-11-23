import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { useGetCurrentUserTeamsQuery } from '@/modules/user/user';
import {
  useCreateOutgoingRequestMutation,
  useUpdateOutgoingRequestMutation,
  type ApiOutgoingRequest,
  type ApiOutgoingRequestInput,
} from '../dataspace-api';
import {
  classifyOutgoingError,
  isAssetId,
  isPublisherDid,
  NOTE_MAX_LENGTH,
  outgoingErrorMessageKey,
  PURPOSE_MAX_LENGTH,
} from '../outgoing-requests';

type Field = 'team_id' | 'publisher_did' | 'asset_id' | 'purpose' | 'note';

const EMPTY: Required<ApiOutgoingRequestInput> = {
  team_id: '',
  publisher_did: '',
  asset_id: '',
  purpose: '',
  note: '',
};

function valuesOf(
  draft: ApiOutgoingRequest | null
): Required<ApiOutgoingRequestInput> {
  if (!draft) return EMPTY;
  return {
    team_id: draft.team_id,
    publisher_did: draft.publisher_did,
    asset_id: draft.asset_id,
    purpose: draft.purpose,
    note: draft.note,
  };
}

// The same checks the backend makes, so a typo is pointed at before sending.
// Each value is a translation key.
function validate(
  values: Required<ApiOutgoingRequestInput>
): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  const required = 'dataspace.outgoingRequests.fieldErrors.required';
  if (!values.team_id) errors.team_id = required;
  if (!values.publisher_did.trim()) errors.publisher_did = required;
  else if (!isPublisherDid(values.publisher_did.trim())) {
    errors.publisher_did =
      'dataspace.outgoingRequests.fieldErrors.publisherDid';
  }
  if (!values.asset_id.trim()) errors.asset_id = required;
  else if (!isAssetId(values.asset_id.trim())) {
    errors.asset_id = 'dataspace.outgoingRequests.fieldErrors.assetId';
  }
  if (!values.purpose.trim()) errors.purpose = required;
  return errors;
}

interface OutgoingRequestFormModalProps {
  isOpen: boolean;
  // The draft being edited, or null for a new request.
  draft: ApiOutgoingRequest | null;
  onClose: () => void;
  onSaved: (request: ApiOutgoingRequest, created: boolean) => void;
}

// Drafts a new request, or edits a draft (SPEED-1470). Only a dataspace_user
// opens it; a draft is its author's alone until a manager sends it.
export function OutgoingRequestFormModal({
  isOpen,
  draft,
  onClose,
  onSaved,
}: OutgoingRequestFormModalProps) {
  const { t } = useTranslation();
  const { data: teamsData, isLoading: teamsLoading } =
    useGetCurrentUserTeamsQuery(undefined, { skip: !isOpen });
  const [createRequest] = useCreateOutgoingRequestMutation();
  const [updateRequest] = useUpdateOutgoingRequestMutation();

  const [values, setValues] = useState(() => valuesOf(draft));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setValues(valuesOf(draft));
      setErrors({});
      setFormError(null);
    }
  }, [isOpen, draft]);

  const teams = teamsData?.teams ?? [];

  // A single team is the only answer, so it is chosen for the person.
  const onlyTeamId = teams.length === 1 ? teams[0].id : undefined;
  useEffect(() => {
    if (isOpen && !draft && onlyTeamId && !values.team_id) {
      setValues((v) => ({ ...v, team_id: onlyTeamId }));
    }
  }, [isOpen, draft, onlyTeamId, values.team_id]);

  const set = (field: Field, value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const submit = async () => {
    const trimmed = {
      team_id: values.team_id,
      publisher_did: values.publisher_did.trim(),
      asset_id: values.asset_id.trim(),
      purpose: values.purpose.trim(),
      note: values.note.trim(),
    };
    const found = validate(trimmed);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      if (draft) {
        // Only what changed goes back: the backend records which fields an
        // edit touched.
        const original = valuesOf(draft);
        const changes = Object.fromEntries(
          (Object.keys(trimmed) as Field[])
            .filter((field) => trimmed[field] !== original[field])
            .map((field) => [field, trimmed[field]])
        ) as Partial<ApiOutgoingRequestInput>;
        if (Object.keys(changes).length === 0) {
          onClose();
          return;
        }
        const saved = await updateRequest({ id: draft.id, changes }).unwrap();
        onSaved(saved, false);
      } else {
        const saved = await createRequest(trimmed).unwrap();
        onSaved(saved, true);
      }
    } catch (error) {
      const refused = classifyOutgoingError(error);
      if (refused.kind === 'fields') {
        setErrors(refused.fieldErrors as Partial<Record<Field, string>>);
      }
      setFormError(t(outgoingErrorMessageKey(refused)));
    } finally {
      setSaving(false);
    }
  };

  const fieldError = (field: Field) =>
    errors[field] ? t(errors[field] as string) : undefined;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="600px"
      title={t(
        draft
          ? 'dataspace.outgoingRequests.form.editTitle'
          : 'dataspace.outgoingRequests.form.createTitle'
      )}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="neutral" onClick={onClose} disabled={saving}>
            {t('dataspace.outgoingRequests.form.cancel')}
          </Button>
          <Button variant="primary" onClick={submit} disabled={saving}>
            {saving
              ? t('dataspace.outgoingRequests.form.saving')
              : draft
                ? t('dataspace.outgoingRequests.form.save')
                : t('dataspace.outgoingRequests.form.create')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <p className="text-sm text-gray-600 leading-relaxed">
          {t('dataspace.outgoingRequests.form.intro')}
        </p>

        {formError && <InlineAlert variant="error" message={formError} />}

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-gray-700">
            {t('dataspace.outgoingRequests.form.teamLabel')}
            <span className="text-red-500"> *</span>
          </span>
          {!teamsLoading && teams.length === 0 ? (
            <p className="text-sm text-gray-500">
              {t('dataspace.outgoingRequests.form.noTeams')}
            </p>
          ) : (
            <Dropdown
              ariaLabel={t('dataspace.outgoingRequests.form.teamLabel')}
              options={teams.map((team) => ({
                value: team.id,
                label: team.name,
              }))}
              value={values.team_id || null}
              onChange={(value) => set('team_id', value)}
              placeholder={t('dataspace.outgoingRequests.form.teamPlaceholder')}
              loading={teamsLoading}
            />
          )}
          <span
            className={`text-xs ${errors.team_id ? 'text-red-600' : 'text-gray-500'}`}
          >
            {fieldError('team_id') ??
              t('dataspace.outgoingRequests.form.teamHint')}
          </span>
        </div>

        <Input
          label={t('dataspace.outgoingRequests.form.publisherLabel')}
          required
          value={values.publisher_did}
          onChange={(e) => set('publisher_did', e.target.value)}
          placeholder={t(
            'dataspace.outgoingRequests.form.publisherPlaceholder'
          )}
          hint={t('dataspace.outgoingRequests.form.publisherHint')}
          error={fieldError('publisher_did')}
          maxLength={512}
          inputClassName="font-mono"
        />

        <Input
          label={t('dataspace.outgoingRequests.form.assetLabel')}
          required
          value={values.asset_id}
          onChange={(e) => set('asset_id', e.target.value)}
          placeholder={t('dataspace.outgoingRequests.form.assetPlaceholder')}
          hint={t('dataspace.outgoingRequests.form.assetHint')}
          error={fieldError('asset_id')}
          maxLength={512}
          inputClassName="font-mono"
        />

        <Textarea
          label={t('dataspace.outgoingRequests.form.purposeLabel')}
          required
          value={values.purpose}
          onChange={(e) => set('purpose', e.target.value)}
          placeholder={t('dataspace.outgoingRequests.form.purposePlaceholder')}
          hint={t('dataspace.outgoingRequests.form.purposeHint')}
          error={fieldError('purpose')}
          maxLength={PURPOSE_MAX_LENGTH}
          showCharCount
          rows={3}
        />

        <Textarea
          label={t('dataspace.outgoingRequests.form.noteLabel')}
          value={values.note}
          onChange={(e) => set('note', e.target.value)}
          placeholder={t('dataspace.outgoingRequests.form.notePlaceholder')}
          error={fieldError('note')}
          maxLength={NOTE_MAX_LENGTH}
          rows={3}
        />
      </div>
    </Modal>
  );
}
