import type {
  ExtensionAPI,
  ExtensionCommandContext,
} from "@earendil-works/pi-coding-agent";
import type { ChronicleSession } from "../lib/session.ts";
import { NO_ACTIVE_SESSION } from "../lib/session-messages.ts";
import { formatChronicleFooterStatus, formatTime } from "./chronicle-core.ts";

export function registerChronicleMark(
  pi: ExtensionAPI,
  getSession: () => ChronicleSession | undefined,
  now: () => Date = () => new Date(),
): void {
  pi.registerCommand("chronicle:mark", {
    description: "Add a mark to the current chronicle session",
    handler: async (_args: string, ctx: ExtensionCommandContext) => {
      const session = getSession();
      if (!session) {
        ctx.ui.notify(NO_ACTIVE_SESSION, "warning");
        return;
      }

      const label = await ctx.ui.input("Mark label:");
      if (label === undefined || label.trim() === "") return;

      // One capture reads the clock once: the stored time and the confirmation
      // must be the same instant, or a minute boundary prints the next minute.
      const at = now();
      session.marks.push({ time: at, label: label.trim() });
      ctx.ui.setStatus("chronicle", formatChronicleFooterStatus(session));
      ctx.ui.notify(`Mark: ${label.trim()} @ ${formatTime(at)}`, "info");
    },
  });
}
