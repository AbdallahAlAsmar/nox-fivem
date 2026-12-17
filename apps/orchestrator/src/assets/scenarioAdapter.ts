/**
 * Clean-room Scenario for Blender MCP & API Adapter (GPL-free!).
 *
 * `scenario-labs/blender-plugin` is GPL-3.0-or-later, so NO code from that
 * extension is vendored or copied here. Instead, this adapter talks strictly
 * over the documented HTTP/JSON-RPC MCP protocol (`http://127.0.0.1:9876/mcp`)
 * or reports configured Scenario API readiness while enforcing explicit credit
 * quotes before any paid generation.
 */

export interface ScenarioBridgeStatus {
  configured: boolean;
  mcpUrl: string | null;
  hasApiCredentials: boolean;
  reachable: boolean;
  tools: string[];
  note: string;
  workflowHints: string[];
}

function isSafeScenarioUrl(raw: string): boolean {
  const u = raw.trim();
  return (
    u.startsWith('https://') ||
    u.startsWith('http://127.0.0.1') ||
    u.startsWith('http://localhost')
  );
}

const WORKFLOW_HINTS = [
  '1. Read scene first (scene_summary) and pick model IDs dynamically via list_models(lane).',
  '2. Always run estimate_cost(model_id, parameters, lane) first — never auto-spend Creative Units without explicit approval.',
  '3. Use the `material` lane for tileable PBR texture sets applied explicitly to a mesh slot.',
  '4. Use `3d` / `edit3d` for mesh generation or edits, and `capture_reference` (MESH/VIEWPORT) for iterative lookdev.',
  '5. Remember: Scenario Blender extension requires Blender 5.0+; for Blender 4.2/4.5 Cloud workers, use sand3d (Apache-2.0) + CC0 awesome-blender textures.',
];

export async function getScenarioBridgeStatus(): Promise<ScenarioBridgeStatus> {
  const mcpUrl = process.env.NOXES_SCENARIO_MCP_URL?.trim() || null;
  const hasApiCredentials = Boolean(
    process.env.SCENARIO_API_KEY?.trim() && process.env.SCENARIO_API_SECRET?.trim(),
  );

  if (!mcpUrl) {
    return {
      configured: hasApiCredentials,
      mcpUrl: null,
      hasApiCredentials,
      reachable: false,
      tools: [],
      note: hasApiCredentials
        ? 'Scenario API credentials detected; set NOXES_SCENARIO_MCP_URL (e.g. http://127.0.0.1:9876/mcp) to bridge an active Blender 5.0+ Scenario extension.'
        : 'Scenario bridge not configured (optional). Free CC0 textures (awesome-blender) + Apache-2.0 sand3d PBR generation work immediately with zero API credits.',
      workflowHints: WORKFLOW_HINTS,
    };
  }

  if (!isSafeScenarioUrl(mcpUrl)) {
    return {
      configured: false,
      mcpUrl,
      hasApiCredentials,
      reachable: false,
      tools: [],
      note: 'Rejected unsafe NOXES_SCENARIO_MCP_URL (must use https:// or localhost loopback).',
      workflowHints: WORKFLOW_HINTS,
    };
  }

  try {
    const resp = await fetch(mcpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) {
      return {
        configured: true,
        mcpUrl,
        hasApiCredentials,
        reachable: false,
        tools: [],
        note: `Scenario MCP endpoint responded HTTP ${resp.status}.`,
        workflowHints: WORKFLOW_HINTS,
      };
    }
    const json = (await resp.json()) as { result?: { tools?: Array<{ name?: string }> } };
    const tools = (json.result?.tools ?? [])
      .map((t) => String(t?.name || ''))
      .filter(Boolean);
    return {
      configured: true,
      mcpUrl,
      hasApiCredentials,
      reachable: true,
      tools,
      note: `Connected to scenario-blender MCP (${tools.length} tool(s) available). Quote before spending credits.`,
      workflowHints: WORKFLOW_HINTS,
    };
  } catch (err) {
    return {
      configured: true,
      mcpUrl,
      hasApiCredentials,
      reachable: false,
      tools: [],
      note: `Scenario MCP unreachable at ${mcpUrl}: ${(err as Error)?.message || err}`,
      workflowHints: WORKFLOW_HINTS,
    };
  }
}
