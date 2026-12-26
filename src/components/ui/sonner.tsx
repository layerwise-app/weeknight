import { Toaster as Sonner } from 'sonner';

/** Short news at the edge of the page, always with a way back when there is one. */
export function Toaster() {
  return (
    <Sonner
      position='bottom-left'
      offset={{ bottom: 24, left: 24 }}
      mobileOffset={{ bottom: 88 }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: 'flex w-full items-center justify-between gap-4 border-l-[8px] border-parsley bg-ink px-4 py-3 text-on font-sans',
          error: '!border-tomato',
          title: 'font-semibold leading-snug',
          description: 'text-on',
          actionButton: 'min-h-11 shrink-0 border-2 border-on px-3 font-semibold'
        }
      }}
    />
  );
}
