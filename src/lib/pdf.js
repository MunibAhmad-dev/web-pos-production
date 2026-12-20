// Turns one of our HTML papers (bill, receipt, statement) into a PDF that looks like the printed one.
// The paper is drawn inside its own hidden frame, so its styles apply and the app's styles don't.
// (html2pdf copies only the element into the app's page: the styles stay behind and the PDF comes out plain.)

const GAP = 12; // mm left free where a page ends and the next one starts

/** Where to end each page, so a row or a line of text is never cut in half. Pixels from the top. */
function pageEnds(el, height, first, later) {
  const top = el.getBoundingClientRect().top;
  const blocks = [...el.querySelectorAll('*')].map((n) => n.getBoundingClientRect()).filter((r) => r.height > 1 && r.height < later / 4).map((r) => [r.top - top, r.bottom - top]);
  const ends = []; let from = 0;
  while (height - from > (from ? later : first) + 1) {
    let end = from + (from ? later : first);
    for (let i = 0; i < 6; i += 1) {
      const cut = Math.min(...blocks.filter(([a, b]) => a < end - 0.5 && b > end + 0.5 && a > from + 1).map(([a]) => a));
      if (!Number.isFinite(cut)) break;
      end = cut;
    }
    ends.push(end); from = end;
  }
  return [...ends, height];
}

/**
 * @param {string} html a whole document
 * @param {{ selector?: string, roll?: number, landscape?: boolean }} options selector: the part to draw (the body if left out);
 *   roll: paper width in mm for a till roll, which is one page as long as the bill. Otherwise A4.
 */
async function draw(html, { selector, roll, landscape } = {}) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  const [paper, tall] = roll ? [roll, 0] : landscape ? [297, 210] : [210, 297];
  const wide = Math.round((paper * 96) / 25.4); // 96 dpi
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${wide}px;height:1123px;border:0;`;
  document.body.appendChild(frame);
  // html2canvas measures fonts with a tiny inline picture on this page; as a block picture all text sits too low
  const inline = document.createElement('style'); inline.textContent = 'body > div > img[src^="data:image/gif"] { display: inline !important }';
  document.head.appendChild(inline);
  try {
    const doc = frame.contentDocument;
    doc.open(); doc.write(html); doc.close();
    // The grey surround some papers have on screen isn't part of the paper
    doc.head.insertAdjacentHTML('beforeend', '<style>html{padding:0!important;background:#fff!important}body{margin:0!important}</style>');
    await Promise.all([doc.fonts?.ready, ...[...doc.images].map((img) => img.decode().catch(() => {}))]);
    await new Promise((r) => setTimeout(r, 60));
    const el = (selector && doc.querySelector(selector)) || doc.body;
    const { width, height: exact } = el.getBoundingClientRect();
    const mm = paper / width; // mm per pixel
    // An A4 sheet that is a hair taller than the page after rounding is still one page
    const height = !roll && exact * mm < tall + 1 ? Math.min(exact, tall / mm) : Math.max(exact, el.scrollHeight);
    const ends = roll ? [height] : pageEnds(el, height, height * mm <= tall + 0.01 ? height : (tall - GAP) / mm, (tall - GAP * 2) / mm);
    const pdf = new jsPDF({ unit: 'mm', format: roll ? [roll, Math.max(roll + 1, height * mm)] : 'a4', orientation: landscape ? 'landscape' : 'portrait', compress: true });
    let from = 0;
    for (const [i, end] of ends.entries()) {
      const canvas = await html2canvas(el, { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff', y: from, width, height: end - from, windowWidth: wide, windowHeight: 1123 });
      if (i) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, i ? GAP : 0, paper, (end - from) * mm);
      from = end;
    }
    return pdf;
  } finally { frame.remove(); inline.remove(); }
}

export const pdfBlob = async (html, options) => (await draw(html, options)).output('blob');
export const savePdf = async (html, filename, options) => (await draw(html, options)).save(filename, { returnPromise: true });
/** The whole paper as one picture, for sending on WhatsApp. */
export async function saveImage(html, filename) {
  const { default: html2canvas } = await import('html2canvas');
  const frame = document.createElement('iframe'); frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;';
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument; doc.open(); doc.write(html); doc.close();
    doc.head.insertAdjacentHTML('beforeend', '<style>html{padding:0!important;background:#fff!important}body{margin:0!important}</style>');
    await Promise.all([doc.fonts?.ready, ...[...doc.images].map((img) => img.decode().catch(() => {}))]);
    const canvas = await html2canvas(doc.body, { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff', windowWidth: 794, height: doc.body.scrollHeight });
    const a = document.createElement('a'); a.download = filename; a.href = canvas.toDataURL('image/png'); a.click();
  } finally { frame.remove(); }
}
