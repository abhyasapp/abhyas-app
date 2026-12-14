/* ═══════════════════════════════════════════════════════════════════════
   SUBJECTIVE-DATA.JS — Supabase Storage paths for subjective question banks.

   ONE file per chapter (not per topic). File shape:
     { "group": "...", "sections": [
         { "section": "...", "questions": [
             { "type":"subjective", "chapter":"...", "q":"...", "marks":"..." }
         ] } ] }

   `marks` may be a number (5, 10) or a string like "5+5=10" or
   "3+3.5+3.5=10". subjective.js's _parseMarks() reads the total.

   Exposes:
     window.SUBJECTIVE_DATA       — { [chapterId]: { name, group, icon, fileId } }
     window.SUBJECTIVE_FILE_INDEX — fileId → chapter meta
     window.SUBJECTIVE_FILE_REFS  — [{ chapterId, name, group, icon, fileId }]
   ═══════════════════════════════════════════════════════════════════════ */
window.SUBJECTIVE_DATA = {
  "structure": {
    "name": "Structure",
    "group": "A",
    "icon": "🏗️",
    "fileId": "questions/1797268352717-structure.json"
  },
  "geotech": {
    "name": "Geotechnical Engineering",
    "group": "A",
    "icon": "⛰️",
    "fileId": "questions/1797268353300-geotech.json"
  },
  "irrigationAndCo": {
    "name": "Water Resource Engineering",
    "group": "B",
    "icon": "💧",
    "fileId": "questions/1797268353883-irrigationAndCo.json"
  },
  "transportAndCo": {
    "name": "Transportation Engineering",
    "group": "C",
    "icon": "🛣️",
    "fileId": "questions/1797268354482-transportAndCo.json"
  },
  "publicHealth": {
    "name": "Public Health Engineering",
    "group": "D",
    "icon": "🚰",
    "fileId": "questions/1797268355130-publicHealth.json"
  }
};

window.SUBJECTIVE_FILE_INDEX = (function(){
  const idx = {};
  Object.entries(window.SUBJECTIVE_DATA).forEach(([chId, ch]) => {
    if (ch.fileId && !/^REPLACE_WITH/.test(ch.fileId)) {
      idx[ch.fileId] = { chapterId: chId, name: ch.name, group: ch.group, icon: ch.icon };
    }
  });
  return idx;
})();

window.SUBJECTIVE_FILE_REFS = Object.entries(window.SUBJECTIVE_DATA)
  .filter(([_, ch]) => ch.fileId && !/^REPLACE_WITH/.test(ch.fileId))
  .map(([chapterId, ch]) => ({
    chapterId,
    name: ch.name,
    group: ch.group,
    icon: ch.icon,
    fileId: ch.fileId
  }));