import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createTranslator} from '../dist/i18n.js';
import {receiptLines} from '../dist/domain.js';
import {PDFDocument,PDFName} from 'pdf-lib';
import {createArcsaPdf,createArcsaGeneralPdf} from '../lib/arcsa-pdf.js';
const en=createTranslator('en'),es=createTranslator('es');
test('localization interpolates user data once and keeps unknown values intact',()=>{
 assert.equal(en('Pedidos de clientes'),'Customer orders');assert.equal(es('Pedidos de clientes'),'Pedidos de clientes');
 assert.equal(en('Pedido #{0} guardado. Pulsa «Imprimir recibo» cuando quieras imprimirlo.',['<Cliente> {1}']),'Order #<Cliente> {1} saved. Select “Print receipt” when needed.');
 assert.equal(en('Café personalizado de mi finca'),'Café personalizado de mi finca');
});
const order={id:'test',number:7,client:'Cliente Álvarez',status:'pending',weight:10,weightUnit:'lb',service:'Tostar + Moler',services:['Tostar','Moler'],due:'2026-12-30T17:00',createdAt:'2026-12-28T15:00:00Z',instructions:'Conservar mi etiqueta <especial>',intake:{phone:'',lots:[{type:'Lavado',weightLb:10}],weights:[],notes:'Nota sin traducir'}};
test('English receipt translates labels and fixed services without changing order data',()=>{
 const before=JSON.stringify(order),lines=receiptLines(order,{name:'Negocio Español'},en,'en').join('\n');assert.match(lines,/WORK ORDER/);assert.match(lines,/Customer: Cliente Álvarez/);assert.match(lines,/Services: Roast \+ Grind/);assert.match(lines,/Conservar mi etiqueta <especial>/);assert.match(lines,/Washed: 10 lb/);assert.equal(JSON.stringify(order),before);
 assert.match(receiptLines(order).join('\n'),/ORDEN DE TRABAJO/);
});
test('English ARCSA PDFs preserve product text and declare the document language',async()=>{
 const resources={regular:readFileSync('dist/fonts/NotoSans-Regular.ttf'),bold:readFileSync('dist/fonts/NotoSans-Bold.ttf')},record={id:'english-pdf',entrepreneur:'Persona de prueba',canton:'Celica',product:'Café de mi finca',notificationType:'Alimento procesado',dossier:{}};
 const pdf=await PDFDocument.load(await createArcsaPdf(record,{name:'Negocio'},resources,{language:'en'}));assert.equal(pdf.getTitle(),'ARCSA - Café de mi finca');assert.equal(pdf.getSubject(),'Product information and additional details');assert.equal(pdf.catalog.get(PDFName.of('Lang')).decodeText(),'en-US');
 const general=await PDFDocument.load(await createArcsaGeneralPdf([record],{},resources,{language:'en'}));assert.ok(general.getPageCount()>pdf.getPageCount());assert.equal(general.getSubject(),'People, products and ARCSA forms');
});
