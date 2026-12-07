import { useId, useState, type FormEvent } from 'react';

import {
  AI_API_KEY_MAX_LENGTH,
  AI_DEFAULT_MODELS,
  AI_MODEL_MAX_LENGTH,
  AI_OFFICIAL_BASE_URLS,
  CompanyAiProvider,
  UpdateAiSettingsRequest,
  type AdminAiSettingsResponse,
} from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { SectionHeader } from '@/components/section-header';
import { StatusPill } from '@/components/status-pill';
import { SurfaceCard } from '@/components/surface-card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { companyAiProviderLabels } from '@/features/ai/labels';
import {
  useAdminAiSettings,
  useDeleteAdminAiSettings,
  useUpdateAdminAiSettings,
} from '@/features/ai/queries';
import { ApiRequestError } from '@/lib/api/client';
import { messageForError } from '@/lib/error-messages';
import { type FieldErrors, validate } from '@/lib/validate';

type Field = 'model' | 'customBaseUrl' | 'apiKey';

// The API answers in English; each field gets its message here.
const FIELD_MESSAGES: Record<Field, string> = {
  model: 'Informe o modelo usando letras, números e . _ : / @ -.',
  customBaseUrl:
    'Use um endereço https:// público, sem usuário, senha ou parâmetros. Endereços locais ou de rede interna não são aceitos.',
  apiKey: 'Informe a chave de API do provedor, sem espaços.',
};

function localize(errors: FieldErrors): FieldErrors {
  const localized: FieldErrors = {};
  for (const field of Object.keys(errors)) {
    localized[field] = field in FIELD_MESSAGES ? FIELD_MESSAGES[field as Field] : errors[field];
  }
  return localized;
}

export function AiSettingsAdminPage() {
  const settings = useAdminAiSettings();
  // Kept here: the form remounts on every saved version, and the notice must outlive that.
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="consumer-stack staff-admin">
      <PageHeader
        backLink={{ to: '/administracao', label: 'Administração' }}
        title="Inteligência artificial"
        description="Escolha o provedor e o modelo usados nas sugestões de IA e informe a chave de API da empresa. Sem essa configuração, a empresa não usa IA."
      />

      {settings.isPending && (
        <SkeletonGroup className="flex flex-col gap-4">
          <Skeleton className="h-64 w-full" />
        </SkeletonGroup>
      )}

      {settings.isError && (
        <QueryError
          message={messageForError(
            settings.error,
            'Não foi possível carregar a configuração de IA. Use o botão Tentar de novo.',
          )}
          onRetry={() => void settings.refetch()}
        />
      )}

      {settings.isSuccess && (
        // Remounted on every saved version, so the form starts from what was saved.
        <AiSettingsForm
          key={settings.data.version ?? 'new'}
          data={settings.data}
          notice={notice}
          onNotice={setNotice}
          onReload={() => void settings.refetch()}
        />
      )}
    </div>
  );
}

function AiSettingsForm({
  data,
  notice,
  onNotice,
  onReload,
}: {
  data: AdminAiSettingsResponse;
  notice: string | null;
  onNotice: (notice: string | null) => void;
  onReload: () => void;
}) {
  const id = useId();
  const update = useUpdateAdminAiSettings();
  const remove = useDeleteAdminAiSettings();

  const [enabled, setEnabled] = useState(data.enabled);
  const [provider, setProvider] = useState<CompanyAiProvider>(data.provider ?? 'openai');
  const [model, setModel] = useState(data.model ?? AI_DEFAULT_MODELS[data.provider ?? 'openai']);
  const [useCustomUrl, setUseCustomUrl] = useState(data.customBaseUrl !== null);
  const [customBaseUrl, setCustomBaseUrl] = useState(data.customBaseUrl ?? '');
  const [apiKey, setApiKey] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);

  // The API keeps the stored key only while provider and endpoint stay the same.
  const endpoint = useCustomUrl ? customBaseUrl.trim().replace(/\/+$/, '') : null;
  const keyKept =
    data.keyConfigured && data.provider === provider && data.customBaseUrl === endpoint;
  const busy = update.isPending || remove.isPending;

  function touched() {
    onNotice(null);
    setFormError(null);
    setConflict(false);
  }

  function changeProvider(next: CompanyAiProvider) {
    // Follow the new provider's default unless the administrator typed a model of their own.
    if (model.trim() === '' || model === AI_DEFAULT_MODELS[provider]) {
      setModel(AI_DEFAULT_MODELS[next]);
    }
    setProvider(next);
    touched();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const body = {
      enabled,
      provider,
      model: model.trim(),
      customBaseUrl: useCustomUrl ? customBaseUrl.trim() : null,
      ...(apiKey.trim() === '' ? {} : { apiKey: apiKey.trim() }),
      // The version read with the form, so a change saved elsewhere meanwhile is refused.
      ...(data.version === null ? {} : { version: data.version }),
    };
    const result = validate(UpdateAiSettingsRequest, body);
    const missingKey = (enabled || data.keyConfigured) && !keyKept && body.apiKey === undefined;
    if (result.errors || missingKey) {
      setErrors(localize({ ...result.errors, ...(missingKey ? { apiKey: 'required' } : {}) }));
      return;
    }
    setErrors({});
    touched();
    update.mutate(result.data, {
      onSuccess: () => onNotice('Configuração de IA salva.'),
      onError: (error) => {
        const isConflict = error instanceof ApiRequestError && error.status === 409;
        const isVersion = isConflict && error.code === 'VERSION_CONFLICT';
        setConflict(isVersion);
        if (error instanceof ApiRequestError && Object.keys(error.fieldErrors).length > 0) {
          setErrors(localize(error.fieldErrors));
        }
        setFormError(
          isVersion
            ? 'Outra pessoa alterou a configuração de IA antes de você. Recarregue os dados e tente de novo.'
            : isConflict
              ? 'Este servidor não está preparado para guardar chaves de API. Fale com a equipe técnica.'
              : messageForError(
                  error,
                  'Não foi possível salvar a configuração de IA. Tente de novo.',
                ),
        );
      },
    });
  }

  function removeSettings() {
    remove.mutate(undefined, {
      onSuccess: () => onNotice('Configuração de IA removida. A empresa não usa mais IA.'),
      onError: (error) =>
        setFormError(
          messageForError(error, 'Não foi possível remover a configuração de IA. Tente de novo.'),
        ),
    });
  }

  const fieldError = (field: Field) =>
    errors[field] ? (
      <p id={`${id}-${field}-error`} role="alert" className="text-sm text-destructive">
        {errors[field]}
      </p>
    ) : null;
  const describedBy = (field: Field, help: string) =>
    [help, errors[field] ? `${id}-${field}-error` : null].filter(Boolean).join(' ');

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      {!data.keyStorageAvailable && (
        <Alert>
          <AlertDescription>
            Este servidor ainda não está preparado para guardar chaves de API com segurança. Peça à
            equipe técnica para configurar a chave de criptografia (AI_SECRETS_KEY).
          </AlertDescription>
        </Alert>
      )}

      {formError && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{formError}</span>
            {conflict && (
              <Button type="button" variant="outline" size="sm" onClick={onReload}>
                Recarregar dados
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-(--radius-control) border border-(--status-success-border) bg-(--status-success-bg) px-4 py-3 text-sm text-(--status-success-ink)"
        >
          {notice}
        </div>
      )}

      <SurfaceCard as="section" padding="lg">
        <SectionHeader
          title="Provedor"
          description="As chamadas usam a conta da empresa no provedor e são cobradas por ele. Antes de sair do sistema, os textos são anonimizados: CPF, CNPJ, e-mails, telefones e nomes conhecidos são retirados."
          bordered
          action={
            <StatusPill tone={enabled ? 'success' : 'neutral'}>
              {enabled ? 'Ativa' : 'Desativada'}
            </StatusPill>
          }
        />
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <Switch
              id={`${id}-enabled`}
              checked={enabled}
              onCheckedChange={(checked) => {
                setEnabled(checked);
                touched();
              }}
            />
            <Label htmlFor={`${id}-enabled`}>Usar sugestões de IA</Label>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor={`${id}-provider`}>Provedor</Label>
              <NativeSelect
                id={`${id}-provider`}
                className="w-full"
                value={provider}
                onChange={(event) => changeProvider(CompanyAiProvider.parse(event.target.value))}
              >
                {CompanyAiProvider.options.map((option) => (
                  <NativeSelectOption key={option} value={option}>
                    {companyAiProviderLabels[option]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>

            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor={`${id}-model`}>Modelo</Label>
              <Input
                id={`${id}-model`}
                value={model}
                maxLength={AI_MODEL_MAX_LENGTH}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={errors.model ? true : undefined}
                aria-describedby={describedBy('model', `${id}-model-help`)}
                onChange={(event) => {
                  setModel(event.target.value);
                  touched();
                }}
              />
              <p id={`${id}-model-help`} className="text-sm text-muted-foreground">
                Sugestão para {companyAiProviderLabels[provider]}: {AI_DEFAULT_MODELS[provider]}.
              </p>
              {fieldError('model')}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <Switch
                id={`${id}-custom`}
                checked={useCustomUrl}
                onCheckedChange={(checked) => {
                  setUseCustomUrl(checked);
                  touched();
                }}
              />
              <Label htmlFor={`${id}-custom`}>Usar endereço personalizado</Label>
            </div>
            {useCustomUrl ? (
              <div className="flex max-w-2xl flex-col gap-1.5">
                <Label htmlFor={`${id}-url`}>Endereço da API</Label>
                <Input
                  id={`${id}-url`}
                  type="url"
                  value={customBaseUrl}
                  maxLength={500}
                  placeholder="https://"
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={errors.customBaseUrl ? true : undefined}
                  aria-describedby={describedBy('customBaseUrl', `${id}-url-help`)}
                  onChange={(event) => {
                    setCustomBaseUrl(event.target.value);
                    touched();
                  }}
                />
                <p id={`${id}-url-help`} className="text-sm text-muted-foreground">
                  Para serviços compatíveis com a API de {companyAiProviderLabels[provider]}, como
                  um gateway próprio. Só endereços https:// públicos são aceitos.
                </p>
                {fieldError('customBaseUrl')}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Endereço oficial:{' '}
                <span className="font-mono break-all">{AI_OFFICIAL_BASE_URLS[provider]}</span>
              </p>
            )}
          </div>

          <div className="flex max-w-2xl flex-col gap-1.5">
            <Label htmlFor={`${id}-key`}>Chave de API</Label>
            <Input
              id={`${id}-key`}
              type="password"
              value={apiKey}
              maxLength={AI_API_KEY_MAX_LENGTH}
              autoComplete="off"
              spellCheck={false}
              disabled={!data.keyStorageAvailable}
              aria-invalid={errors.apiKey ? true : undefined}
              aria-describedby={describedBy('apiKey', `${id}-key-help`)}
              onChange={(event) => {
                setApiKey(event.target.value);
                touched();
              }}
            />
            <p id={`${id}-key-help`} className="text-sm text-muted-foreground">
              {keyKept
                ? `Há uma chave salva terminada em ${data.keyHint ?? '????'}. Deixe em branco para mantê-la.`
                : data.keyConfigured
                  ? 'Você mudou o provedor ou o endereço: informe a chave de novo.'
                  : 'A chave é guardada criptografada e nunca é exibida de novo.'}
            </p>
            {fieldError('apiKey')}
          </div>
        </div>
      </SurfaceCard>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--border-subtle) pt-4">
        <div className="flex flex-wrap items-center gap-3">
          {data.version !== null &&
            (confirmingRemoval ? (
              <>
                <span className="text-sm font-medium">
                  Remover a configuração e apagar a chave?
                </span>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  onClick={removeSettings}
                >
                  {remove.isPending ? 'Removendo…' : 'Sim, remover'}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setConfirmingRemoval(false)}>
                  Cancelar
                </Button>
              </>
            ) : (
              <Button type="button" variant="outline" onClick={() => setConfirmingRemoval(true)}>
                Remover configuração
              </Button>
            ))}
        </div>
        <Button type="submit" disabled={busy}>
          {update.isPending ? 'Salvando…' : 'Salvar configuração'}
        </Button>
      </div>
    </form>
  );
}
