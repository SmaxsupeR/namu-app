// Settings, grouped by purpose: language, study, speech, data, about. Each row
// shows its current value; choices open in a bottom sheet. The scheduler's
// target recall and the voice pack live one level deeper.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { getDb } from '../db';
import { exportBackup, parseBackup, restoreBackup } from '../db/repo';
import { pickTextFile, shareTextFile, stamp } from '../services/files';
import { useApp, type Settings } from '../state/store';
import { Body, Screen, Section } from '../ui/components';
import { useT } from '../ui/i18n';
import { ListGroup, ListRow, SettingsRow } from '../ui/rows';
import { ChoiceSheet, NumberSheet, useUpdateSetting } from '../ui/settingsUi';
import { rememberBackup } from '../ui/WebHints';
import { InkCanvas } from '../../modules/namu-tts/InkCanvas';

type Sheet = null | 'language' | 'newPerDay' | 'maxReviews' | 'directions';

export default function SettingsScreen() {
  const router = useRouter();
  const tr = useT();
  const settings = useApp((s) => s.settings);
  const touch = useApp((s) => s.touch);
  const update = useUpdateSetting();
  const [sheet, setSheet] = useState<Sheet>(null);
  const close = () => setSheet(null);

  const backup = async () => {
    try {
      const data = await exportBackup(await getDb());
      await shareTextFile(`namu-backup-${stamp()}.json`, JSON.stringify(data), 'application/json');
      rememberBackup();
    } catch (e) {
      Alert.alert(tr('error'), e instanceof Error ? e.message : String(e));
    }
  };

  const restore = async () => {
    let text: string;
    try {
      const file = await pickTextFile();
      if (!file) return;
      text = file.text;
    } catch {
      Alert.alert(tr('error'), tr('fileError'));
      return;
    }
    try {
      const n = await restoreBackup(await getDb(), parseBackup(text));
      touch();
      Alert.alert(tr('restore'), tr('restored', { n }));
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      Alert.alert(tr('error'), code === 'not_json' || code === 'not_backup' ? tr('restoreErrorFormat') : code === 'unsupported_version' ? tr('restoreErrorVersion') : tr('restoreError'));
    }
  };

  const directions: { value: Settings['directions']; label: string; hint: string }[] = [
    { value: 'both', label: tr('dirBothShort'), hint: tr('dirBothHint') },
    { value: 'ko_ru', label: tr('dirKoRu'), hint: tr('dirKoRuHint') },
    { value: 'ru_ko', label: tr('dirRuKo'), hint: tr('dirRuKoHint') },
  ];
  const languages = [
    { value: 'ru' as const, label: 'Русский' },
    { value: 'en' as const, label: 'English' },
  ];

  return (
    <Screen>
      <Section>{tr('language')}</Section>
      <ListGroup>
        <SettingsRow label={tr('settingsLanguage')} value={languages.find((l) => l.value === settings.language)?.label} onPress={() => setSheet('language')} />
      </ListGroup>

      <Section>{tr('learning')}</Section>
      <ListGroup>
        <SettingsRow label={tr('newPerDay')} value={String(settings.newPerDay)} onPress={() => setSheet('newPerDay')} />
        <SettingsRow label={tr('maxReviews')} value={String(settings.maxReviews)} onPress={() => setSheet('maxReviews')} />
        <SettingsRow label={tr('practiceHow')} value={directions.find((d) => d.value === settings.directions)?.label} onPress={() => setSheet('directions')} />
        <SettingsRow label={tr('autoSpeak')} toggle={settings.autoSpeak} onToggle={(v) => update('autoSpeak', v)} />
        <SettingsRow label={tr('showRomanization')} hint={tr('showRomanizationHint')} toggle={settings.showRomanization} onToggle={(v) => update('showRomanization', v)} />
        <SettingsRow label={tr('strictSpacing')} toggle={settings.strictSpacing} onToggle={(v) => update('strictSpacing', v)} />
        <SettingsRow label={tr('settingsScheduler')} value={`${Math.round(settings.retention * 100)}%`} hint={tr('settingsSchedulerHint')} onPress={() => router.push('/settings-learning')} />
      </ListGroup>

      <Section>{tr('settingsVoiceSection')}</Section>
      <ListGroup>
        <SettingsRow label={tr('voiceTitle')} value={settings.ttsEngine === 'system' ? tr('voiceEngineSystemShort') : tr('voiceEngineAutoShort')} hint={tr('settingsVoiceHint')} onPress={() => router.push('/settings-voice')} />
      </ListGroup>

      <Section>{tr('data')}</Section>
      <ListGroup>
        <ListRow icon="save" title={tr('backup')} subtitle={tr('backupHint')} onPress={backup} />
        <ListRow icon="rotate-ccw" title={tr('restore')} subtitle={tr('restoreHint')} onPress={restore} />
      </ListGroup>
      <Body dim>{tr('dataNote')}</Body>

      {InkCanvas ? (
        <>
          <Section>{tr('settingsExperimental')}</Section>
          <ListGroup>
            <ListRow icon="pen-tool" title={tr('inkLabEntry')} subtitle={tr('inkLabEntryHint')} onPress={() => router.push('/ink-lab')} />
          </ListGroup>
        </>
      ) : null}

      <Section>{tr('about')}</Section>
      <Body dim>{tr('aboutText')}</Body>
      <ListGroup>
        <ListRow icon="award" title={tr('licensesTitle')} onPress={() => router.push('/licenses')} />
      </ListGroup>

      <ChoiceSheet visible={sheet === 'language'} title={tr('settingsLanguage')} value={settings.language} choices={languages} onPick={(v) => update('language', v)} onClose={close} />
      <ChoiceSheet visible={sheet === 'directions'} title={tr('practiceHow')} value={settings.directions} choices={directions} onPick={(v) => update('directions', v)} onClose={close} />
      <NumberSheet visible={sheet === 'newPerDay'} title={tr('newPerDay')} hint={tr('newPerDayHint')} value={settings.newPerDay} step={5} min={0} max={100} quick={[5, 10, 15, 20, 30]} onChange={(v) => update('newPerDay', v)} onClose={close} />
      <NumberSheet visible={sheet === 'maxReviews'} title={tr('maxReviews')} hint={tr('maxReviewsHint')} value={settings.maxReviews} step={10} min={10} max={500} quick={[50, 100, 150, 200]} onChange={(v) => update('maxReviews', v)} onClose={close} />
    </Screen>
  );
}
