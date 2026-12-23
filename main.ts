import "./runtime-env.ts";
import { MCPServer } from "./mcp-protocol.ts";
import { runWithRuntimeEnv, type RuntimeEnv } from "./runtime-env.ts";

let server: MCPServer | null = null;

export default {
  async fetch(
    request: Request,
    env?: RuntimeEnv,
    _ctx?: unknown,
  ): Promise<Response> {
    return await runWithRuntimeEnv(env, () => {
      server ??= new MCPServer();
      return server.handleHTTP(request);
    });
  },
};
