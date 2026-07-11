/**
 * Tests for the Rspack dev-server port allocation (lib/ports.js).
 *
 * Regression context: the dev-server / Rsdoctor ports used to be derived
 * deterministically from the app port (base port + digit sum of PORT).
 * Any two Meteor apps whose ports share a digit sum — e.g. PORT=3000 and
 * PORT=1200, digit sum 3 — were assigned the SAME dev-server port, so the
 * second app's dev server failed to bind (EADDRINUSE) or its HMR clients
 * silently fetched the other app's assets. Ports are now OS-assigned
 * (bind 127.0.0.1:0), so concurrent apps can never collide.
 */

const net = require('net');

const { findAvailablePort } = require('./lib/ports.js');

/**
 * Occupies a port the way a dev server would, to simulate a concurrently
 * running Meteor app. Resolves with the listening server.
 * @param {number} port - The port to occupy
 * @returns {Promise<import('net').Server>}
 */
function occupyPort(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

/**
 * Closes a server and waits for the port to be released.
 * @param {import('net').Server} server
 * @returns {Promise<void>}
 */
function release(server) {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

Tinytest.addAsync(
  'rspack - ports - findAvailablePort returns a bindable port',
  async (test) => {
    const port = await findAvailablePort();

    test.isTrue(Number.isInteger(port), `expected an integer, got ${port}`);
    test.isTrue(
      port > 0 && port < 65536,
      `expected a valid TCP port, got ${port}`
    );

    // The port must be immediately usable by the dev server.
    const server = await occupyPort(port);
    await release(server);
  }
);

Tinytest.addAsync(
  'rspack - ports - concurrent apps get distinct ports while the first is held',
  async (test) => {
    // First "app" allocates a port and its dev server binds it.
    const firstPort = await findAvailablePort();
    const firstDevServer = await occupyPort(firstPort);

    try {
      // Second "app" starts while the first dev server is still running.
      // With the old digit-sum derivation, apps with digit-sum-equal PORT
      // values were handed the exact same port here and collided.
      const secondPort = await findAvailablePort();

      test.notEqual(
        secondPort,
        firstPort,
        'second allocation returned a port that is already held'
      );

      // And the second port must itself be bindable.
      const secondDevServer = await occupyPort(secondPort);
      await release(secondDevServer);
    } finally {
      await release(firstDevServer);
    }
  }
);

Tinytest.addAsync(
  'rspack - ports - allocations remain distinct across several concurrent holders',
  async (test) => {
    // Simulate several Meteor apps (dev + test instances) starting up
    // concurrently: each allocation happens while all previous ports are
    // still held, so every returned port must be new.
    const holders = [];
    const ports = [];

    try {
      for (let i = 0; i < 5; i++) {
        const port = await findAvailablePort();
        test.isFalse(
          ports.includes(port),
          `port ${port} was handed out twice while still held`
        );
        ports.push(port);
        holders.push(await occupyPort(port));
      }
    } finally {
      for (const holder of holders) {
        await release(holder);
      }
    }
  }
);
