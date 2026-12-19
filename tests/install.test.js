import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHandler} from '../worker/index.js';
test('manifest e iconos instalables son Atempo y el worker no guarda información privada',async()=>{
 const manifest=JSON.parse(readFileSync('dist/manifest.webmanifest','utf8'));assert.equal(manifest.name,'Atempo');assert.equal(manifest.display,'standalone');assert.equal(manifest.scope,'/');assert.ok(manifest.icons.some(x=>x.sizes==='192x192'));assert.ok(manifest.icons.some(x=>x.sizes==='512x512'));
 for(const size of [32,180,192,512]){const png=readFileSync(`dist/icons/atempo-mark-${size}.png`);assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);}
 const worker=readFileSync('dist/sw.js','utf8');assert.doesNotMatch(worker,/caches\.|CacheStorage|respondWith|localStorage|indexedDB/);
 const body=readFileSync('dist/icons/atempo-mark-192.png');const handler=createHandler({'/icons/test.png':{type:'image/png',body:body.toString('base64'),encoding:'base64'}},{});const r=await handler.fetch(new Request('https://app.test/icons/test.png'));assert.equal(r.headers.get('Content-Type'),'image/png');assert.deepEqual(Buffer.from(await r.arrayBuffer()),body);
});
