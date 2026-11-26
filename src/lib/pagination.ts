/**
 * 分页页码窗口：始终保留首页、末页，当前页前后各 3 页，其余折叠成省略号。
 * 纯算术，服务端组件可以直接用。
 */
export function pageWindow(page: number, pages: number, span = 3): (number | null)[] {
  const out: (number | null)[] = [];
  for (let current = 1; current <= pages; current += 1) {
    if (current === 1 || current === pages || (current >= page - span && current <= page + span)) {
      out.push(current);
    } else if (current === page - span - 1 || current === page + span + 1) {
      out.push(null);
    }
  }
  return out;
}
