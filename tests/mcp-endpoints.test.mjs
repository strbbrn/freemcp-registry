import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyEndpoint, publicEndpoint } from '../lib/mcp-endpoints.js';
import { structuredConfig } from '../lib/mcp-config.js';
import { resolveTransport } from '../lib/admin/transport.js';
import { assertPublicationReady } from '../lib/admin/publication.js';
import { serverCandidate } from '../lib/admin/servers.js';
import { importCandidate, validateCandidate } from '../src/lib/submission-candidate.mjs';
import { largeCandidate } from './fixtures/large-candidate.js';

const loopback='http://localhost:47101/mcp';
const hosted='https://example.com/mcp';

test('endpoint classification rejects malformed, private and ambiguous addresses before URL normalization',()=>{
  for (const value of [loopback,'http://127.0.0.1:47101/mcp','http://[::1]:47101/mcp']) {
    assert.equal(classifyEndpoint(value),'local');
    assert.throws(()=>publicEndpoint(value),{status:400});
  }
  for (const value of [hosted,'HTTPS://EXAMPLE.COM:443/MCP?version=1#example','https://[2606:4700::1111]/mcp']) {
    assert.equal(classifyEndpoint(value),'public');
  }
  for (const value of [
    'http://localhost/mcp','http://localhost:0/mcp','http://localhost:65536/mcp','http://0.0.0.0:47101/mcp',
    'http://192.168.1.10:47101/mcp','http://169.254.169.254/latest/meta-data/','http://localhost.example.com:47101/mcp',
    'http://localhost:47101@remote.example.com/mcp','http://user:pass@localhost:47101/mcp','http://localhost:047101/mcp',
    'http://localhost:47101/mcp?q=1','http://localhost:47101/mcp#section','http://[::1:47101/mcp',
    'http://%6cocalhost:47101/mcp','http://127.1:47101/mcp','http://2130706433:47101/mcp','http://localhost.:47101/mcp',
    'http://localhost:47101/%2fmcp','ftp://localhost:47101/mcp','file:///tmp/example','https:///example.com/mcp',
    'http://localhost:47101/mcp\n',' http://localhost:47101/mcp','http://localhost:47101/m cp',
    'https://local.test.local/mcp','https://%65xample.com/mcp','https://example.com:65536/mcp',
    'https://0177.0.0.1/mcp','https://0x7f000001/mcp','https://[::ffff:127.0.0.1]/mcp','https://[fe80::1]/mcp',
    'https://127.0.0.1/mcp','https://192.168.1.10/mcp','https://169.254.169.254/mcp','https://localhost./mcp',
    'https://@example.com/mcp','https://name:password@example.com/mcp','https://example.com/mcp?%74oken=fixture',
    'https://example.com/mcp?access_token=fixture','https://example.com/mcp\u0000','https://example.com\\mcp',
  ]) assert.equal(classifyEndpoint(value),null,JSON.stringify(value));
});

test('native installation JSON survives both candidate editors without remapping fields or server names',()=>{
  const configurations=[
    {transport:'streamable-http',url:loopback},
    {mcpServers:{waymark:{type:'http',url:loopback}}},
    {servers:{'Waymark.Local':{type:'HTTP + SSE',endpoint:'http://[::1]:47101/mcp'}}},
    {servers:{waymark:{url:loopback}}},
    {mcpServers:{scratch:{command:'/Applications/MCP Fixture.app/Contents/MacOS/MCP Fixture'},waymark:{type:'http',url:loopback}}},
    {transport:'http',localEndpoint:loopback},
  ];
  configurations.forEach((config,i)=>{
    const fixture=largeCandidate();
    const mode=i===2?'sse':'http';
    const installation={title:'Native fixture',config,...(i===3?{transport:'http'}:{})};
    Object.assign(fixture.details,{transport:mode,transports:i===4?['http','stdio']:[mode],installations:[installation],endpoints:[]});
    assert.equal(structuredConfig(config,installation.transport),config);
    const result=importCandidate(JSON.stringify(fixture));
    assert.deepEqual(result.errors,[]);
    assert.deepEqual(result.candidate.details.installations[0].config,config);
    const row=serverCandidate(fixture);
    assert.deepEqual(JSON.parse(row.details_json).installations[0].config,config);
    assert.doesNotThrow(()=>assertPublicationReady(row));
    assert.ok(resolveTransport({installations:[installation]}).modes.includes(mode));
  });
});

test('admin publication preserves explicit Bearer placeholders in Authorization headers',()=>{
  const input=largeCandidate();
  const spec={url:hosted,type:'http',headers:{Authorization:'Bearer YOUR_KEY'}};
  const config={mcpServers:{fixture:spec}};
  Object.assign(input.details,{transport:'http',transports:['http'],
    installations:[{title:'Hosted fixture',transport:'http',config}],endpoints:[{url:hosted,transport:'http'}]});
  const row=serverCandidate(input);
  assert.equal(JSON.parse(row.details_json).installations[0].config.mcpServers.fixture.headers.Authorization,'Bearer YOUR_KEY');
  assert.doesNotThrow(()=>assertPublicationReady(row));
  for (const headers of [
    {Authorization:'Bearer synthetic-fixture-value'},
    {Authorization:'Bearer demo123'},
    {Authorization:'Bearer YOUR_KEY\nX-Test: fixture'},
    {'X-Api-Key':'Bearer YOUR_KEY'},
  ]) {
    spec.headers=headers;
    assert.throws(()=>structuredConfig(config,'http'),{status:400});
    assert.throws(()=>serverCandidate(input),{status:400});
  }
});

test('transport conflicts and credentials cannot be hidden in native installations',()=>{
  for (const [spec,transport] of [
    [{url:loopback}], [{url:loopback,type:'stdio'}],
    [{url:loopback,type:'http',transport:'sse'}], [{url:loopback,type:'http'},'sse'],
    [{url:loopback,type:'http',endpoint:hosted}], [{url:loopback,type:'http',localEndpoint:loopback}],
    [{url:loopback,type:'http',command:'fixture'}], [{url:loopback,type:'http',args:['--fixture']}],
    [{url:hosted,type:'stdio'}], [{url:hosted,type:'http',headers:{Authorization:'synthetic-value'}}],
  ]) assert.throws(()=>structuredConfig({mcpServers:{fixture:spec}},transport),{status:400});
  for (const [selected, spec, advertised] of [
    ['http',{type:'sse',url:loopback},[]],
    ['http',{type:'http',url:loopback},[{transport:'http',url:hosted}]],
  ]) {
    const fixture=largeCandidate();
    Object.assign(fixture.details,{transport:selected,transports:[selected],installations:[{title:'Fixture',config:spec}],endpoints:advertised});
    assert.throws(()=>assertPublicationReady(serverCandidate(fixture)),{status:400});
    assert.ok(validateCandidate(fixture).errors.length);
  }
  const fixture=largeCandidate();
  fixture.details.endpoints=[{url:loopback,transport:'http'}];
  assert.throws(()=>serverCandidate(fixture),{status:400});
  assert.ok(validateCandidate(fixture).errors.some(error=>error.field==='endpoints'));
});
