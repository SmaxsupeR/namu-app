import { describe, expect, it } from 'vitest';
import { nextTopic, searchTopics, SUGGESTED_ORDER } from './search';
import { TOPICS } from './topics';

const ids = (q: string) => searchTopics(q).map((t) => t.id);

describe('grammar search', () => {
  it('finds topics by Russian words and by pattern', () => {
    expect(ids('кажется')).toContain('seems');
    expect(ids('잖아')).toContain('janayo');
  });

  it.each([
    ['먹었잖아', 'janayo'],
    ['갔더라고요', 'deoragoyo'],
    ['먹을래요?', 'will-you'],
    ['비가 올 것 같아요', 'seems'],
    ['동생이 가고 싶어해요', 'feelings'],
    ['늦을 뻔했어요', 'ppeon'],
    ['배울수록', 'surok'],
    ['오자마자', 'jamaja'],
  ])('a real form "%s" finds %s first', (q, id) => expect(ids(q)[0]).toBe(id));

  it('returns everything for an empty query and nothing for nonsense', () => {
    expect(searchTopics('  ').length).toBe(TOPICS.length);
    expect(searchTopics('qwzx')).toEqual([]);
  });
});

describe('suggested order', () => {
  it('covers every topic once, beginner topics first', () => {
    expect(new Set(SUGGESTED_ORDER).size).toBe(TOPICS.length);
    const firstLevel2 = SUGGESTED_ORDER.findIndex((id) => TOPICS.find((t) => t.id === id)!.level === 2);
    expect(SUGGESTED_ORDER.slice(firstLevel2).every((id) => TOPICS.find((t) => t.id === id)!.level === 2)).toBe(true);
  });

  it('suggests the first topic not yet practised', () => {
    expect(nextTopic(new Set())?.id).toBe('batchim');
    expect(nextTopic(new Set(['batchim', 'word-order']))?.id).toBe('copula');
    expect(nextTopic(new Set(SUGGESTED_ORDER))).toBeUndefined();
  });
});
