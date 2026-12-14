import { useCallback, useEffect, useState } from 'react';

export type ThemeMode = 'dark' | 'light';

/** The server always renders the dark edition; the inline head script has already set the visitor's
 *  saved theme on <html>, and this hook reads it after mount so hydration stays identical. */
export function useTheme() {
  const [theme, setTheme] = useState<ThemeMode>('dark');

  useEffect(() => {
    setTheme(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', next === 'dark');
      try {
        localStorage.setItem('cogita-theme', next);
      } catch {
        /* storage unavailable */
      }
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#08090b' : '#f0f1f2');
      return next;
    });
  }, []);

  return { theme, toggleTheme };
}
