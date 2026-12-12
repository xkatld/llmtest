import { Download, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

function BatchBar({ count, on_export, on_delete }) {
  const disabled = count === 0;
  return (
    <div className="fixed inset-x-0 bottom-14 z-30 flex flex-wrap items-center justify-between gap-2 border-t bg-background/95 px-3 py-2 backdrop-blur sm:px-4 md:sticky md:inset-x-auto md:top-0 md:bottom-auto md:z-20 md:rounded-lg md:border md:px-4 md:py-3 md:shadow-card">
      <span className="min-w-0 text-sm font-medium">已选 {count} 件</span>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="outline" size="sm" disabled={disabled} onClick={on_export}>
          <Download />
          导出所选
        </Button>
        <Button variant="destructive" size="sm" disabled={disabled} onClick={on_delete}>
          <Trash2 />
          删除所选
        </Button>
      </div>
    </div>
  );
}

export { BatchBar };
