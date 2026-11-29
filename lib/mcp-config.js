import { classifyEndpoint, publicEndpoint } from './mcp-endpoints.js';
import { installationMode, installationSpecs } from './admin/transport.js';
import { checkSecrets, object } from './admin/validation.js';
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
    const mode=installationMode(spec,installationTransport);
    const legacy=spec.localEndpoint!==undefined;
    const native=spec.url!==undefined||spec.endpoint!==undefined;
    if (legacy&&native) invalid('Choose either a legacy local endpoint or a native MCP endpoint field.');
    if (spec.url!==undefined&&spec.endpoint!==undefined&&spec.url!==spec.endpoint) {
      invalid('Client configuration contains conflicting MCP endpoint URLs.');
    }
    if (legacy||native) {
      const endpoint=legacy?spec.localEndpoint:(spec.url!==undefined?spec.url:spec.endpoint);
      const kind=classifyEndpoint(endpoint);
      if (legacy||kind==='local') {
        if (kind!=='local'||!['http','sse'].includes(mode)) {
          invalid('Local MCP endpoint must use loopback HTTP, an explicit port, and HTTP or SSE transport.');
        }
      } else {
        publicEndpoint(endpoint);
        if (mode===null||mode==='stdio') invalid('Client configuration does not match its transport.');
      }
      if (native&&spec.command!==undefined) invalid('Each client entry must use a command or an endpoint, not both.');
      if (spec.command===undefined&&spec.args!==undefined) invalid('Installation arguments require a launch executable.');
    } else if (spec.command!==undefined&&mode!==undefined&&mode!=='stdio') {
      invalid('Client configuration does not match its transport.');
    }
    if (spec.command !== undefined && !validExecutable(spec.command)) {
      invalid('Use a single installation executable or absolute path. Enter arguments separately.');
    }
    if (!validArguments(spec.args)) invalid('Enter valid installation arguments.');
  }
  return value;
}
