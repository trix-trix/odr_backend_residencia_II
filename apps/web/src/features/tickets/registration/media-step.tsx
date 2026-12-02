import { UploadCloudIcon } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { formatFileSize } from '@/lib/format';

import { ATTACHMENT_ALLOWED_TYPES, ATTACHMENT_MAX_FILES, checkAttachment } from './state';

interface Rejection {
  name: string;
  reason: string;
}

const ACCEPT = ATTACHMENT_ALLOWED_TYPES.join(',');

export function MediaStep({
  files,
  onChange,
}: {
  files: readonly File[];
  onChange: (files: File[]) => void;
}) {
  const inputId = useId();
  const [rejected, setRejected] = useState<Rejection[]>([]);

  function handleSelect(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    // Cleared so picking the same file again still fires a change event.
    event.currentTarget.value = '';
    addFiles(selected);
  }

  function addFiles(selected: File[]) {
    const accepted: File[] = [];
    const refused: Rejection[] = [];
    for (const file of selected) {
      // Each accepted file counts toward the limit for the ones after it.
      const reason = checkAttachment(file, files.length + accepted.length);
      if (reason === null) {
        accepted.push(file);
      } else {
        refused.push({ name: file.name, reason });
      }
    }

    setRejected(refused);
    if (accepted.length > 0) {
      onChange([...files, ...accepted]);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">Anexar mídia</h2>
        <p className="text-sm text-muted-foreground">
          Se tiver provas do ocorrido, anexe fotos ou documentos. Formatos aceitos: JPEG, PNG, WebP
          e PDF, até 10 MB cada, no máximo {ATTACHMENT_MAX_FILES} arquivos.
        </p>
      </div>

      <div
        className="consumer-dropzone"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          addFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <span className="consumer-icon">
          <UploadCloudIcon aria-hidden />
        </span>
        <p className="font-semibold">Arraste as evidências ou selecione no dispositivo</p>
        <Label htmlFor={inputId}>Escolher arquivos</Label>
        <input
          id={inputId}
          type="file"
          multiple
          accept={ACCEPT}
          onChange={handleSelect}
          className="w-full min-w-0 text-sm file:mr-3 file:rounded-lg file:border file:bg-background file:px-2.5 file:py-1"
        />
      </div>

      {rejected.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription>
            <ul className="flex flex-col gap-1">
              {rejected.map((item, index) => (
                // The same name can be refused twice, so the index is the key.
                <li key={index}>{`${item.name}: ${item.reason}`}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {files.length > 0 && (
        <ul className="flex flex-col gap-2">
          {files.map((file, index) => (
            // Removal is by position, so the index is the only stable key for a File.
            <li
              key={index}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm"
            >
              <span className="min-w-0 truncate">{file.name}</span>
              <span className="shrink-0 text-muted-foreground">{formatFileSize(file.size)}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Remover ${file.name}`}
                onClick={() => onChange(files.filter((_, i) => i !== index))}
              >
                Remover
              </Button>
            </li>
          ))}
        </ul>
      )}

      <p role="status" className="text-sm text-muted-foreground">
        {files.length} de {ATTACHMENT_MAX_FILES} arquivos anexados
      </p>
    </section>
  );
}
