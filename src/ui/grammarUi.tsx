// Grammar reference list and the conjugation table.
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { getDictionary } from '../dict';
import { conjugate, FORM_ORDER, type Conjugation, type FormId, type WordKind } from '../grammar/conjugate';
import { FORM_LABEL, FORM_TOPIC, IRREGULAR_LABEL } from '../grammar/labels';
import { isDrillable } from '../grammar/drill';
import { kindOf } from '../grammar/lookupKind';
import { nextTopic, searchTopics } from '../grammar/search';
import { GROUPS, TOPICS, type GrammarTopic } from '../grammar/topics';
import { dueGrammarTopics, getGrammarCards, type GrammarCard } from '../db/grammar';
import { speakKorean } from '../services/speech';
import { Body, Icon, IconBtn, SearchField, Section, SegmentedControl } from './components';
import { ListGroup, ListRow } from './rows';
import { useInterval, useT } from './i18n';
import { useLoad } from './useLoad';
import { keepWords, koreanFont, kw, size, space, type as typeScale, useTheme } from './theme';

const DRILLABLE = TOPICS.filter(isDrillable).map((x) => x.id);

/** Grammar review state: cards by topic and the topics due now. */
export function useGrammarReview(): { cards: Map<string, GrammarCard>; due: string[] } | undefined {
  return useLoad(async (db) => ({ cards: await getGrammarCards(db), due: await dueGrammarTopics(db, Date.now(), DRILLABLE) })).data;
}

/** Status line of one topic: not practised yet, due, or when it comes back. */
export function GrammarStatus({ card }: { card: GrammarCard | undefined }) {
  const t = useTheme();
  const tr = useT();
  const interval = useInterval();
  const now = Date.now();
  if (!card) return <Body dim>{tr('grammarStatusNew')}</Body>;
  if (card.due <= now) return <Body style={{ color: t.warn }}>{tr('grammarStatusDue')}</Body>;
  return <Body dim>{tr('grammarStatusNext', { t: interval(card.due - now) })}</Body>;
}

/** "Grammar to review: N" as one row; nothing when nothing is due. */
export function GrammarDueCard() {
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  const g = useGrammarReview();
  if (!g || g.due.length === 0) return null;
  return (
    <ListGroup>
      <ListRow icon="clock" iconColor={t.warn} title={tr('grammarStartReview')} subtitle={tr('grammarDueCount', { n: g.due.length })} onPress={() => router.push('/grammar-drill?review=1')} />
    </ListGroup>
  );
}

type LevelFilter = 'all' | '1' | '2';

/** The grammar guide: search, level, then topics by group, one surface per group. */
export function GrammarList() {
  const tr = useT();
  const router = useRouter();
  const review = useGrammarReview();
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<LevelFilter>('all');
  const q = query.trim();
  const shown = useMemo(() => searchTopics(q, TOPICS.filter((x) => level === 'all' || String(x.level) === level)), [q, level]);
  const next = review && !q ? nextTopic(new Set(review.cards.keys())) : undefined;
  const row = (x: GrammarTopic) => <TopicRow key={x.id} topic={x} due={!!review?.due.includes(x.id)} onPress={() => router.push(`/grammar/${x.id}`)} />;
  return (
    <View style={styles.gap}>
      <GrammarDueCard />
      <SearchField value={query} onChangeText={setQuery} placeholder={tr('grammarSearch')} />
      <SegmentedControl
        value={level}
        onChange={setLevel}
        options={[
          { value: 'all', label: tr('all') },
          { value: '1', label: cap(tr('levelBeginner')) },
          { value: '2', label: cap(tr('levelIntermediate')) },
        ]}
      />
      {next ? (
        <View>
          <Section>{tr('grammarNext')}</Section>
          <ListGroup>{row(next)}</ListGroup>
        </View>
      ) : null}
      {shown.length === 0 ? <Body dim>{tr('nothingFound')}</Body> : null}
      {/* Search results keep their order (best match first) in one list. */}
      {q && shown.length ? <ListGroup>{shown.map(row)}</ListGroup> : null}
      {q ? null : GROUPS.map((g) => {
        const items = shown.filter((x) => x.group === g.id);
        if (items.length === 0) return null;
        return (
          <View key={g.id}>
            <Section>{g.title}</Section>
            <ListGroup>
              {items.map(row)}
            </ListGroup>
          </View>
        );
      })}
    </View>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function TopicRow({ topic, due, onPress }: { topic: GrammarTopic; due: boolean; onPress: () => void }) {
  const t = useTheme();
  const tr = useT();
  const marks = [topic.level === 2 ? tr('levelIntermediate') : '', due ? tr('grammarStatusDue') : ''].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[topic.pattern, topic.title, marks].filter(Boolean).join('. ')}
      android_ripple={{ color: t.ripple }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: t.surfaceAlt }]}>
      <View style={styles.flex}>
        <Text style={[styles.pattern, { color: t.primary }]}>{topic.pattern}</Text>
        <Text style={typeScale.bodyStrong}>{topic.title}</Text>
        <Text style={[typeScale.secondary, { color: t.textDim }]} numberOfLines={2}>
          {topic.summary}
        </Text>
        {marks ? <Text style={[typeScale.caption, { color: due ? t.warn : t.textDim }]}>{marks}</Text> : null}
      </View>
      <Icon name="chevron-right" size={20} color={t.textDim} />
    </Pressable>
  );
}

/** Forms shown before "More forms": everything up to the modifiers. */
const BASIC_FORMS = new Set<FormId>(FORM_ORDER.slice(0, FORM_ORDER.indexOf('modFuture') + 1));

/** Forms of one word on one surface: what the form is, the form in Hangul, listen. A row opens the topic that explains it. */
export function ConjugationTable({ c, only }: { c: Conjugation; only?: FormId[] }) {
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  const [more, setMore] = useState(false);
  const all = only ? c.forms.filter((f) => only.includes(f.id)) : c.forms;
  // The full table shows the everyday forms first; the rest open on request.
  const basic = only ? all : all.filter((f) => BASIC_FORMS.has(f.id));
  const forms = more ? all : basic;
  const hidden = all.length - basic.length;
  return (
    <View style={styles.gap}>
      <Body dim>{IRREGULAR_LABEL[c.irregular]}</Body>
      <ListGroup>
        {forms.map((f) => {
          const topic = FORM_TOPIC[f.id];
          return (
            <View key={f.id} style={styles.formRow}>
              <Pressable
                style={styles.formMain}
                disabled={!topic}
                onPress={() => router.push(`/grammar/${topic}`)}
                accessibilityRole={topic ? 'link' : undefined}
                accessibilityLabel={`${FORM_LABEL[f.id]}: ${f.text}`}
                android_ripple={{ color: t.ripple }}>
                <Text style={[typeScale.caption, keepWords, { color: t.textDim }]}>{kw(FORM_LABEL[f.id])}</Text>
                <Text style={[typeScale.korean, { color: t.text }]}>{f.text}</Text>
                {f.note ? <Text style={[typeScale.caption, { color: t.info }]}>{tr('honorificNote', { form: f.note })}</Text> : null}
              </Pressable>
              <IconBtn name="volume-1" label={`${tr('listen')}: ${f.text}`} color={t.primary} onPress={() => speakKorean(f.text)} />
            </View>
          );
        })}
        {hidden > 0 ? <ListRow icon={more ? 'chevron-up' : 'chevron-down'} title={more ? tr('fewerForms') : tr('moreForms', { n: hidden })} chevron={false} onPress={() => setMore((x) => !x)} /> : null}
      </ListGroup>
    </View>
  );
}

/** Type a verb or adjective, see every form. Verb or adjective is taken from the dictionary when it knows the word. */
export function Conjugator({ initial = '', initialKind }: { initial?: string; initialKind?: WordKind }) {
  const tr = useT();
  const [word, setWord] = useState(initial);
  const [kind, setKind] = useState<WordKind>(initialKind ?? 'verb');
  const [auto, setAuto] = useState(!initialKind);
  const [nounHada, setNounHada] = useState(false);
  const w = word.trim();

  useEffect(() => {
    if (!/^[가-힣]+다$/.test(w)) return;
    let alive = true;
    getDictionary()
      .then((db) => kindOf(db, w))
      .then((r) => {
        if (!alive) return;
        if (auto && r.kind) setKind(r.kind);
        setNounHada(r.nounHada);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [w, auto]);

  const c = w ? conjugate(w, kind, { nounHada }) : null;
  return (
    <View style={styles.gap}>
      <SearchField
        value={word}
        onChangeText={(v) => {
          setWord(v);
          setAuto(true);
        }}
        placeholder="가다, 먹다, 덥다…"
      />
      <SegmentedControl
        value={kind}
        onChange={(k) => {
          setKind(k);
          setAuto(false);
        }}
        options={[
          { value: 'verb', label: tr('typeVerbOne') },
          { value: 'adjective', label: tr('typeAdjectiveOne') },
        ]}
      />
      {w === '' ? <Body dim>{tr('conjugateHint')}</Body> : null}
      {w !== '' && !c ? <Body dim>{tr('conjugateNeedDa')}</Body> : null}
      {c ? <ConjugationTable c={c} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: size.row },
  pattern: { fontSize: 15, lineHeight: 20, fontFamily: koreanFont, fontWeight: '700' },
  formRow: { flexDirection: 'row', alignItems: 'center', paddingRight: space.sm },
  formMain: { flex: 1, paddingHorizontal: space.lg, paddingVertical: space.sm, minHeight: size.row, justifyContent: 'center' },
});
