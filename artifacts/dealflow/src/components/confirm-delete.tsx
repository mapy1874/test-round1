import { useState } from 'react';
import { useDeleteRecord, type CrmRecord } from '@workspace/api-client-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { errMsg } from '@/lib/session';
import { useInvalidateAll } from '@/lib/format';
import { useToast } from '@/hooks/use-toast';
import type { Kind } from '@/components/record-dialog';

export function ConfirmDelete({ kind, record, onOpenChange, onDeleted }: { kind: Kind; record: CrmRecord | null; onOpenChange: (o: boolean) => void; onDeleted?: () => void }) {
  const del = useDeleteRecord();
  const invalidate = useInvalidateAll();
  const { toast } = useToast();
  const [error, setError] = useState('');
  const label = record?.title || record?.name || '';
  const consequence =
    kind === 'companies' ? 'Linked contacts and deals stay, but lose their company link.' : kind === 'contacts' ? 'Deals that reference this person keep their history without the contact.' : 'The deal leaves the pipeline and stops counting toward totals.';

  return (
    <AlertDialog open={!!record} onOpenChange={(o) => { if (!o) setError(''); onOpenChange(o); }}>
      <AlertDialogContent className="bg-card">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-xl">Delete {label}?</AlertDialogTitle>
          <AlertDialogDescription>{consequence} This cannot be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p className="text-[13px] text-destructive" data-testid="text-delete-error">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-delete">Keep it</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={del.isPending}
            data-testid="button-confirm-delete"
            onClick={(e) => {
              e.preventDefault();
              if (!record) return;
              del.mutate(
                { kind, id: record.id, params: { version: record.version } },
                {
                  onSuccess: () => { invalidate(); toast({ title: 'Deleted', description: label }); onOpenChange(false); onDeleted?.(); },
                  onError: (err) => { setError(errMsg(err)); invalidate(); },
                },
              );
            }}
          >
            {del.isPending ? 'Deleting...' : 'Delete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
