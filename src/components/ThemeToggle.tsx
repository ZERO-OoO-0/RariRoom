'use client';

import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

const DARK_THEME_COLOR = '#131517';
const LIGHT_THEME_COLOR = '#F8FAFC';

/**
 * 明暗主题切换，行为对齐聪明山主站：
 * - 主题写在 <html data-theme="light|dark">，CSS 变量跟着切换
 * - 选择写入 localStorage，首帧由 layout 里的内联脚本恢复，避免闪烁
 * - 日月图标每次点击旋转 180°，按钮本身沿用顶栏圆形图标按钮
 */
export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('dark');
  const [angle, setAngle] = useState(0);

  useEffect(() => {
    const current = document.documentElement.getAttribute('data-theme');
    setTheme(current === 'light' ? 'light' : 'dark');
  }, []);

  const toggle = () => {
    const next: Theme = theme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try {
      window.localStorage.setItem('theme', next);
    } catch {
      // 隐私模式禁用 localStorage 时只切换当前页面
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR);
    setTheme(next);
    setAngle((current) => current + 180);
  };

  return (
    <button
      className="icon-btn theme-toggle"
      type="button"
      aria-label="切换明暗主题"
      title={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
      onClick={toggle}
    >
      <span className="icon icon-theme-toggle" style={{ transform: `rotate(${angle}deg)` }} aria-hidden="true" />
    </button>
  );
}
