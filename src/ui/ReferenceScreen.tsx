// The reference: the whole Korean–Russian dictionary (searched in either language or browsed
// by word type, level, topic and situation), the grammar guide and the conjugation table.
// Shown by /reference (from Explore) and the older /translate route.
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDictionary } from '../dict';
import { browse, countWords, queryKind, search, subjectCounts, type DictFilter, type DictWord } from '../dict/lookup';
import { subjectName, topicName, TOP_TOPICS } from '../dict/topics';
import { Body, Btn, Chip, LoadingState, SearchField, Section, SegmentedControl, Title } from './components';
import { FilterSheet } from './sheets';
import { FilterPanel, FullDictCard, TYPE_LABEL, LEVEL_LABEL, WordRow } from './dictUi';
import { Conjugator, GrammarList } from './grammarUi';
import { useT } from './i18n';
import { radius, space, useTheme } from './theme';

const PAGE = 40;

export type ReferenceSection = 'words' | 'grammar' | 'conjugate';
const SECTIONS: ReferenceSection[] = ['words', 'grammar', 'conjugate'];

/**
 * The reference: the Korean–Russian dictionary, the grammar guide and the conjugation table.
 * `embedded`: opened from Explore as a stack screen, which shows the title and back button.
 */
export function ReferenceScreen({ embedded }: { embedded: boolean }) {
  const params = useLocalSearchParams<{ section?: string; focus?: string }>();
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DictFilter>({});
  const [showFilters, setShowFilters] = useState(false);
  // Filter choices are a draft until Apply.
  const [draft, setDraft] = useState<DictFilter>({});
  const [items, setItems] = useState<DictWord[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [error, setError] = useState(false);
  // The tab holds three references: the dictionary, the grammar guide and the conjugation table.
  const [section, setSection] = useState<ReferenceSection>(SECTIONS.includes(params.section as ReferenceSection) ? (params.section as ReferenceSection) : 'words');
  const request = useRef(0);

  const active = Object.values(filter).filter((v) => v !== undefined).length;
  const q = query.trim();
  const mode: 'search' | 'browse' | 'start' = queryKind(q) !== 'none' ? 'search' : active > 0 ? 'browse' : 'start';

  useEffect(() => {
    getDictionary()
      .then((db) => subjectCounts(db))
      .then((rows) => setSubjects(rows.map((r) => r.subject)))
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    const id = ++request.current;
    if (mode === 'start') {
      setItems([]);
      setTotal(null);
      return;
    }
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const db = await getDictionary();
        const found = mode === 'search' ? await search(db, q, 60, filter) : await browse(db, filter, 0, PAGE);
        const n = mode === 'browse' ? await countWords(db, filter) : found.length;
        if (id !== request.current) return;
        setItems(found);
        setTotal(n);
        setError(false);
      } catch {
        if (id === request.current) setError(true);
      } finally {
        if (id === request.current) setLoading(false);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [q, filter, mode]);

  const more = async () => {
    if (mode !== 'browse' || loading || total === null || items.length >= total) return;
    const id = request.current;
    setLoading(true);
    try {
      const next = await browse(await getDictionary(), filter, items.length, PAGE);
      if (id === request.current) setItems((cur) => [...cur, ...next]);
    } finally {
      setLoading(false);
    }
  };

  // Active filters as removable chips under the search field.
  const activeChips: { key: keyof DictFilter; label: string }[] = [
    filter.type ? { key: 'type' as const, label: tr(TYPE_LABEL[filter.type]) } : null,
    filter.level ? { key: 'level' as const, label: tr(LEVEL_LABEL[filter.level]) } : null,
    filter.topic ? { key: 'topic' as const, label: topicName(filter.topic) } : null,
    filter.subject ? { key: 'subject' as const, label: subjectName(filter.subject) } : null,
  ].filter((x) => x !== null);
  const openFilters = () => {
    setDraft(filter);
    setShowFilters(true);
  };
  // From Explore a section is opened directly; the section switch is only for the old /translate route.
  const fixed = embedded && SECTIONS.includes(params.section as ReferenceSection);

  const header = (
    <View style={styles.header}>
      {embedded ? null : <Title>{tr('tabTranslate')}</Title>}
      {fixed ? null : (
        <SegmentedControl
          value={section}
          onChange={setSection}
          options={[
            { value: 'words', label: tr('sectionWords') },
            { value: 'grammar', label: tr('sectionGrammar') },
            { value: 'conjugate', label: tr('sectionConjugate') },
          ]}
        />
      )}
      {section === 'grammar' ? <GrammarList /> : null}
      {section === 'conjugate' ? <Conjugator /> : null}
      {section === 'words' ? (
        <>
          <SearchField
            value={query}
            onChangeText={(v) => setQuery(v.slice(0, 100))}
            placeholder={tr('translatePlaceholder')}
            autoFocus={params.focus === '1'}
            onPaste={async () => setQuery((await Clipboard.getStringAsync()).trim().slice(0, 100))}
            onFilter={openFilters}
            filtersActive={active > 0}
            filterLabel={active ? tr('filtersN', { n: active }) : tr('filtersTitle')}
          />
          {activeChips.length ? (
            <View style={styles.chips}>
              {activeChips.map((c) => (
                <Chip key={c.key} icon="x" active label={c.label} onPress={() => setFilter((f) => ({ ...f, [c.key]: undefined }))} />
              ))}
            </View>
          ) : null}
          {error ? <Body style={{ color: t.danger }}>{tr('dictUnavailable')}</Body> : null}
          {mode !== 'start' && loading && items.length === 0 ? <LoadingState /> : null}
          {mode === 'browse' && total !== null ? <Body dim>{tr('wordsFound', { n: total })}</Body> : null}
          {mode !== 'start' && !loading && items.length === 0 ? (
            <>
              <Body dim>{active ? tr('nothingWithFilters') : tr('lookupNothing')}</Body>
              {active ? <Btn kind="soft" small icon="x" title={tr('resetFilters')} onPress={() => setFilter({})} /> : null}
            </>
          ) : null}
          {mode === 'start' ? (
            <>
              <Body dim>{tr('translateHint')}</Body>
              <Section>{tr('browseTopics')}</Section>
              <View style={styles.chips}>
                {TOP_TOPICS.map((x) => (
                  <Chip key={x} label={topicName(x)} onPress={() => setFilter({ topic: x })} />
                ))}
              </View>
              <Btn kind="ghost" small icon="sliders" title={tr('browseByType')} onPress={openFilters} />
              <FullDictCard />
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: t.bg }]}>
      <FlatList
        data={section === 'words' ? items : []}
        keyExtractor={(w) => String(w.id)}
        renderItem={({ item, index }) => (
          // Results are rows on one surface: rounded at the ends, hairlines between.
          <View
            style={[
              styles.item,
              { backgroundColor: t.surface, borderColor: t.divider },
              index === 0 && styles.first,
              index === items.length - 1 && styles.last,
              index > 0 && { borderTopColor: t.divider, borderTopWidth: StyleSheet.hairlineWidth },
            ]}>
            <WordRow word={item} onPress={() => router.push(`/word/${item.id}`)} />
          </View>
        )}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        onEndReached={more}
        onEndReachedThreshold={0.5}
        contentContainerStyle={[styles.list, { paddingTop: (embedded ? 0 : insets.top) + space.lg, paddingBottom: insets.bottom + space.xl }]}
      />
      <FilterSheet
        visible={showFilters}
        onClose={() => setShowFilters(false)}
        title={tr('filtersTitle')}
        applyLabel={tr('apply')}
        resetLabel={tr('reset')}
        onReset={() => setDraft({})}
        onApply={() => setFilter(draft)}>
        <FilterPanel filter={draft} onChange={setDraft} subjects={subjects} />
      </FilterSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingHorizontal: space.lg },
  header: { gap: space.md, marginBottom: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  item: { borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderTopWidth: StyleSheet.hairlineWidth },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: StyleSheet.hairlineWidth },
});
