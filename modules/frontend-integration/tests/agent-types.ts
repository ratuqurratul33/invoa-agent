import type { createAgentClient } from "../../agent-security/web/src/lib/agentClient.ts";
import type { PanelState } from "../../agent-security/web/src/types.ts";
import { createPanel } from "../src/panel.ts";

// Compile the consumer boundary against the team's actual client and approval states.
export function approvalState(
  client: ReturnType<typeof createAgentClient>,
): PanelState | undefined {
  const state = createPanel(client, async () => {}).read();
  return state.kind === "answer" ? undefined : state;
}
