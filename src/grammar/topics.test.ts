import { describe, expect, it } from 'vitest';
import { checkDrill, DRILL_WORDS, isDrillable, makeDrill } from './drill';
import { filled, PRACTICE } from './practice';
import { conjugate } from './conjugate';
import { GROUPS, topicById, TOPICS } from './topics';

describe('grammar reference', () => {
  it('has unique ids, known groups, examples and valid links', () => {
    const ids = new Set(TOPICS.map((t) => t.id));
    expect(ids.size).toBe(TOPICS.length);
    for (const t of TOPICS) {
      expect(GROUPS.some((g) => g.id === t.group)).toBe(true);
      expect(t.examples.length).toBeGreaterThanOrEqual(2);
      for (const e of t.examples) {
        expect(e.ko).toMatch(/[가-힣]/);
        expect(e.ru).toMatch(/[а-яё]/i);
      }
      for (const r of t.related ?? []) expect(ids.has(r), `${t.id} → ${r}`).toBe(true);
    }
    expect(TOPICS.length).toBeGreaterThanOrEqual(40);
  });

  it('builds a full drill for every topic that has one', () => {
    for (const t of TOPICS.filter((x) => x.drill)) {
      const tasks = makeDrill(t, 10, () => 0.42);
      expect(tasks.length, t.id).toBe(10);
      for (const task of tasks) {
        expect(task.answer).not.toBe(task.base);
        if (!task.options) expect(checkDrill(task, ` ${task.answer}. `)).toBe(true);
      }
    }
  });

  it('gives an exercise to every topic', () => {
    const without = TOPICS.filter((x) => !isDrillable(x)).map((x) => x.id);
    expect(without).toEqual([]);
  });

  it('has well-formed sentence exercises for known topics', () => {
    const ids = new Set(TOPICS.map((t) => t.id));
    for (const [id, items] of Object.entries(PRACTICE)) {
      expect(ids.has(id), id).toBe(true);
      expect(items.length, id).toBeGreaterThanOrEqual(2);
      for (const x of items) {
        expect(x.ko.split('___').length, x.ko).toBe(2);
        expect(x.ru).toMatch(/[а-яё]/i);
        expect(x.wrong.length, x.ko).toBeGreaterThanOrEqual(1);
        expect(x.wrong, x.ko).not.toContain(x.answer);
        expect(new Set(x.wrong).size, x.ko).toBe(x.wrong.length);
        if (x.ko !== '___') expect(filled(x, x.answer)).toMatch(/[가-힣]/);
      }
    }
  });

  it('mixes sentences into typing drills and asks missed sentences first', () => {
    const tasks = makeDrill(topicById('because')!, 10, () => 0.3);
    expect(tasks.length).toBe(10);
    const sentences = tasks.filter((x) => x.options);
    expect(sentences.length).toBe(3);
    for (const x of sentences) expect(x.options).toContain(x.answer);
    const only = makeDrill(topicById('eseo')!, 10, () => 0.3);
    expect(only.every((x) => x.options)).toBe(true);
    expect(only.length).toBe(PRACTICE.eseo.length);
    const missed = PRACTICE.eseo[4].ko;
    expect(makeDrill(topicById('eseo')!, 10, () => 0.7, [missed])[0].base).toBe(missed);
  });

  it('every drill word conjugates', () => {
    for (const w of DRILL_WORDS) expect(conjugate(w.word, w.kind), w.word).not.toBeNull();
  });

  it('checks answers strictly apart from spacing and final punctuation', () => {
    const [task] = makeDrill(topicById('polite')!, 1, () => 0);
    expect(checkDrill(task, task.answer)).toBe(true);
    expect(checkDrill(task, task.answer + '요')).toBe(false);
    const future = makeDrill(topicById('future')!, 10, () => 0.3)[0];
    expect(checkDrill(future, future.answer.replace(' ', '  '))).toBe(true);
  });

  it('gives particle drills with the right form', () => {
    const tasks = makeDrill(topicById('direction')!, 20, () => 0.5);
    expect(tasks.find((t) => t.base === '서울')?.answer).toBe('서울로');
    expect(tasks.find((t) => t.base === '집')?.answer).toBe('집으로');
  });
});
