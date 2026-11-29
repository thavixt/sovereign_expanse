// Original syllable tables for generated names.

export const NAME_STARTS = [
  'Ar', 'Bel', 'Cor', 'Dra', 'El', 'Fen', 'Gal', 'Hes', 'Ith', 'Kae', 'Lor', 'Mir', 'Nor',
  'Or', 'Pel', 'Quor', 'Ry', 'Sel', 'Tav', 'Ul', 'Vex', 'Wyn', 'Xan', 'Zer', 'Ash', 'Bryn',
  'Cael', 'Dun', 'Eos', 'Ghal', 'Hal', 'Jor', 'Kes', 'Lum', 'Mor', 'Nym', 'Oph', 'Rhe',
  'Sor', 'Thal', 'Ves', 'Yr',
] as const

export const NAME_MIDDLES = ['a', 'e', 'i', 'o', 'u', 'an', 'el', 'ir', 'or', 'ae', 'is', 'ur', 'en', 'ya'] as const

export const NAME_ENDS = [
  'ra', 'th', 'nis', 'dor', 'lux', 'mar', 'vos', 'ia', 'on', 'eth', 'ax', 'ros', 'ine',
  'um', 'is', 'ar', 'ex', 'yn', 'os', 'el', 'ant', 'ix', 'ore', 'una',
] as const

/** Chance that a name gets a middle syllable (three syllables instead of two). */
export const NAME_MIDDLE_CHANCE = 0.35
