export const C = {
  brand: "#0F766E",
  brandDark: "#115E59",
  brandSoft: "#CCFBF1",
  bg: "#F8FAFC",
  card: "#FFFFFF",
  text: "#0F172A",
  muted: "#64748B",
  border: "#E2E8F0",
  danger: "#DC2626",
  dangerSoft: "#FEE2E2",
  warn: "#B45309",
  warnSoft: "#FEF3C7",
  good: "#047857",
  goodSoft: "#D1FAE5",
  info: "#0369A1",
  infoSoft: "#E0F2FE",
};

export const R = { sm: 8, md: 12, lg: 16 };
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

export const STATUS_TONE: Record<string, { fg: string; bg: string }> = {
  approved: { fg: C.good, bg: C.goodSoft }, completed: { fg: C.good, bg: C.goodSoft }, paid: { fg: C.good, bg: C.goodSoft },
  resolved: { fg: C.good, bg: C.goodSoft }, active: { fg: C.good, bg: C.goodSoft },
  pending: { fg: C.warn, bg: C.warnSoft }, submitted: { fg: C.warn, bg: C.warnSoft }, requested: { fg: C.warn, bg: C.warnSoft },
  open: { fg: C.warn, bg: C.warnSoft }, draft: { fg: C.muted, bg: "#F1F5F9" }, inactive: { fg: C.muted, bg: "#F1F5F9" },
  under_review: { fg: C.info, bg: C.infoSoft }, confirmed: { fg: C.info, bg: C.infoSoft }, investigating: { fg: C.info, bg: C.infoSoft },
  processing: { fg: C.info, bg: C.infoSoft }, ready_for_collection: { fg: "#4338CA", bg: "#E0E7FF" },
  rejected: { fg: C.danger, bg: C.dangerSoft }, cancelled: { fg: C.danger, bg: C.dangerSoft }, suspended: { fg: C.danger, bg: C.dangerSoft },
  failed: { fg: C.danger, bg: C.dangerSoft },
};
