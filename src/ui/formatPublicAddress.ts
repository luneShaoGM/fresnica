export function formatPublicAddress(value: string, edge = 4): string {
  const normalized = value.trim();
  if (normalized.length <= edge * 2) {
    return normalized;
  }
  return `${normalized.slice(0, edge)}...${normalized.slice(-edge)}`;
}
