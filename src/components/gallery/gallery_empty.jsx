import { Button } from '@/components/ui/button';

function GalleryEmpty({ icon: Icon, text, action_label, on_action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-16 text-center">
      <Icon className="size-10 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{text}</p>
      <Button onClick={on_action}>{action_label}</Button>
    </div>
  );
}

export { GalleryEmpty };
