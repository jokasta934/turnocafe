export function normalizeCustomerName(value){return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLocaleLowerCase('es');}
export function customerKey(name,phone){return JSON.stringify([normalizeCustomerName(name),phone.replace(/\D/g,'')]);}
export function customerCode(number){return 'CL-'+String(number).padStart(6,'0');}
export function validateCustomer(input){
 const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)&&!Object.keys(v).some(k=>['__proto__','constructor','prototype'].includes(k));
 const text=(v,n,required=false)=>typeof v==='string'&&v.length<=n&&(!required||v.trim())&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);
 if(!plain(input)||!text(input.name,100,true)||!text(input.phone??'',30)||!text(input.preferences??'',1000))return 'Revisa nombre (100 caracteres), celular (30) y preferencias (1000).';
 if(input.phone&&!/^[+\d\s().-]+$/.test(input.phone))return 'El celular contiene caracteres no válidos.';
 if(input.defaults!==undefined){const d=input.defaults;if(!plain(d)||JSON.stringify(d).length>2000)return 'Las preferencias del pedido no son válidas.';
  if(d.services!==undefined&&(!Array.isArray(d.services)||d.services.length>10||!d.services.every(x=>text(x,50,true))))return 'Revisa los servicios habituales.';
  for(const k of ['roast','grind','bagType'])if(d[k]!==undefined&&!text(d[k],150))return 'Revisa las preferencias del pedido.';
  if(d.gramsPerBag!==undefined&&d.gramsPerBag!==null&&(!Number.isSafeInteger(d.gramsPerBag)||d.gramsPerBag<1||d.gramsPerBag>100000))return 'Revisa los gramos habituales.';
  if(d.presentation!==undefined&&!text(d.presentation,200))return 'Revisa las indicaciones de empaque.';
 }
 return '';
}
export function parseCustomerCSV(source){
 if(typeof source!=='string'||source.length>2000000)throw Error('El archivo supera 2 MB.');
 const first=source.replace(/^\uFEFF/,'').split(/\r?\n/,1)[0];
 const delimiter=[';',',','\t'].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
 const rows=[];let row=[],cell='',quoted=false;
 const pushCell=()=>{if(cell.length>2000)throw Error('Una celda supera 2000 caracteres.');row.push(cell);cell='';};
 const pushRow=()=>{pushCell();if(row.some(x=>x.trim()))rows.push(row);row=[];if(rows.length>5001)throw Error('Importa hasta 5000 clientes por archivo.');};
 for(let i=0;i<source.length;i++){
  const c=source[i];if(c==='"'){if(quoted&&source[i+1]==='"'){cell+='"';i++;}else if(quoted||cell.trim()===''){quoted=!quoted;}else cell+=c;}
  else if(c===delimiter&&!quoted)pushCell();else if((c==='\n'||c==='\r')&&!quoted){pushRow();if(c==='\r'&&source[i+1]==='\n')i++;}else cell+=c;
  if(row.length>100)throw Error('El archivo tiene demasiadas columnas.');
 }
 if(quoted)throw Error('Hay comillas sin cerrar en el CSV.');if(cell||row.length)pushRow();
 if(rows.length<2)throw Error('El archivo debe tener encabezados y al menos un cliente.');
 rows[0][0]=rows[0][0].replace(/^\uFEFF/,'');return {headers:rows[0],rows:rows.slice(1)};
}
