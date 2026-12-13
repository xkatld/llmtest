import { Download, Square, SquareCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

function BatchBar({ count, page_selected, page_empty, on_toggle_page, on_export, on_delete }) {
  const disabled = count === 0;
  return (
    <div className="archive-batch" role="group" aria-label="批量操作">
      <Button variant="ghost" aria-pressed={page_selected} disabled={page_empty} onClick={on_toggle_page}>
        {page_selected ? <SquareCheck /> : <Square />}全选本页
      </Button>
      <span className="mr-auto" role="status">已选 {count} 件</span>
      <Button variant="ghost" aria-label="导出所选" disabled={disabled} onClick={on_export}>
        <Download />导出
      </Button>
      <Button variant="ghost" className="text-destructive hover:text-destructive" aria-label="删除所选" disabled={disabled} onClick={on_delete}>
        <Trash2 />删除
      </Button>
    </div>
  );
}

export { BatchBar };
