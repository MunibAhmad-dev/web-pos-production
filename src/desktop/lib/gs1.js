/**
 * GS1 code reader for medicine packs (DataMatrix / GS1-128 as typed by a barcode scanner).
 * Reads the parts a pharmacy needs: (01) product code, (17) expiry, (11) mfg date, (10) batch no, (21) serial.
 * Scanners send the group separator as \x1d, or as nothing at all between fixed-length parts —
 * both are handled. Returns null for an ordinary barcode.
 */

const GS = '\x1d';

function ymd(v) {
  if (!/^\d{6}$/.test(v)) return undefined;
  const y = 2000 + Number(v.slice(0, 2));
  const m = Number(v.slice(2, 4));
  let d = Number(v.slice(4, 6));
  if (m < 1 || m > 12) return undefined;
  if (d === 0) d = new Date(y, m, 0).getDate();            // "00" = last day of the month
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseGs1(raw) {
  let s = String(raw || '').trim();
  if (!s) return null;
  s = s.replace(/^\](d2|C1|e0|Q3)/, '');                   // symbology prefix some scanners add
  // Human-readable form: (01)08901234567890(17)261231(10)AB123
  if (s.startsWith('(')) {
    const out = {};
    const re = /\((\d{2})\)([^(]+)/g;
    let m;
    while ((m = re.exec(s))) {
      const [, ai, val] = m;
      if (ai === '01') out.gtin = val.trim();
      else if (ai === '17') out.expiry = ymd(val.trim());
      else if (ai === '11') out.mfg = ymd(val.trim());
      else if (ai === '10') out.batch = val.trim();
      else if (ai === '21') out.serial = val.trim();
    }
    return out.gtin || out.batch ? out : null;
  }
  // Raw form must start with a known AI and be long enough to be GS1.
  if (!/^(01\d{14}|10|17\d{6}|11\d{6})/.test(s) || s.length < 16) return null;
  const out = {};
  let i = 0;
  const fixed = { '01': 14, '17': 6, '11': 6, '15': 6, '13': 6 };
  let guard = 0;
  while (i < s.length && guard++ < 20) {
    if (s[i] === GS) { i++; continue; }
    const ai = s.slice(i, i + 2);
    i += 2;
    if (fixed[ai]) {
      const v = s.slice(i, i + fixed[ai]); i += fixed[ai];
      if (ai === '01') out.gtin = v;
      else if (ai === '17') out.expiry = ymd(v);
      else if (ai === '11') out.mfg = ymd(v);
    } else if (ai === '10' || ai === '21') {
      // variable length: up to the separator, or up to the next fixed AI when the scanner dropped the separator
      let end = s.indexOf(GS, i);
      if (end < 0) end = s.length;
      let v = s.slice(i, end);
      if (end === s.length) {
        const tail = v.match(/(17\d{6}|11\d{6})$/);
        if (tail && v.length > tail[0].length) { v = v.slice(0, v.length - tail[0].length); end = i + v.length; }
      }
      if (ai === '10') out.batch = v.slice(0, 20); else out.serial = v.slice(0, 20);
      i = end;
    } else {
      break;                                               // unknown AI — stop, keep what we have
    }
  }
  return out.gtin || out.batch ? out : null;
}
