// Shared PDF/A-3b conversion logic (runs in the Web Worker and in Node tests).
export const OUTPUT_CONDITION = 'sRGB IEC61966-2.1';

const psString = s => s.replace(/[\\()]/g, m => '\\' + m).replace(/[^\x20-\x7e]/g, '');

export function pdfaDef(title) {
  return `%!
/ICCProfile (/work/srgb.icc) def
[/_objdef {icc_PDFA} /type /stream /OBJ pdfmark
[{icc_PDFA} << /N 3 >> /PUT pdfmark
[{icc_PDFA} ICCProfile (r) file /PUT pdfmark
[/_objdef {OutputIntent_PDFA} /type /dict /OBJ pdfmark
[{OutputIntent_PDFA} <<
  /Type /OutputIntent
  /S /GTS_PDFA1
  /DestOutputProfile {icc_PDFA}
  /OutputConditionIdentifier (${OUTPUT_CONDITION})
  /Info (${OUTPUT_CONDITION})
  /RegistryName (http://www.color.org)
>> /PUT pdfmark
[{Catalog} << /OutputIntents [ {OutputIntent_PDFA} ] >> /PUT pdfmark
${title ? `[ /Title (${psString(title)}) /DOCINFO pdfmark` : ''}
`;
}

export function gsArgs() {
  return [
    '-dPDFA=3', '-dBATCH', '-dNOPAUSE', '-dNOOUTERSAVE', '-dQUIET',
    '-sDEVICE=pdfwrite',
    '-sColorConversionStrategy=RGB',
    '-dPDFACompatibilityPolicy=1',
    '-dEmbedAllFonts=true', '-dSubsetFonts=true',
    '--permit-file-read=/work/',
    '-sOutputFile=/work/out.pdf',
    '/work/PDFA_def.ps',
    '/work/in.pdf',
  ];
}

// Runs one conversion on a fresh Ghostscript module instance (callMain is single-use).
export function convertWithModule(M, inputBytes, iccBytes, title) {
  try { M.FS.mkdir('/work'); } catch {}
  M.FS.writeFile('/work/in.pdf', inputBytes);
  M.FS.writeFile('/work/srgb.icc', iccBytes);
  M.FS.writeFile('/work/PDFA_def.ps', pdfaDef(title));
  let code;
  try { code = M.callMain(gsArgs()); }
  catch (e) { if (typeof e?.status !== 'number') throw e; code = e.status; }
  let out = null;
  try { out = M.FS.readFile('/work/out.pdf'); } catch {}
  if (code !== 0 || !out || out.length < 100) throw new Error(`Ghostscript skončil s chybou (kód ${code})`);
  return out;
}
