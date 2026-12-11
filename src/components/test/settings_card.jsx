import { useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger
} from '@/components/ui/alert_dialog';

function FieldError({ message }) {
  if (!message) return null;
  return <p className="text-xs leading-none text-destructive">{message}</p>;
}

function SettingsCard({ draft, errors, busy, has_key, on_change, on_clear_key, on_fetch, on_save, on_start, on_cancel }) {
  const [visible, set_visible] = useState(false);
  const cancel_ref = useRef(null);
  const show_clear = has_key || Boolean(draft.api_key);

  return (
    <Card>
      <CardHeader>
        <CardTitle>接口与设置</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="endpoint">接口地址</Label>
            <Input
              id="endpoint"
              value={draft.endpoint}
              placeholder="https://api.example.com/v1"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={Boolean(errors.endpoint)}
              onChange={event => on_change({ endpoint: event.target.value })}
            />
            <FieldError message={errors.endpoint} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="api-key">接口密钥</Label>
            <div className="relative">
              <Input
                id="api-key"
                type={visible ? 'text' : 'password'}
                value={draft.api_key}
                placeholder={has_key ? '已保存密钥，留空则沿用' : '填写接口密钥'}
                autoComplete="off"
                spellCheck={false}
                className={show_clear ? 'pr-28' : 'pr-10'}
                onChange={event => on_change({ api_key: event.target.value })}
              />
              <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label={visible ? '隐藏密钥' : '显示密钥'}
                  onClick={() => set_visible(!visible)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </Button>
                {show_clear ? (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <button
                        type="button"
                        disabled={busy}
                        className="rounded px-1.5 py-1 text-xs leading-none text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
                      >
                        清除密钥
                      </button>
                    </AlertDialogTrigger>
                    <AlertDialogContent
                      onOpenAutoFocus={event => {
                        event.preventDefault();
                        cancel_ref.current?.focus();
                      }}
                    >
                      <AlertDialogHeader>
                        <AlertDialogTitle>清除密钥</AlertDialogTitle>
                        <AlertDialogDescription>将删除本地保存的接口密钥，再次调用接口需要重新填写。</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel ref={cancel_ref}>取消</AlertDialogCancel>
                        <AlertDialogAction onClick={on_clear_key}>确认清除</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="concurrency">并发数</Label>
            <Input
              id="concurrency"
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={draft.concurrency}
              aria-invalid={Boolean(errors.concurrency)}
              onChange={event => on_change({ concurrency: event.target.value })}
            />
            <FieldError message={errors.concurrency} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="remember-key">记住密钥</Label>
            <div className="flex h-9 items-center gap-2">
              <Switch
                id="remember-key"
                checked={draft.remember_key}
                onCheckedChange={checked => on_change({ remember_key: checked })}
              />
              <span className="text-sm text-muted-foreground">{draft.remember_key ? '已开启' : '已关闭'}</span>
            </div>
          </div>
        </div>
        <div className={cn('grid grid-cols-3 gap-2 md:flex md:justify-end', busy && 'grid-cols-4')}>
          {busy ? (
            <Button type="button" variant="destructive" className="w-full md:w-auto" onClick={on_cancel}>
              取消
            </Button>
          ) : null}
          <Button type="button" variant="secondary" className="w-full md:w-auto" disabled={busy} onClick={on_fetch}>
            获取模型
          </Button>
          <Button type="button" variant="ghost" className="w-full md:w-auto" disabled={busy} onClick={on_save}>
            保存设置
          </Button>
          <Button type="button" className="w-full md:w-auto" disabled={busy} onClick={on_start}>
            启动测试
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export { SettingsCard };
