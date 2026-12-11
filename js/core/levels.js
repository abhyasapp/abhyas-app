// js/core/levels.js — one shared source for the levels the app knows about.
// Add a level here and every list, tab, filter and plan picks it up.
// Loads early (right after constants.js); no dependencies.

const LEVELS = ['level7', 'level5', 'gk', 'iq'];

const LEVEL_LABELS = {
  level7: 'Level 7',
  level5: 'Level 5',
  gk:     'General Knowledge',
  iq:     'IQ'
};

// Level id -> sprint-plan group key (level7 is grouped under 'l7').
const LEVEL_GROUP = {
  level7: 'l7',
  level5: 'level5',
  gk:     'gk',
  iq:     'iq'
};

// Group keys in canonical order (used by sprint-plan).
const LEVEL_GROUPS = ['l7', 'level5', 'gk', 'iq'];

// Levels whose chapters count toward the 60-day sprint mastery (chapter grid).
const SPRINT_LEVELS = ['level7', 'gk', 'iq'];

// Levels whose "original questions" bucket is eligible for the daily question.
const ORIGINAL_KEEP_LEVELS = ['gk', 'iq'];

// Levels offered as focus in the sprint settings.
const FOCUS_LEVELS = ['level7', 'level5', 'gk', 'iq'];
const FOCUS_DEFAULT_LEVELS = ['level7', 'gk', 'iq'];
const FOCUS_LABELS = {
  level7: 'Level 7',
  level5: 'Level 5',
  gk:     'General Knowledge',
  iq:     'IQ'
};

// Sprint coverage labels (group key -> label).
const PLAN_LEVEL_LABELS = { l7: 'Level 7', level5: 'Level 5', gk: 'General Knowledge', iq: 'IQ' };

function levelGroupOf(lv) {
  const v = String(lv || '').toLowerCase();
  return (LEVEL_GROUP && LEVEL_GROUP[v]) ? LEVEL_GROUP[v] : v;
}

function levelLabel(lv) {
  const v = String(lv || '').toLowerCase();
  return (LEVEL_LABELS && LEVEL_LABELS[v]) ? LEVEL_LABELS[v] : String(lv || '');
}