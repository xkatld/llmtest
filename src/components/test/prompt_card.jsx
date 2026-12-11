import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';

function PromptCard({ value, on_change }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>提示词</CardTitle>
      </CardHeader>
      <CardContent>
        <Textarea
          aria-label="提示词"
          rows={5}
          value={value}
          placeholder="描述你希望模型生成的页面"
          onChange={event => on_change(event.target.value)}
        />
      </CardContent>
    </Card>
  );
}

export { PromptCard };
