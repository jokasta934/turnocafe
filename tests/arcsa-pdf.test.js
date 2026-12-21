import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {createArcsaPdf,arcsaPdfFilename} from '../lib/arcsa-pdf.js';
import {arcsaBlankDossier} from '../dist/arcsa.js';
const resources={regular:readFileSync('dist/fonts/NotoSans-Regular.ttf'),bold:readFileSync('dist/fonts/NotoSans-Bold.ttf'),logo:readFileSync('dist/icons/atempo-mark-192.png')};
test('PDF de producto con B y C conserva acentos, admite respuestas largas y pagina en A4',async()=>{
 const dossier=arcsaBlankDossier();dossier.productKind='hibiscus';dossier.checklist.name=true;dossier.checklist.formula=false;dossier.responses={hibiscus:{water:'Agua potable. '.repeat(60),ingredients:'Jamaica, azúcar y limón. '.repeat(35),gasification:'CO₂; temperatura de 4 °C.',preservatives:'Sin conservantes.',pasteurization:'Procedimiento\ncon varios pasos.',bottle:'Botella PET '+('a'.repeat(900)),sugar:'Cantidad por 100 ml.'}};dossier.additionalNotes='Observaciones de revisión. '.repeat(50);
 const bytes=await createArcsaPdf({id:'pdf-product-12345678',entrepreneur:'Emprendedora de prueba',canton:'Macará',product:'Bebida de jamaica',notificationType:'Alimento procesado',dossier},{name:'Negocio de prueba'},resources);
 assert.equal(Buffer.from(bytes).subarray(0,5).toString(),'%PDF-');const parsed=await PDFDocument.load(bytes);assert.equal(parsed.getTitle(),'ARCSA - Bebida de jamaica');assert.ok(parsed.getPageCount()>2);for(const page of parsed.getPages()){assert.ok(Math.abs(page.getWidth()-595.28)<.1);assert.ok(Math.abs(page.getHeight()-841.89)<.1);}
});
test('PDF de una ficha antigua sin formulario se descarga y el nombre no acepta rutas ni cabeceras',async()=>{
 const record={id:'pdf-product-98765432',entrepreneur:'Prueba',product:'Café / ../../\r\nproducto',canton:'Celica',notificationType:'Alimento procesado',dossier:{}};
 const bytes=await createArcsaPdf(record,{name:'Prueba'},resources);assert.ok((await PDFDocument.load(bytes)).getPageCount()>=1);assert.match(arcsaPdfFilename(record),/^ARCSA-[a-zA-Z0-9-]+\.pdf$/);
});

test('PDF general reúne todas las fichas y mantiene la descarga individual',async()=>{
 const {createArcsaGeneralPdf}=await import('../lib/arcsa-pdf.js');const first={id:'general-product-one',entrepreneur:'Persona primera',product:'Café de prueba',canton:'Celica',notificationType:'Alimento procesado',dossier:arcsaBlankDossier()},second={...first,id:'general-product-two',entrepreneur:'Persona segunda',product:'Yogurt de prueba'};
 const progress=[],individual=await PDFDocument.load(await createArcsaPdf(first,{name:'Prueba'},resources)),bytes=await createArcsaGeneralPdf([first,second],{name:'Prueba'},resources,{onProgress:(done,total)=>progress.push([done,total])}),general=await PDFDocument.load(bytes);
 assert.equal(general.getTitle(),'Atempo - Registro general ARCSA');assert.ok(general.getPageCount()>=1+individual.getPageCount()*2);assert.deepEqual(progress,[[1,2],[2,2]]);
 await assert.rejects(createArcsaGeneralPdf([],{name:'Prueba'},resources),/No hay registros/);
 await assert.rejects(createArcsaGeneralPdf([first],{name:'Prueba'},resources,{shouldContinue:()=>false}),/cancelada/);
});
