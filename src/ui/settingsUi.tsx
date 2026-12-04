// Shared pieces of the settings screens: saving a setting, and the two kinds of
// bottom sheet a setting row opens (pick one option, or a number with − and +).
import { Alert, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { getDb } from '../db';
import { savePreference } from '../db/repo';
import { useApp, type Settings } from '../state/store';
import { Btn, Chip, Icon, IconBtn } from './components';
import { useT } from './i18n';
import { ListGroup, ListRow } from './rows';
import { BottomSheet } from './sheets';
import { space, useTheme } from './theme';

/** Changes a setting in the app and saves it on the device. */
export function useUpdateSetting() {
  const tr = useT();
  const patchSettings = useApp((s) => s.patchSettings);
  return <K extends keyof Settings>(key: K, value: Settings[K]) => {
    patchSettings({ [key]: value } as Partial<Settings>);
    getDb()
      .then((db) => savePreference(db, key, JSON.stringify(value)))
      .catch((e: unknown) => Alert.alert(tr('error'), e instanceof Error ? e.message : String(e)));
  };
}

export interface Choice<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
}

/** One row per choice, the current one checked. */
export function ChoiceRows<T extends string | number>({ value, choices, onPick }: { value: T; choices: Choice<T>[]; onPick: (v: T) => void }) {
  const t = useTheme();
  return (
    <ListGroup>
      {choices.map((c) => (
        <ListRow
          key={String(c.value)}
          title={c.label}
          subtitle={c.hint}
          trailing={c.value === value ? <Icon name="check" color={t.primary} /> : <View style={styles.checkSpace} />}
          chevron={false}
          onPress={() => onPick(c.value)}
        />
      ))}
    </ListGroup>
  );
}

/** A sheet with one choice per row; picking a row applies it and closes the sheet. */
export function ChoiceSheet<T extends string | number>({ visible, title, value, choices, onPick, onClose }: { visible: boolean; title: string; value: T; choices: Choice<T>[]; onPick: (v: T) => void; onClose: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title={title}>
      <ChoiceRows
        value={value}
        choices={choices}
        onPick={(v) => {
          onPick(v);
          onClose();
        }}
      />
    </BottomSheet>
  );
}

/** A sheet for a number: − and + by `step`, quick values as chips, Done closes. */
export function NumberSheet({ visible, title, hint, value, step, min, max, quick, onChange, onClose }: { visible: boolean; title: string; hint?: string; value: number; step: number; min: number; max: number; quick: number[]; onChange: (v: number) => void; onClose: () => void }) {
  const t = useTheme();
  const tr = useT();
  return (
    <BottomSheet visible={visible} onClose={onClose} title={title} footer={<Btn title={tr('finish')} onPress={onClose} />}>
      {hint ? <Text style={{ color: t.textDim }}>{hint}</Text> : null}
      <View style={styles.stepper}>
        <IconBtn name="minus-circle" size={36} label={`${title}: −${step}`} color={t.primary} disabled={value <= min} onPress={() => onChange(Math.max(min, value - step))} />
        <Text style={[styles.number, { color: t.text }]} accessibilityLiveRegion="polite">
          {value}
        </Text>
        <IconBtn name="plus-circle" size={36} label={`${title}: +${step}`} color={t.primary} disabled={value >= max} onPress={() => onChange(Math.min(max, value + step))} />
      </View>
      <View style={styles.chips}>
        {quick.map((q) => (
          <Chip key={q} label={String(q)} active={q === value} onPress={() => onChange(q)} />
        ))}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  checkSpace: { width: 24 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl, paddingVertical: space.md },
  number: { fontSize: 44, lineHeight: 52, fontWeight: '700', minWidth: 96, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
});
