import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {arcsaChecklist,arcsaProductTemplates} from '../dist/arcsa.js';
// Render locally in the owner's browser; no third-party PDF service receives data.
export async function createArcsaPdf(record,business,resources){
 const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
 const regular=await pdf.embedFont(resources.regular,{subset:true}),bold=await pdf.embedFont(resources.bold,{subset:true});
 const logo=resources.logo?await pdf.embedPng(resources.logo):null;
 const W=595.28,H=841.89,M=42,CW=W-2*M,BOTTOM=56;
 const green=rgb(.10,.29,.23),ink=rgb(.13,.20,.17),muted=rgb(.40,.47,.43),line=rgb(.83,.88,.85),pale=rgb(.94,.97,.94);
 const dossier=record.dossier??{},pages=[];let page,y;
 // Embedded fonts preserve Spanish accents and scientific symbols in user text.
 function clean(value){return String(value??'').replace(/\t/g,'    ').replace(/\r\n?/g,'\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'');}
 function wrap(value,font,size,width){
  const output=[];for(const paragraph of clean(value).split('\n')){
   if(!paragraph.trim()){output.push('');continue;}
   let current='';for(const word of paragraph.trim().split(/\s+/)){
    if(font.widthOfTextAtSize(word,size)>width){if(current){output.push(current);current='';}let part='';for(const char of Array.from(word)){if(part&&font.widthOfTextAtSize(part+char,size)>width){output.push(part);part='';}part+=char;}current=part;}
    else if(current&&font.widthOfTextAtSize(current+' '+word,size)>width){output.push(current);current=word;}
    else current+=(current?' ':'')+word;
   }if(current)output.push(current);
  }return output;
 }
 function drawLines(lines,x,top,{font=regular,size=10,leading=15,color=ink}={}){lines.forEach((text,i)=>{if(text)page.drawText(text,{x,y:top-size-i*leading,font,size,color});});}
 function newPage(){page=pdf.addPage([W,H]);pages.push(page);y=H-M;page.drawLine({start:{x:M,y:H-67},end:{x:W-M,y:H-67},thickness:1,color:line});if(logo)page.drawImage(logo,{x:M,y:H-58,width:25,height:25});page.drawText('Atempo',{x:M+(logo?34:0),y:H-52,size:16,font:bold,color:green});page.drawText('ARCSA | Ficha de producto',{x:W-M-175,y:H-49,size:9,font:regular,color:muted});y=H-86;}
 function ensure(height){if(y-height<BOTTOM)newPage();}
 function paragraph(value,{font=regular,size=10,width=CW,x=M,leading=15,color=ink,gap=8}={}){for(const text of wrap(value,font,size,width)){ensure(leading);if(text)page.drawText(text,{x,y:y-size,font,size,color});y-=leading;}y-=gap;}
 function section(title){ensure(65);y-=8;page.drawRectangle({x:M,y:y-28,width:CW,height:28,color:green});page.drawText(title,{x:M+12,y:y-19,size:11,font:bold,color:rgb(1,1,1)});y-=40;}
 function answer(label,value){const answerText=clean(value).trim()||'Sin completar';const labelLines=wrap(label,bold,9.5,CW),valueLines=wrap(answerText,regular,10,CW-20);ensure(Math.min(110,25+labelLines.length*14+valueLines.length*15));paragraph(label,{font:bold,size:9.5,leading:14,gap:5});paragraph(answerText,{x:M+10,width:CW-20,color:answerText==='Sin completar'?muted:ink,gap:13});}
 const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value??'')?value.split('-').reverse().join('/'):'Sin indicar';
 pdf.setTitle('ARCSA - '+record.product);pdf.setAuthor(business?.name||'Atempo');pdf.setSubject('Información del producto y datos adicionales');pdf.setCreator('Atempo');pdf.setLanguage('es-EC');
 newPage();paragraph('Checklist de datos del producto',{font:bold,size:19,leading:25,color:green,gap:12});
 paragraph(record.product,{font:bold,size:13,leading:19,gap:10});
 for(const [label,value] of [['Titular / productor',record.entrepreneur],['Cantón',record.canton],['Tipo de notificación',record.notificationType],['Fecha de entrega',date(dossier.deliveryDate)]])paragraph(label+': '+(value||'Sin indicar'),{size:10,leading:15,gap:3});
 section('B. Información del producto');
 const statusWidth=90,detailWidth=CW-statusWidth-30;
 function tableHeader(){ensure(27);page.drawRectangle({x:M,y:y-24,width:CW,height:24,color:pale});page.drawText('Dato / detalle',{x:M+10,y:y-16,size:9,font:bold,color:green});page.drawText('¿Listo?',{x:W-M-statusWidth+12,y:y-16,size:9,font:bold,color:green});y-=24;}
 tableHeader();
 for(const [id,label,hint] of arcsaChecklist){
  const labelLines=wrap(label,bold,9.5,detailWidth),hintLines=wrap(hint,regular,8.5,detailWidth),height=18+labelLines.length*14+hintLines.length*12;
  if(y-height<BOTTOM){newPage();paragraph('B. Información del producto (continuación)',{font:bold,size:11,gap:10});tableHeader();}
  drawLines(labelLines,M+10,y-9,{font:bold,size:9.5,leading:14});drawLines(hintLines,M+10,y-13-labelLines.length*14,{size:8.5,leading:12,color:muted});
  const value=dossier.checklist?.[id],status=value===true?'Sí':value===false?'No':'Sin revisar',color=value===true?green:value===false?rgb(.60,.22,.19):muted;
  page.drawRectangle({x:W-M-statusWidth+4,y:y-31,width:statusWidth-8,height:21,color:value===true?pale:rgb(.97,.97,.96)});
  page.drawText(status,{x:W-M-statusWidth+12,y:y-24,size:9,font:bold,color});
  y-=height;page.drawLine({start:{x:M,y},end:{x:W-M,y},thickness:.6,color:line});
 }
 y-=8;section('C. Datos adicionales según el producto');
 const kind=dossier.productKind,template=arcsaProductTemplates[kind];
 paragraph('Tipo de producto: '+(template?.label||'Sin seleccionar'),{font:bold,size:10,gap:12});
 if(template)for(const [id,title] of template.fields)answer(title,dossier.responses?.[kind]?.[id]);
 else paragraph('Sin datos adicionales registrados.',{color:muted});
 if(dossier.additionalNotes?.trim())answer('Otros datos personalizados',dossier.additionalNotes);
 const count=pages.length;pages.forEach((p,index)=>{p.drawLine({start:{x:M,y:42},end:{x:W-M,y:42},thickness:.6,color:line});p.drawText('Atempo | ARCSA | Ficha '+String(record.id??'').slice(-8),{x:M,y:28,size:8,font:regular,color:muted});const label=`Página ${index+1} de ${count}`;p.drawText(label,{x:W-M-regular.widthOfTextAtSize(label,8),y:28,size:8,font:regular,color:muted});});
 return pdf.save();
}
export function arcsaPdfFilename(record){const name=String(record.product??'producto').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)||'producto';return `ARCSA-${name}-${String(record.id??'').replace(/[^a-zA-Z0-9-]/g,'').slice(-8)||'ficha'}.pdf`;}
