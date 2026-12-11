import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

function StepCard({ title, description, children, actions }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
      <CardFooter className="flex-col items-stretch gap-2 border-t pt-4">{actions}</CardFooter>
    </Card>
  );
}

function StepActions({
  back_label = '上一步',
  on_back,
  back_disabled = false,
  primary_label,
  primary_variant = 'default',
  on_primary,
  primary_disabled = false,
  primary_hint = ''
}) {
  return (
    <div className="flex w-full flex-col gap-2">
      {primary_hint ? <p className="text-xs leading-none text-muted-foreground">{primary_hint}</p> : null}
      <div className="flex items-center gap-2 md:justify-between">
        <Button
          type="button"
          variant="outline"
          className="flex-1 md:flex-none"
          disabled={back_disabled}
          onClick={on_back}
        >
          {back_label}
        </Button>
        <Button
          type="button"
          variant={primary_variant}
          className="flex-1 md:flex-none"
          disabled={primary_disabled}
          onClick={on_primary}
        >
          {primary_label}
        </Button>
      </div>
    </div>
  );
}

export { StepCard, StepActions };
