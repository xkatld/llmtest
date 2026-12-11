import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle
} from '@/components/ui/dialog';

function RenameDialog({ open, on_open_change, work, on_submit }) {
  const [value, set_value] = useState('');

  useEffect(() => {
    if (open) set_value(work?.title ?? '');
  }, [open, work]);

  const submit = event => {
    event.preventDefault();
    if (!work) return;
    if (on_submit(work.id, value)) on_open_change(false);
  };

  return (
    <Dialog open={open} onOpenChange={on_open_change}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>重命名作品</DialogTitle>
          <DialogDescription>留空则恢复显示模型名称</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="rename-work-title">标题</Label>
            <Input
              id="rename-work-title"
              value={value}
              onChange={event => set_value(event.target.value)}
              placeholder={work?.model_id || '作品'}
              maxLength={120}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => on_open_change(false)}>取消</Button>
            <Button type="submit">保存</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export { RenameDialog };
