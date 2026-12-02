/**
 * Who may add which clients, and when a case must use an existing one.
 *
 * Doctors and labs are few and stable: only the admin adds or removes them, and everyone
 * else picks from the list — so two secretaries can never create "شيماء" and "معمل شيماء".
 * Students arrive daily, so reception keeps adding them directly.
 */
const { isClientPortalRole } = require('../utils/clientRoles');
const { normalizeDoctorKey } = require('../utils/doctorName');

const LIST_ONLY_TYPES = new Set(['doctor', 'lab']);

function normType(t) {
  return t === 'lab' ? 'lab' : t === 'student' ? 'student' : 'doctor';
}

/** May this user create a new client account of this type? */
function canAddClient(userRole, clientType) {
  if (String(userRole) === 'admin') return true;
  return normType(clientType) === 'student';
}

/** Must a case of this requester type use an existing account (non-admin staff only)? */
function mustPickFromList(userRole, requesterType) {
  const role = String(userRole || '');
  if (role === 'admin' || isClientPortalRole(role)) return false;
  return LIST_ONLY_TYPES.has(normType(requesterType));
}

function notInListMessage(requesterType, name) {
  const kind = normType(requesterType) === 'lab' ? 'المعمل' : 'الدكتور';
  return `${kind} «${name}» مش موجود في القائمة. اختار الاسم من القائمة، ولو ${kind} جديد اطلب من الأدمن يضيفه.`;
}

/** Active account of that type whose name is the same doctor/lab (normalized). */
async function findClientAccount(name, requesterType) {
  const key = normalizeDoctorKey(name);
  if (!key) return null;
  const User = require('../models/User');
  const users = await User.find({ role: normType(requesterType), isActive: true }).select('fullName role').lean();
  return users.find((u) => normalizeDoctorKey(u.fullName) === key) || null;
}

/**
 * Any client account (doctor, student or lab, active or stopped) with the same name.
 * Cases and bills are matched by name, so two people with one name would share one bill.
 * @param {string} [exceptId] ignore this account (renaming it to its own name)
 */
async function findSameNameClient(name, exceptId = null) {
  const key = normalizeDoctorKey(name);
  if (!key) return null;
  const User = require('../models/User');
  const users = await User.find({ role: { $in: ['doctor', 'student', 'lab', 'requester'] } }).select('fullName role').lean();
  return users.find((u) => String(u._id) !== String(exceptId || '') && normalizeDoctorKey(u.fullName) === key) || null;
}

function sameNameMessage(name) {
  return `الاسم «${name}» موجود بالفعل. لو ده شخص تاني اكتب الاسم بحاجة تميّزه، زي آخر أرقام الموبايل أو الدفعة (مثلًا: ${name} - 0101)`;
}

module.exports = { canAddClient, mustPickFromList, notInListMessage, findClientAccount, findSameNameClient, sameNameMessage, LIST_ONLY_TYPES };
