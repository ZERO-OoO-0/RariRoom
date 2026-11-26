'use client';

import { useEffect, useState } from 'react';

function format(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days} 天 ${hours} 小时后开始`;
  if (hours > 0) return `${hours} 小时 ${minutes} 分后开始`;
  if (minutes > 0) return `${minutes} 分 ${seconds} 秒后开始`;
  return `${seconds} 秒后开始`;
}

export default function Countdown({ target, className = '' }: { target: number; className?: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (now === null) return <span className={className}>即将开始</span>;
  if (target <= now) return <span className={className}>即将开始</span>;
  return <span className={className}>{format(target - now)}</span>;
}
