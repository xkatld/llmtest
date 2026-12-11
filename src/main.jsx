import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/index.css';
import { AppShell } from '@/components/layout/app_shell';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppShell />
  </StrictMode>
);
