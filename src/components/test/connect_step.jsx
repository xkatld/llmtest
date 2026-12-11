import { useRef, useState } from 'react';
import { Eye, EyeOff, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger
} from '@/components/ui/alert_dialog';
import { StepActions, StepCard } from '@/components/test/step_card';

function FieldError({ message }) {
  if (!message) return null;
  return <p className="text-xs leading-none text-destructive">{message}</p>;
}

function status_text({ models_status, models_error, models_count }) {
  if (models_status === 'loading') return '正在获取模型';
  if (models_status === 'failed') return models_error || '模型列表获取失败';
  if (models_count > 0) return `已获取 ${models_count} 个模型`;
  return '尚未获取模型';
}

function ConnectStep({
  draft, errors, busy, has_key, models_status, models_error, models_count,
  on_change, on_clear_key, on_fetch, on_next, next_disabled, next_hint
}) {
  const [visible, set_visible] = useState(false);
  const cancel_ref = useRef(null);
  const show_clear = has_key || Boolean(draft.api_key);

  return (
    <StepCard
      title="连接接口"
      description="填写接口地址与密钥，获取模型列表后进入下一步"
      actions={
        <StepActions
          back_disabled
          primary_label="下一步"
          on_primary={on_next}
          primary_disabled={next_disabled}
          primary_hint={next_hint}
        />
      }
    >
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
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <p className="text-xs leading-none text-muted-foreground">
          {status_text({ models_status, models_error, models_count })}
        </p>
        <Button type="button" variant="secondary" className="w-full md:w-auto" disabled={busy} onClick={on_fetch}>
          <RefreshCw />
          获取模型
        </Button>
      </div>
    </StepCard>
  );
}

export { ConnectStep };
