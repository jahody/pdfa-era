// Turns raw Ghostscript output into short, grouped, plain-language notes (in Czech).
// level 'info' = expected PDF/A cleanup, page content unchanged; 'warn' = worth checking the output.

// Czech plural: 1 / 2–4 / 0 and 5+
function cz(n, one, few, many) { return n === 1 ? one : n >= 2 && n <= 4 ? few : many; }

const RULES = [
  { re: /Annotation set to non-printing/i, level: 'info',
    text: n => `${cz(n, 'Odstraněna', 'Odstraněny', 'Odstraněno')} ${n} ${cz(n, 'skrytá (netisknutelná) anotace', 'skryté (netisknutelné) anotace', 'skrytých (netisknutelných) anotací')}. PDF/A je nepovoluje; obsah stránek se nezměnil.` },
  { re: /annotation|widget/i, level: 'info',
    text: n => `${cz(n, 'Odstraněna', 'Odstraněny', 'Odstraněno')} ${n} ${cz(n, 'anotace', 'anotace', 'anotací')} typu, který PDF/A nepovoluje (např. zvuk, video nebo 3D). Obsah stránek se nezměnil.` },
  { re: /javascript|launch|action/i, level: 'info',
    text: n => `${cz(n, 'Odstraněn', 'Odstraněny', 'Odstraněno')} ${n} ${cz(n, 'skript nebo akce', 'skripty nebo akce', 'skriptů nebo akcí')}. PDF/A je nepovoluje; odkazy na stránky a webové adresy fungují dál.` },
  { re: /encrypt|password|security/i, level: 'info',
    text: () => 'Odstraněno heslo nebo ochrana proti kopírování. PDF/A šifrování nepovoluje.' },
  { re: /embedded ?file|attachment/i, level: 'info',
    text: n => `${cz(n, 'Upravena', 'Upraveny', 'Upraveno')} ${n} ${cz(n, 'přiložený soubor', 'přiložené soubory', 'přiložených souborů')} pro PDF/A.` },
  { re: /transparen/i, level: 'info',
    text: () => 'Průhlednost upravena pro PDF/A. Pokud záleží na vzhledu, porovnejte stránku s originálem.' },
  { re: /font|glyph|substitut|cmap|charstring/i, level: 'warn',
    text: n => `${n} ${cz(n, 'problém', 'problémy', 'problémů')} s písmem ve zdrojovém souboru. Zkontrolujte, že text v převedeném souboru vypadá správně.` },
  { re: /error|repair|damaged|broken|xref|invalid/i, level: 'warn',
    text: n => `Zdrojové PDF je poškozené (${n} ${cz(n, 'chyba', 'chyby', 'chyb')}); Ghostscript ho opravil. Porovnejte stránky s originálem.` },
];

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
  if (uniqueOther.length) items.push({ level: 'warn', text: `Další hlášení Ghostscriptu (anglicky): ${uniqueOther.slice(0, 3).join(' · ')}${uniqueOther.length > 3 ? ' …' : ''}` });
  return { items, level: items.some(x => x.level === 'warn') ? 'warn' : items.length ? 'info' : 'none' };
}
