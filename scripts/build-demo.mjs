import {build} from 'esbuild';
import {mkdirSync,writeFileSync} from 'node:fs';
process.env.ATEMPO_BUILD_TARGET='demo';
await import('./build-worker.mjs');
mkdirSync('.cloudflare-demo',{recursive:true});
await build({entryPoints:['worker/demo.js'],bundle:true,format:'esm',platform:'neutral',target:'es2022',conditions:['workerd','worker','browser'],outfile:'.cloudflare-demo/index.js',minify:true,legalComments:'none'});
writeFileSync('.cloudflare-demo/.gitignore','*\n');
console.log('Public demo built without database, authentication or push bindings.');
