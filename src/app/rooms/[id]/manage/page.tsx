import { notFound, redirect } from 'next/navigation';

import ManageForm from '@/components/ManageForm';
import TopBar from '@/components/TopBar';
import { getRoomWithHost, pendingRequests, roomView } from '@/lib/rooms';
import { getCurrentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export const metadata = { title: '管理放映' };

export default async function ManageRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const room = await getRoomWithHost(id);
  if (!room) notFound();

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/rooms/${id}/manage`)}`);
  if (room.hostId !== user.id) redirect(`/rooms/${id}`);

  const pending = await pendingRequests(id);
  return (
    <>
      <TopBar />
      <ManageForm
        room={roomView(room)}
        pending={pending.map((request) => ({
          userId: request.userId,
          username: request.user.username,
          avatarUrl: request.user.avatarUrl,
          createdAt: request.createdAt.getTime(),
        }))}
      />
    </>
  );
}
