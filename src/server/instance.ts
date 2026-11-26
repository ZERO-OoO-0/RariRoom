import { RoomHub } from './hub.ts';

/**
 * Hub 实例挂在 globalThis 上：Next 的路由处理器与自定义服务器入口在同一个进程，
 * 但可能被分别打包，模块级变量不保证共享。
 */
const globalForHub = globalThis as unknown as { __rariroomHub?: RoomHub };

export function setHub(hub: RoomHub): void {
  globalForHub.__rariroomHub = hub;
}

export function getHub(): RoomHub {
  const hub = globalForHub.__rariroomHub;
  if (!hub) throw new Error('实时服务尚未启动');
  return hub;
}
