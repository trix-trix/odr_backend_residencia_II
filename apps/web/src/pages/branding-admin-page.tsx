import { useState, type FormEvent } from 'react';

import {
  BRANDING_SUPPORT_CHANNELS_MAX_LENGTH,
  BRANDING_TERMS_MAX_LENGTH,
  LogoUrl,
  UpdateCompanyBrandingRequest,
  type AdminCompanyBrandingResponse,
} from '@residencia/contracts';

import { BackLink } from '@/components/back-link';
import { SkeletonGroup } from '@/components/loading';
import { PageHeading } from '@/components/page-heading';
import { QueryError } from '@/components/query-error';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { contrastForegroundFor, isValidHexColor } from '@/features/branding/apply-branding';
import { useAdminBranding, useUpdateAdminBranding } from '@/features/branding/queries';
import { ApiRequestError } from '@/lib/api/client';
import { messageForError } from '@/lib/error-messages';
import { toFormFailure } from '@/lib/form-errors';
import { formatCpfCnpj, formatDateTime } from '@/lib/format';
import { type FieldErrors, validate } from '@/lib/validate';

type BrandingField =
  | 'logoUrl'
  | 'primaryColor'
  | 'secondaryColor'
  | 'backgroundColor'
  | 'termsOfUse'
  | 'supportChannels';

type BrandingDraft = Record<BrandingField, string>;

const COLOR_FIELDS: readonly {
  field: 'primaryColor' | 'secondaryColor' | 'backgroundColor';
  id: string;
  label: string;
  description: string;
  defaultSwatch: string;
}[] = [
  {
    field: 'primaryColor',
    id: 'branding-primary-color',
    label: 'Cor principal',
    description: 'Usada em botões principais, destaques e foco de campos.',
    defaultSwatch: '#1d4ed8',
  },
  {
    field: 'secondaryColor',
    id: 'branding-secondary-color',
    label: 'Cor secundária',
    description: 'Usada em ações secundárias e estados de destaque sutis.',
    defaultSwatch: '#f5f5f5',
  },
  {
    field: 'backgroundColor',
    id: 'branding-background-color',
    label: 'Cor de fundo',
    description: 'Usada no fundo da barra superior, rodapé e cartões de base.',
    defaultSwatch: '#ffffff',
  },
];

const HTTP_SCHEME_PREFIX = /^https?:\/\//i;
const LOGO_URL_MAX_LENGTH = 500;

function normalizeValue(field: BrandingField, raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (field === 'primaryColor' || field === 'secondaryColor' || field === 'backgroundColor') {
    return isValidHexColor(trimmed) ? trimmed.toLowerCase() : trimmed;
  }
  if (field === 'logoUrl') {
    return trimmed.replace(HTTP_SCHEME_PREFIX, (prefix) => prefix.toLowerCase());
  }
  return trimmed;
}

function buildPatchDiff(
  saved: AdminCompanyBrandingResponse,
  values: BrandingDraft,
): Partial<Record<BrandingField, string | null>> {
  const diff: Partial<Record<BrandingField, string | null>> = {};
  const fields: readonly BrandingField[] = [
    'logoUrl',
    'primaryColor',
    'secondaryColor',
    'backgroundColor',
    'termsOfUse',
    'supportChannels',
  ];

  for (const field of fields) {
    const normalized = normalizeValue(field, values[field]);
    if (normalized !== saved[field]) {
      diff[field] = normalized;
    }
  }
  return diff;
}

function localizeBrandingErrors(
  diff: Partial<Record<BrandingField, string | null>>,
  rawErrors: FieldErrors,
): FieldErrors {
  const localized: FieldErrors = {};
  for (const [field, message] of Object.entries(rawErrors)) {
    if (field === 'primaryColor' || field === 'secondaryColor' || field === 'backgroundColor') {
      localized[field] = 'Use uma cor hexadecimal no formato #rrggbb (ex.: #1a2b3c).';
    } else if (field === 'logoUrl') {
      const value = diff.logoUrl;
      localized[field] =
        typeof value === 'string' && value.length > LOGO_URL_MAX_LENGTH
          ? `Use no máximo ${LOGO_URL_MAX_LENGTH} caracteres.`
          : 'Informe um endereço válido começando com http:// ou https://.';
    } else {
      localized[field] = message;
    }
  }
  return localized;
}

export function BrandingAdminPage() {
  const branding = useAdminBranding();

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <BackLink to="/administracao">Administração</BackLink>
        <PageHeading
          className="consumer-page-title"
          title="Identidade visual"
          description="Personalize o logotipo, as cores, os termos de uso e os canais de atendimento exibidos aos consumidores."
        />
      </div>

      {branding.isPending && (
        <SkeletonGroup className="flex flex-col gap-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-48 w-full" />
        </SkeletonGroup>
      )}

      {branding.isError && (
        <QueryError
          message={messageForError(
            branding.error,
            'Não foi possível carregar a identidade visual. Use o botão Tentar de novo.',
          )}
          onRetry={() => void branding.refetch()}
        />
      )}

      {branding.isSuccess && (
        <BrandingAdminForm
          data={branding.data}
          onReload={() => {
            void branding.refetch();
          }}
        />
      )}
    </div>
  );
}

function BrandingAdminForm({
  data,
  onReload,
}: {
  data: AdminCompanyBrandingResponse;
  onReload: () => void;
}) {
  const [draft, setDraft] = useState<Partial<BrandingDraft>>({});
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [failedLogoPreviewUrl, setFailedLogoPreviewUrl] = useState<string | null>(null);
  const update = useUpdateAdminBranding();

  const values: BrandingDraft = {
    logoUrl: draft.logoUrl ?? data.logoUrl ?? '',
    primaryColor: draft.primaryColor ?? data.primaryColor ?? '',
    secondaryColor: draft.secondaryColor ?? data.secondaryColor ?? '',
    backgroundColor: draft.backgroundColor ?? data.backgroundColor ?? '',
    termsOfUse: draft.termsOfUse ?? data.termsOfUse ?? '',
    supportChannels: draft.supportChannels ?? data.supportChannels ?? '',
  };

  const diff = buildPatchDiff(data, values);
  const hasChanges = Object.keys(diff).length > 0;

  const parsedLogo = LogoUrl.safeParse(values.logoUrl);
  const validLogoPreviewUrl = parsedLogo.success ? parsedLogo.data : null;
  const logoPreviewFailed =
    validLogoPreviewUrl !== null && failedLogoPreviewUrl === validLogoPreviewUrl;

  function setField(field: BrandingField, value: string) {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setSavedNotice(null);
    setFormError(null);
    setConflictError(false);
    setErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function handleReload() {
    setDraft({});
    setErrors({});
    setFormError(null);
    setConflictError(false);
    setSavedNotice(null);
    onReload();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasChanges || update.isPending) return;

    const validation = validate(UpdateCompanyBrandingRequest, diff);
    if (validation.errors) {
      setErrors(localizeBrandingErrors(diff, validation.errors));
      setFormError(null);
      setConflictError(false);
      setSavedNotice(null);
      return;
    }

    setErrors({});
    setFormError(null);
    setConflictError(false);
    setSavedNotice(null);

    // The version read with the form, so an edit saved elsewhere meanwhile is refused (409).
    update.mutate(
      { ...validation.data, version: data.version },
      {
        onSuccess: () => {
          setDraft({});
          setErrors({});
          setFormError(null);
          setConflictError(false);
          setSavedNotice('Identidade visual salva com sucesso.');
        },
        onError: (error) => {
          const failure = toFormFailure(
            error,
            'Não foi possível salvar a identidade visual. Confira os dados e tente novamente.',
          );
          const isConflict = error instanceof ApiRequestError && error.status === 409;
          setConflictError(isConflict);
          setFormError(
            isConflict
              ? 'Outra pessoa alterou a identidade visual antes de você. Recarregue os dados e tente novamente.'
              : failure.message,
          );
          if (Object.keys(failure.fieldErrors).length > 0) {
            setErrors(failure.fieldErrors);
          }
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="consumer-surface">
        <CardHeader>
          <CardTitle>Dados da empresa</CardTitle>
          <CardDescription>
            Informações cadastrais exibidas apenas para referência nesta página.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Nome fantasia</dt>
              <dd className="mt-0.5 text-sm font-medium">{data.tradeName}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Razão social</dt>
              <dd className="mt-0.5 text-sm">{data.legalName}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Endereço (slug)</dt>
              <dd className="mt-0.5 font-mono text-sm">{data.slug}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">CPF/CNPJ</dt>
              <dd className="mt-0.5 text-sm">{formatCpfCnpj(data.cpfCnpj)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Última atualização</dt>
              <dd className="mt-0.5 text-sm">
                {data.updatedAt ? formatDateTime(data.updatedAt) : 'Ainda não personalizada'}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
        {formError && (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{formError}</span>
              {conflictError && (
                <Button type="button" variant="outline" size="sm" onClick={handleReload}>
                  Recarregar dados
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}

        {savedNotice && (
          <div
            role="status"
            className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-foreground"
          >
            {savedNotice}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <div className="flex flex-col gap-6">
            <Card className="consumer-surface">
              <CardHeader>
                <CardTitle>Logotipo</CardTitle>
                <CardDescription>
                  Informe um endereço público http:// ou https:// com a imagem do logotipo da
                  empresa.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="branding-logo-url">URL do logotipo</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      id="branding-logo-url"
                      type="url"
                      placeholder="https://exemplo.com.br/logo.png"
                      maxLength={LOGO_URL_MAX_LENGTH}
                      className="min-w-0 flex-1"
                      aria-invalid={errors.logoUrl ? true : undefined}
                      aria-describedby={errors.logoUrl ? 'branding-logo-url-error' : undefined}
                      value={values.logoUrl}
                      onChange={(event) => setField('logoUrl', event.target.value)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Limpar URL do logotipo"
                      disabled={values.logoUrl.length === 0}
                      onClick={() => setField('logoUrl', '')}
                    >
                      Limpar
                    </Button>
                  </div>
                  {errors.logoUrl && (
                    <p
                      id="branding-logo-url-error"
                      role="alert"
                      className="text-sm text-destructive"
                    >
                      {errors.logoUrl}
                    </p>
                  )}
                </div>

                {validLogoPreviewUrl && (
                  <div className="flex items-center gap-3 rounded-lg border bg-muted/40 p-3">
                    {logoPreviewFailed ? (
                      <p className="text-xs text-muted-foreground">
                        Não foi possível carregar a imagem desse endereço. Confira se o link está
                        acessível publicamente.
                      </p>
                    ) : (
                      <>
                        <img
                          src={validLogoPreviewUrl}
                          alt={`Prévia do logotipo de ${data.tradeName}`}
                          className="h-10 max-w-44 object-contain"
                          onError={() => setFailedLogoPreviewUrl(validLogoPreviewUrl)}
                        />
                        <span className="text-xs text-muted-foreground">Prévia do logotipo</span>
                      </>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="consumer-surface">
              <CardHeader>
                <CardTitle>Cores do tema</CardTitle>
                <CardDescription>
                  Use códigos hexadecimais no formato #rrggbb. A cor do texto é ajustada
                  automaticamente para manter o contraste acessível (WCAG).
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                {COLOR_FIELDS.map(({ field, id, label, description, defaultSwatch }) => {
                  const raw = values[field];
                  const trimmed = raw.trim();
                  const validHex = isValidHexColor(trimmed) ? trimmed.toLowerCase() : null;
                  const error = errors[field];
                  const contrastLabel = validHex
                    ? contrastForegroundFor(validHex) === '#ffffff'
                      ? 'Contraste automático: texto branco.'
                      : 'Contraste automático: texto escuro.'
                    : null;

                  return (
                    <div key={field} className="flex flex-col gap-1.5">
                      <Label htmlFor={id}>{label}</Label>
                      <p className="text-xs text-muted-foreground">{description}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="color"
                          aria-label={`Seletor de ${label.toLowerCase()}`}
                          value={validHex ?? defaultSwatch}
                          onChange={(event) => setField(field, event.target.value)}
                          className="h-8 w-10 cursor-pointer rounded-md border border-input bg-transparent p-0.5"
                        />
                        <Input
                          id={id}
                          placeholder="#1a2b3c"
                          maxLength={7}
                          className="w-36 font-mono"
                          aria-invalid={error ? true : undefined}
                          aria-describedby={error ? `${id}-error` : undefined}
                          value={raw}
                          onChange={(event) => setField(field, event.target.value)}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Usar padrão para ${label.toLowerCase()}`}
                          disabled={raw.length === 0}
                          onClick={() => setField(field, '')}
                        >
                          Usar padrão
                        </Button>
                      </div>
                      {contrastLabel && (
                        <p className="text-xs text-muted-foreground">{contrastLabel}</p>
                      )}
                      {error && (
                        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
                          {error}
                        </p>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card className="consumer-surface">
              <CardHeader>
                <CardTitle>Textos institucionais</CardTitle>
                <CardDescription>
                  Exibidos no rodapé para todos os consumidores e visitantes da empresa.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="branding-terms-of-use">Termos de uso</Label>
                  <Textarea
                    id="branding-terms-of-use"
                    rows={6}
                    maxLength={BRANDING_TERMS_MAX_LENGTH}
                    placeholder="Informe os termos de uso do canal de atendimento da empresa."
                    aria-invalid={errors.termsOfUse ? true : undefined}
                    aria-describedby={errors.termsOfUse ? 'branding-terms-of-use-error' : undefined}
                    value={values.termsOfUse}
                    onChange={(event) => setField('termsOfUse', event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    {`${values.termsOfUse.length} de ${BRANDING_TERMS_MAX_LENGTH} caracteres`}
                  </p>
                  {errors.termsOfUse && (
                    <p
                      id="branding-terms-of-use-error"
                      role="alert"
                      className="text-sm text-destructive"
                    >
                      {errors.termsOfUse}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="branding-support-channels">Canais de atendimento</Label>
                  <Textarea
                    id="branding-support-channels"
                    rows={4}
                    maxLength={BRANDING_SUPPORT_CHANNELS_MAX_LENGTH}
                    placeholder="Ex.: Telefone 0800 000 0000, WhatsApp ou horário de atendimento."
                    aria-invalid={errors.supportChannels ? true : undefined}
                    aria-describedby={
                      errors.supportChannels ? 'branding-support-channels-error' : undefined
                    }
                    value={values.supportChannels}
                    onChange={(event) => setField('supportChannels', event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    {`${values.supportChannels.length} de ${BRANDING_SUPPORT_CHANNELS_MAX_LENGTH} caracteres`}
                  </p>
                  {errors.supportChannels && (
                    <p
                      id="branding-support-channels-error"
                      role="alert"
                      className="text-sm text-destructive"
                    >
                      {errors.supportChannels}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <BrandingLivePreview
            tradeName={data.tradeName}
            logoUrl={logoPreviewFailed ? null : validLogoPreviewUrl}
            primaryColor={values.primaryColor.trim()}
            secondaryColor={values.secondaryColor.trim()}
            backgroundColor={values.backgroundColor.trim()}
          />
        </div>

        <div className="flex items-center justify-end gap-3 border-t pt-4">
          <Button type="submit" disabled={!hasChanges || update.isPending}>
            {update.isPending ? 'Salvando…' : 'Salvar alterações'}
          </Button>
        </div>
      </form>
    </div>
  );
}

function BrandingLivePreview({
  tradeName,
  logoUrl,
  primaryColor,
  secondaryColor,
  backgroundColor,
}: {
  tradeName: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
}) {
  const validPrimary = isValidHexColor(primaryColor) ? primaryColor.toLowerCase() : null;
  const validSecondary = isValidHexColor(secondaryColor) ? secondaryColor.toLowerCase() : null;
  const validBackground = isValidHexColor(backgroundColor) ? backgroundColor.toLowerCase() : null;

  const primaryBg = validPrimary ?? 'var(--primary)';
  const primaryFg = validPrimary
    ? contrastForegroundFor(validPrimary)
    : 'var(--primary-foreground)';
  const secondaryBg = validSecondary ?? 'var(--secondary)';
  const secondaryFg = validSecondary
    ? contrastForegroundFor(validSecondary)
    : 'var(--secondary-foreground)';
  const surfaceBg = validBackground ?? 'var(--background)';
  const surfaceFg = validBackground ? contrastForegroundFor(validBackground) : 'var(--foreground)';

  return (
    <Card className="consumer-surface xl:sticky xl:top-24">
      <CardHeader>
        <CardTitle>Prévia visual</CardTitle>
        <CardDescription>
          Veja como o logotipo e as cores aparecem antes de salvar as alterações.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div
          aria-label="Prévia da identidade visual"
          className="overflow-hidden rounded-lg border"
          style={{ backgroundColor: surfaceBg, color: surfaceFg }}
        >
          <div className="flex items-center justify-between gap-2 border-b border-current/15 px-4 py-3">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={`Prévia do cabeçalho de ${tradeName}`}
                className="h-6 max-w-32 object-contain"
              />
            ) : (
              <div className="flex items-center gap-2">
                <span
                  className="flex size-6 items-center justify-center rounded-full text-xs font-bold"
                  style={{ backgroundColor: primaryBg, color: primaryFg }}
                >
                  O
                </span>
                <span className="text-sm font-semibold">{tradeName}</span>
              </div>
            )}
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-medium"
              style={{ backgroundColor: secondaryBg, color: secondaryFg }}
            >
              Em atendimento
            </span>
          </div>

          <div className="flex flex-col gap-3 p-4">
            <p className="text-sm font-medium">{tradeName}</p>
            <p className="text-xs opacity-80">
              Canal de atendimento ao consumidor para acompanhar reclamações e respostas.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span
                className="inline-flex items-center rounded-md px-3 py-1.5 text-xs font-medium"
                style={{ backgroundColor: primaryBg, color: primaryFg }}
              >
                Nova reclamação
              </span>
              <span
                className="inline-flex items-center rounded-md px-3 py-1.5 text-xs font-medium"
                style={{ backgroundColor: secondaryBg, color: secondaryFg }}
              >
                Acompanhar
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
