import { redirect } from 'next/navigation';

import RoomForm from '@/components/RoomForm';
import TopBar from '@/components/TopBar';
import { getCurrentUser } from '@/lib/session';
import { livekitConfigured } from '@/lib/config';

export const dynamic = 'force-dynamic';

export const metadata = { title: '发起放映' };

export default async function NewRoomPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/rooms/new');

  const now = Date.now();
  const start = Math.ceil((now + 10 * 60 * 1000) / (5 * 60 * 1000)) * 5 * 60 * 1000;
  const end = start + 2 * 60 * 60 * 1000;

  return (
    <>
      <TopBar />
      <main className="site-container page">
        <h1 className="page__title">发起放映</h1>
        <RoomForm defaultStart={start} defaultEnd={end} cinemaReady={livekitConfigured()} />
      </main>
    </>
  );
}
