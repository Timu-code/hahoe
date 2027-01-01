import { describe, expect, it } from 'vitest';
import { hasLinked, mask, MaskSession, restore, unlink, type LanguagePack } from '../src/index';

const pack: LanguagePack = {
  id: 'test',
  label: (t) => ({ NAME: '이름', PHONE: '전화' })[t] ?? '비공개',
  defaultTypes: new Set(['NAME', 'PHONE']),
};
const session = new MaskSession(pack);
mask('홍길동(010-1234-5678)', [
  { start: 0, end: 3, type: 'NAME', source: 'model', score: 0.9 },
  { start: 4, end: 17, type: 'PHONE', source: 'rule', score: 0.9 },
], session);

/** The text and the HTML of a copy, as they come back */
function copied(text: string, html: string) {
  const r = unlink(text, html, session);
  return { text: restore(r.text, session).text, html: restore(r.html, session).text };
}

describe('a link made of two placeholders', () => {
  const all = '담당자 홍길동(010-1234-5678)에게';

  it.each([
    ['as it is', '[전화1]'],
    ['encoded', '%5B%EC%A0%84%ED%99%941%5D'],
    ['resolved against the page', 'https://chatgpt.com/c/[%EC%A0%84%ED%99%941]'],
    ['as a search', 'https://www.google.com/search?q=%5B%EC%A0%84%ED%99%941%5D&amp;authuser=1'],
  ])('comes back from an address %s', (_, href) => {
    const r = copied('담당자 이름1에게', `<p><span>담당자 </span><a class="x" href="${href}"><span>이름1</span></a><span>에게</span></p>`);
    expect(r.text).toBe(all);
    expect(r.html).toBe('<p><span>담당자 </span><span>홍길동</span>(010-1234-5678)<span>에게</span></p>');
  });

  it('comes back from Markdown with a search for an address', () => {
    expect(restore('담당자 [이름1](https://www.google.com/search?q=%5B%EC%A0%84%ED%99%941%5D)에게', session).text).toBe(all);
  });

  it('leaves Markdown that still has both', () => {
    expect(copied('담당자 [이름1]([전화1])에게', '<p>담당자 <a href="[전화1]">이름1</a>에게</p>').text).toBe(all);
  });

  it('keeps any other word of a link, with the value beside it', () => {
    expect(copied('연락처로 전화', '<a href="[전화1]">연락처</a>로 전화').text).toBe('연락처(010-1234-5678)로 전화');
  });

  it('is found where the link is, not at the same word before it', () => {
    expect(copied('이름1 칸: 이름1', '이름1 칸: <a href="[전화1]">이름1</a>').text).toBe('이름1 칸: 홍길동(010-1234-5678)');
  });

  it('brings back the name alone when the site kept no address', () => {
    expect(copied('담당자 이름1에게', '담당자 <span data-copy-unwrap="" style="">이름1</span>에게').text).toBe('담당자 홍길동에게');
  });

  it('shows that a name is not in the mapping', () => {
    expect(copied('이름9에게', '<a href="[전화1]">이름9</a>에게').text).toBe('[이름9](010-1234-5678)에게');
  });

  it('keeps a real link, and its address as the AI wrote it', () => {
    const r = unlink('이름1 보기', '<a href="https://example.com/[전화1]">이름1</a> 보기', session);
    expect(r).toEqual({ text: '[이름1] 보기', html: '<a href="https://example.com/[전화1]">[이름1]</a> 보기' });
  });

  it('leaves other links and words alone', () => {
    for (const [text, html] of [
      ['문서1과 이름1', '<a href="https://example.com/?q=[전화1]">문서1</a>과 이름1'],
      ['이름9', '<a href="https://example.com/">이름9</a>'],
      ['가격 50%', '<a href="100%">가격</a> 50%'],
    ] as const) expect(unlink(text, html, session)).toEqual({ text, html });
  });

  const row = (who: string, phone: string) => `<tr><td>${who}</td><td><a href="[${phone}]">연락처</a></td></tr>`;

  it('stays in its own row of a table', () => {
    // Without the tags, 연락 and 처리 상태 would read as one more 연락처
    const html = `<table><tr><th>연락</th><th>처리 상태</th></tr>${row('갑', '전화1')}${row('을', '전화2')}</table>`;
    expect(unlink('연락\t처리 상태\n갑\t연락처\n을\t연락처', html, session).text).toBe('연락\t처리 상태\n갑\t연락처([전화1])\n을\t연락처([전화2])');
  });

  it('puts no value in a place that may be of another one', () => {
    const text = '1. 갑: 1\n2. 을: 1';
    const html = '<ol><li>갑: <a href="[전화1]">1</a></li><li>을: <a href="[전화2]">1</a></li></ol>';
    expect(unlink(text, html, session)).toEqual({ text, html: '<ol><li>갑: 1([전화1])</li><li>을: 1([전화2])</li></ol>' });
  });

  it('brings back a name that the text has once more than the HTML', () => {
    expect(unlink('이름1\n담당자 이름1', '<p>담당자 <a href="[전화1]">이름1</a></p>', session).text).toContain('[이름1]([전화1])');
  });

  it('changes what a link shows, not the same word in its address', () => {
    expect(unlink('이름1', '<a href="mailto:이름1@example.com"><b>이름1</b></a>', session).html).toBe('<a href="mailto:이름1@example.com"><b>[이름1]</b></a>');
  });

  it('is seen without a mapping', () => {
    expect(hasLinked('<p>담당자 <a href="https://chatgpt.com/c/[%EC%A0%84%ED%99%941]"><span>이름1</span></a></p>')).toBe(true);
    expect(hasLinked('<span data-copy-unwrap="">이름1</span>')).toBe(true);
    expect(hasLinked('<a href="https://example.com/?q=[전화1]">Section 3</a> <span>이름1</span> <a href="100%">가격</a>')).toBe(false);
  });

  it('stays fast on a long page of links', () => {
    const html = '<a href="https://example.com/"><b>이름</b></a>'.repeat(5000) + '<a '.repeat(5000);
    const started = performance.now();
    unlink('이름'.repeat(5000), html, session);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('stays fast with many placeholders', () => {
    const started = performance.now();
    const r = unlink('이름1 '.repeat(10_000), '<a href="[전화1]">이름1</a> '.repeat(10_000), session);
    expect(r.text).toBe('[이름1]([전화1]) '.repeat(10_000));
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('does not slow down on long runs of tags and brackets', () => {
    const started = performance.now();
    for (const piece of ['<a', '<a>', '<span', '<a "', '<a><b>']) hasLinked(piece.repeat(50_000));
    hasLinked(`<a href="${'<'.repeat(200_000)}">이름1</a>`);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
