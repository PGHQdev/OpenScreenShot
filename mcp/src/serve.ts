import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { capture, CaptureOptions } from './capture.js';
import { captureApi } from './cli.js';
import { HttpCaptureUrl, mcpPolicy } from './policy.js';
import { Redact } from './redact.js';
import { VERSION } from './version.js';

export function buildServer(): McpServer {
  const server = new McpServer({ name: 'openscreenshot', version: VERSION });
  server.registerTool(
    'capture_screenshot',
    {
      description:
        'Capture a PNG screenshot of a public http or https page via the system Chrome, or on ' +
        'OpenScreenShot API with api: true. file:, data:, and other schemes are rejected. ' +
        'Private, loopback, and link-local addresses are rejected unless the server was started ' +
        'with OPENSCREENSHOT_ALLOW_PRIVATE=1. Cloud metadata addresses are always rejected. ' +
        'Use redact to cover elements, text patterns, or rectangles with black boxes before ' +
        'the screenshot is taken, in either mode. The capture fails with no image if a selector ' +
        'matches nothing or the page changes during the capture. Redaction runs outside the ' +
        "page's JavaScript world; it is not a guarantee against a hostile page.",
      inputSchema: {
        url: HttpCaptureUrl,
        fullPage: z.boolean().optional(),
        width: z.number().int().min(200).max(3840).optional(),
        height: z.number().int().min(200).max(2160).optional(),
        redact: Redact.optional(),
        api: z
          .boolean()
          .optional()
          .describe(
            'Render on OpenScreenShot API instead of the local Chrome. Needs an API key from ' +
              '`openscreenshot auth login` or OPENSCREENSHOT_API_KEY.',
          ),
        cloud: z.boolean().optional().describe('The old name of api. Use api.'),
      },
    },
    async ({ api, cloud, ...args }) => {
      const options = CaptureOptions.parse(args);
      const policy = mcpPolicy();
      const png =
        (api ?? cloud)
          ? await captureApi(options, process.env, fetch, undefined, policy)
          : await capture(options, { policy });
      return {
        content: [{ type: 'image', data: png.toString('base64'), mimeType: 'image/png' }],
      };
    },
  );
  return server;
}

export async function serve(): Promise<void> {
  const server = buildServer();
  await server.connect(new StdioServerTransport());
}
