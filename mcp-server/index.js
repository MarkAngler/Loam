'use strict';

const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} = require('@modelcontextprotocol/sdk/types.js');

const { projectRoot } = require('./src/lib/paths');
const skillManage = require('./src/tools/skill_manage');
const memory = require('./src/tools/memory');
const sessionSearch = require('./src/tools/session_search');

const TOOLS = {
  [skillManage.descriptor.name]: skillManage,
  [memory.descriptor.name]: memory,
  [sessionSearch.descriptor.name]: sessionSearch,
};

function toMcpResult(value) {
  const isError = value && value.ok === false;
  return {
    content: [{ type: 'text', text: JSON.stringify(value) }],
    isError: Boolean(isError),
  };
}

async function main() {
  const server = new Server(
    { name: 'loam', version: '0.1.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: Object.values(TOOLS).map((t) => t.descriptor),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const tool = TOOLS[name];
    if (!tool) {
      return toMcpResult({ ok: false, reason: `unknown_tool:${name}` });
    }
    const root = projectRoot();
    const result = await tool.handle(root, args || {});
    return toMcpResult(result);
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`loam mcp fatal: ${err.stack || err.message}\n`);
    process.exit(1);
  });
}

module.exports = { TOOLS, toMcpResult };
