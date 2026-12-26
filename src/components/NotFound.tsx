import { Link } from '@tanstack/react-router';
import { Photo } from '~/components/photo';
import { Page } from '~/components/shell';

export function NotFound({ title = 'There’s nothing on this plate', children }: { title?: string; children?: React.ReactNode }) {
  return (
    <Page className='grid md:grid-cols-2'>
      <Photo name='vegetable-soup' sizes='(min-width: 768px) 50vw, 100vw' className='h-64 w-full md:h-[34rem]' first />
      <div className='page flex flex-col items-start justify-center gap-5 py-12'>
        <h1 className='text-5xl md:text-6xl'>{title}</h1>
        <p className='max-w-md text-xl'>{children ?? 'The page moved, or the address has a typo. Dinner is still where you left it.'}</p>
        <Link to='/' className='btn btn-main btn-big'>
          Go to this week
        </Link>
      </div>
    </Page>
  );
}
