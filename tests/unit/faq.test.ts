import { describe, it, expect } from 'vitest';
import { faq, homeFaq } from '../../site/src/data/faq';

// The site used to keep the homepage's questions and the Support page's in two places, and they drifted. One array now feeds both, and each
// page derives its FAQPage JSON-LD from the slice it renders.
describe('site FAQ data', () => {
  it('answers seventeen questions, six of them on the homepage', () => {
    expect(faq).toHaveLength(17);
    expect(homeFaq).toHaveLength(6);
  });

  it('draws the homepage slice from the same array', () => {
    for (const item of homeFaq) expect(faq).toContain(item);
  });

  it('carries a question and an answer for every item', () => {
    for (const item of faq) {
      expect(item.q.trim()).not.toBe('');
      expect(item.a.trim()).not.toBe('');
    }
  });

  it('asks each question once', () => {
    expect(new Set(faq.map((item) => item.q)).size).toBe(faq.length);
  });
});
