/**
 * Certificate numbering.
 *
 * Default is the foundry's running series: SGMF/NE-1838, SGMF/NE-1839, …
 * continuing from the last number issued on the old system (SGMF/NE-1837).
 *
 * A financial-year mode (SGM/26-27/001, resetting each April) is still
 * supported: set resetFY in Settings and the string gains the FY segment.
 *
 * Numbers are derived from the certificates already stored, so the roll
 * survives reloads, restores from backup, and edits.
 */

export type Numbering = {
  prefix: string; // "SGMF/NE"
  separator: string; // "-"
  pad: number; // 4
  start: number; // next number when nothing is stored yet
  resetFY: boolean; // append /FY/ and restart each April
};

export const DEFAULT_NUMBERING: Numbering = {
  prefix: "SGMF/NE",
  separator: "-",
  pad: 4,
  start: 1838, // last issued on the old system: SGMF/NE-1837
  resetFY: false,
};

/** Tolerates the older {prefix,pad,start} shape by falling back to defaults. */
export function normalizeNumbering(value: unknown): Numbering {
  const v = value as Partial<Numbering> | undefined;
  if (!v || typeof v.separator !== "string" || typeof v.resetFY !== "boolean") {
    return { ...DEFAULT_NUMBERING };
  }
  return { ...DEFAULT_NUMBERING, ...v };
}

export function financialYear(dateISO: string | Date): string {
  const d = typeof dateISO === "string" ? parseISO(dateISO) : dateISO;
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1-based
  const startYear = month >= 4 ? year : year - 1;
  return `${pad2(startYear % 100)}-${pad2((startYear + 1) % 100)}`;
}

export function parseISO(dateISO: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateISO ?? "");
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(dateISO);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function formatCertificateNo(numbering: Numbering, seq: number, dateISO: string): string {
  const body = String(seq).padStart(numbering.pad, "0");
  if (numbering.resetFY) {
    return `${numbering.prefix}/${financialYear(dateISO)}/${body}`;
  }
  return `${numbering.prefix}${numbering.separator}${body}`;
}

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Highest sequence already used, for the active numbering mode. */
export function highestSequence(existing: string[], numbering: Numbering, dateISO: string): number {
  const prefix = escapeRe(numbering.prefix);
  const re = numbering.resetFY
    ? new RegExp(`^${prefix}/${escapeRe(financialYear(dateISO))}/(\\d+)$`, "i")
    : // tolerate "-", "/" or a space before the number: SGMF/NE-1837
      new RegExp(`^${prefix}\\s*[-/]?\\s*(\\d+)$`, "i");

  let max = 0;
  for (const no of existing) {
    const m = re.exec((no ?? "").trim());
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max;
}

export function nextCertificateNo(
  existing: string[],
  dateISO: string,
  numbering: Numbering = DEFAULT_NUMBERING
): string {
  const cfg = normalizeNumbering(numbering);
  const max = highestSequence(existing, cfg, dateISO);
  const seq = Math.max(max + 1, cfg.start);
  return formatCertificateNo(cfg, seq, dateISO);
}

export function isDuplicateNo(existing: string[], no: string): boolean {
  const target = (no ?? "").trim().toLowerCase();
  if (!target) return false;
  return existing.some((v) => v.trim().toLowerCase() === target);
}

/** dd.mm.yyyy — the certificates are dated like this. */
export function formatDate(iso: string | Date): string {
  const d = typeof iso === "string" ? parseISO(iso) : iso;
  if (Number.isNaN(d.getTime())) return "";
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
