import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import RoomEntry from '@/components/RoomEntry';
import TopBar from '@/components/TopBar';
import { getRoomWithHost, accessFor, roomView } from '@/lib/rooms';
import { getCurrentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const room = await getRoomWithHost(id);
  if (!room) return { title: '放映厅不存在' };
  return {
    title: room.title,
    description: `${room.host.username} 在 RariRoom 放映《${room.sourceTitle}》`,
  };
}

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const room = await getRoomWithHost(id);
  if (!room) notFound();

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/rooms/${id}`)}`);

  const access = await accessFor(room, user);
  const me = { id: user.id, username: user.username, avatarUrl: user.avatarUrl };

  return (
    <>
      <TopBar />
      <RoomEntry room={roomView(room)} access={access} isHost={room.hostId === user.id} me={me} />
    </>
  );
}
