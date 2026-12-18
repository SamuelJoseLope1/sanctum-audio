export interface BasicSlide {
  id: string;
  label: string;
  text: string;
  chordsText?: string;
  refText?: string;
}

export type SectionKind = 'verso' | 'precoro' | 'coro' | 'puente' | 'final' | 'otro';

export function detectSectionKind(label: string): SectionKind {
  const l = String(label || '').toLowerCase();
  if (l.includes('pre')) return 'precoro';
  if (l.includes('coro') || l.includes('chorus')) return 'coro';
  if (l.includes('puente') || l.includes('bridge')) return 'puente';
  if (l.includes('final') || l.includes('outro') || l.includes('tag')) return 'final';
  if (l.includes('verso') || l.includes('verse') || l.includes('estrofa')) return 'verso';
  return 'otro';
}

export function formatSlidesByLines<T extends BasicSlide>(
  slides: T[],
  linesPerSlide: number
): T[] {
  if (!slides || slides.length === 0) return [];

  if (!linesPerSlide || linesPerSlide <= 0) {
    return slides.map((s, idx) => ({
      ...s,
      id: s.id || `orig-${idx}`
    }));
  }

  const result: T[] = [];
  slides.forEach((s, sIdx) => {
    const cleanLines = String(s.text || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const chordLines = s.chordsText
      ? String(s.chordsText)
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
      : [];

    if (cleanLines.length === 0) return;

    for (let i = 0; i < cleanLines.length; i += linesPerSlide) {
      const chunk = cleanLines.slice(i, i + linesPerSlide).join('\n');
      const chordChunk =
        chordLines.length === cleanLines.length
          ? chordLines.slice(i, i + linesPerSlide).join('\n')
          : s.chordsText;
      result.push({
        ...s,
        id: `${s.id || sIdx}-ln-${i}-${linesPerSlide}`,
        text: chunk,
        chordsText: chordChunk
      });
    }
  });

  return result;
}