/**
 * What the printed case sheet needs from the saved case:
 *  - sheet number "request of the month / month", e.g. the 3rd request of December → "3/12"
 *  - the delivery date promised to the doctor
 * The sheet number is fixed on the case the first time it is printed, so a reprint shows the same.
 */
const { cairoParts, cairoMonthRange } = require('../utils/cairoTime');
const { metaOf } = require('../utils/caseDeadlines');

/** "3/12" */
function formatSheetNo(seq, month) {
  return `${Number(seq)}/${Number(month)}`;
}

/** Delivery date (+ time) from the case form, e.g. "05/12/2026 2:00 PM". Empty when not set. */
function deliveryText(meta = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(meta.deliveryDate || ''));
  if (!m) return '';
  let out = `${m[3]}/${m[2]}/${m[1]}`;
  const t = /^(\d{1,2}):(\d{2})/.exec(String(meta.deliveryTime || ''));
  if (t) {
    const h = Number(t[1]);
    out += ` ${h % 12 || 12}:${t[2]} ${h < 12 ? 'AM' : 'PM'}`;
  }
  return out;
}

/** Rank of the case among the cases received in its Cairo month (1-based). */
async function monthSequence(DentalCase, doc) {
  const created = new Date(doc.createdAt);
  const p = cairoParts(created);
  const { start } = cairoMonthRange(p.year, p.month);
  const before = await DentalCase.countDocuments({
    $or: [
      { createdAt: { $gte: start, $lt: created } },
      { createdAt: created, _id: { $lt: doc._id } },
    ],
  });
  return { seq: before + 1, month: p.month };
}

/** Adds sheetNo + deliveryText to print data when the case can be found. Never throws. */
async function enrichSheetData(printData) {
  const caseNumber = String(printData?.caseNumber || '').trim();
  if (!caseNumber || String(printData?.jobKind || 'sheet') !== 'sheet') return printData;
  try {
    const DentalCase = require('../models/DentalCase');
    const doc = await DentalCase.findOne({ caseNumber }).select('_id createdAt notes sheetNo').lean();
    if (!doc) return printData;
    let sheetNo = String(doc.sheetNo || '');
    if (!sheetNo && doc.createdAt) {
      const { seq, month } = await monthSequence(DentalCase, doc);
      sheetNo = formatSheetNo(seq, month);
      await DentalCase.updateOne({ _id: doc._id, sheetNo: { $in: ['', null] } }, { $set: { sheetNo } });
    }
    return { ...printData, sheetNo, deliveryText: deliveryText(metaOf(doc)) };
  } catch (err) {
    console.warn('[sheet] could not add sheet number / delivery date:', err?.message || err);
    return printData;
  }
}

module.exports = { formatSheetNo, deliveryText, monthSequence, enrichSheetData };
