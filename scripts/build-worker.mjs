import {build as bundlePdf} from 'esbuild';
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const assets={};
for(const [file,type] of [['index.html','text/html; charset=utf-8'],['style.css','text/css; charset=utf-8'],['polish.css','text/css; charset=utf-8'],['mobile.css','text/css; charset=utf-8'],['startup.css','text/css; charset=utf-8'],['startup.js','text/javascript; charset=utf-8'],['app.js','text/javascript; charset=utf-8'],['public-demo.js','text/javascript; charset=utf-8'],['domain.js','text/javascript; charset=utf-8'],['dom.js','text/javascript; charset=utf-8'],['customers.js','text/javascript; charset=utf-8'],['pricing.js','text/javascript; charset=utf-8'],['notifications.js','text/javascript; charset=utf-8'],['install.js','text/javascript; charset=utf-8'],['sw.js','text/javascript; charset=utf-8'],['manifest.webmanifest','application/manifest+json'],['recepcion-windows.cmd','application/octet-stream']])assets['/'+file]={type,body:readFileSync('dist/'+file,'utf8')};
for(const size of [32,180,192,512]){
 const asset={type:'image/png',body:readFileSync('dist/icons/atempo-mark-'+size+'.png').toString('base64'),encoding:'base64'};
 assets['/icons/atempo-mark-'+size+'.png']=asset;
 // Existing installations can still request their previous icon URL.
 if(size!==32)assets['/icons/atempo-'+size+'.png']=asset;
}
const pdfBundle=await bundlePdf({entryPoints:['lib/arcsa-pdf.js'],bundle:true,format:'esm',platform:'browser',target:'es2022',write:false,minify:true,legalComments:'inline'});
assets['/arcsa-pdf.js']={type:'text/javascript; charset=utf-8',body:pdfBundle.outputFiles[0].text};
for(const weight of ['Regular','Bold'])assets['/fonts/NotoSans-'+weight+'.ttf']={type:'font/ttf',body:readFileSync('dist/fonts/NotoSans-'+weight+'.ttf').toString('base64'),encoding:'base64'};
assets['/fonts/OFL.txt']={type:'text/plain; charset=utf-8',body:readFileSync('dist/fonts/OFL.txt','utf8')};
assets['/suppliers.js']={type:'text/javascript; charset=utf-8',body:readFileSync('dist/suppliers.js','utf8')};
for(const file of ['i18n.js','locales/en.js'])assets['/'+file]={type:'text/javascript; charset=utf-8',body:readFileSync('dist/'+file,'utf8')};
assets['/arcsa.js']={type:'text/javascript; charset=utf-8',body:readFileSync('dist/arcsa.js','utf8')};
assets['/updates.js']={type:'text/javascript; charset=utf-8',body:readFileSync('dist/updates.js','utf8')};
assets['/app-gestures.js']={type:'text/javascript; charset=utf-8',body:readFileSync('dist/app-gestures.js','utf8')};
assets['/branding/atempo-mark-hd.jpg']={type:'image/jpeg',body:readFileSync('dist/branding/atempo-mark-hd.jpg').toString('base64'),encoding:'base64'};
assets['/branding/atempo-wordmark.jpg']={type:'image/jpeg',body:readFileSync('dist/branding/atempo-wordmark.jpg').toString('base64'),encoding:'base64'};
if(process.env.ATEMPO_BUILD_TARGET==='cloudflare')assets['/index.html'].body=assets['/index.html'].body.replace('</head>','<meta name="atempo-auth" content="password"></head>').replace('id="signin-link"','hidden id="signin-link"');
if(process.env.ATEMPO_BUILD_TARGET==='demo'){
 assets['/index.html'].body=assets['/index.html'].body.replace('</head>','<meta name="atempo-public-demo" content="true"><meta name="atempo-auth" content="demo"><meta name="robots" content="noindex,nofollow"></head>').replace('<title>Atempo · Panel del dueño</title>','<title>Atempo · Demo pública</title>');
 const manifest=JSON.parse(assets['/manifest.webmanifest'].body);manifest.id='/atempo-demo';manifest.name='Atempo Demo';manifest.short_name='Atempo Demo';manifest.description='Demostración pública con datos ficticios y cambios locales por pestaña.';assets['/manifest.webmanifest'].body=JSON.stringify(manifest);
 delete assets['/recepcion-windows.cmd'];delete assets['/sw.js'];assets['/robots.txt']={type:'text/plain; charset=utf-8',body:'User-agent: *\nDisallow: /\n'};
}
const fingerprint=createHash('sha256').update(JSON.stringify(assets));
for(const file of readdirSync('worker').filter(file=>file.endsWith('.js')).sort())fingerprint.update(file).update(readFileSync('worker/'+file));
fingerprint.update(readFileSync('scripts/build-worker.mjs')).update(readFileSync('scripts/build-cloudflare.mjs'));
fingerprint.update(readFileSync('dist/_headers')).update(readFileSync('package-lock.json'));
const version=fingerprint.digest('hex');
assets['/version.json']={type:'application/json; charset=utf-8',body:JSON.stringify({version})};
assets['/index.html'].body=assets['/index.html'].body.replace('</head>',`<meta name="atempo-version" content="${version}"></head>`);
const headers=Object.fromEntries(readFileSync('dist/_headers','utf8').split('\n').filter(line=>line.startsWith('  ')).map(line=>{const at=line.indexOf(':');return [line.slice(0,at).trim(),line.slice(at+1).trim()];}));
mkdirSync('dist/server',{recursive:true});mkdirSync('dist/.openai',{recursive:true});
if(process.env.ATEMPO_BUILD_TARGET==='demo')writeFileSync('dist/server/demo-assets.js','export const assets='+JSON.stringify(assets)+';\nexport const securityHeaders='+JSON.stringify(headers)+';\n');
const pricing=readFileSync('dist/pricing.js','utf8').replace(/export /g,'');
const domain=readFileSync('dist/domain.js','utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
const customers=readFileSync('dist/customers.js','utf8').replace(/export /g,'');
const devices=readFileSync('worker/devices.js','utf8').replace(/export /g,'');
const owners=readFileSync('worker/owners.js','utf8').replace(/export /g,'');
const arcsa=readFileSync('dist/arcsa.js','utf8').replace(/export /g,'');
const suppliers=readFileSync('dist/suppliers.js','utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
const api=readFileSync('worker/api.js','utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
const worker=readFileSync('worker/index.js','utf8').replace(/^import .*;\n/,'');
writeFileSync('dist/server/index.js',pricing+'\n'+domain+'\n'+customers+'\n'+devices+'\n'+owners+'\n'+arcsa+'\n'+suppliers+'\n'+api+'\n'+worker+'\nexport default createHandler('+JSON.stringify(assets)+','+JSON.stringify(headers)+');\n');
const path='.openai/hosting.json';const manifest=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{};
if(manifest.static)throw Error('Remove the obsolete static hosting configuration before building the server.');
writeFileSync('dist/.openai/hosting.json',JSON.stringify(manifest,null,2)+'\n');
const compiled=await import('data:text/javascript;base64,'+Buffer.from(readFileSync('dist/server/index.js')).toString('base64'));
if(typeof compiled.default?.fetch!=='function')throw Error('Invalid server export');
console.log('Built self-contained server with security headers.');
