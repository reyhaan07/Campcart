/** CampCart "night sky" theme: deep space background, frosted-glass surfaces, gold accents, violet glow. */
export const C = {
  brand: "#FFC21A", // gold: primary actions, links, active tab
  brandDark: "#E0A800",
  brandSoft: "rgba(255,194,26,0.14)",
  onBrand: "#1A1300", // text on gold
  violet: "#A78BFA",
  bg: "#06060F",
  header: "#0B0A1F",
  card: "rgba(24,21,54,0.66)", // tinted glass: the sky glows through without hurting legibility
  cardStrong: "#0E0C22", // opaque-ish glass for bars and sheets
  surface: "rgba(255,255,255,0.05)", // image placeholders, inset areas
  text: "#F4F3FF",
  muted: "#A9A6C9",
  faint: "#5E5A86",
  border: "rgba(167,139,250,0.28)",
  danger: "#FCA5A5",
  dangerSoft: "rgba(248,113,113,0.16)",
  warn: "#FCD34D",
  warnSoft: "rgba(251,191,36,0.15)",
  good: "#6EE7B7",
  goodSoft: "rgba(52,211,153,0.15)",
  info: "#93C5FD",
  infoSoft: "rgba(96,165,250,0.15)",
};

export const F = {
  regular: "Poppins_400Regular",
  medium: "Poppins_500Medium",
  semibold: "Poppins_600SemiBold",
  bold: "Poppins_700Bold",
};

export const R = { sm: 8, md: 12, lg: 16 };
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

const NEUTRAL = { fg: "#CBD5E1", bg: "rgba(255,255,255,0.08)" };
export const STATUS_TONE: Record<string, { fg: string; bg: string }> = {
  approved: { fg: C.good, bg: C.goodSoft }, completed: { fg: C.good, bg: C.goodSoft }, paid: { fg: C.good, bg: C.goodSoft },
  resolved: { fg: C.good, bg: C.goodSoft }, active: { fg: C.good, bg: C.goodSoft },
  pending: { fg: C.warn, bg: C.warnSoft }, submitted: { fg: C.warn, bg: C.warnSoft }, requested: { fg: C.warn, bg: C.warnSoft },
  open: { fg: C.warn, bg: C.warnSoft }, draft: NEUTRAL, inactive: NEUTRAL,
  under_review: { fg: C.info, bg: C.infoSoft }, confirmed: { fg: C.info, bg: C.infoSoft }, investigating: { fg: C.info, bg: C.infoSoft },
  processing: { fg: C.info, bg: C.infoSoft }, ready_for_collection: { fg: "#C4B5FD", bg: "rgba(167,139,250,0.18)" },
  rejected: { fg: C.danger, bg: C.dangerSoft }, cancelled: { fg: C.danger, bg: C.dangerSoft }, suspended: { fg: C.danger, bg: C.dangerSoft },
  failed: { fg: C.danger, bg: C.dangerSoft },
};
