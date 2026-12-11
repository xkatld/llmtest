import { useMemo } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { has_script, preview_document } from '@/core/sanitize.js';

function use_preview_source(html, title) {
  return useMemo(() => {
    const animated = has_script(html);
    return {
      doc: preview_document(html, title, animated ? 'animated' : 'strict'),
      sandbox: animated ? 'allow-scripts' : ''
    };
  }, [html, title]);
}

function WorkThumbnail({ html, title }) {
  const { doc, sandbox } = use_preview_source(html, title);
  const label = title ? `${title} 缩略图` : '作品缩略图';
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
      <iframe
        title={label}
        srcDoc={doc}
        sandbox={sandbox}
        tabIndex={-1}
        scrolling="no"
        loading="lazy"
        className="pointer-events-none absolute top-0 left-0 h-[400%] w-[400%] origin-top-left border-0"
        style={{ transform: 'scale(0.25)' }}
      />
    </div>
  );
}

function WorkPreviewDialog({ open, on_open_change, html, title }) {
  const { doc, sandbox } = use_preview_source(html, title);
  const label = title ? `${title} 预览` : '作品预览';
  const focus_close = event => {
    const close_button = event.currentTarget?.querySelector('[data-slot="dialog-close-icon"]');
    if (!close_button) return;
    event.preventDefault();
    close_button.focus({ preventScroll: true });
  };
  return (
    <Dialog open={open} onOpenChange={on_open_change}>
      <DialogContent onOpenAutoFocus={focus_close} className="flex h-[85vh] w-[calc(100vw-2rem)] max-w-5xl flex-col gap-3 p-4 sm:p-6">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="truncate">{title || '作品预览'}</DialogTitle>
          <DialogDescription>作品在隔离环境中运行，不会访问本站数据</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-hidden rounded-md border bg-muted">
          <iframe title={label} srcDoc={doc} sandbox={sandbox} tabIndex={-1} className="h-full w-full border-0" />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { WorkThumbnail, WorkPreviewDialog };
