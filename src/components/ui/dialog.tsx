import type * as React from 'react';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { Dialog as D } from 'radix-ui';
import { cn } from '~/lib/utils';

/** A sheet from the bottom on a phone, a tray in the middle on a desk. */
export function Dialog({ open, onClose, title, intro, children, wide }: { open: boolean; onClose: () => void; title: React.ReactNode; intro?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  // Old news would sit on top of the buttons.
  useEffect(() => {
    if (open) toast.dismiss();
  }, [open]);
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className='fixed inset-0 z-50 bg-ink/55 data-open:animate-in data-open:fade-in-0' />
        <D.Content
          {...(intro ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'fixed z-50 flex max-h-[92svh] flex-col border-cobalt bg-enamel outline-none max-sm:inset-x-0 max-sm:bottom-0 max-sm:border-t-[6px] sm:top-1/2 sm:left-1/2 sm:max-h-[86svh] sm:w-[calc(100%-3rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:border-[4px]',
            wide ? 'sm:max-w-5xl' : 'sm:max-w-xl'
          )}
        >
          <div className='flex items-start justify-between gap-4 px-4 pt-5 pb-3 sm:px-7 sm:pt-6'>
            <div>
              <D.Title className='text-3xl sm:text-4xl'>{title}</D.Title>
              {intro ? <D.Description className='hint mt-2'>{intro}</D.Description> : null}
            </div>
            <D.Close className='btn btn-small shrink-0'>Close</D.Close>
          </div>
          <div className='min-h-0 flex-1 overflow-y-auto px-4 pb-6 sm:px-7 sm:pb-7'>{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
