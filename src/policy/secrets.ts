/**
 * Output that looks like it holds a secret is passed through untouched and never written to disk.
 * Detection is incomplete by nature: this lowers the risk, it does not remove it.
 */
const PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bsk-[A-Za-z0-9_-]{20,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\bAIza[0-9A-Za-z_-]{35}/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/,
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i,
  /\b(password|passwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret)\b["']?\s*[:=]\s*["']?[^\s"']{8,}/i,
  /\b[A-Z0-9_]*(PASSWORD|SECRET|TOKEN|API_KEY|PRIVATE_KEY)[A-Z0-9_]*\s*=\s*\S{8,}/,
  /\bglpat-[A-Za-z0-9_-]{20,}/,
  /\b(sk|rk)_(live|test)_[A-Za-z0-9]{16,}/,
  /\b[A-Za-z0-9_]*(_PASS|_PWD|secret_access_key|SECRET_KEY)\b["']?\s*[:=]\s*["']?[^\s"']{8,}/i,
  /\bAuthorization\s*:\s*(Bearer|Basic)\s+\S{8,}/i,
];

export const holdsSecret = (text: string): boolean => PATTERNS.some((pattern) => pattern.test(text));
