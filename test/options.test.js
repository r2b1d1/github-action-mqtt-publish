import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../options.js';

const base = { host: 'broker.example.com', topic: 'artp', message: '{"repo":"a/b"}' };
const mk = (over = {}) => build({ ...base, ...over }, () => 'abc');

test('defaults to an open mqtt connection on 1883', () => {
  const c = mk();
  assert.equal(c.url, 'mqtt://broker.example.com:1883');
  assert.deepEqual(c.publish, { qos: 0, retain: false });
  assert.equal(c.options.protocolVersion, 5);
  assert.equal(c.options.clientId, 'gha_abc');
  assert.equal(c.options.rejectUnauthorized, undefined);
  assert.equal(c.warnings.length, 1); // not encrypted
});

test('encrypted protocols default to 8883, verify the broker, require TLS 1.2', () => {
  const c = mk({ protocol: 'mqtts' });
  assert.equal(c.url, 'mqtts://broker.example.com:8883');
  assert.equal(c.options.rejectUnauthorized, true);
  assert.equal(c.options.minVersion, 'TLSv1.2');
  assert.deepEqual(c.warnings, []);
  assert.equal(mk({ protocol: 'mqtts', minVersion: '1.3' }).options.minVersion, 'TLSv1.3');
});

test('string inputs become numbers and booleans ("false" is not truthy)', () => {
  const c = mk({ qos: '2', retain: 'false', timeout: '1000', version: '4', maxRetries: '0' });
  assert.deepEqual(c.publish, { qos: 2, retain: false });
  assert.equal(c.options.connectTimeout, 1000);
  assert.equal(c.options.protocolVersion, 4);
  assert.equal(c.maxRetries, 0);
  assert.equal(mk({ retain: 'true' }).publish.retain, true);
});

test('rejects bad values', () => {
  for (const over of [
    { qos: '3' }, { qos: 'x' }, { retain: 'yes' }, { port: '0' }, { port: '99999' }, { version: '6' },
    { protocol: 'http' }, { host: '' }, { host: 'mqtts://h' }, { host: 'u@h' }, { topic: '' }, { topic: 'a/#' },
    { message: '' }, { message: 'x'.repeat(256 * 1024 + 1) },
  ]) {
    assert.throws(() => mk(over), undefined, JSON.stringify(over).slice(0, 60));
  }
});

test('a login is allowed over TLS and to a loopback broker, not in clear text to a remote one', () => {
  const c = mk({ protocol: 'mqtts', username: 'u', password: 'p' });
  assert.equal(c.options.username, 'u');
  assert.deepEqual(c.secrets, ['p']);
  assert.doesNotThrow(() => mk({ host: 'localhost', username: 'u', password: 'p' }));
  assert.doesNotThrow(() => mk({ host: '127.0.0.1', username: 'u', password: 'p' }));
  assert.throws(() => mk({ username: 'u', password: 'p' }), /unencrypted/);
  assert.throws(() => mk({ protocol: 'ws', username: 'u' }), /unencrypted/);
  assert.throws(() => mk({ protocol: 'mqtts', password: 'p' }), /without a username/);
  assert.match(mk({ protocol: 'mqtts', username: 'u' }).warnings[0], /no password/);
});

test('TLS options apply only to encrypted protocols and are passed through', () => {
  const pem = '-----BEGIN CERTIFICATE-----\nx\n-----END CERTIFICATE-----';
  assert.throws(() => mk({ ca: pem }), /only apply to encrypted/);
  assert.throws(() => mk({ insecure: 'true' }), /only apply to encrypted/);
  assert.throws(() => mk({ protocol: 'mqtts', cert: pem }), /together/);
  assert.throws(() => mk({ protocol: 'mqtts', key: 'k' }), /together/);

  const c = mk({ protocol: 'mqtts', ca: pem, cert: pem, key: 'KEY', servername: 'real.name' });
  assert.ok(c.options.ca.length > 1 && c.options.ca.at(-1) === pem, 'adds to the system CAs');
  assert.equal(c.options.cert, pem);
  assert.equal(c.options.key, 'KEY');
  assert.equal(c.options.servername, 'real.name');
  assert.ok(c.secrets.includes('KEY'));

  const i = mk({ protocol: 'wss', insecure: 'true' });
  assert.equal(i.options.rejectUnauthorized, false);
  assert.match(i.warnings[0], /NOT verified/);
});

test('ipv6 hosts are bracketed in the url', () => {
  assert.equal(mk({ host: '::1' }).url, 'mqtt://[::1]:1883');
});
