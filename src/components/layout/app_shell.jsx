import { useEffect, useState } from 'react';
import { FlaskConical, Images } from 'lucide-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import { SidebarNav } from '@/components/layout/sidebar_nav';
import { MobileNav } from '@/components/layout/mobile_nav';
import { use_theme } from '@/components/layout/use_theme';
import { TestPage } from '@/pages/test_page';
import { GalleryPage } from '@/pages/gallery_page';

const NAV_ITEMS = [
  { key: 'test', label: '测试', icon: FlaskConical },
  { key: 'gallery', label: '画廊', icon: Images }
];

function read_hash() {
  return window.location.hash === '#gallery' ? 'gallery' : 'test';
}

function AppShell() {
  const [active, set_active] = useState(read_hash);
  const [theme, set_theme] = use_theme();

  useEffect(() => {
    const on_hash_change = () => set_active(read_hash());
    window.addEventListener('hashchange', on_hash_change);
    return () => window.removeEventListener('hashchange', on_hash_change);
  }, []);

  const select_page = key => {
    window.location.hash = key;
    set_active(key);
  };

  return (
    <TooltipProvider>
      <div className="flex min-h-screen flex-col md:flex-row">
        <SidebarNav items={NAV_ITEMS} active={active} on_select={select_page} theme={theme} on_theme_change={set_theme} />
        <div className="flex min-w-0 flex-1 flex-col">
          <MobileNav items={NAV_ITEMS} active={active} on_select={select_page} theme={theme} on_theme_change={set_theme} />
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-20 md:px-8 md:py-8">
            {active === 'gallery' ? <GalleryPage /> : <TestPage />}
          </main>
        </div>
        <Toaster theme={theme} />
      </div>
    </TooltipProvider>
  );
}

export { AppShell };
