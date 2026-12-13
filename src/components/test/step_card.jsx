import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

function StepCard({ title, icon: Icon, status, children, actions }) {
  return (
    <section className="lab-sheet" aria-label={title}>
      <header className="lab-heading">
        <h2>{Icon && <Icon />}{title}</h2>
        {status}
      </header>
      <div className="lab-body">{children}</div>
      <footer className="lab-footer">{actions}</footer>
    </section>
  );
}

function StepActions({
  back_label = '上一步',
  back_icon: BackIcon = ArrowLeft,
  on_back,
  back_disabled = false,
  primary_label,
  primary_icon: PrimaryIcon = ArrowRight,
  primary_variant = 'default',
  on_primary,
  primary_disabled = false,
  primary_hint = ''
}) {
  return (
    <>
      {primary_hint ? <p className="text-sm text-muted-foreground">{primary_hint}</p> : null}
      <div className="lab-actions">
        {on_back && (
          <Button type="button" variant="outline" disabled={back_disabled} onClick={on_back}>
            <BackIcon />{back_label}
          </Button>
        )}
        <Button type="button" variant={primary_variant} disabled={primary_disabled} onClick={on_primary}>
          {primary_label}<PrimaryIcon />
        </Button>
      </div>
    </>
  );
}

export { StepCard, StepActions };
