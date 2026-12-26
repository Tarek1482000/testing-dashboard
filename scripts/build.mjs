import { mkdir, readFile, writeFile, copyFile, rm, cp } from 'node:fs/promises';

const read = path => readFile(path,'utf8');
const settings = await read('app/public-config.json').then(JSON.parse).catch(error => {
  if(error.code!=='ENOENT')throw error;
  return {};
});
const publicKey = process.env.RELEASE_DESK_PUBLIC_KEY || settings.supabasePublishableKey;
if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publicKey || '')) {
  throw new Error('Configure RELEASE_DESK_PUBLIC_KEY with the Supabase publishable key.');
}
function httpsOrigin(value,label) {
  let url;
  try { url=new URL(value); } catch { throw new Error('Configure '+label+' with an HTTPS origin.'); }
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw new Error(label+' must be an HTTPS origin.');
  return url.origin;
}
const supabaseOrigin=httpsOrigin(process.env.RELEASE_DESK_SUPABASE_URL||settings.supabaseUrl,'RELEASE_DESK_SUPABASE_URL');
const siteOrigin=httpsOrigin(process.env.RELEASE_DESK_SITE_URL||settings.siteUrl,'RELEASE_DESK_SITE_URL');
const alternate=process.env.RELEASE_DESK_ALTERNATE_SITE_URL||settings.alternateSiteUrl;
const replacements={
  '__PUBLIC_SUPABASE_KEY__':publicKey,
  '__SUPABASE_URL__':supabaseOrigin,
  '__RELEASE_DESK_URL__':siteOrigin+'/',
  '__RELEASE_DESK_ALTERNATE_ORIGIN__':alternate?httpsOrigin(alternate,'RELEASE_DESK_ALTERNATE_SITE_URL'):siteOrigin
};
function config(file){return file.replace(/__(?:PUBLIC_SUPABASE_KEY|SUPABASE_URL|RELEASE_DESK_URL|RELEASE_DESK_ALTERNATE_ORIGIN)__/g,token=>replacements[token]);}
const content = {};
for(const [name,mime] of [['index.html','text/html'],['app.js','text/javascript'],['styles.css','text/css']]){
  content['/'+name]=[mime,config(await read('app/'+name))];
}
await Promise.all(['dist/.openai','dist/server'].map(path=>mkdir(path,{recursive:true})));
await Promise.all(['dist/index.html','dist/team.js'].map(path=>rm(path,{force:true})));
await cp('drizzle','dist/drizzle',{recursive:true});
await cp('drizzle','dist/server/drizzle',{recursive:true});
try {
  await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
} catch(error) {
  if(error.code!=='ENOENT')throw error;
  await rm('dist/.openai/hosting.json',{force:true});
}
const source = config(await read('worker/index.mjs'));
const worker = 'const assets = '+JSON.stringify({supabaseKey:publicKey,files:content})+';\n'+source.replace("import { assets } from './assets.mjs';\n",'');
await writeFile('dist/server/index.js',worker);
