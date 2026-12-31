if (navigator.modelContext && typeof navigator.modelContext.registerTool === 'function') {
  navigator.modelContext.registerTool({
    name: 'how_to_capture_screenshot',
    description:
      'Explains how to capture a screenshot of any URL using the local OpenScreenShot CLI/MCP.',
    inputSchema: { type: 'object', properties: { url: { type: 'string' } } },
    async execute(input) {
      const url = input?.url ?? 'https://example.com';
      return {
        content: [
          {
            type: 'text',
            text: [
              'OpenScreenShot runs locally by default, with no account.',
              `CLI: npx openscreenshot shot ${url} --out shot.png`,
              'MCP: add { "command": "npx", "args": ["openscreenshot"] } to your client, then call capture_screenshot.',
              'Optional OpenScreenShot API: run npx openscreenshot auth login, then add --api (CLI) or api: true (MCP).',
            ].join('\n'),
          },
        ],
      };
    },
  });
}
// Return local capture instructions: this page cannot capture cross-origin URLs.
