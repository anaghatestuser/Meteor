/**
 * @module ports
 * @description OS-assigned port allocation for the Rspack dev server and Rsdoctor.
 *
 * Ports must be allocated by the OS (bind to port 0) rather than derived
 * deterministically from the app port. The previous scheme (base port plus
 * the digit sum of PORT) made any two Meteor apps whose ports share a digit
 * sum collide — e.g. PORT=3000 and PORT=1200 both mapped to 8080 — so the
 * second app's dev server either failed to bind (EADDRINUSE) or its HMR
 * clients silently talked to the other app's dev server and received the
 * wrong assets. Teams running two apps side by side, or one app's dev and
 * test instances concurrently, hit this immediately.
 *
 * Explicit overrides (RSPACK_DEVSERVER_PORT, RSDOCTOR_CLIENT_PORT,
 * RSDOCTOR_SERVER_PORT) are still honored — callers only allocate a port
 * when the corresponding env var is unset.
 *
 * This module is intentionally dependency-free (Node's `net` only) so it
 * can be loaded and unit tested outside the build-plugin context.
 */

import net from "net";

/**
 * Asks the OS for a free TCP port: binds an ephemeral listener on
 * 127.0.0.1:0, reads the port the OS assigned, and releases it.
 *
 * Because the OS hands out a port that is free right now, sequential
 * allocations while earlier ports are still held always return distinct,
 * bindable ports — unlike a deterministic calculation.
 *
 * @returns {Promise<number>} An available TCP port
 */
export function findAvailablePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}
