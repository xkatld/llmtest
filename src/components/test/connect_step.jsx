import { useRef, useState } from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound, Link2, ListFilter, LoaderCircle, Plug, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger
} from '@/components/ui/alert_dialog';
import { StepCard } from '@/components/test/step_card';

function ClearKey({ busy, on_clear_key }) {
  const cancel_ref = useRef(null);
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <button type="button" disabled={busy} className="lab-clear-key">清除密钥</button>
      </AlertDialogTrigger>
      <AlertDialogContent onOpenAutoFocus={event => {
        event.preventDefault();
        cancel_ref.current?.focus();
      }}>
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
  );
}

function ConnectStep({
  draft, endpoint_error, busy, has_key, models_status, models_error, models_count,
  on_change, on_clear_key, on_fetch, on_cancel, on_next
}) {
  const [visible, set_visible] = useState(false);
  const loading = models_status === 'loading';
  const failed = models_status === 'failed';
  const empty = models_status === 'ready' && !models_count;
  const ready = models_count > 0 && !loading;
  const status = loading ? '连接中' : failed ? '获取失败' : empty ? '无可用模型' : ready ? `${models_count} 个模型` : '未连接';

  return (
    <StepCard
      title="连接设置"
      icon={Plug}
      status={<span role="status" className="lab-status" data-state={models_status}>{status}</span>}
      actions={
        <>
          {failed && <p role="alert" className="text-sm text-destructive">{models_error || '模型列表获取失败'}</p>}
          {empty && <p className="text-sm text-muted-foreground">接口返回了空列表，请检查地址或密钥权限。</p>}
          <div className="lab-actions">
            {loading ? (
              <Button type="button" variant="outline" onClick={on_cancel}><X />取消</Button>
            ) : null}
            <Button type="button" variant={ready ? 'outline' : 'default'} disabled={busy} onClick={on_fetch}>
              {loading ? <LoaderCircle className="animate-spin" /> : failed || ready ? <RefreshCw /> : <ListFilter />}
              {loading ? '获取中' : failed ? '重试' : ready ? '刷新' : '获取模型'}
            </Button>
            {ready && (
              <Button type="button" disabled={busy} onClick={on_next}>下一步<ArrowRight /></Button>
            )}
          </div>
        </>
      }
    >
      <div className="lab-connect">
        <div className="lab-field">
          <Label htmlFor="endpoint">接口地址</Label>
          <div className="lab-input">
            <Link2 />
            <Input id="endpoint" inputMode="url" value={draft.endpoint} placeholder="https://api.example.com/v1"
              autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={loading}
              aria-invalid={Boolean(endpoint_error)} aria-describedby={endpoint_error ? 'endpoint-error' : undefined}
              onChange={event => on_change({ endpoint: event.target.value })} />
          </div>
          {endpoint_error && <p id="endpoint-error" className="text-xs text-destructive">{endpoint_error}</p>}
        </div>
        <div className="lab-field">
          <div className="flex items-center justify-between">
            <Label htmlFor="api-key">接口密钥</Label>
            {(has_key || draft.api_key) && <ClearKey busy={busy} on_clear_key={on_clear_key} />}
          </div>
          <div className="lab-input">
            <KeyRound />
            <Input id="api-key" type={visible ? 'text' : 'password'} value={draft.api_key} disabled={loading}
              placeholder={has_key ? '留空沿用已有密钥' : '请输入接口密钥'} autoComplete="off"
              autoCapitalize="none" spellCheck={false} className="pr-11"
              onChange={event => on_change({ api_key: event.target.value })} />
            <Button type="button" variant="ghost" size="icon" aria-label={visible ? '隐藏密钥' : '显示密钥'}
              onClick={() => set_visible(!visible)}>
              {visible ? <EyeOff /> : <Eye />}
            </Button>
          </div>
        </div>
      </div>
      <div className="lab-switch">
        <Label htmlFor="remember-key">记住密钥<small>仅保存在此设备上</small></Label>
        <Switch id="remember-key" checked={draft.remember_key} disabled={loading}
          onCheckedChange={checked => on_change({ remember_key: checked })} />
      </div>
    </StepCard>
  );
}

export { ConnectStep };
