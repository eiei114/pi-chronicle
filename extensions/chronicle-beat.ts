import type {
  ExtensionAPI,
  ExtensionCommandContext,
} from "@earendil-works/pi-coding-agent";
import type { ChronicleSession } from "../lib/session.ts";
import { BEAT_TYPE_LABELS, BEAT_TYPES } from "../lib/session.ts";
import { NO_ACTIVE_SESSION } from "../lib/session-messages.ts";
import {
  formatChronicleFooterStatus,
  formatTime,
  normalizeChronicleLabel,
} from "./chronicle-core.ts";

export function registerChronicleBeat(
  pi: ExtensionAPI,
  getSession: () => ChronicleSession | undefined,
  now: () => Date = () => new Date(),
): void {
  pi.registerCommand("chronicle:beat", {
    description: "Add a typed beat to the current chronicle session",
    handler: async (_args: string, ctx: ExtensionCommandContext) => {
      const session = getSession();
      if (!session) {
        ctx.ui.notify(NO_ACTIVE_SESSION, "warning");
        return;
      }

      const typeOptions = BEAT_TYPES.map(
        (t) => BEAT_TYPE_LABELS[t],
      );
      const selectedLabel = await ctx.ui.select("Beat type:", typeOptions);
      if (selectedLabel === undefined) return;

      const beatType = BEAT_TYPES.find(
        (t) => BEAT_TYPE_LABELS[t] === selectedLabel,
      );
      if (!beatType) return;

      const raw = await ctx.ui.input("Label:");
      if (raw === undefined) return;
      const label = normalizeChronicleLabel(raw);
      if (label === "") return;

      // One capture reads the clock once: the stored time and the confirmation
      // must be the same instant, or a minute boundary prints the next minute.
      const at = now();
      session.beats.push({
        time: at,
        type: beatType,
        label,
      });
      ctx.ui.setStatus("chronicle", formatChronicleFooterStatus(session));
      ctx.ui.notify(
        `Beat: ${beatType} · ${label} @ ${formatTime(at)}`,
        "info",
      );
    },
  });
}
