import { createMcpServer } from './server';

describe('MCP server', () => {
  it('creates a server with tools available', () => {
    const server = createMcpServer();

    expect(server).toBeDefined();
    expect(server.isConnected()).toBe(false);
  });
});
