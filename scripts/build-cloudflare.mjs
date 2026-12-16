import {build} from 'esbuild';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
// The ordinary build remains usable for the existing Sites publication. Cloudflare
// uses a separate entry point that never trusts identity headers from the internet.
process.env.ATEMPO_BUILD_TARGET='cloudflare';
await import('./build-worker.mjs');
mkdirSync('.cloudflare-build',{recursive:true});
await build({entryPoints:['worker/cloudflare.js'],bundle:true,format:'esm',platform:'neutral',target:'es2022',conditions:['workerd','worker','browser'],external:['node:*','cloudflare:*'],outfile:'.cloudflare-build/index.js',minify:true,legalComments:'none'});
const source=readFileSync('.cloudflare-build/index.js','utf8');
if(source.includes('miangelcastillo77@'))throw Error('No incluir autorizaciones privadas en el despliegue.');
writeFileSync('.cloudflare-build/.gitignore','*\n');
console.log('Cloudflare build ready.');
