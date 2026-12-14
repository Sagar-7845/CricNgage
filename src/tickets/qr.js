// A real QR code drawn as one SVG path: one small square for each dark module.
// Kept apart from ticket.js so the QR library is only downloaded when a ticket is shown.
import QRCode from 'qrcode';

/**
 * @param {string} text  what the code holds (the ticket's verify address)
 * @returns {{ size: number, path: string }}  `size` modules a side, plus the quiet border of 2
 */
export function qrPath(text) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const QUIET = 2; // the blank edge a scanner needs around the code
  let path = '';
  for (let row = 0; row < modules.size; row += 1) {
    for (let col = 0; col < modules.size; col += 1) {
      if (modules.get(row, col)) path += `M${col + QUIET} ${row + QUIET}h1v1h-1z`;
    }
  }
  return { size: modules.size + QUIET * 2, path };
}
