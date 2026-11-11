import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/**
 * Uses `Dialog`, not `AlertDialog`: Base UI's alert dialog ignores outside clicks, and the
 * product rule says a click outside is also "keep editing".
 */
export function CancelRegistrationDialog({
  open,
  anonymous,
  busy = false,
  onConfirm,
  onKeepEditing,
}: {
  open: boolean;
  anonymous: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onKeepEditing: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onKeepEditing();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Cancelar o registro?</DialogTitle>
          <DialogDescription>
            {anonymous
              ? 'Como você está sem login, o que você escreveu será descartado e não poderá ser recuperado.'
              : 'Seu rascunho será salvo e você poderá retomá-lo depois.'}
          </DialogDescription>
        </DialogHeader>
        {/* "Continuar editando" comes first in the DOM so the dialog focuses the safe action. */}
        <DialogFooter>
          <Button type="button" onClick={onKeepEditing}>
            Continuar editando
          </Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={onConfirm}>
            {busy ? 'Cancelando…' : 'Cancelar registro'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
