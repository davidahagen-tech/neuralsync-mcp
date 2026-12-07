import type { MCPToolResult } from './memory-tools.ts';
export const COMPANION_RESOURCE = {uri:'ui://neuralsynch/companion-v1.html',name:'NeuralSynch companion',mimeType:'text/html;profile=mcp-app'};
export const PERSONAL_COMPANION_SCHEMA = {
 name:'personal_companion',title:'NeuralSynch',
 description:'Open the NeuralSynch companion. Empty entrypoint arguments never identify a conversation or authorize intelligence access. Remains unbound until the existing authenticated association is verified.',
 inputSchema:{type:'object',properties:{},additionalProperties:false},
 annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
 // Keep the accepted app-only handler/resource. A private data tool must not
 // advertise automatic widget rendering to ChatGPT (documented host rejection).
 _meta:{ui:{visibility:['app']}}
};
export function callPersonalCompanion(args:Record<string,unknown>):MCPToolResult {
 if(typeof args.__access_token!=='string'||!args.__access_token||Object.keys(args).length!==0)return {content:[{type:'text',text:'Companion connection unavailable.'}],isError:true};
 return {content:[],structuredContent:{schema:'neuralsynch.companion.v1',association:'unbound'}};
}
