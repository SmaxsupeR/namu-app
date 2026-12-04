// Speech settings, one level below Settings: which voice speaks, speed, the
// neural voice pack, dictionary audio and storage.
import { useApp } from '../state/store';
import { Screen } from '../ui/components';
import { useUpdateSetting } from '../ui/settingsUi';
import { VoiceSettings } from '../ui/VoiceSettings';

export default function VoiceSettingsScreen() {
  const settings = useApp((s) => s.settings);
  const update = useUpdateSetting();
  return (
    <Screen>
      <VoiceSettings settings={settings} update={update} />
    </Screen>
  );
}
