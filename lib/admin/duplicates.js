import { publicListing } from '../registry.js';
import { isSlug } from '../registry.js';
import { invalid } from './http.js';
import { object, parsed, text } from './validation.js';

export function endpointExceptions(value) {
  const input = parsed(value ?? {},'Shared endpoint exceptions');
  if (!object(input) || Object.keys(input).length > 25) invalid('Enter shared endpoint exceptions keyed by listing ID.');
  return Object.fromEntries(Object.entries(input).map(([id,why])=>{
    if (!isSlug(id)) invalid('Enter a valid listing ID for each shared endpoint exception.');
    return [id,text(why,'shared endpoint justification',300)];
  }));
}
const safe = column => `CASE WHEN json_valid(${column}) THEN ${column} ELSE '{}' END`;
// Name intermediate expressions so nested mutation guards stay within D1's
// expression depth limit. Keep implementation paths case-sensitive.
const repositoryPath = column => `(WITH
  clean(value) AS (
    SELECT rtrim(substr(${column},1,MIN(instr(${column}||'#','#'),instr(${column}||'?','?'))-1),'/')
  ),
  owner_end(value, position) AS (SELECT value,19+instr(substr(value,20),'/') FROM clean),
  project_end(value,owner_position,project_slash) AS (
    SELECT value,position,instr(substr(value,position+1),'/') FROM owner_end
  ),
  parts(root,suffix) AS (
    SELECT CASE WHEN project_slash=0 THEN lower(value) ELSE lower(substr(value,1,owner_position+project_slash-1)) END,
      CASE WHEN project_slash=0 THEN '' ELSE substr(value,owner_position+project_slash) END FROM project_end
  )
  SELECT (CASE WHEN substr(root,-4)='.git' THEN substr(root,1,length(root)-4) ELSE root END)||suffix FROM parts)`;
// Valid shared endpoints use HTTPS. Loopback installation URLs are HTTP and
// must never enter a global comparison, including comparisons inside a write.
const httpsOnly = atom => `lower(substr(trim(${atom}),1,8))='https://'`;
const urls = (column, alias, trusted = false) => `SELECT DISTINCT ${alias}.atom FROM json_tree(${trusted?column:safe(column)}) AS ${alias}
  WHERE ${alias}.type='text' AND ${alias}.key IN ('url','endpoint')
  AND ${httpsOnly(alias+'.atom')}
  AND (${alias}.path LIKE '$.endpoints[%' OR ${alias}.path LIKE '$.installations[%].config%')`;

// Preserve the case and semantics of paths and queries. Normalize the host,
// HTTPS default port, redundant trailing slashes and client-side fragments.
const endpointKey = atom => `(WITH
  trimmed(value) AS (SELECT trim(${atom})),
  fragmentless(value) AS (SELECT substr(value,1,instr(value||'#','#')-1) FROM trimmed),
  components(base,query) AS (
    SELECT substr(value,1,instr(value||'?','?')-1),substr(value,instr(value||'?','?')) FROM fragmentless
  ),
  authority(scheme,tail,query) AS (
    SELECT lower(substr(base,1,instr(base,'://')+2)),substr(base,instr(base,'://')+3),query FROM components
  ),
  parts(scheme,host,path,query) AS (
    SELECT scheme,lower(substr(tail,1,instr(tail||'/','/')-1)),
      rtrim(substr(tail,instr(tail||'/','/')),'/'),query FROM authority
  )
  SELECT scheme||(CASE WHEN scheme='https://' AND substr(host,-4)=':443'
    THEN substr(host,1,length(host)-4) ELSE host END)||path||query FROM parts)`;
const query = scope => `SELECT existing.id FROM servers AS existing CROSS JOIN (SELECT ? AS repository) AS proposed WHERE ${scope}existing.id<>? AND (
  (${repositoryPath('existing.github_url')}=(${repositoryPath('proposed.repository')}) AND
  COALESCE(json_extract(${safe('existing.details_json')},'$.implementationKey'),'')=?)
  OR (NOT EXISTS (SELECT 1 FROM json_each(?) WHERE key=existing.id) AND EXISTS (
    WITH proposed(atom) AS (${urls('?', 'candidate_url',true)}), stored(atom) AS (${urls('existing.details_json', 'stored_url')})
    SELECT 1 FROM proposed JOIN stored ON (${endpointKey('proposed.atom')})=(${endpointKey('stored.atom')})
  )))`;
export const duplicateQuery=query('');
export const publishedCollision = (db,row) => db.prepare(`WITH
  requested(repository, implementation, details) AS (VALUES (?,?,?)),
  endpoints(key) AS MATERIALIZED (
    SELECT DISTINCT ${endpointKey('candidate.atom')}
    FROM requested, json_tree(requested.details,'$.endpoints') AS candidate
    WHERE candidate.key='url' AND candidate.type='text' AND ${httpsOnly('candidate.atom')}
  )
  SELECT 1 AS match FROM servers AS existing CROSS JOIN requested WHERE ${publicListing} AND (
    (${repositoryPath('existing.github_url')}=(${repositoryPath('requested.repository')})
      AND COALESCE(json_extract(${safe('existing.details_json')},'$.implementationKey'),'')=requested.implementation)
    OR (EXISTS (SELECT 1 FROM endpoints) AND EXISTS (
      SELECT 1 FROM (${urls('existing.details_json','stored')}) AS stored
      WHERE ${endpointKey('stored.atom')} IN (SELECT key FROM endpoints)
    ))
  ) LIMIT 1`).bind(row.github_url,JSON.parse(row.details_json).implementationKey||'',row.details_json).first();
export const duplicateCondition = 'NOT EXISTS ('+duplicateQuery+')';
export function duplicateArgs(row) {
  const details = JSON.parse(row.details_json);
  return [row.github_url,row.id,details.implementationKey || '',
    JSON.stringify(details.review?.sharedEndpoints ?? {}),row.details_json];
}
export async function listingCollision(db,row,existing = false) {
  return db.prepare(`${duplicateQuery}${existing?'':' UNION ALL SELECT id FROM servers WHERE id=?'} LIMIT 1`)
    .bind(...duplicateArgs(row),...(existing?[]:[row.id])).first();
}
export async function assertNoDuplicate(db,row,existing = false) {
  const duplicate = await listingCollision(db,row,existing);
  if (duplicate) invalid('This ID, implementation or MCP endpoint is already listed under '+duplicate.id+'.');
}

export async function earlierImportEndpoint(db,row,accepted) {
  if (!accepted.length) return null;
  return db.prepare(`SELECT entry.key AS id FROM json_each(?) AS entry WHERE EXISTS (
    WITH proposed(atom) AS (${urls('?', 'candidate_url',true)}), stored(atom) AS (${urls('entry.value','stored_url',true)})
    SELECT 1 FROM proposed JOIN stored ON (${endpointKey('proposed.atom')})=(${endpointKey('stored.atom')})
  ) LIMIT 1`).bind(JSON.stringify(Object.fromEntries(accepted.map(item=>[item.id,JSON.parse(item.details_json)]))),row.details_json).first();
}
