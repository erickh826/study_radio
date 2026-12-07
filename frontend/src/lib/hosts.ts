import type { HostRole } from "./types";

/** Display names used in the radio show (Agent A prompt). */
export function hostDisplayName(role: HostRole): string {
  if (role === "Host_Male") {
    return "Ah Ming";
  }
  if (role === "Host_Female") {
    return "Miss Chan";
  }
  return String(role);
}
