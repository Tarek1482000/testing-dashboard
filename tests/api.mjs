import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';

const bundle=await readFile('dist/server/index.js','utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(bundle).toString('base64'));
const sqlite=new DatabaseSync(':memory:');
sqlite.exec('PRAGMA foreign_keys=ON;');
for(const name of ['0000_release_desk','0001_product_knowledge','0002_sessions_jira','0003_jira_bulk_import','0004_ai_connections','0005_jira_import_windows'])sqlite.exec(await readFile('drizzle/'+name+'.sql','utf8'));
const DB={
  prepare(query) {
    return {bind(...args) {
      const stmt=sqlite.prepare(query);
      return {
        first:async()=>stmt.get(...args)||null,
        all:async()=>({results:stmt.all(...args)}),
        run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})
      };
    }};
  },
  async batch(statements){
    sqlite.exec('BEGIN');
    try{const results=[];for(const statement of statements)results.push(await statement.run());sqlite.exec('COMMIT');return results;}
    catch(error){sqlite.exec('ROLLBACK');throw error;}
  }
};
const owner={id:'owner',email:'owner@example.invalid'},member={id:'member',email:'member@example.invalid'}, outsider={id:'outsider',email:'outsider@example.invalid'};
const origin='https://release.example.invalid';
let passes=0, lastResponse;
const env={DB,RELEASE_DESK_DATA_KEY:Buffer.alloc(32,7).toString('base64')};
async function hit(path,options={}){
 const {method='GET',data,user=owner,status=200,csrf=false,headers:extra={}}=options;
 const headers=new Headers({Origin:csrf?'https://another.example.invalid':origin,'Content-Type':'application/json',...extra});
 if(user){headers.set('oai-authenticated-user-id',user.id);headers.set('oai-authenticated-user-email',user.email);}
 const response=await worker.fetch(new Request(origin+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data)}),env);
 lastResponse=response;
 const result=await response.json();
 assert.equal(response.status,status,path+' '+JSON.stringify(result));
 passes++;
 return result;
}
assert.equal((await hit('/api/session',{user:null})).user,null);
await hit('/api/workspaces',{user:null,status:401});
await hit('/api/workspaces',{method:'POST',data:{name:'Wrong origin'},csrf:true,status:403});
await hit('/api/workspaces',{method:'POST',data:{name:' '},status:400});
const workspace=await hit('/api/workspaces',{method:'POST',data:{name:'Team A'},status:201});
const base='/api/workspaces/'+workspace.id;
const p1=await hit(base+'/products',{method:'POST',data:{name:'Product A'},status:201});
const p2=await hit(base+'/products',{method:'POST',data:{name:'Product B'},status:201});
await hit(base+'/products',{method:'POST',data:{name:'Product A'},status:409});
await hit(base+'/products',{user:outsider,status:404});
await hit(base+'/members',{method:'POST',data:{email:member.email}});
assert.equal((await hit(base+'/products',{user:member})).length,2);
await hit(base+'/products',{user:member,method:'POST',data:{name:'Forbidden'},status:403});
await hit(base+'/members',{user:member,status:403});
const p='/api/products/'+p1.id;
const r=p+'/records';
await hit(r,{user:outsider,status:404});
await hit(r,{method:'POST',data:{type:'Issues',status:'Invalid',title:'Wrong status'},status:400});
await hit(r,{method:'POST',data:{type:'Issues',status:'Open',title:'Bad URL',source:'javascript:void(0)'},status:400});
await hit(r,{method:'POST',data:{type:'Reminders',status:'Open',title:'Missing date'},status:400});
await hit(r,{method:'POST',data:{type:'Reminders',status:'Open',title:'Invalid date',due:'2027-02-30'},status:400});
const issue=await hit(r,{method:'POST',user:member,status:201,data:{type:'Issues',status:'Open',title:'Mismatch on export',priority:'High',scope:'V2',reference:'QA-9',notes:'should stay private',due:'2027-02-27'}});
assert.equal((await hit('/api/products/'+p2.id+'/records')).length,0);
const portfolio=await hit(base+'/portfolio?day=2027-03-01',{user:member});
assert.deepEqual(portfolio.map(row=>[row.name,row.issues,row.risk,row.overdue]),[['Product A',1,1,1],['Product B',0,0,0]]);
await hit(base+'/portfolio',{user:outsider,status:404});
await hit(base+'/portfolio?day=wrong',{status:400});
const edit={...issue,title:'Edited issue'};
await hit(r+'/'+issue.id,{method:'PUT',data:edit});
await hit(r+'/'+issue.id,{method:'PUT',data:edit,status:409});
await hit(r+'/'+issue.id,{method:'DELETE',data:{revision:issue.revision},status:409});
await hit(r,{method:'POST',data:{type:'Releases',status:'Go',title:'V2'},status:409});
await hit(r,{method:'POST',data:{type:'Releases',status:'Go with conditions',title:'V2'},status:400});
await hit(r,{method:'POST',data:{type:'Releases',status:'Go with conditions',title:'V2',notes:'Risk owner documented; retry before rollout'},status:201});
const toolList=await hit('/mcp',{method:'POST',user:null,data:{jsonrpc:'2.0',id:1,method:'tools/list'}});
assert.equal(toolList.result.tools.length,6);
const call={jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'get_release_overview',arguments:{product_id:p1.id}}};
assert.equal((await hit('/mcp',{method:'POST',user:null,data:call})).result.isError,true);
assert.equal((await hit('/mcp',{method:'POST',user:outsider,data:call})).result.isError,true);
const ai=JSON.parse((await hit('/mcp',{method:'POST',user:member,data:call})).result.content[0].text);
assert.equal(ai.records.length,2);
assert.equal(ai.records.some(item=>Object.hasOwn(item,'notes')),false);
await hit(p+'/jira/connection',{method:'POST',data:{site:'https://atlassian.net.example.invalid',project:'QA'},status:400});
await hit(p+'/jira/connection',{method:'POST',data:{site:'https://a.atlassian.net:123',project:'QA'},status:400});
await hit(p+'/jira/connection',{method:'POST',data:{site:'https://a.atlassian.net',project:'QA'},status:400});
const realFetch=globalThis.fetch;
try{
 globalThis.fetch=async()=>new Response('',{status:401});
 const jira={site:'https://a.atlassian.net',project:'QA',email:owner.email,token:'mock-test-token'};
 await hit(p+'/jira/preview',{method:'POST',data:jira,status:422});
 globalThis.fetch=async(url,options)=>{
   assert.equal(url,'https://a.atlassian.net/rest/api/3/search/jql');assert.equal(options.redirect,'error');
   return Response.json({issues:[{key:'QA-50',fields:{summary:'External issue',status:{name:'Done',statusCategory:{key:'done'}},priority:{name:'Medium'},assignee:{displayName:'Fixture reviewer'},issuetype:{name:'Bug'}}}]});
 };
 const preview=await hit(p+'/jira/preview',{method:'POST',data:jira});
 assert.equal(preview.issues[0].key,'QA-50');
 assert.equal((await hit(p+'/jira/import',{method:'POST',data:{...jira,keys:['QA-50']}})).created,1);
 assert.equal((await hit(p+'/jira/import',{method:'POST',data:{...jira,keys:['QA-50']}})).created,0);
 const jiraIssue=(await hit(r)).find(item=>item.reference==='QA-50');
 assert.equal(jiraIssue.owner,'Fixture reviewer');
 assert.equal(jiraIssue.jiraStatus,'Done');
 assert.equal(jiraIssue.jiraType,'Bug');
 await hit(r+'/'+encodeURIComponent(jiraIssue.id),{method:'PUT',data:{...jiraIssue,notes:'Updated notes',jiraStatus:'Incorrect'}});
 const editedJira=(await hit(r)).find(item=>item.reference==='QA-50');
 assert.equal(editedJira.jiraStatus,'Done');
 assert.equal(editedJira.jiraType,'Bug');
 globalThis.fetch=async()=>Response.json({id:'test',email:'verified@example.invalid',email_confirmed_at:'2026-01-01'});
 const verifiedHeaders={Authorization:'Bearer mock'};
 assert.equal((await hit('/api/session',{headers:verifiedHeaders})).user.email,'verified@example.invalid');
 assert.equal((await hit('/api/workspaces',{headers:verifiedHeaders})).length,0);
 await hit(r,{headers:verifiedHeaders,status:404});
 await hit(base+'/members',{method:'POST',data:{email:'verified@example.invalid'}});
 assert.equal((await hit('/api/workspaces',{headers:verifiedHeaders})).length,1);
 await hit(r,{headers:verifiedHeaders});
 await hit(base+'/members',{headers:verifiedHeaders,status:403});
 globalThis.fetch=async()=>Response.json({id:'test',email:'pending@example.invalid'});
 await hit('/api/session',{user:null,headers:{Authorization:'Bearer mock'},status:401});
}finally{globalThis.fetch=realFetch;}
await hit(base+'/members',{method:'DELETE',data:{email:member.email}});
await hit(r,{user:member,status:404});
const k=p+'/knowledge';
const initial=await hit(k);
assert.equal(initial.current,null);
assert.equal(initial.policy.interval,false);
assert.equal(initial.policy.onFeature,false);
await hit(k,{user:outsider,status:404});
const profile={content:'# Product overview\nValidated behavior.',reason:'Initial notes',sources:['https://docs.example.invalid/product'],base_revision:0};
await hit(k+'/versions',{method:'POST',status:201,data:profile});
await hit(k+'/versions',{method:'POST',status:409,data:profile});
assert.equal((await hit('/api/products/'+p2.id+'/knowledge')).current,null);
function knowledgeTool(name,arguments_={},user=owner){
 return hit('/mcp',{method:'POST',user,data:{jsonrpc:'2.0',id:3,method:'tools/call',params:{name,arguments:arguments_}}}).then(({result})=>result);
}
const asJSON=result=>JSON.parse(result.content[0].text);
assert.deepEqual(asJSON(await knowledgeTool('list_due_knowledge_updates')),[]);
assert.equal((await knowledgeTool('get_product_knowledge',{product_id:p1.id})).isError,true);
await hit(k+'/policy',{method:'PUT',user:outsider,status:404,data:{interval:true,onFeature:true}});
await hit(k+'/policy',{method:'PUT',data:{interval:false,onFeature:true,assistantEmail:outsider.email}});
assert.deepEqual(asJSON(await knowledgeTool('list_due_knowledge_updates',{},outsider)),[]);
const feature=await hit(r,{method:'POST',status:201,data:{type:'Work',title:'New analytics feature',status:'Intake',feature:true}});
assert.equal(feature.feature,true);
assert.deepEqual(asJSON(await knowledgeTool('list_due_knowledge_updates',{},owner)),[]);
assert.equal(asJSON(await knowledgeTool('list_due_knowledge_updates',{},outsider))[0].id,p1.id);
assert.equal((await knowledgeTool('get_product_knowledge',{product_id:p1.id},owner)).isError,true);
assert.equal((await knowledgeTool('get_product_knowledge',{product_id:p2.id},outsider)).isError,true);
const context=asJSON(await knowledgeTool('get_product_knowledge',{product_id:p1.id},outsider));
assert.equal(context.new_features[0].title,feature.title);
assert.equal(context.current.content,profile.content);
assert.equal(Object.hasOwn(context.refresh,'assistantEmail'),false);
assert.equal(context.records.some(record=>Object.hasOwn(record,'notes')),false);
const draft={...profile,reason:'Update from new feature',product_id:p1.id,base_revision:context.base_revision,policy_revision:context.policy_revision,feature_cursor:context.feature_cursor};
const updated=asJSON(await knowledgeTool('save_product_knowledge_update',draft,outsider));
assert.equal(updated.kind,'assistant');
assert.equal((await hit(k)).policy.due,false);
assert.equal((await knowledgeTool('save_product_knowledge_update',draft,outsider)).isError,true);
const version=await hit(k+'/versions/'+updated.seq);
assert.equal(version.reason,draft.reason);
await hit('/api/products/'+p2.id+'/knowledge/versions/'+updated.seq,{status:404});
await hit(k+'/policy',{method:'PUT',data:{interval:true,onFeature:false}});
await hit(k+'/request',{method:'POST',data:{}});
const retry=asJSON(await knowledgeTool('get_product_knowledge',{product_id:p1.id}));
assert.equal(retry.refresh.due,true);
await hit(k+'/policy',{method:'PUT',data:{interval:false,onFeature:false}});
assert.equal((await knowledgeTool('save_product_knowledge_update',{...draft,base_revision:retry.base_revision,policy_revision:retry.policy_revision})).isError,true);
await hit(k+'/request',{method:'POST',data:{},status:409});
await hit(k+'/policy',{method:'PUT',data:{interval:true,onFeature:false}});
sqlite.prepare('UPDATE desk_knowledge_policy SET last_sync_at=? WHERE product_id=?').run('2020-01-01T00:00:00.000Z',p1.id);
assert.equal((await hit(k)).policy.due,true);
const jiraRoute=p+'/jira/connection',otherJira='/api/products/'+p2.id+'/jira/connection';
try {
  const sent=[];
  globalThis.fetch=async(url,options)=>{
    sent.push({url,options});
    if(url.includes('grant_type=refresh_token')){
      const input=JSON.parse(options.body);
      if(input.refresh_token==='revoked')return Response.json({error:'invalid_grant'},{status:400});
      return Response.json({refresh_token:input.refresh_token+'-rotated',expires_in:3600,user:{id:'email-login',email:member.email,email_confirmed_at:'2026-01-01'}});
    }
    if(url.includes('/rest/api/3/search/jql'))return Response.json({issues:[]});
    throw Error('Unexpected test request '+url);
  };
  await hit('/api/session',{method:'POST',data:{refresh_token:'fixture-refresh'},csrf:true,status:403});
  await hit('/api/session',{method:'POST',data:{refresh_token:'revoked'},status:401});
  const login=await hit('/api/session',{method:'POST',data:{refresh_token:'fixture-refresh'}});
  const sessionHeader=lastResponse.headers.get('set-cookie');
  assert.match(sessionHeader,/__Host-release_desk_session=.*; Secure; HttpOnly; SameSite=Lax/);
  assert.equal(login.user.email,member.email);
  assert.equal(login.user.remembered,true);
  assert.equal(sessionHeader.includes('fixture-refresh'),false);
  assert.equal(sqlite.prepare('SELECT sealed_refresh FROM desk_browser_sessions').get().sealed_refresh.includes('fixture-refresh'),false);
  const cookie={Cookie:sessionHeader.split(';')[0]};
  assert.equal((await hit('/api/session',{headers:cookie})).user.email,member.email);
  assert.equal((await hit('/api/workspaces',{headers:cookie})).length,0);
  sqlite.exec('UPDATE desk_browser_sessions SET refresh_after=0');
  await hit('/api/session',{headers:cookie});
  assert(sent.some(request=>request.options.body?.includes('fixture-refresh-rotated')));
  await hit('/api/session',{method:'DELETE',data:{},headers:cookie});
  assert.match(lastResponse.headers.get('set-cookie'),/Max-Age=0/);
  await hit('/api/workspaces',{headers:cookie,status:401});
  const empty=await hit(jiraRoute);
  assert.equal(empty.connection,null);
  await hit(base+'/members',{method:'POST',data:{email:member.email}});
  await hit(jiraRoute,{user:member,status:403});
  const connect={site:'https://a.atlassian.net',project:'QA',email:owner.email,token:'first-fixture-jira-token'};
  const saved=await hit(jiraRoute,{method:'POST',data:connect});
  assert.equal(saved.connection.project,'QA');
  assert.equal(JSON.stringify(saved).includes(connect.token),false);
  assert.equal(sqlite.prepare('SELECT sealed_token FROM desk_jira_connections').get().sealed_token.includes(connect.token),false);
  assert.equal((await hit(otherJira)).connection,null);
  await hit(otherJira,{method:'POST',data:{...connect,site:'https://b.atlassian.net',project:'MB',email:outsider.email,token:'second-fixture-jira-token'}});
  await hit(p+'/jira/preview',{method:'POST',data:{}});
  const request=sent.at(-1);
  assert.equal(request.url,'https://a.atlassian.net/rest/api/3/search/jql');
  assert.equal(atob(request.options.headers.Authorization.slice(6)),owner.email+':'+connect.token);
  await hit(jiraRoute,{method:'DELETE',data:{}});
  await hit(p+'/jira/preview',{method:'POST',data:{},status:409});
  assert.equal((await hit(otherJira)).connection.project,'MB');
}finally {globalThis.fetch=realFetch;}
const bulk=p+'/jira/import-all';
await hit(bulk,{method:'POST',data:{},status:409});
const existing=sqlite.prepare('SELECT COUNT(*) AS n FROM desk_records WHERE product_id=?').get(p1.id).n;
const bulkIssue=n=>({key:'QA-'+n,fields:{summary:'Jira fixture '+n,status:{name:n%2?'Done':'Open',statusCategory:{key:n%2?'done':'new'}}}});
const bulkConnection={site:'https://a.atlassian.net',project:'QA',email:owner.email,token:'fixture-bulk-token'};
try {
 const calls=[];
 let limited=true,expire=false,malformed=false;
 globalThis.fetch=async(url,options)=>{
   assert.equal(url,'https://a.atlassian.net/rest/api/3/search/jql');
   const input=JSON.parse(options.body);
   calls.push(input);
   if(!input.jql.includes('ORDER BY key ASC'))return Response.json({issues:[]});
   assert.equal(input.maxResults,200);
   if(malformed)return Response.json({issues:[],isLast:false});
   if(input.jql.includes('updated >=')){
     assert.match(input.jql,/updated >= "\d{4}-\d{2}-\d{2}"/);
     assert.equal(input.nextPageToken,undefined);
     return Response.json({issues:[bulkIssue(101),bulkIssue(102)],isLast:true});
   }
   if(input.nextPageToken==='cursor-2'&&limited)return new Response('',{status:429,headers:{'Retry-After':'2'}});
   if(input.nextPageToken==='cursor-2'&&expire)return Response.json({errorMessages:['Invalid nextPageToken']},{status:400});
   if(input.nextPageToken==='cursor-3'){
     assert.match(input.jql,/key > "QA-50"/);
     return Response.json({issues:[bulkIssue(101)],isLast:true});
   }
   if(input.jql.includes('key > "QA-50"'))return Response.json({issues:Array.from({length:50},(_,i)=>bulkIssue(i+51)),nextPageToken:'cursor-3',isLast:false});
   return Response.json({issues:Array.from({length:50},(_,i)=>bulkIssue(i+1)),nextPageToken:'cursor-2',isLast:false});
 };
 await hit(jiraRoute,{method:'POST',data:bulkConnection});
 await hit(bulk,{user:member,method:'POST',data:{},status:403});
 const first=await hit(bulk,{method:'POST',data:{}});
 assert.equal(first.progress.scanned,50);
 assert.equal(first.progress.complete,false);
 assert.equal(first.progress.added,49,'The issue imported earlier is skipped');
 assert.equal(first.retryAfter,2);
 assert.equal((await hit(jiraRoute)).progress.scanned,50);
 limited=false;expire=true;
 assert.equal((await hit(bulk,{method:'POST',data:{}})).recoveredCursor,true);
 const final=await hit(bulk,{method:'POST',data:{}});
 assert.equal(final.progress.scanned,101);
 assert.equal(final.progress.complete,true);
 assert.equal(final.progress.added,100);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM desk_records WHERE product_id=?').get(p1.id).n,existing+100);
 const callCount=calls.length;
 assert.equal((await hit(bulk,{method:'POST',data:{}})).created,0);
 assert.equal(calls.length,callCount,'Completed scans are not restarted implicitly');
 const incremental=await hit(bulk,{method:'POST',data:{incremental:true}});
 assert.equal(incremental.progress.incremental,true);
 assert.equal(incremental.progress.scanned,2);
 assert.equal(incremental.progress.added,1);
 assert.equal(incremental.progress.complete,true);
 malformed=true;
 await hit(bulk,{method:'POST',data:{restart:true},status:502});
 assert.equal((await hit(jiraRoute)).progress.scanned,0,'Invalid pagination leaves the checkpoint unchanged');
 await hit(jiraRoute,{method:'DELETE',data:{}});
 await hit(bulk,{method:'POST',data:{},status:409});
 assert.equal((await hit(otherJira)).connection.project,'MB');
}finally{globalThis.fetch=realFetch;}
const scaleProduct=await hit(base+'/products',{method:'POST',data:{name:'Scale fixture'},status:201});
try{
 let upstreamPages=0,portalRequests=0;
 globalThis.fetch=async(_url,options)=>{
   const request=JSON.parse(options.body);
   if(!request.jql.includes('ORDER BY key ASC'))return Response.json({issues:[]});
   upstreamPages+=1;
   const first=Number(request.nextPageToken||0),next=Math.min(10000,first+request.maxResults);
   return Response.json({issues:Array.from({length:next-first},(_,i)=>bulkIssue(first+i+1)),isLast:next===10000,
     ...(next<10000?{nextPageToken:String(next)}:{})});
 };
 const scaleBase='/api/products/'+scaleProduct.id+'/jira';
 await hit(scaleBase+'/connection',{method:'POST',data:bulkConnection});
 let scale;
 do{
   scale=await hit(scaleBase+'/import-all',{method:'POST',data:{}});
   portalRequests+=1;
 }while(!scale.progress.complete&&portalRequests<12);
 assert.equal(scale.progress.scanned,10000);
 assert.equal(scale.progress.added,10000);
 assert.equal(upstreamPages,50);
 assert.equal(portalRequests,7);
 const count=sqlite.prepare('SELECT COUNT(*) AS n FROM desk_records WHERE product_id=?').get(scaleProduct.id);
 assert.equal(count.n,10000);
 console.log('PASS 10,000 Jira fixtures in '+portalRequests+' portal requests and '+upstreamPages+' Jira pages');
}finally{globalThis.fetch=realFetch;}
const legacyProduct=await hit(base+'/products',{method:'POST',data:{name:'Legacy import fixture'},status:201});
try{
 const prefix='/api/products/'+legacyProduct.id+'/jira';
 globalThis.fetch=async()=>Response.json({issues:[]});
 await hit(prefix+'/connection',{method:'POST',data:bulkConnection});
 const savedConnection=sqlite.prepare('SELECT connected_at FROM desk_jira_connections WHERE product_id=?').get(legacyProduct.id);
 sqlite.prepare('INSERT INTO desk_jira_imports(product_id,connection_version,revision,cursor,scanned,complete,updated_at) VALUES(?,?,?,?,?,?,?)')
   .run(legacyProduct.id,savedConnection.connected_at,'legacy-checkpoint','original-cursor',1150,0,savedConnection.connected_at);
 globalThis.fetch=async(_url,options)=>{
   const request=JSON.parse(options.body);
   assert.equal(request.jql,'project = QA ORDER BY key ASC');
   assert.equal(request.maxResults,50);
   assert.equal(request.nextPageToken,'original-cursor');
   return Response.json({issues:[bulkIssue(1151)],isLast:true});
 };
 const resumed=await hit(prefix+'/import-all',{method:'POST',data:{}});
 assert.equal(resumed.progress.scanned,1151);
 assert.equal(resumed.progress.added,1);
 assert.equal(resumed.progress.complete,true);
 assert.equal(resumed.progress.legacy,true);
}finally{globalThis.fetch=realFetch;}
const filler=sqlite.prepare('INSERT INTO desk_records(id,product_id,revision,payload,updated_at) VALUES(?,?,?,?,?)');
for(let i=0;i<1602;i++)filler.run('fixture-'+String(i).padStart(4,'0'),p2.id,'fixture-revision',JSON.stringify({type:'Issues',title:'Fixture '+i,status:'Open'}),'2026-01-01');
let pageCursor='',total=0;
do{
 const page=await hit('/api/products/'+p2.id+'/records?page=1&after='+encodeURIComponent(pageCursor));
 total+=page.records.length;
 pageCursor=page.next;
}while(pageCursor);
assert.equal(total,1602,'The paginated register exposes records beyond the old 1,500 limit');
const aiRoute=p+'/ai-connections',otherAi='/api/products/'+p2.id+'/ai-connections';
await hit(aiRoute,{user:member,status:403});
const claude={name:'QA reviewer',provider:'Claude',email:outsider.email,canUpdate:false,enabled:true};
const codex={name:'Knowledge editor',provider:'Codex',email:member.email,canUpdate:true,enabled:true};
const c=await hit(aiRoute,{method:'POST',data:claude,status:201});
await hit(aiRoute,{method:'POST',data:codex,status:201});
await hit(aiRoute,{method:'POST',data:claude,status:409});
assert.equal((await hit(aiRoute)).length,2);
assert.deepEqual(await hit(otherAi),[]);
await hit('/api/workspaces',{user:outsider});
await hit(p+'/records',{user:outsider,status:404});
const canRead=asJSON(await knowledgeTool('get_product_knowledge',{product_id:p1.id},outsider));
assert.equal(canRead.product.id,p1.id);
const verification=asJSON(await knowledgeTool('verify_product_ai_connection',{product_id:p1.id},outsider));
assert.deepEqual(verification,{connected:true,product:'Product A',access:'read_only'});
assert.equal((await knowledgeTool('verify_product_ai_connection',{product_id:p2.id},outsider)).isError,true);
const writerVerification=asJSON(await knowledgeTool('verify_product_ai_connection',{product_id:p1.id},member));
assert.equal(writerVerification.access,'read_and_update');
assert.deepEqual(asJSON(await knowledgeTool('list_due_knowledge_updates',{},outsider)),[]);
const updateData={...profile,product_id:p1.id,base_revision:canRead.base_revision,policy_revision:canRead.policy_revision,feature_cursor:canRead.feature_cursor};
assert.equal((await knowledgeTool('save_product_knowledge_update',updateData,outsider)).isError,true);
assert.equal((await knowledgeTool('get_product_knowledge',{product_id:p2.id},outsider)).isError,true);
const connected=(await hit(aiRoute)).find(x=>x.id===c.id);
assert(connected.last_used_at);
assert.equal(asJSON(await knowledgeTool('list_due_knowledge_updates',{},member))[0].id,p1.id);
const editorContext=asJSON(await knowledgeTool('get_product_knowledge',{product_id:p1.id},member));
assert.equal(asJSON(await knowledgeTool('save_product_knowledge_update',{...updateData,base_revision:editorContext.base_revision,policy_revision:editorContext.policy_revision},member)).kind,'assistant');
await hit(aiRoute+'/'+c.id,{method:'DELETE',data:{}});
assert.equal((await knowledgeTool('get_product_knowledge',{product_id:p1.id},outsider)).isError,true);
await hit(aiRoute+'/'+c.id,{method:'PUT',data:{...claude,email:'new@example.invalid'}});
assert.equal((await hit(aiRoute)).find(item=>item.id===c.id).last_used_at,null);
console.log('PASS '+passes+' HTTP cases and associated assertions');
