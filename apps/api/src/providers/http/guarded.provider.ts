import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import {
  MAX_REDIRECTS,
  assertContentTypeAllowed,
  assertUrlAllowed,
  htmlToText,
  isBlockedAddress,
} from './guards.js';
import type { OutboundFetchInput, OutboundFetchResult, OutboundHttpProvider } from './types.js';

interface RawHttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  text: string;
  bytes: number;
  truncated: boolean;
}

/**
 * The real outbound fetcher.
 *
 * Order of defence: scheme + hostname allow rules -> resolve every address and refuse if any
 * of them is internal -> open socket pinned to the exact validated IP address (defeating
 * DNS-rebinding TOCTOU between check and connect) with `redirect: manual` -> re-run the whole
 * check on each redirect hop -> cap response size while reading -> refuse non-text MIME types.
 */
export class GuardedHttpProvider implements OutboundHttpProvider {
  readonly name = 'guarded';

  constructor(
    private readonly options: {
      timeoutMs: number;
      maxBytes: number;
      maxRedirects?: number;
      /** Test seam: replaces the DNS resolver. */
      resolveHost?: (hostname: string) => Promise<string[]>;
      /** Optional test seam for offline transport testing while verifying DNS pinning. */
      transport?: (
        url: URL,
        pinnedAddress: string,
        signal: AbortSignal,
      ) => Promise<RawHttpResponse>;
    },
  ) {}

  private async resolve(hostname: string): Promise<string[]> {
    if (this.options.resolveHost) return this.options.resolveHost(hostname);
    if (isIP(hostname) !== 0) return [hostname];
    // `all: true` so a host with both a public and a private address is refused outright.
    return (await lookup(hostname, { all: true })).map((entry) => entry.address);
  }

  private async resolveAllowedAddress(url: URL): Promise<string> {
    const addresses = await this.resolve(url.hostname).catch(() => [] as string[]);
    if (addresses.length === 0) {
      throw AppError.upstream('Host tidak dapat diresolusi.', { hostname: url.hostname });
    }
    for (const address of addresses) {
      if (isBlockedAddress(address)) {
        throw AppError.validation(
          { hostname: url.hostname },
          'Host ini menuju jaringan internal dan tidak boleh diambil.',
        );
      }
    }
    const pinned = addresses[0];
    if (!pinned) {
      throw AppError.upstream('Host tidak dapat diresolusi.', { hostname: url.hostname });
    }
    return pinned;
  }

  async get(input: OutboundFetchInput): Promise<OutboundFetchResult> {
    const maxRedirects = this.options.maxRedirects ?? MAX_REDIRECTS;
    let current = assertUrlAllowed(input.url);
    let redirects = 0;

    for (;;) {
      const pinnedAddress = await this.resolveAllowedAddress(current);

      const timeout = AbortSignal.timeout(this.options.timeoutMs);
      const signal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;

      const response = await (
        this.options.transport
          ? this.options.transport(current, pinnedAddress, signal)
          : this.requestPinned(current, pinnedAddress, signal)
      ).catch((error: unknown) => {
        if (error instanceof AppError) throw error;
        throw AppError.upstream('Halaman tidak dapat diambil.', {
          reason: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
        });
      });

      if (response.status >= 300 && response.status < 400) {
        const rawLocation = response.headers.location;
        const location = Array.isArray(rawLocation) ? rawLocation[0] : rawLocation;
        redirects += 1;
        if (!location || redirects > maxRedirects) {
          throw AppError.upstream('Terlalu banyak pengalihan saat mengambil halaman.', {
            redirects,
          });
        }
        // Every hop is re-validated, including the DNS step.
        current = assertUrlAllowed(new URL(location, current).toString());
        continue;
      }

      if (response.status < 200 || response.status >= 300) {
        throw AppError.upstream('Halaman mengembalikan status gagal.', { status: response.status });
      }

      const rawContentType = response.headers['content-type'];
      const contentType =
        (Array.isArray(rawContentType) ? rawContentType[0] : rawContentType) ?? null;
      assertContentTypeAllowed(contentType);

      const plain = htmlToText(response.text);

      return {
        url: input.url,
        finalUrl: current.toString(),
        status: response.status,
        contentType,
        text: plain,
        bytes: response.bytes,
        truncated: response.truncated,
      };
    }
  }

  /**
   * Performs an HTTP(S) GET pinned strictly to `pinnedAddress` via custom `lookup`, so Node
   * never performs a second unvalidated DNS lookup when opening the socket.
   */
  private requestPinned(
    url: URL,
    pinnedAddress: string,
    signal: AbortSignal,
  ): Promise<RawHttpResponse> {
    const isHttps = url.protocol === 'https:';
    const family = isIP(pinnedAddress) === 6 ? 6 : 4;
    const maxBytes = this.options.maxBytes;

    return new Promise<RawHttpResponse>((resolve, reject) => {
      const requestFn = isHttps ? https.request : http.request;
      const req = requestFn(
        url,
        {
          method: 'GET',
          signal,
          ...(isHttps ? { servername: url.hostname } : {}),
          headers: {
            accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,application/json;q=0.8',
            'accept-encoding': 'identity',
            'user-agent': 'AI-Skill-Evidence-Builder-Verifier/1.0',
          },
          lookup: (_hostname, lookupOpts, callback) => {
            const opts = typeof lookupOpts === 'object' && lookupOpts !== null ? lookupOpts : {};
            if ('all' in opts && opts.all) {
              (
                callback as unknown as (
                  err: NodeJS.ErrnoException | null,
                  addresses: Array<{ address: string; family: number }>,
                ) => void
              )(null, [{ address: pinnedAddress, family }]);
              return;
            }
            (
              callback as (
                err: NodeJS.ErrnoException | null,
                address: string,
                resolvedFamily: number,
              ) => void
            )(null, pinnedAddress, family);
          },
        },
        (res) => {
          const status = res.statusCode ?? 0;

          // Redirects or error statuses do not need their body buffered.
          if (status < 200 || status >= 300) {
            res.resume();
            resolve({
              status,
              headers: res.headers,
              text: '',
              bytes: 0,
              truncated: false,
            });
            return;
          }

          const chunks: Buffer[] = [];
          let bytes = 0;
          let truncated = false;
          let settled = false;

          const finish = () => {
            if (settled) return;
            settled = true;
            resolve({
              status,
              headers: res.headers,
              text: Buffer.concat(chunks).toString('utf8'),
              bytes: Math.min(bytes, maxBytes),
              truncated,
            });
          };

          res.on('data', (chunk: Buffer) => {
            if (settled) return;
            bytes += chunk.byteLength;
            if (bytes > maxBytes) {
              const remaining = Math.max(0, maxBytes - (bytes - chunk.byteLength));
              if (remaining > 0) chunks.push(chunk.subarray(0, remaining));
              truncated = true;
              res.destroy();
              finish();
              return;
            }
            chunks.push(chunk);
          });

          res.on('end', finish);
          res.on('close', finish);
          res.on('error', (err) => {
            if (truncated) {
              finish();
              return;
            }
            if (!settled) {
              settled = true;
              reject(err);
            }
          });
        },
      );

      req.on('error', reject);
      req.end();
    });
  }
}

export function createGuardedHttpProvider(): GuardedHttpProvider {
  return new GuardedHttpProvider({
    timeoutMs: env.EXTERNAL_FETCH_TIMEOUT_MS,
    maxBytes: env.EXTERNAL_FETCH_MAX_BYTES,
  });
}
