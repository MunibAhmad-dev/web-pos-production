// Shared by the logo, the live tab icon and the favicon, in a 100 x 100 box.
/* Torn end of the strip: three teeth, pointing clockwise over the start of the ring. */
export const TEETH_PATH = (() => {
  const angle = (54 * Math.PI) / 180; // clockwise from 12 o'clock
  const out = [Math.sin(angle), -Math.cos(angle)];
  const along = [Math.cos(angle), Math.sin(angle)];
  const at = (r, d) => `${(50 + out[0] * r + along[0] * d).toFixed(2)} ${(50 + out[1] * r + along[1] * d).toFixed(2)}`;
  const pts = [];
  const r0 = 24.6;
  const r1 = 49.4;
  for (let i = 0; i <= 6; i++) pts.push(at(r0 + ((r1 - r0) * i) / 6, i % 2 ? 7 : 0.4));
  return `M${at(r0, -1)} L${pts.join(' L')} L${at(r1, -1)} Z`;
})();
