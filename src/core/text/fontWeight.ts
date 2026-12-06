/**
 * Weight words a base font name carries: `Helvetica-Bold`, `NotoSansJP-Black`,
 * `Futura-Demi`, `HiraKakuProN-W6`, and TeX's bold faces (`CMBX10`, URW's
 * `NimbusRomNo9L-Medi`, which is Times Bold, not a medium weight). A name that
 * says nothing (`F1`, a subset tag alone) is not bold, so a page whose fonts
 * are anonymised reports no weight.
 */
const BOLD_NAME =
  /bold|black|heavy|demi(?!-?light)|(?:^|[^a-z0-9])w(?:[6-9]|1[0-2])(?![0-9a-z])|-medi(?:ital)?$|^(?:cm|ec|sf|lm)bx|^cmb\d/i;

export function isBoldFontName(name: string | undefined): boolean {
  if (!name) return false;
  // Subset tag: `ABCDEF+Helvetica-Bold`.
  return BOLD_NAME.test(name.replace(/^[A-Z]{6}\+/, ''));
}
