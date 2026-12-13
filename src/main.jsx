import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/index.css';
import { AppShell } from '@/components/layout/app_shell';
import { watch_browser } from '@/core/client_log';

watch_browser();
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppShell />
  </StrictMode>
);
