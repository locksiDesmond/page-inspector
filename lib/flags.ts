import type { PageReport } from "./analyze";

export function getFlags(report: PageReport): string[] {
  const flags: string[] = [];
  if (!report.title) flags.push("Missing <title> tag");
  if (!report.description) flags.push("Missing meta description");
  if (report.h1Count === 0) flags.push("No H1 heading");
  if (report.h1Count > 1) {
    flags.push(`${report.h1Count} H1 headings (one is usually best)`);
  }
  return flags;
}
