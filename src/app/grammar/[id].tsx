// One grammar topic. Pattern and what it is for first, then the explanation, how the form
// is built, examples to listen to, common mistakes and related topics. "Practice" is the
// main action at the bottom.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../ui/Text';
import { conjugate } from '../../grammar/conjugate';
import { DRILL_WORDS, isDrillable } from '../../grammar/drill';
import { FORM_LABEL } from '../../grammar/labels';
import { topicById } from '../../grammar/topics';
import { speakKorean } from '../../services/speech';
import { Btn, Empty, IconBtn, Screen, Section } from '../../ui/components';
import { useT } from '../../ui/i18n';
import { GrammarStatus, useGrammarReview } from '../../ui/grammarUi';
import { ListGroup, ListRow } from '../../ui/rows';
import { keepWords, koreanFont, kw, space, type as typeScale, useTheme } from '../../ui/theme';

export default function GrammarTopicScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  const topic = topicById(id);
  const review = useGrammarReview();
  if (!topic) return <Empty icon="alert-circle" title={tr('nothingFound')} />;

  // A few words in this form, built by the conjugator, as a quick table.
  const drill = topic.drill;
  const samples =
    drill?.kind === 'form'
      ? ['가다', '먹다', '하다', '듣다', '살다', '덥다', '좋다', '크다', '바쁘다', '빠르다', '그렇다']
          .map((w) => DRILL_WORDS.find((x) => x.word === w)!)
          .map((w) => ({ w, f: conjugate(w.word, w.kind)?.forms.find((f) => f.id === drill.form)?.text }))
          .filter((x) => x.f && x.f !== x.w.word)
          .slice(0, 6)
      : [];
  const related = (topic.related ?? []).map(topicById).filter((x) => x !== undefined);

  return (
    <Screen footer={isDrillable(topic) ? <Btn icon="edit-3" title={tr('grammarPractice')} onPress={() => router.push(`/grammar-drill?id=${topic.id}`)} /> : undefined}>
      <Stack.Screen options={{ title: tr('sectionGrammar') }} />

      <View style={styles.head}>
        <Text style={[styles.pattern, { color: t.primary }]} accessibilityRole="header">
          {kw(topic.pattern)}
        </Text>
        <Text variant="section" style={keepWords}>{kw(topic.title)}</Text>
        <Text style={[typeScale.body, keepWords, { color: t.textDim }]}>{kw(topic.summary)}</Text>
        {isDrillable(topic) && review ? <GrammarStatus card={review.cards.get(topic.id)} /> : null}
      </View>

      {topic.body.map((p, i) => (
        <Text key={i} style={[typeScale.body, keepWords]}>
          {kw(p)}
        </Text>
      ))}

      {topic.rules ? (
        <>
          <Section>{tr('grammarRules')}</Section>
          <View style={[styles.box, { backgroundColor: t.surface, borderColor: t.divider }]}>
            {topic.rules.map((r, i) => (
              <Text key={i} style={[typeScale.body, keepWords]}>
                • {kw(r)}
              </Text>
            ))}
          </View>
        </>
      ) : null}

      {samples.length ? (
        <>
          <Section>{drill?.kind === 'form' ? FORM_LABEL[drill.form] : ''}</Section>
          <ListGroup>
            {samples.map(({ w, f }) => (
              <View key={w.word} style={styles.sample}>
                <Text style={[styles.sampleBase, { color: t.textDim }]}>{w.word}</Text>
                <Text style={[typeScale.korean, styles.flex, { color: t.text }]}>→ {f}</Text>
                <IconBtn name="volume-1" label={`${tr('listen')}: ${f}`} color={t.primary} onPress={() => speakKorean(f!)} />
              </View>
            ))}
          </ListGroup>
        </>
      ) : null}

      <Section>{tr('examples')}</Section>
      <ListGroup>
        {topic.examples.map((e, i) => (
          <View key={i} style={styles.example}>
            <View style={styles.flex}>
              <Text style={[styles.ko, keepWords, { color: t.text }]}>{kw(e.ko)}</Text>
              <Text style={[typeScale.secondary, { color: t.textDim }]}>{e.ru}</Text>
            </View>
            <IconBtn name="volume-2" label={`${tr('listen')}: ${e.ko}`} color={t.primary} onPress={() => speakKorean(e.ko)} />
          </View>
        ))}
      </ListGroup>

      {topic.mistakes ? (
        <>
          <Section>{tr('grammarMistakes')}</Section>
          <View style={[styles.box, { backgroundColor: t.warnSoft, borderColor: t.warnSoft }]}>
            {topic.mistakes.map((m, i) => (
              <Text key={i} style={[typeScale.body, keepWords]}>
                • {kw(m)}
              </Text>
            ))}
          </View>
        </>
      ) : null}

      {related.length || drill?.kind === 'form' ? (
        <>
          <Section>{tr('grammarRelated')}</Section>
          <ListGroup>
            {related.map((x) => (
              <ListRow key={x.id} title={x.pattern} subtitle={x.title} onPress={() => router.push(`/grammar/${x.id}`)} />
            ))}
            {drill?.kind === 'form' ? <ListRow icon="grid" title={tr('grammarTryOwn')} onPress={() => router.push('/conjugate')} /> : null}
          </ListGroup>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { gap: space.xs },
  pattern: { fontSize: 32, lineHeight: 42, fontFamily: koreanFont, fontWeight: '700' },
  box: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.sm },
  sample: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, paddingRight: space.sm, minHeight: 56 },
  sampleBase: { fontSize: 16, width: 64, fontFamily: koreanFont },
  example: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.lg, paddingRight: space.sm, paddingVertical: space.md },
  ko: { fontSize: 20, lineHeight: 30, fontFamily: koreanFont, fontWeight: '500' },
});
