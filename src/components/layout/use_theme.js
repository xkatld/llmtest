import { useEffect, useState } from 'react';

const STORAGE_KEY = 'llmtest_theme';

function read_theme() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch (error) {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function use_theme() {
  const [theme, set_theme] = useState(read_theme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (error) {
      return;
    }
  }, [theme]);

  return [theme, set_theme];
}
