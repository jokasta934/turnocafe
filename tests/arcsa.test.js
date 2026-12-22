import test from 'node:test';
import assert from 'node:assert/strict';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
import {handleApi} from '../worker/api.js';
const record={entrepreneur:'Emprendedora de prueba',canton:'Celica',product:'Producto de prueba',notificationType:'Alimento procesado',notes:'Transcripción pendiente de revisión.'};
async function setup(t){const DB=localDatabase();t.after(()=>DB.close());const call=(path,method='GET',data,owner='owner-one',extra={})=>handleApi(new Request('https://app.test'+path,{method,headers:{...(owner?{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@example.test'}:{}),Origin:'https://app.test','Content-Type':'application/json',...extra},...(data?{body:JSON.stringify(data)}:{})}),{DB,LOCAL_PREVIEW:true},new Headers());for(const owner of ['owner-one','owner-two'])await call('/api/business','PUT',{name:owner},owner);return {DB,call};}
test('ARCSA conserva productos, impide duplicados y evita sobrescribir una edición simultánea',async t=>{const {call}=await setup(t);let res=await call('/api/arcsa','POST',record);assert.equal(res.status,201);const first=(await res.json()).record;assert.equal(first.product,record.product);assert.equal(first.version,1);assert.equal((await call('/api/arcsa','POST',record)).status,409);res=await call('/api/arcsa/'+first.id,'PUT',{...first,product:'Producto corregido'});assert.equal(res.status,200);assert.equal((await res.json()).record.version,2);assert.equal((await call('/api/arcsa/'+first.id,'PUT',{...first,product:'Versión anterior'})).status,409);const list=await(await call('/api/arcsa')).json();assert.equal(list.records.length,1);assert.equal(list.records[0].product,'Producto corregido');});
test('ARCSA exige dueño, origen válido y aislamiento entre negocios',async t=>{const {call}=await setup(t);const first=(await(await call('/api/arcsa','POST',record)).json()).record;assert.equal((await call('/api/arcsa','GET',undefined,null)).status,401);assert.equal((await call('/api/arcsa','POST',record,'owner-one',{Origin:'https://evil.test'})).status,403);assert.equal((await(await call('/api/arcsa','GET',undefined,'owner-two')).json()).records.length,0);assert.equal((await call('/api/arcsa/'+first.id,'PUT',{...first,product:'Otro'},'owner-two')).status,404);const code=(await(await call('/api/devices/pair-code','POST',{label:'Recepción'})).json()).code;const linked=await call('/api/devices/redeem','POST',{code},null);const Cookie=linked.headers.get('Set-Cookie').split(';')[0];assert.equal((await call('/api/arcsa','GET',undefined,null,{Cookie})).status,403);assert.equal((await call('/api/arcsa','POST',record,null,{Cookie})).status,403);});
test('ARCSA valida límites, categoría y página y trata texto como datos',async t=>{const {call}=await setup(t);for(const input of [{...record,entrepreneur:' '},{...record,product:'x'.repeat(301)},{...record,notificationType:'Aprobado'},{...record,notes:'\u0000'}])assert.equal((await call('/api/arcsa','POST',input)).status,422);assert.equal((await call('/api/arcsa?offset=-1')).status,422);const text="<script>alert('x')</script>";const result=await(await call('/api/arcsa','POST',{...record,product:text})).json();assert.equal(result.record.product,text);});

test('la ficha ARCSA guarda B y C por producto sin perder respuestas al cambiar de tipo',async t=>{
 const {call}=await setup(t);const {arcsaBlankDossier}=await import('../dist/arcsa.js');const dossier=arcsaBlankDossier();dossier.deliveryDate='2027-01-08';dossier.checklist.name=true;dossier.checklist.formula=false;dossier.productKind='coffee';dossier.responses={coffee:{coffeeType:'Tostado y molido'},dessert:{coldChain:'Conservar refrigerado'}};dossier.additionalNotes='Presentación personalizada';
 const res=await call('/api/arcsa','POST',{...record,dossier});assert.equal(res.status,201);const saved=(await res.json()).record;assert.deepEqual(saved.dossier,dossier);const list=await(await call('/api/arcsa')).json();assert.deepEqual(list.records[0].dossier,dossier);
 // An older installed client may edit only the directory fields.
 const {dossier:ignored,...oldClient}=saved;const updated=await(await call('/api/arcsa/'+saved.id,'PUT',{...oldClient,notes:'Corregido'})).json();assert.deepEqual(updated.record.dossier,dossier);
});
test('el servidor rechaza respuestas inválidas y no permite modificar la ficha B/C de otro negocio',async t=>{
 const {call}=await setup(t);const {arcsaBlankDossier}=await import('../dist/arcsa.js');const blank=arcsaBlankDossier();for(const dossier of [null,{...blank,checklist:{...blank.checklist,name:'sí'}},{...blank,deliveryDate:'2027-02-30'},{...blank,productKind:'unknown'},{...blank,responses:{coffee:{coffeeType:'x'.repeat(1001)}}},{...blank,responses:{coffee:{invented:'dato'}}}])assert.equal((await call('/api/arcsa','POST',{...record,dossier})).status,422);
 const saved=(await(await call('/api/arcsa','POST',{...record,dossier:blank})).json()).record;assert.equal((await call('/api/arcsa/'+saved.id,'PUT',{...saved,dossier:{...blank,additionalNotes:'Ajeno'}},'owner-two')).status,404);
});

test('la descarga obtiene la ficha más reciente y no expone datos de otros negocios o equipos vinculados',async t=>{
 const {call}=await setup(t);const saved=(await(await call('/api/arcsa','POST',record)).json()).record;
 const updated=(await(await call('/api/arcsa/'+saved.id,'PUT',{...saved,product:'Último producto guardado'})).json()).record;
 const detail=await call('/api/arcsa/'+saved.id);assert.equal(detail.status,200);assert.deepEqual((await detail.json()).record,updated);
 assert.equal((await call('/api/arcsa/'+saved.id,'GET',undefined,'owner-two')).status,404);
 assert.equal((await call('/api/arcsa/'+saved.id,'GET',undefined,null)).status,401);
 const code=(await(await call('/api/devices/pair-code','POST',{label:'Recepción'})).json()).code;
 const linked=await call('/api/devices/redeem','POST',{code},null),Cookie=linked.headers.get('Set-Cookie').split(';')[0];
 assert.equal((await call('/api/arcsa/'+saved.id,'GET',undefined,null,{Cookie})).status,403);
});

test('selector de persona separa homónimos por cantón y conserva todos los productos de cada persona',async()=>{
 const {arcsaPeople,arcsaPersonKey}=await import('../dist/arcsa.js');const rows=[{id:'p1',entrepreneur:'Ana Pérez',canton:'Celica',product:'Café'},{id:'p2',entrepreneur:'Ana Pérez',canton:'Celica',product:'Cacao'},{id:'p3',entrepreneur:'Ana Pérez',canton:'Macará',product:'Miel'}];
 const people=arcsaPeople(rows);assert.equal(people.length,2);assert.equal(people.find(p=>p.canton==='Celica').records.length,2);assert.notEqual(arcsaPersonKey(rows[0]),arcsaPersonKey(rows[2]));assert.equal(people.flatMap(p=>p.records).length,3);
});

test('marca es independiente del producto y conserva compatibilidad con fichas anteriores',async t=>{
 const {call}=await setup(t),{arcsaBlankDossier}=await import('../dist/arcsa.js');const dossier={...arcsaBlankDossier(),brandName:'Marca de prueba'};
 const response=await call('/api/arcsa','POST',{...record,dossier});assert.equal(response.status,201);const saved=(await response.json()).record;assert.equal(saved.dossier.brandName,'Marca de prueba');assert.equal(saved.product,record.product);
 const other=await call('/api/arcsa/'+saved.id,'PUT',{...saved,dossier:{...dossier,brandName:'x'.repeat(201)}});assert.equal(other.status,422);
 const {brandName:ignored,...legacy}=dossier;const oldUpdate=await call('/api/arcsa/'+saved.id,'PUT',{...saved,dossier:legacy});assert.equal(oldUpdate.status,200);assert.equal((await oldUpdate.json()).record.dossier.brandName,'Marca de prueba');
});

test('nombre y marca tienen revisión independiente y cada apartado conserva sus propios datos',async t=>{
 const {call}=await setup(t),{arcsaBlankDossier,arcsaValidateDossier,arcsaDossierSummary}=await import('../dist/arcsa.js');const dossier=arcsaBlankDossier();dossier.brandName='Marca independiente';dossier.checklist.name=true;dossier.checklist.brand=false;dossier.sectionDetails={formula:'Café 100 %',primaryPackaging:'Funda PET',secondaryPackaging:'Caja',process:'Tostar y moler',coding:'Lote y fecha'};
 const res=await call('/api/arcsa','POST',{...record,dossier});assert.equal(res.status,201);const saved=(await res.json()).record;assert.deepEqual(saved.dossier,dossier);assert.deepEqual(arcsaDossierSummary(dossier),{yes:1,no:1,total:12});assert.ok(arcsaValidateDossier({...dossier,sectionDetails:{invented:'No válido'}}));assert.ok(arcsaValidateDossier({...dossier,sectionDetails:{formula:'x'.repeat(1001)}}));
 const legacy=structuredClone(dossier);delete legacy.checklist.brand;delete legacy.sectionDetails;const update=await call('/api/arcsa/'+saved.id,'PUT',{...saved,dossier:legacy});assert.equal(update.status,200);const updated=(await update.json()).record;assert.equal(updated.dossier.checklist.brand,false);assert.deepEqual(updated.dossier.sectionDetails,dossier.sectionDetails);
});

test('notas de todos los apartados se guardan separadas y sobreviven a clientes antiguos',async t=>{
 const {call}=await setup(t),{arcsaBlankDossier,arcsaChecklist,arcsaValidateDossier}=await import('../dist/arcsa.js');const dossier=arcsaBlankDossier();dossier.sectionNotes=Object.fromEntries(arcsaChecklist.map(([id,title])=>[id,'Observación de '+title]));
 const response=await call('/api/arcsa','POST',{...record,dossier});assert.equal(response.status,201);const saved=(await response.json()).record;assert.deepEqual(saved.dossier.sectionNotes,dossier.sectionNotes);assert.equal(Object.keys(saved.dossier.sectionNotes).length,12);
 const {sectionNotes:ignored,...legacy}=dossier;const edited=await call('/api/arcsa/'+saved.id,'PUT',{...saved,dossier:legacy});assert.equal(edited.status,200);assert.deepEqual((await edited.json()).record.dossier.sectionNotes,dossier.sectionNotes);
 for(const notes of [{unknown:'No permitido'},{name:'x'.repeat(501)},{formula:'\u0000'}])assert.ok(arcsaValidateDossier({...dossier,sectionNotes:notes}));
});

test('la pregunta de notificación sanitaria conserva Sí, No y fichas antiguas',async t=>{
 const {call}=await setup(t),{arcsaBlankDossier}=await import('../dist/arcsa.js');const dossier=arcsaBlankDossier();dossier.checklist.sanitaryNotification=true;dossier.sectionNotes.sanitaryNotification='Número informado por el titular, pendiente de revisión.';
 const saved=(await(await call('/api/arcsa','POST',{...record,dossier})).json()).record;assert.equal(saved.dossier.checklist.sanitaryNotification,true);
 const legacy=structuredClone(dossier);delete legacy.checklist.sanitaryNotification;const updated=(await(await call('/api/arcsa/'+saved.id,'PUT',{...saved,dossier:legacy})).json()).record;assert.equal(updated.dossier.checklist.sanitaryNotification,true);
 assert.equal((await call('/api/arcsa/'+saved.id,'PUT',{...updated,dossier:{...dossier,checklist:{...dossier.checklist,sanitaryNotification:'sí'}}})).status,422);
});

test('datos del titular se comparten entre sus productos y se protegen por negocio y versión',async t=>{
 const {call}=await setup(t),{arcsaBlankHolder,arcsaValidateHolder}=await import('../dist/arcsa.js');
 const first=(await(await call('/api/arcsa','POST',record)).json()).record,second=(await(await call('/api/arcsa','POST',{...record,product:'Segundo producto'})).json()).record;
 const path='/api/arcsa-holders/'+first.id;assert.equal((await(await call(path)).json()).version,0);
 const holder={...arcsaBlankHolder(),legalName:'Persona de prueba',tradeName:'Marca de prueba',identity:'0000000000',phone:'0990000000',email:'persona@example.test',organization:'Persona natural',signature:'Vigente',signatureExpiry:'2027-12-30',taxRegistration:'RUC',taxNumber:'0000000000001',sriStatus:'Activo',activity:'Elaboración de alimentos',activityMatches:'Sí'};
 assert.equal(arcsaValidateHolder(holder),'');const response=await call(path,'PUT',{holder,version:0});assert.equal(response.status,200,await response.clone().text());assert.equal((await response.json()).version,1);
 assert.deepEqual((await(await call('/api/arcsa-holders/'+second.id)).json()).holder,holder);assert.deepEqual((await(await call('/api/arcsa/'+second.id)).json()).record.holder,holder);
 assert.deepEqual((await(await call('/api/arcsa')).json()).records[0].holder,holder);
 assert.equal((await call(path,'PUT',{holder,version:0})).status,409);assert.equal((await call(path,'PUT',{holder:{...holder,tradeName:'Nueva marca'},version:1})).status,200);
 assert.equal((await call(path,'GET',undefined,'owner-two')).status,404);assert.equal((await call(path,'PUT',{holder,version:2},'owner-two')).status,404);assert.equal((await call(path,'GET',undefined,null)).status,401);
 assert.equal((await call(path,'PUT',{holder,version:2},'owner-one',{Origin:'https://evil.test'})).status,403);
 for(const change of [{email:'correo sin formato'},{signatureExpiry:'2027-02-30'},{organization:'Inventada'},{address:'a'.repeat(501)},{unknown:'dato'}])assert.equal((await call(path,'PUT',{holder:{...holder,...change},version:2})).status,422);
 const code=(await(await call('/api/devices/pair-code','POST',{label:'Recepción'})).json()).code,linked=await call('/api/devices/redeem','POST',{code},null),Cookie=linked.headers.get('Set-Cookie').split(';')[0];
 assert.equal((await call(path,'GET',undefined,null,{Cookie})).status,403);assert.equal((await call(path,'PUT',{holder,version:2},null,{Cookie})).status,403);
 const other=(await(await call('/api/arcsa','POST',{...record,canton:'Macará'})).json()).record;assert.equal((await(await call('/api/arcsa-holders/'+other.id)).json()).version,0);
});
