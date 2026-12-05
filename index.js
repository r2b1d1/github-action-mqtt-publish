import crypto from 'node:crypto';
import * as core from '@actions/core';
import mqtt from 'mqtt';
import { build } from './options.js';

// mqtt.js still calls url.parse(); the warning is noise in a workflow log
process.noDeprecation = true;

// errors that a retry can fix; anything else (bad certificate, wrong login) fails at once
const RETRYABLE = new Set(['ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH']);

const inputs = () => {
  const names = ['protocol', 'host', 'port', 'topic', 'message', 'qos', 'retain', 'id', 'username', 'password',
    'timeout', 'version', 'maxRetries', 'ca', 'cert', 'key', 'servername', 'insecure', 'minVersion'];
  return Object.fromEntries(names.map((n) => [n, core.getInput(n)]));
};

const run = (cfg) => {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect(cfg.url, cfg.options);
    let retries = 0;
    let done = false;
    const finish = (err) => {
      if (done) return;
      done = true;
      client.end(true, () => (err ? reject(err) : resolve()));
    };

    client.on('connect', () => {
      core.info(`Publishing ${cfg.message.length} characters to ${cfg.topic} (qos ${cfg.publish.qos}, retain ${cfg.publish.retain})`);
      client.publish(cfg.topic, cfg.message, cfg.publish, (err) => {
        if (err) return finish(err);
        // end gracefully so a qos 1 or 2 message is acknowledged first
        done = true;
        client.end(false, () => resolve());
      });
    });

    client.on('error', (err) => {
      const code = err.code;
      if (RETRYABLE.has(code)) {
        core.warning(`${err.message} (will retry)`);
        return;
      }
      finish(err);
    });

    client.on('reconnect', () => {
      retries += 1;
      if (retries > cfg.maxRetries) finish(new Error(`could not connect after ${cfg.maxRetries} retries`));
    });
  });
};

const main = async () => {
  const cfg = build(inputs(), () => crypto.randomBytes(8).toString('hex'));
  cfg.secrets.forEach((s) => core.setSecret(s));
  cfg.warnings.forEach((w) => core.warning(w));
  core.info(`Connecting to ${cfg.url} as ${cfg.options.clientId} (protocol version ${cfg.options.protocolVersion})`);
  await run(cfg);
  core.info('Published');
};

main().catch((err) => core.setFailed(err.message || String(err)));
