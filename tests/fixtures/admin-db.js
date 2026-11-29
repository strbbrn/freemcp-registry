import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { configuration } from '../../lib/admin/auth.js';
import { token } from '../../lib/admin/crypto.js';

export const preview='https://feature-admin-dashboard.freemcp.pages.dev';
export function adminFixture() {
  const sqlite=new DatabaseSync(':memory:');
  for (const name of ['0001_servers','0002_server_details','0007_promotions','0008_promotion_slots','0010_admin','0011_admin_outbox_decisions','0012_admin_github_evidence','0013_promotion_campaigns']) {
    sqlite.exec(readFileSync(new URL('../../migrations/'+name+'.sql',import.meta.url),'utf8'));
  }
  const statement=(sql,args=[])=>({
    bind(...values){return statement(sql,values);},
    async all(){
      return execute(sql,args);
    },
    async first(){
      return sqlite.prepare(sql).get(...args)??null;
    },
    async run(){return execute(sql,args);},
    execute:()=>execute(sql,args),
  });
  function execute(sql,args) {
    const results=sqlite.prepare(sql).all(...args);
    const changes=sqlite.prepare('SELECT changes() AS n').get().n;
    return {results,meta:{changes}};
  }
  const DB={prepare:statement,async batch(items){
    sqlite.exec('BEGIN');
    try {
      const results=items.map(item=>item.execute());
      sqlite.exec('COMMIT');
      return results;
    } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  }};
  const env={DB,ADMIN_ENV:'preview',CF_PAGES_BRANCH:'feature/admin-dashboard',ADMIN_GITHUB_IDS:'12345',
    ADMIN_GITHUB_CLIENT_ID:'FixtureClient123',ADMIN_GITHUB_CLIENT_SECRET:'fixture-only-oauth',
    ADMIN_SESSION_SECRET:token(),ADMIN_HISTORY_KEY:token()};
  return {sqlite,env,config:configuration(env,new Request(preview+'/admin/'))};
}
