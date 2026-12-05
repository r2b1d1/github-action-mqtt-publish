// Turns the action's inputs into an MQTT URL and client options.
// Kept free of I/O so it can be unit tested.

import tls from 'node:tls';

const SCHEMES = {
  mqtt: { secure: false, port: 1883 },
  tcp: { secure: false, port: 1883 },
  ws: { secure: false, port: 80 },
  mqtts: { secure: true, port: 8883 },
  ssl: { secure: true, port: 8883 },
  tls: { secure: true, port: 8883 },
  wss: { secure: true, port: 443 },
};

const MAX_MESSAGE = 256 * 1024;

function int(name, value, fallback, min, max) {
  if (value === '' || value === undefined) return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`${name} must be a whole number, got "${value}"`);
  const n = Number(value);
  if (n < min || n > max) throw new Error(`${name} must be between ${min} and ${max}, got ${n}`);
  return n;
}

function bool(name, value, fallback) {
  if (value === '' || value === undefined) return fallback;
  const v = value.toLowerCase();
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw new Error(`${name} must be "true" or "false", got "${value}"`);
}

export function isLoopback(host) {
  return host === 'localhost' || host === '::1' || host === '[::1]' || /^127\./.test(host);
}

// in: plain object of the action's inputs (all strings, '' when unset).
export function build(inputs, randomId) {
  const scheme = (inputs.protocol || 'mqtt').toLowerCase();
  const kind = SCHEMES[scheme];
  if (!kind) {
    throw new Error(`protocol must be one of ${Object.keys(SCHEMES).join(', ')}, got "${inputs.protocol}"`);
  }

  const host = inputs.host;
  if (!host) throw new Error('host is required');
  if (/[/@?#\s]/.test(host)) throw new Error('host must be a bare name or address, without a scheme, path or credentials');

  const port = int('port', inputs.port, kind.port, 1, 65535);
  const topic = inputs.topic;
  if (!topic) throw new Error('topic is required');
  if (/[+#]/.test(topic)) throw new Error('topic must not contain the wildcards + or #');
  if (inputs.message === '' || inputs.message === undefined) throw new Error('message is required');
  if (Buffer.byteLength(inputs.message) > MAX_MESSAGE) throw new Error(`message is larger than ${MAX_MESSAGE} bytes`);

  const username = inputs.username || '';
  const password = inputs.password || '';
  if (password && !username) throw new Error('password was given without a username');

  const tlsInputs = ['ca', 'cert', 'key', 'servername', 'insecure'].filter((k) => inputs[k]);
  if (!kind.secure && tlsInputs.length) {
    throw new Error(`${tlsInputs.join(', ')} only apply to encrypted protocols (mqtts, ssl, tls, wss), not "${scheme}"`);
  }
  if (!!inputs.cert !== !!inputs.key) throw new Error('cert and key must be given together');

  // a login must not travel in clear text to a remote broker
  const warnings = [];
  if (!kind.secure) {
    if (username && !isLoopback(host)) {
      throw new Error(`username would be sent unencrypted to ${host}; use protocol mqtts (or wss)`);
    }
    warnings.push(`the connection to ${host}:${port} is not encrypted`);
  }

  const version = int('version', inputs.version, 5, 3, 5);
  const qos = int('qos', inputs.qos, 0, 0, 2);
  const options = {
    clientId: inputs.id || `gha_${randomId()}`,
    clean: true,
    connectTimeout: int('timeout', inputs.timeout, 4000, 1, 600000),
    protocolVersion: version,
    reconnectPeriod: 1000,
  };
  if (username) {
    options.username = username;
    options.password = password;
    if (!password) warnings.push('username is set but no password was given');
  }

  if (kind.secure) {
    options.minVersion = inputs.minVersion === '1.3' ? 'TLSv1.3' : 'TLSv1.2';
    options.rejectUnauthorized = !bool('insecure', inputs.insecure, false);
    if (!options.rejectUnauthorized) warnings.push("insecure is on: the broker's identity is NOT verified");
    // like artpd, trust the system CAs plus the one given, instead of only it
    if (inputs.ca) options.ca = [...tls.rootCertificates, inputs.ca];
    if (inputs.cert) {
      options.cert = inputs.cert;
      options.key = inputs.key;
    }
    if (inputs.servername) options.servername = inputs.servername;
  }

  const bracketed = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  return {
    url: `${scheme}://${bracketed}:${port}`,
    options,
    topic,
    message: inputs.message,
    publish: { qos, retain: bool('retain', inputs.retain, false) },
    maxRetries: int('maxRetries', inputs.maxRetries, 5, 0, 100),
    secrets: [password, inputs.key].filter(Boolean),
    warnings,
  };
}

