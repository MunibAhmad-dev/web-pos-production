// The PIN asked before New sale opens. It belongs to this computer, and is asked again when the browser is reopened.
const PIN = 'pos_pin'; const OPEN = 'pos_pin_ok';
const read = (box, k) => { try { return box.getItem(k) || ''; } catch { return ''; } };
export const salesPin = () => read(localStorage, PIN);
export const salesLocked = () => !!salesPin() && read(sessionStorage, OPEN) !== '1';
export const openSales = (pin) => { if (pin !== salesPin()) return false; try { sessionStorage.setItem(OPEN, '1'); } catch { /* asked again next time */ } return true; };
export function saveSalesPin(pin) {
  if (pin) localStorage.setItem(PIN, pin); else localStorage.removeItem(PIN);
  try { sessionStorage.setItem(OPEN, '1'); } catch { /* ignore */ } // whoever set it does not have to type it again now
}

// The message sent with the WhatsApp button on a bill: the full bill, or the shop's own words.
const MODE = 'pos_wa_mode'; const TEXT = 'pos_wa_template';
export const DEFAULT_MESSAGE = 'Hello *{customer}*,\nThank you for shopping at *{store}*.\n\nBill: {sale_id}\nDate: {date}\nTotal: Rs {total}\nStill to pay: Rs {balance}';
export const messageSettings = () => ({ own: read(localStorage, MODE) === 'own', text: read(localStorage, TEXT) || DEFAULT_MESSAGE });
export function saveMessageSettings({ own, text }) {
  localStorage.setItem(MODE, own ? 'own' : 'bill'); localStorage.setItem(TEXT, text);
}
export const fillMessage = (text, v) => Object.entries(v).reduce((t, [k, x]) => t.split(`{${k}}`).join(String(x ?? '')), text);
