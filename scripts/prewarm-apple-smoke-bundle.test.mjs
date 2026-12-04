import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import http from 'node:http';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./prewarm-apple-smoke-bundle.sh', import.meta.url));
const graph =
  '/index.bundle?platform=ios&dev=true&lazy=true&minify=false&inlineSourceMap=false&modulesOnly=false&runModule=true&excludeSource=true&sourcePaths=url-server&app=com.fresnica.mobile';

async function warm(t, respond) {
  const server = http.createServer((request, response) => {
    assert.equal(request.url, graph);
    respond(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  return promisify(execFile)('bash', [script, String(server.address().port)], {
    env: { ...process.env, FRESNICA_SMOKE_PREWARM_SECONDS: '1' },
  });
}
test('drains the exact simulator graph, including its delayed final chunk', async t => {
  const { stdout } = await warm(t, res => {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=UTF-8' });
    res.write('abc');
    setTimeout(() => res.end('def'), 40);
  });
  assert.match(stdout, /bundle ready: 6 bytes/);
});
for (const [label, status, mime, body] of [
  ['transform error', 500, 'application/json', 'failure'],
  ['status page instead of bundle', 200, 'text/plain', 'packager-status:running'],
  ['empty response', 200, 'application/javascript', ''],
]) {
  test('rejects ' + label, async t => {
    await assert.rejects(warm(t, res => res.writeHead(status, { 'Content-Type': mime }).end(body)));
  });
}
test('partial JavaScript cannot pass the prewarm deadline', async t => {
  await assert.rejects(
    warm(t, res => {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.write('incomplete');
    }),
    /bundle did not finish/,
  );
});
