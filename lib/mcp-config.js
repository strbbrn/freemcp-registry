import { installationSpecs, localEndpoint, transportAlias } from './admin/transport.js';
import { checkSecrets, object, url } from './admin/validation.js';
import { invalid } from './admin/http.js';

export function validExecutable(value) {
  if (typeof value !== 'string' || !value || value.length > 200 || value !== value.trim()) return false;
  const absoluteWindows = /^[A-Za-z]:[\\/]/.test(value);
  const absolutePosix = value.startsWith('/');
  if (!absoluteWindows && !absolutePosix) {
    return /^[A-Za-z0-9_.+/-]+$/.test(value) && !['', '.', '..'].includes(value.split('/').at(-1));
  }
  const segments = absoluteWindows ? value.slice(3).split(/[\\/]/) : value.slice(1).split('/');
  // A literal filesystem path may contain spaces. Shell metacharacters,
  // quoting and option-shaped arguments are not part of this path grammar.
  return segments.every(segment=>/^[\p{L}\p{M}\p{N}._+() -]+$/u.test(segment) && segment === segment.trim()) &&
    !['.', '..'].includes(segments.at(-1)) && !/ --?\S/.test(segments.at(-1));
}

export const validArguments = value => value === undefined ||
  Array.isArray(value) && value.length <= 30 &&
  value.every(arg=>typeof arg === 'string' && arg.length <= 300);

export function structuredConfig(value, installationTransport) {
  if (!object(value)) invalid('Each installation needs a configuration object.');
  checkSecrets(value);
  for (const group of [value.mcpServers, value.servers]) {
    if (group === undefined) continue;
    if (!object(group) || Object.values(group).some(spec=>!object(spec))) invalid('Invalid MCP server configuration.');
  }
  for (const spec of installationSpecs(value)) {
    const mode = transportAlias(spec.transport ?? spec.type ?? installationTransport);
    if (spec.localEndpoint!==undefined) {
      if (!localEndpoint(spec.localEndpoint)||!['http','sse'].includes(mode)) {
        invalid('Local MCP endpoint must use loopback HTTP, an explicit port, and HTTP or SSE transport.');
      }
      if (spec.url!==undefined || spec.endpoint!==undefined) invalid('Choose either a local or a public MCP endpoint.');
      if (spec.command===undefined && spec.args!==undefined) invalid('Installation arguments require a launch executable.');
    }
    if (spec.url !== undefined) url(spec.url, 'MCP endpoint');
    if (spec.endpoint !== undefined) url(spec.endpoint, 'MCP endpoint');
    if (spec.command !== undefined && !validExecutable(spec.command)) {
      invalid('Use a single installation executable or absolute path. Enter arguments separately.');
    }
    if (!validArguments(spec.args)) invalid('Enter valid installation arguments.');
  }
  return value;
}
