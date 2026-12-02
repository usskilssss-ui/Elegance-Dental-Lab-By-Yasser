/**
 * Strict case workflow rules — forward-only stages, exit only after completed.
 * Enabled stages come from AppSettings.workflow (lab-configurable).
 *
 * Scanner1 (reception / منتهية): always completes from any non-exited stage
 * (waiting/new, design, finishing, …). No env flag — lab requirement.
 */

const STAGE_ORDER = [
  'waiting',
  'secretary',
  'design',
  'khart',
  'finishing',
  'completed',
  'exited',
];

/** Always on — reception scan marks case completed from any open stage. */
function scanner1SkipEnabled() {
  return true;
}

let workflowCache = {
  enabledStages: [...STAGE_ORDER],
  allowSkipSecretary: true,
  allowSkipKhart: true,
};

function setWorkflowConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') return;
  const enabled = Array.isArray(cfg.enabledStages)
    ? cfg.enabledStages.map((s) => String(s).toLowerCase()).filter((s) => STAGE_ORDER.includes(s))
    : [...STAGE_ORDER];
  // Always keep waiting + exited for system integrity
  const set = new Set(enabled.length ? enabled : STAGE_ORDER);
  set.add('waiting');
  set.add('exited');
  if (!set.has('completed')) set.add('completed');
  workflowCache = {
    enabledStages: STAGE_ORDER.filter((s) => set.has(s)),
    allowSkipSecretary: cfg.allowSkipSecretary !== false,
    allowSkipKhart: cfg.allowSkipKhart !== false,
  };
}

function getWorkflowConfig() {
  return workflowCache;
}

function isStageEnabled(stage) {
  return workflowCache.enabledStages.includes(normalizeStage(stage));
}

function normalizeStage(stage) {
  const s = String(stage || 'waiting').trim().toLowerCase();
  return STAGE_ORDER.includes(s) ? s : 'waiting';
}

function stageIndex(stage) {
  return STAGE_ORDER.indexOf(normalizeStage(stage));
}

function isExitedCase(doc) {
  return (
    String(doc?.status || '') === 'exited' ||
    String(doc?.currentStage || '') === 'exited'
  );
}

function isCompletedCase(doc) {
  return (
    String(doc?.status || '') === 'completed' ||
    String(doc?.currentStage || '') === 'completed'
  );
}

function buildAllowedPairs() {
  const cfg = workflowCache;
  const enabled = new Set(cfg.enabledStages);
  const pairs = new Set();

  const hasSec = enabled.has('secretary');
  const hasDesign = enabled.has('design');
  const hasKhart = enabled.has('khart');
  const hasFin = enabled.has('finishing');
  const hasComp = enabled.has('completed');

  if (hasSec) {
    pairs.add('waiting>secretary');
    pairs.add('secretary>waiting');
  }
  if (hasDesign) {
    if (hasSec && cfg.allowSkipSecretary !== false) {
      pairs.add('waiting>design');
    }
    if (hasSec) pairs.add('secretary>design');
    if (!hasSec) pairs.add('waiting>design');
  }
  if (hasKhart && hasDesign) {
    pairs.add('design>khart');
  }
  if (hasFin) {
    if (hasKhart && cfg.allowSkipKhart !== false && hasDesign) {
      pairs.add('design>finishing');
    }
    if (hasKhart) pairs.add('khart>finishing');
    if (!hasKhart && hasDesign) pairs.add('design>finishing');
    if (!hasDesign && !hasKhart) pairs.add('waiting>finishing');
  }
  if (hasComp && hasFin) {
    pairs.add('finishing>completed');
  } else if (hasComp && !hasFin && hasDesign) {
    pairs.add('design>completed');
  }

  return pairs;
}

/**
 * Allowed forward transitions for move-stage / scan.
 */
function assertForwardTransition(fromRaw, toRaw) {
  const from = normalizeStage(fromRaw);
  const to = normalizeStage(toRaw);

  if (from === to) {
    return { ok: true, same: true };
  }

  if (to === 'exited') {
    return {
      ok: false,
      message: 'لا يمكن النقل المباشر إلى «خارجة» — استخدم زر/مسار الخروج بعد الإكمال',
    };
  }

  if (from === 'exited') {
    return { ok: false, message: 'الحالة خارجة ولا يمكن نقلها' };
  }

  if (!isStageEnabled(to) && to !== 'waiting') {
    return {
      ok: false,
      message: `مرحلة «${to}» غير مفعّلة في إعدادات هذا المعمل`,
    };
  }

  const pairs = buildAllowedPairs();
  if (pairs.has(`${from}>${to}`)) {
    return { ok: true, same: false };
  }

  return {
    ok: false,
    message: `لا يمكن النقل من «${from}» إلى «${to}» — المراحل للأمام فقط حسب مسار المعمل`,
  };
}

/** Station scan: only advance into the station’s target from allowed prior stages */
/**
 * Lab rule (2026-12): station scanners move a case with no stage conditions — forward or back.
 * A ready case scanned at the design or finishing scanner goes back to design / finishing.
 * Only an exited (delivered) case is refused: its bill is frozen at exit.
 */
function assertStationTransition(station, fromRaw, targetStage) {
  const from = normalizeStage(fromRaw);
  if (from === 'exited') {
    return { ok: false, message: 'الحالة خارجة بالفعل ولا يمكن نقلها' };
  }
  if (!['design', 'finishing', 'reception'].includes(String(station || ''))) {
    return { ok: false, message: 'المحطة غير معروفة' };
  }
  if (from === normalizeStage(targetStage)) {
    return { ok: true, same: true };
  }
  return { ok: true, same: false };
}

function assertCanComplete(doc) {
  if (isExitedCase(doc)) {
    return { ok: false, message: 'الحالة خارجة بالفعل' };
  }
  if (isCompletedCase(doc)) {
    return { ok: true, already: true };
  }
  const stage = normalizeStage(doc?.currentStage);
  const enabled = new Set(workflowCache.enabledStages);
  if (enabled.has('finishing')) {
    if (stage !== 'finishing' && stage !== 'completed') {
      return {
        ok: false,
        message: 'لا يمكن إكمال الحالة إلا بعد مرحلة الفينيش',
      };
    }
  } else if (enabled.has('design') && stage !== 'design' && stage !== 'completed') {
    return {
      ok: false,
      message: 'لا يمكن إكمال الحالة إلا بعد مرحلة الديزاين',
    };
  }
  return { ok: true, already: false };
}

function assertCanExit(doc) {
  if (isExitedCase(doc)) {
    return { ok: false, message: 'الحالة خارجة بالفعل' };
  }
  if (!isCompletedCase(doc)) {
    return {
      ok: false,
      message: 'لا يمكن إخراج الحالة إلا بعد أن تكون منتهية',
    };
  }
  return { ok: true };
}

module.exports = {
  STAGE_ORDER,
  normalizeStage,
  stageIndex,
  isExitedCase,
  isCompletedCase,
  assertForwardTransition,
  assertStationTransition,
  assertCanComplete,
  assertCanExit,
  setWorkflowConfig,
  getWorkflowConfig,
  isStageEnabled,
  scanner1SkipEnabled,
};
