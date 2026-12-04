// A word of the bundled dictionary. First what the word is: Hangul, pronunciation, listen,
// meanings with examples. Then the secondary parts: conjugation, forms, related words.
// "Add to my dictionary" opens a sheet to pick meanings and the dictionary.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { Fragment, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../ui/Text';
import { getDb } from '../../db';
import { createEntry, findDuplicates, listDictionaries, type DictionarySummary } from '../../db/repo';
import { dictionaryEdition, getDictionary, type Edition } from '../../dict';
import { findWordId, getWordDetail, POS_RU, translationOf, type DictExample, type DictWordDetail } from '../../dict/lookup';
import { subjectName, topicName } from '../../dict/topics';
import { prepareSpeech, speakKorean } from '../../services/speech';
import { SLOW_RATE, useApp } from '../../state/store';
import { Btn, Chip, Empty, Icon, IconBtn, ListenButtons, LoadingState, Screen, Section } from '../../ui/components';
import { FullDictCard, LEVEL_LABEL } from '../../ui/dictUi';
import { conjugate } from '../../grammar/conjugate';
import { KEY_FORMS } from '../../grammar/labels';
import { ConjugationTable } from '../../ui/grammarUi';
import { useT, type StringKey } from '../../ui/i18n';
import { KoreanHero } from '../../ui/KoreanHero';
import { ListGroup, ListRow } from '../../ui/rows';
import { BottomSheet } from '../../ui/sheets';
import { keepWords, koreanFont, kw, space, type as typeScale, useTheme } from '../../ui/theme';

const RELATION_LABEL: Record<string, StringKey> = {
  synonym: 'relSynonym',
  antonym: 'relAntonym',
  derived: 'relDerived',
  see: 'relSee',
  short: 'relShort',
  full: 'relFull',
  honorific: 'relHonorific',
  humble: 'relHumble',
  small: 'relVariant',
  big: 'relVariant',
  soft: 'relVariant',
  strong: 'relVariant',
};
const SHOWN_EXAMPLES = 2;

export default function WordScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  const touch = useApp((s) => s.touch);
  const [word, setWord] = useState<DictWordDetail | null | undefined>(undefined);
  const [edition, setEdition] = useState<Edition>('compact');
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [chosen, setChosen] = useState<number[]>([]);
  const [dicts, setDicts] = useState<DictionarySummary[] | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [have, setHave] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState('');

  useEffect(() => {
    (async () => {
      const db = await getDictionary();
      const w = await getWordDetail(db, Number(id));
      setWord(w);
      setEdition(await dictionaryEdition());
      // Have the neural voice ready by the time the user taps "listen".
      if (w) prepareSpeech([headword(w)], 1);
      if (w) setChosen(w.senses.length ? [w.senses[0].id] : []);
    })().catch(() => setWord(null));
  }, [id]);

  const speak = async (text: string, rate?: number) => {
    if (!(await speakKorean(text, rate))) setNotice(tr('noVoiceText'));
  };

  const openRelated = async (w: string, hom: number) => {
    const found = await findWordId(await getDictionary(), w, hom);
    if (found) router.push(`/word/${found}`);
    else setNotice(`${w}: ${tr('relatedMissing')}`);
  };

  const startAdd = async () => {
    const db = await getDb();
    const list = await listDictionaries(db, Date.now());
    setTarget(list[0]?.id ?? null);
    if (word) {
      const dup = new Set<string>();
      for (const d of list) if ((await findDuplicates(db, d.id, [headword(word)])).size) dup.add(d.id);
      setHave(dup);
    }
    setDicts(list);
  };

  const add = async () => {
    if (!word || !target || chosen.length === 0) return;
    const senses = word.senses.filter((s) => chosen.includes(s.id));
    const example = senses.map((s) => word.examples.get(s.id)?.find((e) => e.kind === 1)?.lines[0] ?? s.example).find(Boolean) ?? '';
    try {
      await createEntry(await getDb(), target, {
        korean: headword(word),
        meanings: [translationOf(senses)],
        partOfSpeech: POS_RU[word.pos] ?? '',
        example,
        notes: word.origin && /[㐀-鿿]/.test(word.origin) ? tr('hanjaNote', { h: word.origin }) : '',
        tags: [],
      });
      touch();
      prepareSpeech([headword(word)], 2);
      setAdded(dicts?.find((d) => d.id === target)?.name ?? '');
      setDicts(null);
    } catch (e) {
      setDicts(null);
      setNotice(`${tr('error')}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  if (word === undefined) return <LoadingState />;
  if (word === null) return <Empty icon="alert-circle" title={tr('nothingFound')} />;

  const conjKind = word.pos === '동사' || word.pos === '보조 동사' ? 'verb' : word.pos === '형용사' || word.pos === '보조 형용사' ? 'adjective' : null;
  const conj = conjKind && word.unit === 'word' ? conjugate(headword(word), conjKind) : null;
  const meta = [POS_RU[word.pos] ?? '', word.level ? tr(LEVEL_LABEL[word.level]) : ''].filter(Boolean).join(' · ');
  const tags = [word.topic ? topicName(word.topic) : '', word.subject ? subjectName(word.subject) : ''].filter(Boolean).join(' · ');
  const wordRelations = word.relations.filter((r) => r.senseId === null);

  const example = (e: DictExample, i: number) => (
    <View key={i} style={styles.example}>
      <View style={styles.flex}>
        {e.lines.map((line, j) => (
          <Text key={j} style={[styles.exampleText, keepWords, { color: t.text }]}>
            {e.kind === 2 ? <Text style={[styles.exampleText, { color: t.textDim }]}>{j % 2 === 0 ? 'A: ' : 'B: '}</Text> : null}
            {kw(line)}
          </Text>
        ))}
      </View>
      <IconBtn name="volume-1" label={`${tr('listen')}: ${e.lines.join(' ')}`} color={t.primary} size={20} onPress={() => speak(e.lines.join(' '))} />
    </View>
  );

  return (
    <Screen
      footer={
        added ? (
          <Btn kind="soft" icon="check" title={tr('addedTo', { name: added })} onPress={() => setAdded(null)} />
        ) : (
          <Btn icon="plus" title={tr('addToMine')} onPress={startAdd} />
        )
      }>
      <Stack.Screen options={{ title: word.word }} />

      {/* What the word is: Hangul as the accent, then how it sounds and what kind of word it is. */}
      <View style={styles.hero}>
        <KoreanHero text={word.word} style={{ color: t.text }} />
        {word.hom > 0 ? <Text style={[typeScale.caption, { color: t.textDim }]}>{tr('homonymN', { n: word.hom })}</Text> : null}
        {word.pron ? <Text style={[typeScale.transcription, { color: t.textDim }]}>[{word.pron}]</Text> : null}
        {word.origin ? <Text style={[styles.hanja, { color: t.text }]}>{word.origin}</Text> : null}
        {meta ? <Text style={[typeScale.secondary, { color: t.textDim }]}>{meta}</Text> : null}
        <View style={styles.listen}>
          <ListenButtons
            label={`${tr('listen')}: ${word.word}`}
            slowLabel={`${tr('listenSlow')}: ${word.word}`}
            onPlay={() => speak(headword(word))}
            onSlow={() => speak(headword(word), SLOW_RATE)}
          />
        </View>
        {tags ? <Text style={[typeScale.caption, styles.center, { color: t.textDim }]}>{tags}</Text> : null}
      </View>
      {word.note ? <Text style={[typeScale.secondary, { color: t.textDim }]}>{word.note}</Text> : null}
      {notice ? (
        <Text style={[typeScale.secondary, { color: t.danger }]} accessibilityLiveRegion="polite">
          {notice}
        </Text>
      ) : null}

      <Section>{tr('meanings')}</Section>
      {word.senses.map((s, i) => {
        const examples = word.examples.get(s.id) ?? (s.example ? [{ kind: 1 as const, lines: [s.example] }] : []);
        const shown = open.has(s.id) ? examples : examples.slice(0, SHOWN_EXAMPLES);
        const rel = word.relations.filter((r) => r.senseId === s.id);
        return (
          <Fragment key={s.id}>
            {i > 0 ? <View style={[styles.divider, { backgroundColor: t.divider }]} /> : null}
            <View style={styles.sense}>
              <View style={styles.senseHead}>
                <Text style={[styles.senseN, { color: t.primary }]}>{s.n}</Text>
                <Text style={[styles.ru, { color: t.text }]}>{s.ru}</Text>
              </View>
              {s.ruDef ? <Text style={[typeScale.body, { color: t.text }]}>{s.ruDef}</Text> : null}
              {s.koDef ? <Text style={[typeScale.secondary, keepWords, { color: t.textDim, fontFamily: koreanFont }]}>{kw(s.koDef)}</Text> : null}
              {word.patterns.get(s.id) ? <Text style={[typeScale.secondary, { color: t.info, fontFamily: koreanFont }]}>{word.patterns.get(s.id)}</Text> : null}
              {shown.map(example)}
              {examples.length > SHOWN_EXAMPLES ? (
                <Btn
                  kind="ghost"
                  small
                  icon={open.has(s.id) ? 'chevron-up' : 'chevron-down'}
                  title={open.has(s.id) ? tr('less') : tr('moreExamples', { n: examples.length - SHOWN_EXAMPLES })}
                  onPress={() => setOpen((o) => new Set(o.has(s.id) ? [...o].filter((x) => x !== s.id) : [...o, s.id]))}
                />
              ) : null}
              {rel.length ? <Relations list={rel} onOpen={openRelated} /> : null}
            </View>
          </Fragment>
        );
      })}

      {/* Secondary: forms of the word and words around it. */}
      {conj ? (
        <>
          <Section>{tr('conjugateTitle')}</Section>
          <ConjugationTable c={conj} only={KEY_FORMS} />
          <ListGroup>
            <ListRow icon="grid" title={tr('conjugateAll')} onPress={() => router.push(`/conjugate?word=${encodeURIComponent(conj.word)}&kind=${conj.kind}`)} />
          </ListGroup>
        </>
      ) : null}
      {word.forms.length ? (
        <>
          <Section>{tr('forms')}</Section>
          <View style={styles.chips}>
            {word.forms.map((f, i) => (
              <Pressable
                key={i}
                onPress={() => speak(f.form)}
                accessibilityRole="button"
                accessibilityLabel={`${tr('listen')}: ${f.form}`}
                style={[styles.form, { borderColor: t.border, backgroundColor: t.surface }]}>
                <Text style={[typeScale.korean, { color: t.text, fontSize: 17, lineHeight: 24 }]}>{f.form}</Text>
                {f.pron ? <Text style={[typeScale.caption, { color: t.textDim }]}>[{f.pron}]</Text> : null}
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      {wordRelations.length ? (
        <>
          <Section>{tr('relatedWords')}</Section>
          <Relations list={wordRelations} onOpen={openRelated} />
        </>
      ) : null}
      {edition === 'compact' ? <FullDictCard compact /> : null}
      <Text style={[typeScale.caption, { color: t.textDim }]}>{tr('dictAttribution', { source: '한국어기초사전 (krdict.korean.go.kr), CC BY-SA 2.0 KR' })}</Text>

      <BottomSheet
        visible={dicts !== null}
        onClose={() => setDicts(null)}
        title={tr('addWordTitle', { w: headword(word) })}
        footer={<Btn icon="plus" title={tr('addToDictionary')} disabled={!target || chosen.length === 0} onPress={add} />}>
        {/* Where first (short list), then which meanings (can be long). */}
        <Section>{tr('chooseDictionary')}</Section>
        {dicts && dicts.length === 0 ? (
          <Btn kind="soft" icon="plus" title={tr('createDictionary')} onPress={() => (setDicts(null), router.push('/dictionary-edit'))} />
        ) : (
          <ListGroup>
            {(dicts ?? []).map((d) => {
              const on = target === d.id;
              return (
                <ListRow
                  key={d.id}
                  leading={<Icon name={on ? 'check-circle' : 'circle'} color={on ? t.primary : t.textDim} />}
                  title={d.name}
                  value={have.has(d.id) ? tr('alreadyThere') : undefined}
                  chevron={false}
                  onPress={() => setTarget(d.id)}
                />
              );
            })}
          </ListGroup>
        )}
        {target && have.has(target) ? <Text style={[typeScale.secondary, { color: t.warn }]}>{tr('duplicateWarning')}</Text> : null}
        {word.senses.length > 1 ? (
          <>
            <Section>{tr('chooseMeanings')}</Section>
            <ListGroup>
              {word.senses.map((s) => {
                const on = chosen.includes(s.id);
                return (
                  <ListRow
                    key={s.id}
                    leading={<Icon name={on ? 'check-square' : 'square'} color={on ? t.primary : t.textDim} />}
                    title={`${s.n}. ${s.ru.split(';')[0]}`}
                    chevron={false}
                    onPress={() => setChosen((c) => (c.includes(s.id) ? c.filter((x) => x !== s.id) : [...c, s.id]))}
                  />
                );
              })}
            </ListGroup>
            {chosen.length === 0 ? <Text style={[typeScale.secondary, { color: t.warn }]}>{tr('addPickMeaning')}</Text> : null}
          </>
        ) : null}
      </BottomSheet>
    </Screen>
  );
}

/** The word as it is learned: affixes keep no hyphen. */
function headword(w: { word: string }) {
  return w.word.replace(/^-|-$/g, '');
}

function Relations({ list, onOpen }: { list: { kind: string; word: string; hom: number }[]; onOpen: (w: string, hom: number) => void }) {
  const t = useTheme();
  const tr = useT();
  const groups = new Map<StringKey, { word: string; hom: number }[]>();
  for (const r of list) {
    const key = RELATION_LABEL[r.kind] ?? 'relSee';
    const g = groups.get(key) ?? [];
    if (!g.some((x) => x.word === r.word)) g.push(r);
    groups.set(key, g);
  }
  return (
    <View style={styles.relations}>
      {[...groups].map(([key, words]) => (
        <View key={key} style={styles.relRow}>
          <Text style={[typeScale.caption, { color: t.textDim }]}>{tr(key)}</Text>
          <View style={styles.chips}>
            {words.map((w) => (
              <Chip key={w.word} label={w.word} onPress={() => onOpen(w.word, w.hom)} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  hero: { alignItems: 'center', gap: space.xs, paddingTop: space.sm },
  hanja: { fontSize: 20, lineHeight: 28 },
  listen: { marginTop: space.xs },
  divider: { height: StyleSheet.hairlineWidth },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sense: { gap: space.sm },
  senseHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  senseN: { fontSize: 18, lineHeight: 26, fontWeight: '700', minWidth: 18 },
  ru: { flex: 1, fontSize: 20, lineHeight: 28, fontWeight: '600' },
  example: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  exampleText: { fontSize: 17, lineHeight: 26, fontFamily: koreanFont },
  form: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: space.md, paddingVertical: space.xs, alignItems: 'center', minHeight: 48, justifyContent: 'center' },
  relations: { gap: space.sm },
  relRow: { gap: space.xs },
});
