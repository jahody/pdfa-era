// Turns raw Ghostscript output into short, grouped, plain-language notes.
// level 'info' = expected PDF/A cleanup, page content unchanged; 'warn' = worth checking the output.

const RULES = [
  { re: /Annotation set to non-printing/i, level: 'info',
    text: n => `${n} hidden (non-printing) ${plural(n, 'annotation')} removed. PDF/A doesn't allow them; page content is unchanged.` },
  { re: /annotation|widget/i, level: 'info',
    text: n => `${n} ${plural(n, 'annotation')} of a type PDF/A doesn't allow removed (e.g. sound, movie or 3D comments). Page content is unchanged.` },
  { re: /javascript|launch|action/i, level: 'info',
    text: n => `${n} ${plural(n, 'script or action', 'scripts or actions')} removed. PDF/A doesn't allow them; links to pages and web addresses still work.` },
  { re: /encrypt|password|security/i, level: 'info',
    text: () => 'Password or copy protection removed. PDF/A doesn\'t allow encryption.' },
  { re: /embedded ?file|attachment/i, level: 'info',
    text: n => `${n} attached ${plural(n, 'file')} handled for PDF/A.` },
  { re: /transparen/i, level: 'info',
    text: () => 'Transparency adjusted for PDF/A. Compare a page if the layout matters.' },
  { re: /font|glyph|substitut|cmap|charstring/i, level: 'warn',
    text: n => `${n} font ${plural(n, 'problem')} in the source. Check that the text looks right in the converted file.` },
  { re: /error|repair|damaged|broken|xref|invalid/i, level: 'warn',
    text: n => `The source PDF is damaged (${n} ${plural(n, 'error')}); Ghostscript repaired it. Compare the pages with the original.` },
];

function plural(n, one, many = one + 's') { return n === 1 ? one : many; }

// Ghostscript messages may span several lines; continuation lines start with whitespace.
export function splitMessages(lines) {
  const msgs = [];
  for (const raw of lines.join('\n').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    if (/^\s/.test(line) && msgs.length) msgs[msgs.length - 1] += ' ' + line.trim();
    else msgs.push(line.trim());
  }
  return msgs.map(m => m.replace(/^GPL Ghostscript [\d.]+:\s*/, '').replace(/^\*+\s*/, ''));
}

export function summarize(lines) {
  const msgs = splitMessages(lines);
  const counts = new Map();
  const other = [];
  for (const m of msgs) {
    const i = RULES.findIndex(r => r.re.test(m));
    if (i < 0) other.push(m);
    else counts.set(i, (counts.get(i) || 0) + 1);
  }
  const items = [...counts].sort((a, b) => a[0] - b[0]).map(([i, n]) => ({ level: RULES[i].level, text: RULES[i].text(n) }));
  const uniqueOther = [...new Set(other)];
  if (uniqueOther.length) items.push({ level: 'warn', text: `Other message${uniqueOther.length > 1 ? 's' : ''} from Ghostscript: ${uniqueOther.slice(0, 3).join(' · ')}${uniqueOther.length > 3 ? ' …' : ''}` });
  return { items, level: items.some(x => x.level === 'warn') ? 'warn' : items.length ? 'info' : 'none' };
}
