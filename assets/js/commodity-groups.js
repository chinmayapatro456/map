/* commodity-groups.js — one row per commodity family, instead of one row per
   source file.

   data/themes/mineral-deposits.geojson carries 476 deposits across 93 different
   `commodity` strings — 'Cu', 'Cu(Pb,Zn,Sb,Py)', 'Fe(Hematite)', 'AI (Bauxite)'
   (a typo in the source), and so on. Drawn as one layer, a reader who wants
   copper has to hover 476 points to find it. The reference site solves this
   with named groups (Iron Ore, Bauxite, Lead-Zinc…), which is also how the
   syllabus asks the question.

   The tables below are that mapping, made explicit. Each deposit is filed under
   the commodity its own string names *first* — 'Cu(Pb,Zn)' is copper with lead
   and zinc, not three deposits — so the counts add up to the source total and
   no deposit is counted twice. The strings are copied from the data, not
   guessed; a feature whose string matches nothing (one 'Ma' in Kerala) is left
   unfiled and appears only under the parent layer.

   Nothing here is fetched: it is a lookup, so the drawer, the filter and the
   legend cannot disagree about what 'Iron ore' means. */

export const MINERAL_GROUPS = [
  {
    key: 'minerals-iron',
    label: "Iron ore",
    kind: 'metallic',
    count: 78,
    match: [
      "Fe (Hematite)", "Fe(Hematite)", "Fe(Hematite)-Mn", "Fe(Magnetite)", "Fe(TI-V)",
      "Fe(Ti-V)", "Iron ore",
    ],
  },
  {
    key: 'minerals-copper',
    label: "Copper",
    kind: 'metallic',
    count: 104,
    match: [
      "CU", "Copper", "Cu (Mo,Au)", "Cu (Pb,Zn,Sb ,Py)", "Cu(Au)", "Cu(Co)", "Cu(Mo)",
      "Cu(Ni)", "Cu(Ni-Co)", "Cu(Pb)", "Cu(Pb,Zn,Sb,Py)", "Cu(Pb-Zn)", "Cu(Sb)", "Cu(U)",
      "Cu(W)", "Cu-Ni-Mo", "Cu-Pb", "Cu-Pb(Ba)", "Cu-Pb-Zn", "Cu-Zn", "Cu-Zn-Pb",
    ],
  },
  {
    key: 'minerals-bauxite',
    label: "Bauxite",
    kind: 'metallic',
    count: 50,
    match: [
      "AI (Bauxite)", "Al (Bauxite)",
    ],
  },
  {
    key: 'minerals-gold',
    label: "Gold",
    kind: 'metallic',
    count: 52,
    match: [
      "Au (Cu + Zn)", "Au (Pyrite,Galena)", "Au(Ag,Cu,Pb,Zn)", "Au(Mo)", "Au(W)", "Au-Cu",
      "Gold",
    ],
  },
  {
    key: 'minerals-leadzinc',
    label: "Lead-zinc",
    kind: 'metallic',
    count: 48,
    match: [
      "Lead", "Lead-zinc", "Pb(Ag)", "Pb-Cu", "Pb-Zn(Ag)", "Pb-Zn(Ba)", "Pb-Zn(Cu-As)",
      "Pb-Zn(Sb)", "Zinc", "Zn-Au-W", "Zn-Cu", "Zn-Cu-Au", "Zn-Pb", "Zn-Pb-Cu",
    ],
  },
  {
    key: 'minerals-manganese',
    label: "Manganese",
    kind: 'metallic',
    count: 32,
    match: [
      "Manganese", "Mn (Fe)", "Mn(Fe)", "Mn-Fe", "Mn-Fe(Hematite)",
    ],
  },
  {
    key: 'minerals-chromite',
    label: "Chromite",
    kind: 'metallic',
    count: 27,
    match: [
      "Chromite", "Cr (PGM)", "Cr - PGE", "Cr(Fe)", "Cr(Ni)",
    ],
  },
  {
    key: 'minerals-other-metal',
    label: "Other metallic (Ni, Mo, Sn, Nb-Ta, W, Be, Sb)",
    kind: 'metallic',
    count: 46,
    match: [
      "Be with (Samarskite,Alanite)", "Beryllium", "Mo(Ba)", "Mo(REE)", "Mo-U-Cu",
      "Molybdenum", "Nb", "Nb - Ta (U)", "Nb -Ta", "Nb-Ta", "Nb-Ta(Columbite-Tantalite)",
      "Nb-Ta(Li,Sn)", "Nb-Ta-Be", "Nickel", "Sb-Pb-Zn", "Sn (WO3)", "Tin", "W (Li,Sn)", "WO3",
    ],
  },
  {
    key: 'minerals-diamond',
    label: "Diamond",
    kind: 'nonmetallic',
    count: 13,
    match: [
      "Di (Diamond)",
    ],
  },
  {
    key: 'minerals-barite',
    label: "Barite",
    kind: 'nonmetallic',
    count: 8,
    match: [
      "Ba", "Ba + (Fe(Magnetite),Mn)",
    ],
  },
  {
    key: 'minerals-fluorite',
    label: "Fluorite",
    kind: 'nonmetallic',
    count: 6,
    match: [
      "Fl (Fluorite)",
    ],
  },
  {
    key: 'minerals-pyrite',
    label: "Pyrite",
    kind: 'nonmetallic',
    count: 2,
    match: [
      "PYRITE(Pb-Zn)", "PYRITE(Zn,Pb,Cu)",
    ],
  },
  {
    key: 'minerals-uranium',
    label: "Uranium",
    kind: 'strategic',
    count: 3,
    match: [
      "URANANITE-COFFINITE (U)", "URANANITE-COFFINITE(U)", "Uranium",
    ],
  },
  {
    key: 'minerals-rare-earth',
    label: "Rare earths",
    kind: 'strategic',
    count: 6,
    match: [
      "REE(FI-Ba)", "Rare Metal-Pollucite(Cs)", "Rare earths",
    ],
  },
];

/* data/themes/critical-minerals.geojson — the GSI critical-mineral list, 15
   commodity strings, already clean enough to group as they are written. */
export const CRITICAL_GROUPS = [
  {
    key: 'critical-copper',
    label: "Copper (basemetal)",
    count: 260,
    match: [
      "Basemetal (Cu)",
    ],
  },
  {
    key: 'critical-rare-earth',
    label: "Rare earths",
    count: 82,
    match: [
      "Rare earths",
    ],
  },
  {
    key: 'critical-graphite',
    label: "Graphite",
    count: 72,
    match: [
      "Graphite",
    ],
  },
  {
    key: 'critical-nickel',
    label: "Nickel-cobalt",
    count: 70,
    match: [
      "Nickel-Cobalt", "Nickel",
    ],
  },
  {
    key: 'critical-tungsten',
    label: "Tungsten",
    count: 33,
    match: [
      "Tungsten",
    ],
  },
  {
    key: 'critical-potash',
    label: "Potash (glauconite)",
    count: 21,
    match: [
      "Potash-Glauconite",
    ],
  },
  {
    key: 'critical-titanium',
    label: "Titanium & vanadium",
    count: 14,
    match: [
      "Titanium", "Iron-Titanium-Vanadium",
    ],
  },
  {
    key: 'critical-other',
    label: "Other critical (Sn, Mo, Cr-PGE, Li, Nb-Ta)",
    count: 38,
    match: [
      "Tin", "Molybdenum", "Chromite-PGE", "Lithium", "Niobium", "Niobium-Tantalum",
    ],
  },
];

/* data/themes/coal-blocks.geojson — the block category the source records. */
export const COAL_GROUPS = [
  { key: 'coal-cil', label: "CIL", count: 335, match: ["CIL"] },
  { key: 'coal-scci', label: "SCCL", count: 84, match: ["SCCL"] },
  { key: 'coal-mmdr', label: "MMDR", count: 328, match: ["MMDR"] },
  { key: 'coal-cmsp', label: "CMSP", count: 203, match: ["CMSP"] },
  { key: 'coal-addl', label: "Additional CIL", count: 110, match: ["ADDITIONAL CIL"] },
];

/* the parent layer and its families: the parent means "everything", a family
   means "only this", so the filter is a union of whichever families are on */
export const PARENT_OF = {
  'mineral-deposits': MINERAL_GROUPS,
  'critical-minerals': CRITICAL_GROUPS,
  'coal-blocks': COAL_GROUPS,
};
