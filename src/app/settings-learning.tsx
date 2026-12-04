// Scheduler settings, one level below Settings: the target chance of recall that
// FSRS plans reviews for. Changing it changes future intervals only.
import { Body, Screen, Section } from '../ui/components';
import { useT } from '../ui/i18n';
import { ChoiceRows, useUpdateSetting } from '../ui/settingsUi';
import { useApp } from '../state/store';

const RETENTION = [0.8, 0.85, 0.9, 0.95];

export default function LearningSettings() {
  const tr = useT();
  const retention = useApp((s) => s.settings.retention);
  const update = useUpdateSetting();
  return (
    <Screen>
      <Section>{tr('retention')}</Section>
      <ChoiceRows
        value={retention}
        choices={RETENTION.map((r) => ({ value: r, label: `${Math.round(r * 100)}%`, hint: r === 0.9 ? tr('retentionDefault') : undefined }))}
        onPick={(v) => update('retention', v)}
      />
      <Body dim>{tr('retentionHint')}</Body>
      <Body dim>{tr('retentionMore')}</Body>
    </Screen>
  );
}
