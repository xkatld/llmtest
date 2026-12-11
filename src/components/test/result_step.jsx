import { RunList } from '@/components/test/run_card';
import { StepActions, StepCard } from '@/components/test/step_card';

function ResultStep({ runs, models, progress, busy, on_retry, on_cancel, on_back, on_rerun, rerun_disabled }) {
  return (
    <StepCard
      title="运行结果"
      description="查看每个模型的运行状态与生成结果"
      actions={
        <StepActions
          on_back={on_back}
          primary_label="重新运行"
          primary_variant="secondary"
          on_primary={on_rerun}
          primary_disabled={rerun_disabled}
        />
      }
    >
      <RunList
        runs={runs}
        models={models}
        progress={progress}
        busy={busy}
        on_retry={on_retry}
        on_cancel={on_cancel}
      />
    </StepCard>
  );
}

export { ResultStep };
