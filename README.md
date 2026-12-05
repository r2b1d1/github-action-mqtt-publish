# Github Action MQTT Publish

Publish an MQTT message from a workflow, to an open broker or to a secured one
(TLS, username and password, client certificate). It works with the
[`artpd`](https://github.com/r2b1d1/artp) daemon: publish `{"repo":"owner/name"}`
and the daemon loads that repository's latest release into Docker.

## Usage

Open broker (no encryption, no login):

```yaml
- uses: r2b1d1/github-action-mqtt-publish@v2.0.0
  with:
    host: broker.example.com
    topic: artp
    message: '{"repo":"owner/name"}'
```

Secured broker: encrypted, with a login:

```yaml
- uses: r2b1d1/github-action-mqtt-publish@v2.0.0
  with:
    protocol: mqtts
    host: broker.example.com
    topic: artp
    message: '{"repo":"owner/name"}'
    username: artp
    password: ${{ secrets.MQTT_PASSWORD }}
```

Broker with a private CA and client certificates (mutual TLS). `ca`, `cert` and
`key` are the PEM text of the files, stored as secrets:

```yaml
- uses: r2b1d1/github-action-mqtt-publish@v2.0.0
  with:
    protocol: mqtts
    host: broker.internal
    topic: artp
    message: '{"repo":"owner/name"}'
    ca: ${{ secrets.MQTT_CA }}
    cert: ${{ secrets.MQTT_CLIENT_CERT }}
    key: ${{ secrets.MQTT_CLIENT_KEY }}
```

## Inputs

| Input | Meaning |
|---|---|
| `host` (required) | Broker host name or IP address, without a scheme. |
| `topic` (required) | Topic to publish to. Wildcards are refused. |
| `message` (required) | Message text, up to 256 KiB. |
| `protocol` | `mqtt`, `tcp`, `ws` are not encrypted; `mqtts`, `ssl`, `tls`, `wss` are. Default `mqtt`. |
| `port` | Default 1883, or 8883 for `mqtts`/`ssl`/`tls`, 80 for `ws`, 443 for `wss`. |
| `username`, `password` | Broker login. Pass the password from a secret. A login is refused over an unencrypted connection to anything but a loopback address. |
| `ca` | Extra CA certificate(s), PEM text, for a broker signed by a private CA. Added to the system CAs. |
| `cert`, `key` | Client certificate and key, PEM text, for mutual TLS. Both are needed. |
| `servername` | Name to check the broker's certificate against, if it is not `host`. |
| `minVersion` | Lowest TLS version, `1.2` (default) or `1.3`. |
| `insecure` | `true` skips checking the broker's certificate. Testing only: it logs a warning and removes the protection against impostor brokers. |
| `qos` | 0 (default), 1 or 2. |
| `retain` | `true` or `false` (default). |
| `id` | Client id. Random by default. |
| `version` | MQTT protocol version: 3 (3.1), 4 (3.1.1) or 5 (default). |
| `timeout` | Connection timeout in ms. Default 4000. |
| `maxRetries` | Reconnect attempts after a network failure. Default 5. |

The TLS inputs (`ca`, `cert`, `key`, `servername`, `minVersion`, `insecure`)
only apply to encrypted protocols; giving them with `mqtt://` is an error, so a
misconfigured security setting is never silently ignored. For an encrypted
connection the broker's certificate and name are always verified and TLS 1.2 or
newer is required.

The action fails the step when it cannot connect, when the broker refuses the
login or certificate, or when the publish fails. Certificate and login errors
fail at once; only network errors (connection refused, timeout) are retried.

## Upgrading from 1.x

- `protocol` and `port` are optional now (defaults `mqtt` and 1883).
- `retain: 'false'`, `qos` and the other numbers are read properly. Before, any
  non-empty `retain` value counted as true.
- A `username` over `mqtt://`, `tcp://` or `ws://` to a remote broker is now an
  error. Switch to `mqtts`.
- The action runs on Node 24.

## Development

```
npm ci
npm test
npm run build   # bundles into dist/, which is committed
```

CI refuses a release when `dist/` doesn't match the source.

## License

MIT, see [LICENSE](LICENSE).
