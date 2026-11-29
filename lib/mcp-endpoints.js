import { invalid } from './admin/http.js';
import { url } from './admin/validation.js';
import { safeHttps } from './seo.js';

const loopback = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):([1-9]\d{0,4})\/[a-zA-Z0-9_./~-]*$/;
const authority = /^https:\/\/(\[[a-f\d:.]+\]|[^/?#:\[\]@%]+)(?::\d+)?(?:[/?#]|$)/i;
const credentialParam = /^(?:token|key|sig|signature|auth|x-amz-credential|x-amz-signature)$|(?:secret|password|api[-_]?key|access[-_]?token|authorization|credential|private[-_]?key)/i;

function publicHost(raw, hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if ((!host.includes('.') && !host.startsWith('[')) || /(?:^|\.)(?:localhost|local|internal)$/.test(host)) return false;
  if (host.startsWith('[')) return /^\[[23][\da-f]{3}:/.test(host);
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(host)) return true;
  if (raw !== host) return false; // Reject IPv4 spellings normalized by new URL.
  const [a,b] = host.split('.').map(Number);
  return a!==0 && a!==10 && a!==127 && a<224 && !(a===169&&b===254) &&
    !(a===172&&b>=16&&b<=31) && !(a===192&&b===168) && !(a===100&&b>=64&&b<=127) &&
    !(a===198&&(b===18||b===19));
}

// Lexical classification only. FreeMCP never resolves or connects to these URLs.
export function classifyEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\u0000-\u001f\u007f\\]/u.test(value)) return null;
  const match = loopback.exec(value);
  if (match) return Number(match[1])<=65535?'local':null;
  const raw = authority.exec(value)?.[1];
  const safe = raw && safeHttps(value);
  if (!safe) return null;
  const parsed = new URL(safe);
  if (!publicHost(raw,parsed.hostname) || [...parsed.searchParams.keys()].some(key=>credentialParam.test(key))) return null;
  return 'public';
}

export function publicEndpoint(value) {
  const target = url(value,'MCP endpoint');
  if (classifyEndpoint(value)!=='public') invalid('Enter a public HTTPS MCP endpoint without credentials.');
  return target;
}
