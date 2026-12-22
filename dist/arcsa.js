// Transcription of the supplied checklist. Blank answers are not a negative answer.
export const arcsaChecklist=[
 ['name','Nombre del producto','Tal como irá en la etiqueta.'],
 ['sanitaryNotification','¿Tiene o tuvo notificación sanitaria?','Indica si el producto tiene o tuvo una notificación sanitaria. Puedes anotar su número y otros detalles en las notas.'],
 ['brand','Marca','Nombre de la marca que irá en la etiqueta. ¿Está registrada en SENADI?'],
 ['formula','Fórmula con porcentajes','Ingredientes y aditivos con porcentajes que sumen 100 %, de mayor a menor.'],
 ['presentations','Presentaciones (contenido neto)','Todas las presentaciones que se venderán: g, ml o unidades.'],
 ['primaryPackaging','Envase primario','Material que toca el alimento, capacidad y medidas.'],
 ['secondaryPackaging','Envase secundario','Caja, bandeja o etiqueta envolvente; indicar si no aplica.'],
 ['shelfLife','Vida útil y conservación','Duración y condiciones de almacenamiento.'],
 ['process','Proceso de elaboración paso a paso','Desde la recepción de materia prima hasta el almacenamiento: temperaturas, tiempos y equipos.'],
 ['coding','Forma de codificación de su producto','Cómo se marcan el lote y las fechas.'],
 ['use','Modo de uso o preparación','Si aplica: instrucciones de preparación o uso.'],
 ['organic','¿Se vende como orgánico?','Según el documento: si se declara orgánico, revisar el certificado de operador orgánico y código POA.']
];
export const arcsaProductTemplates={
 coffee:{label:'Café',fields:[['coffeeType','Tipo de café','Tostado, tostado y molido, o verde (sin tostar).'],['coffeeDetails','Especificaciones adicionales','Describe las características y presentaciones del café.']]},
 dessert:{label:'Postre',fields:[['dessertType','Nombre genérico del postre','Qué postre es exactamente.'],['ingredients','Leche, crema, huevo o gelatina','Indicar cuáles lleva y sus marcas.'],['coldChain','Cadena de frío','Describe cómo se mantiene.'],['shelfLifeEvidence','Sustento de la vida útil','Cómo se sustenta la duración indicada; el documento menciona 5 días.']]},
 yogurt:{label:'Yogurt',fields:[['milk','Origen de la leche','Propia o proveedor.'],['pasteurization','Pasteurización','Temperatura en °C y tiempo en minutos, si se realiza.'],['culture','Cultivo láctico','Marca y referencia de la ficha o foto de la etiqueta.'],['fermentation','Fermentación','Temperatura y horas.'],['ingredients','Frutas, azúcar o saborizantes','Describir ingredientes utilizados.'],['refrigeration','Refrigeración','Condiciones de conservación.']]},
 fried:{label:'Chifle / haba frita',fields:[['oil','Aceite','Tipo y marca del aceite; referencia de su etiqueta.'],['oilChange','Cambio del aceite','Cada cuánto se cambia.'],['frying','Temperatura de fritura','Indicar la temperatura.'],['salt','Porcentaje de sal','Indicar el %.'],['cooling','Enfriado antes de sellar','Tiempo y condiciones.']]},
 cocoa:{label:'Pasta de cacao',fields:[['grain','Estado del grano','Si llega fermentado y seco.'],['roasting','Tostado','Temperatura y tiempo.'],['molds','Tiempo en moldes','Indicar el tiempo.'],['wrapping','Envoltura de la pasta','Papel aluminio, film u otro material dentro de la caja.'],['box','Medidas de la caja','Dimensiones del empaque.']]},
 hibiscus:{label:'Bebida gasificada de jamaica',fields:[['water','Agua','Origen y tratamiento.'],['ingredients','Flor de jamaica y azúcar','Cantidades utilizadas.'],['gasification','Gasificación','Cómo se gasifica y proveedor de CO₂.'],['preservatives','Conservantes','Cuáles y en qué cantidad.'],['pasteurization','Pasteurización','Describir el proceso, si aplica.'],['bottle','Botella PET y tapa','Datos o referencia de sus fichas.'],['sugar','Información de azúcar','Datos para revisar el semáforo mencionado en el documento.']]},
 peanut:{label:'Maní confitado',fields:[['ingredients','Ingredientes y porcentajes','Indicar ingredientes y %.'],['temperature','Temperatura del confitado','Indicar la temperatura.'],['bag','Tipo de funda','Material y presentación.'],['allergen','Alérgeno: maní','Información de la advertencia en la etiqueta.']]},
 honey:{label:'Miel de abeja',fields:[['beekeeper','Registro del apicultor','Registro en AGROCALIDAD, si lo tiene.'],['process','Extracción, filtrado, decantado y envasado','Describir cada etapa.'],['container','Envase','Vidrio o PET; características.'],['purity','Pureza y mezclas','¿Es miel pura sin mezclas? Detallar.']]},
 empanada:{label:'Empanadas de verde',fields:[['filling','Relleno y proveedores','Queso, carne, pollo u otros; indicar proveedores.'],['sale','Estado de venta','Crudas, precocidas o fritas.'],['storage','Refrigeración o congelación','Condiciones de conservación.'],['packaging','Bandeja y film','Características del empaque.']]},
 other:{label:'Otro / personalizar',fields:[['details','Datos personalizados del producto','Escribe los datos que necesitas recoger para este producto.']]}
};
export function arcsaBlankDossier(){return {sectionNotes:{},sectionDetails:{},brandName:'',deliveryDate:'',checklist:Object.fromEntries(arcsaChecklist.map(([id])=>[id,null])),productKind:'',responses:{},additionalNotes:''};}
export function arcsaSuggestKind(product=''){
 const text=product.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 for(const [pattern,kind] of [[/empanada/,'empanada'],[/jamaica/,'hibiscus'],[/yogur/,'yogurt'],[/chifle|haba/,'fried'],[/cacao/,'cocoa'],[/mani/,'peanut'],[/miel/,'honey'],[/postre/,'dessert'],[/cafe/,'coffee']])if(pattern.test(text))return kind;
 return 'other';
}
export function arcsaValidateDossier(data){
 const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
 const text=(value,max)=>typeof value==='string'&&value.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
 if(!object(data)||Object.keys(data).some(k=>!['deliveryDate','checklist','productKind','responses','additionalNotes','brandName','sectionDetails','sectionNotes'].includes(k)))return 'El formulario ARCSA no es válido.';
 if(data.brandName!==undefined&&!text(data.brandName,200))return 'El nombre de la marca admite hasta 200 caracteres.';
 if(!text(data.deliveryDate,10)||(data.deliveryDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(data.deliveryDate)||!Number.isFinite(Date.parse(data.deliveryDate))||new Date(data.deliveryDate).toISOString().slice(0,10)!==data.deliveryDate)))return 'Revisa la fecha de entrega.';
 if(!text(data.additionalNotes,1500))return 'Las notas adicionales admiten hasta 1500 caracteres.';
 if(data.productKind!==''&&!Object.hasOwn(arcsaProductTemplates,data.productKind))return 'Selecciona un tipo de producto válido.';
 if(!object(data.checklist)||Object.keys(data.checklist).some(id=>!arcsaChecklist.some(([key])=>id===key))||arcsaChecklist.some(([id])=>!(['brand','sanitaryNotification'].includes(id)&&data.checklist[id]===undefined)&&![null,true,false].includes(data.checklist[id])))return 'Marca Sí, No o Sin revisar en cada dato de Información del producto.';
 if(data.sectionNotes!==undefined&&(!object(data.sectionNotes)||Object.entries(data.sectionNotes).some(([id,value])=>!arcsaChecklist.some(([key])=>id===key)||!text(value,500))))return 'Las notas de cada apartado admiten hasta 500 caracteres.';
 if(data.sectionDetails!==undefined&&(!object(data.sectionDetails)||Object.entries(data.sectionDetails).some(([key,value])=>!['formula','primaryPackaging','secondaryPackaging','process','coding'].includes(key)||!text(value,1000))))return 'Cada apartado de información del producto admite hasta 1000 caracteres.';
 if(!object(data.responses))return 'Revisa los datos adicionales del producto.';
 for(const [kind,answers] of Object.entries(data.responses)){
  if(!Object.hasOwn(arcsaProductTemplates,kind)||!object(answers))return 'Revisa el tipo de producto de los datos adicionales.';
  for(const [id,value] of Object.entries(answers))if(!arcsaProductTemplates[kind].fields.some(([key])=>key===id)||!text(value,1000))return 'Cada respuesta de los datos adicionales admite hasta 1000 caracteres.';
 }
 if(new TextEncoder().encode(JSON.stringify(data)).length>12000)return 'El formulario es demasiado extenso. Reduce las respuestas antes de guardar.';
 return '';
}
export function arcsaDossierSummary(data){const answers=data?.checklist??{};return {yes:arcsaChecklist.filter(([id])=>answers[id]===true).length,no:arcsaChecklist.filter(([id])=>answers[id]===false).length,total:arcsaChecklist.length};}

export function arcsaPersonKey(record){return JSON.stringify([record.entrepreneur,record.canton]);}
export function arcsaPeople(records){
 const people=new Map();for(const record of records){const id=arcsaPersonKey(record);if(!people.has(id))people.set(id,{id,name:record.entrepreneur,canton:record.canton,records:[]});people.get(id).records.push(record);}
 return [...people.values()].sort((a,b)=>a.name.localeCompare(b.name,'es')||a.canton.localeCompare(b.canton,'es'));
}

export const arcsaFileTypes={pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic',heif:'image/heif'};
export function arcsaFileType(filename){const ext=String(filename).toLowerCase().split('.').pop();return Object.hasOwn(arcsaFileTypes,ext)?arcsaFileTypes[ext]:null;}
export function arcsaFileSignature(bytes,type){
 const text=(start,end)=>new TextDecoder().decode(bytes.subarray(start,end));
 if(type==='application/pdf')return bytes.length>=12&&text(0,5)==='%PDF-'&&text(Math.max(0,bytes.length-2048),bytes.length).includes('%%EOF');
 if(type==='image/jpeg')return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(type==='image/png')return bytes.length>=24&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)&&text(12,16)==='IHDR';
 if(type==='image/webp')return bytes.length>=20&&text(0,4)==='RIFF'&&text(8,12)==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(text(12,16));
 if(type==='image/heic'||type==='image/heif')return bytes.length>=24&&text(4,8)==='ftyp'&&['heic','heix','hevc','hevx','mif1','msf1'].some(brand=>{for(let i=8;i<Math.min(bytes.length,64);i+=4)if(text(i,i+4)===brand)return true;return false;});
 return false;
}

export const arcsaFileFields=['name','brand','formula','primaryPackaging','secondaryPackaging','process','coding'];

export const arcsaHolderFields=[
 ['legalName','Nombre o razón social','text',200],['tradeName','Nombre comercial / marca','text',200],
 ['representative','Representante legal','text',200],['identity','Cédula','text',30],
 ['address','Dirección del lugar de elaboración','textarea',500],['reference','Coordenadas / referencia','textarea',500],
 ['phone','Teléfono','tel',30],['email','Correo electrónico','email',254],
 ['organization','Tipo de organización','select',['Persona natural','Asociación / EPS','Compañía']],
 ['signature','Firma electrónica','select',['Vigente','Vencida','No tiene']],['signatureExpiry','Vencimiento de firma electrónica','date',10],
 ['taxRegistration','Registro tributario','select',['RUC','RISE','No tiene']],['taxNumber','N.º de RUC / RISE','text',30],
 ['sriStatus','Estado en el SRI','select',['Activo','Suspendido']],['activity','Actividad económica registrada','textarea',500],
 ['activityMatches','¿Coincide en el producto?','select',['Sí','No']]
];
export function arcsaBlankHolder(){return Object.fromEntries(arcsaHolderFields.map(([id])=>[id,'']));}
export function arcsaValidateHolder(data){
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(key=>!arcsaHolderFields.some(([id])=>id===key)))return 'La ficha del titular no es válida.';
 for(const [id,label,type,limit] of arcsaHolderFields){const value=data[id];if(typeof value!=='string'||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))return 'Revisa '+label+'.';if(type==='select'){if(value!==''&&!limit.includes(value))return 'Selecciona una opción válida en '+label+'.';}else if(value.length>limit)return label+' supera el tamaño permitido.';if(type==='date'&&value&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))return 'Revisa el vencimiento de la firma electrónica.';if(type==='email'&&value&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))return 'Revisa el correo electrónico del titular.';}
 return '';
}
