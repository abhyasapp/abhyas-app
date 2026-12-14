/* ═══════════════════════════════════════════════════════════════════════
   SUBJECTIVE_CHAPTERS.JS — Subjective syllabus (PPSC Gandaki, Civil,
   Officer Level 7, Paper II "Technical Subject").

   Source: https://ppsc.gandaki.gov.np/images/courses/16957834615239_Civil%20second.pdf
   Sections: A 30 marks (Structure, Geotech), B 25 (Water Resource),
             C 25 (Transportation), D 20 (Public Health).

   Chapter ids stay stable (qna.<chapter>.<topic> rows depend on them).
   Topic names follow the syllabus headings, lower-case except acronyms.
   "Airport engineering" is kept last in Transportation: the syllabus has
   Highway only, but the app already carries airport questions.

   Exposes:
     window.SUBJECTIVE_CHAPTERS  — array of { id, group, name, icon, topics[] }
     window.SUBJECTIVE_GROUPS    — { A/B/C/D → { name, marks, chapterIds[] } }
     window.SUBJECTIVE_TIMERS    — marks → solve-seconds defaults
   ═══════════════════════════════════════════════════════════════════════ */
window.SUBJECTIVE_CHAPTERS = [
  { id: "structure", group: "A", name: "Structure", icon: "🏗️", topics: [
      "Reinforced concrete structures",
      "Steel and timber structures",
      "Earthquake resistant building construction",
      "Mandatory rule of thumb in building design",
      "Structural design of bridge",
      "Comparison of steel, RC and masonry structures",
      "Earthquake resistant features in steel, RC and masonry",
      "Bridge management information system (Gandaki)" ] },
  { id: "geotech", group: "A", name: "Geotechnical Engineering", icon: "⛰️", topics: [
      "Soil mechanics", "Foundation engineering",
      "Site investigation and soil exploration" ] },
  { id: "irrigationAndCo", group: "B", name: "Water Resource Engineering", icon: "💧", topics: [
      "Hydrology and sediment", "Hydraulics", "Irrigation", "Hydropower" ] },
  { id: "transportAndCo", group: "C", name: "Transportation Engineering", icon: "🛣️", topics: [
      "Highway planning and survey",
      "Geometric design of highway",
      "Evaluation of subgrade soil",
      "Hill roads",
      "Highway drainage",
      "Highway materials",
      "Traffic engineering",
      "Road pavement",
      "Road construction technology",
      "Highway maintenance, repair and rehabilitation",
      "Airport engineering (not in Paper II)" ] },
  { id: "publicHealth", group: "D", name: "Public Health Engineering", icon: "🚰", topics: [
      "Water supply", "Sanitary engineering", "Environment" ] }
];

window.SUBJECTIVE_GROUPS = {
  A: { name: "Group A — Structure + Geotech",  marks: 30, chapterIds: ["structure","geotech"] },
  B: { name: "Group B — Water Resource",       marks: 25, chapterIds: ["irrigationAndCo"] },
  C: { name: "Group C — Transportation",       marks: 25, chapterIds: ["transportAndCo"] },
  D: { name: "Group D — Public Health",        marks: 20, chapterIds: ["publicHealth"] }
};

window.SUBJECTIVE_TIMERS = {
  solveSeconds: { 2.5: 5*60, 5: 10*60, 10: 20*60, default: 15*60 },
  uploadSeconds: 5*60
};
