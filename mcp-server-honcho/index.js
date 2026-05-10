'use strict';

const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} = require('@modelcontextprotocol/sdk/types.js');

const TOOL_MODULES = {
  inject_context: './src/tools/inject_context',
  prefetch: './src/tools/prefetch',
  sync: './src/tools/sync',
  extract_on_end: './src/tools/extract_on_end',
  mirror_write: './src/tools/mirror_write',
};

const DESCRIPTORS = {
  inject_context: {
    name: 'inject_context',
    description:
      'MemoryProvider.inject_context — return the cross-session context block.',
  },
  prefetch: {
    name: 'prefetch',
    description:
      'MemoryProvider.prefetch — retrieve memories relevant to the upcoming turn.',
  },
  sync: {
    name: 'sync',
    description:
      'MemoryProvider.sync — record a completed turn into provider storage.',
  },
  extract_on_end: {
    name: 'extract_on_end',
    description:
      'MemoryProvider.extract_on_end — extract durable facts from a finished session.',
  },
  mirror_write: {
    name: 'mirror_write',
    description:
      'MemoryProvider.mirror_write — mirror a MEMORY.md / USER.md edit into the provider.',
  },
};

const loadedModules = new Map();

function loadTool(name) {
  if (!loadedModules.has(name)) {
    loadedModules.set(name, require(TOOL_MODULES[name]));
  }
  return loadedModules.get(name);
}

function listToolDescriptors() {
  return Object.keys(TOOL_MODULES).map((name) => {
    const fallback = DESCRIPTORS[name];
    const mod = loadedModules.get(name);
    if (mod && mod.descriptor) {
      return mod.descriptor;
    }
    return {
      name: fallback.name,
      description: fallback.description,
      inputSchema: { type: 'object', additionalProperties: true },
    };
  });
}

function toMcpResult(value) {
  const isError = value && value.ok === false;
  return {
    content: [{ type: 'text', text: JSON.stringify(value) }],
    isError: Boolean(isError),
  };
}

async function main() {
  const server = new Server(
    { name: 'loam-honcho', version: '0.1.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: listToolDescriptors(),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    if (!Object.prototype.hasOwnProperty.call(TOOL_MODULES, name)) {
      return toMcpResult({ ok: false, reason: `unknown_tool:${name}` });
    }
    const { honchoDataDir } = require('./src/lib/paths');
    const tool = loadTool(name);
    const result = await tool.handle(honchoDataDir(), args || {});
    return toMcpResult(result);
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`loam-honcho mcp fatal: ${err.stack || err.message}\n`);
    process.exit(1);
  });
}

module.exports = { TOOL_MODULES, DESCRIPTORS, loadTool, toMcpResult };
