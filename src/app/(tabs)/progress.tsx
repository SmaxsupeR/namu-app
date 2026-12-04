// Progress: words (remembered / learning / not started), answers, the last week and
// the next one, grammar. Accuracy and difficult words are details, opened on request.
// Words, cards and answers are named apart: a word has a card per direction, and
// every question asked is an answer.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../ui/Text';
import { getAccuracy, getDailyActivity, getForecast, getHardestWords, getOverview, type Accuracy, type AccuracyKind } from '../../db/repo';
import { dueGrammarTopics, getGrammarCards } from '../../db/grammar';
import { isDrillable } from '../../grammar/drill';
import { nextTopic } from '../../grammar/search';
import { TOPICS } from '../../grammar/topics';
import { useApp } from '../../state/store';
import { Bar, Body, Btn, Card, Empty, LoadingState, Row, Screen, Section, Title } from '../../ui/components';
import { ListGroup, ListRow } from '../../ui/rows';
import { useT, WEEKDAYS, type StringKey, type T } from '../../ui/i18n';
import { space, type as typeScale, useTheme } from '../../ui/theme';
import { useLoad } from '../../ui/useLoad';

const ACCURACY_LABEL: Record<AccuracyKind, StringKey> = { recognition: 'accRecognition', ko_ru: 'accKoRu', ru_ko: 'accRuKo', listening: 'accListening', writing: 'accWriting' };
const DRILLABLE = TOPICS.filter(isDrillable).map((x) => x.id);

function duration(tr: T, ms: number): string {
  const minutes = Math.round(ms / 60000);
  return minutes < 60 ? tr('minutes', { n: minutes }) : tr('hours', { h: Math.floor(minutes / 60), m: minutes % 60 });
}

export default function Progress() {
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  const lang = useApp((s) => s.settings.language);
  const [details, setDetails] = useState(false);
  const { data } = useLoad(async (db) => {
    const now = Date.now();
    const [overview, activity, forecast, accuracy, freeAccuracy, hardest, grammarCards, grammarDue] = await Promise.all([
      getOverview(db, now),
      getDailyActivity(db, now, 7),
      getForecast(db, now, 7),
      getAccuracy(db),
      getAccuracy(db, { sessionKind: 'free' }),
      getHardestWords(db, 8),
      getGrammarCards(db),
      dueGrammarTopics(db, now, DRILLABLE),
    ]);
    return { overview, activity, forecast, accuracy, freeAccuracy, hardest, grammarCards, grammarDue };
  });

  if (!data) {
    return (
      <Screen top>
        <Title>{tr('tabProgress')}</Title>
        <LoadingState />
      </Screen>
    );
  }
  const { overview: o, activity, forecast, accuracy, freeAccuracy, hardest, grammarCards, grammarDue } = data;
  const weekday = (ts: number) => WEEKDAYS[lang][new Date(ts).getDay()];
  const started = new Set(grammarCards.keys());
  const practised = DRILLABLE.filter((id) => started.has(id)).length;
  const next = nextTopic(started);

  if (o.totalWords === 0 && o.totalAnswers === 0 && practised === 0) {
    return (
      <Screen top>
        <Title>{tr('tabProgress')}</Title>
        <Empty icon="trending-up" title={tr('noStats')} text={tr('progressEmptyHint')} action={<Btn icon="book" title={tr('tabMyWords')} onPress={() => router.push('/dictionaries')} />} />
      </Screen>
    );
  }

  return (
    <Screen top>
      <Title>{tr('tabProgress')}</Title>

      {/* ---------- Words ---------- */}
      <Section>{tr('progressWords')}</Section>
      <Card>
        <View style={styles.big} accessible accessibilityLabel={`${tr('statWords')}: ${o.totalWords}`}>
          <Text style={[styles.bigValue, { color: t.text }]}>{o.totalWords}</Text>
          <Text style={[typeScale.secondary, { color: t.textDim }]}>{tr('statWords')}</Text>
        </View>
        {o.totalWords > 0 ? (
          <View style={[styles.stack, { backgroundColor: t.surfaceAlt }]} importantForAccessibility="no-hide-descendants">
            <View style={{ flex: o.stableWords, backgroundColor: t.primary }} />
            <View style={{ flex: o.learningWords, backgroundColor: t.info }} />
            <View style={{ flex: o.newWords, backgroundColor: t.surfaceAlt }} />
          </View>
        ) : null}
        <Legend color={t.primary} label={tr('statStable')} hint={tr('statStableHint')} value={o.stableWords} />
        <Legend color={t.info} label={tr('statLearning')} hint={tr('statLearningHint')} value={o.learningWords} />
        <Legend color={t.border} label={tr('statNew')} value={o.newWords} />
        <Text style={[typeScale.secondary, { color: t.textDim }]}>{tr('progressCards', { n: o.totalCards })}</Text>
      </Card>

      {/* ---------- Answers ---------- */}
      <Section>{tr('progressAnswers')}</Section>
      <Row style={styles.tiles}>
        <Tile label={tr('statReviews')} value={String(o.totalAnswers)} />
        <Tile label={tr('statTime')} value={duration(tr, o.totalMs)} />
        {o.streakDays > 0 ? <Tile label={tr('statStreakDays')} value={String(o.streakDays)} /> : null}
      </Row>

      <Card>
        <Row style={styles.between}>
          <Text style={typeScale.bodyStrong}>{tr('activity')}</Text>
          <Text style={[typeScale.secondary, { color: t.textDim }]}>{tr('progressToday', { n: o.answersToday })}</Text>
        </Row>
        <Chart items={activity.map((d) => ({ label: weekday(d.day), value: d.answers }))} color={t.primary} unit={tr('progressAnswersUnit')} />
      </Card>

      <Card>
        <Row style={styles.between}>
          <Text style={typeScale.bodyStrong}>{tr('forecast')}</Text>
          <Text style={[typeScale.secondary, { color: t.textDim }]}>{tr('progressDueNow', { n: o.dueNow })}</Text>
        </Row>
        <Chart items={forecast.map((d) => ({ label: weekday(d.day), value: d.count }))} color={t.info} unit={tr('progressCardsUnit')} />
      </Card>

      {/* ---------- Grammar ---------- */}
      <Section>{tr('sectionGrammar')}</Section>
      <ListGroup>
        <ListRow icon="layers" title={tr('progressTopics')} value={tr('progressOf', { n: practised, total: DRILLABLE.length })} chevron={false} />
        {grammarDue.length ? <ListRow icon="clock" iconColor={t.warn} title={tr('grammarStartReview')} value={String(grammarDue.length)} onPress={() => router.push('/grammar-drill?review=1')} /> : null}
        {next ? <ListRow icon="arrow-right-circle" title={tr('grammarNext')} subtitle={`${next.pattern} — ${next.title}`} onPress={() => router.push(`/grammar/${next.id}`)} /> : null}
      </ListGroup>

      {/* ---------- Details ---------- */}
      <ListGroup>
        <ListRow icon={details ? 'chevron-up' : 'chevron-down'} title={tr('progressDetails')} subtitle={tr('progressDetailsHint')} chevron={false} onPress={() => setDetails((x) => !x)} />
      </ListGroup>
      {details ? (
        <>
          {accuracy.length > 0 ? <AccuracyCard title={tr('accuracy')} items={accuracy} note={tr('accuracyNote')} /> : null}
          {freeAccuracy.length > 0 ? <AccuracyCard title={tr('freePracticeStats')} items={freeAccuracy} note={tr('freeNoScheduleNote')} /> : null}
          <Section>{tr('hardest')}</Section>
          {hardest.length === 0 ? (
            <Body dim>{tr('hardestNone')}</Body>
          ) : (
            <ListGroup>
              {hardest.map((w) => (
                <ListRow
                  key={w.id}
                  title={w.korean}
                  subtitle={w.meaning ?? undefined}
                  value={tr('lapses', { n: w.mistakes })}
                  onPress={() => router.push(`/entry?dictionaryId=${w.dictionaryId}&id=${w.id}`)}
                />
              ))}
              <ListRow icon="zap" title={tr('progressPracticeHard')} onPress={() => router.push('/free?source=hard')} />
            </ListGroup>
          )}
        </>
      ) : null}
    </Screen>
  );
}

function AccuracyCard({ title, items, note }: { title: string; items: Accuracy[]; note: string }) {
  const t = useTheme();
  const tr = useT();
  return (
    <>
      <Section>{title}</Section>
      <Card>
        {items.map((a) => (
          <View key={a.kind} style={styles.accuracy}>
            <Row style={styles.between}>
              <Text style={[typeScale.bodyStrong, styles.flex]}>{tr(ACCURACY_LABEL[a.kind])}</Text>
              <Text style={[typeScale.secondary, { color: t.textDim }]} numberOfLines={1}>{tr('progressAccuracy', { p: Math.round((a.correct / a.total) * 100), n: a.total })}</Text>
            </Row>
            <Bar value={a.correct / a.total} label={tr(ACCURACY_LABEL[a.kind])} />
          </View>
        ))}
        <Body dim>{note}</Body>
      </Card>
    </>
  );
}

function Legend({ color, label, hint, value }: { color: string; label: string; hint?: string; value: number }) {
  const t = useTheme();
  return (
    <View style={styles.legend} accessible accessibilityLabel={`${label}: ${value}${hint ? `. ${hint}` : ''}`}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <View style={styles.flex}>
        <Text style={typeScale.body}>{label}</Text>
        {hint ? <Text style={[typeScale.caption, { color: t.textDim }]}>{hint}</Text> : null}
      </View>
      <Text style={typeScale.bodyStrong}>{value}</Text>
    </View>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  const t = useTheme();
  return (
    <Card style={styles.tile} accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.tileValue, { color: t.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={[typeScale.caption, { color: t.textDim }]}>{label}</Text>
    </Card>
  );
}

function Chart({ items, color, unit }: { items: { label: string; value: number }[]; color: string; unit: string }) {
  const t = useTheme();
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <View style={styles.chart}>
      {items.map((item, i) => (
        <View key={i} style={styles.column} accessible accessibilityLabel={`${item.label}: ${item.value} ${unit}`}>
          <Text style={[styles.columnValue, { color: t.textDim }]}>{item.value > 0 ? item.value : ''}</Text>
          <View style={styles.columnTrack}>
            <View style={{ height: `${Math.max(item.value > 0 ? 6 : 2, (item.value / max) * 100)}%`, backgroundColor: item.value > 0 ? color : t.border, borderRadius: 4 }} />
          </View>
          <Text style={[styles.columnLabel, { color: t.textDim }]} numberOfLines={1}>
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  between: { justifyContent: 'space-between', alignItems: 'baseline', gap: space.md },
  big: { gap: 0 },
  bigValue: { fontSize: 40, lineHeight: 48, fontWeight: '700' },
  stack: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  tiles: { gap: space.md, alignItems: 'stretch' },
  tile: { flex: 1, padding: space.md, gap: 2 },
  tileValue: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  chart: { flexDirection: 'row', gap: space.sm, height: 140 },
  column: { flex: 1, alignItems: 'stretch', gap: 4 },
  columnValue: { fontSize: 12, textAlign: 'center', height: 16 },
  columnTrack: { flex: 1, justifyContent: 'flex-end' },
  columnLabel: { fontSize: 12, textAlign: 'center' },
  accuracy: { gap: 6 },
});
