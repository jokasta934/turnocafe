import {english} from './locales/en.js';
const supported=new Set(['es','en']);
function initialLanguage(){try{const query=new URL(location.href).searchParams.get('lang');if(supported.has(query))return query;const saved=localStorage.getItem('atempo.language');if(supported.has(saved))return saved;}catch{}return 'es';}
let language=initialLanguage();
export const getLanguage=()=>language;
export const locale=()=>language==='en'?'en-US':'es-EC';
export function createTranslator(selected='es'){return (source,values=[])=>{const key=String(source??''),template=selected==='en'?(english[key]??key):key;return template.replace(/\{(\d+)\}/g,(_,index)=>String(values[Number(index)]??''));};}
export function t(source,values=[]){return createTranslator(language)(source,values);}
export function serviceText(order,services){return services.map(value=>t(value)).join(' + ');}
export function initLanguage(){
 document.documentElement.lang=language;
 // Translate only initial markup, before business data is rendered. Keep stored values stable.
 for(const option of document.querySelectorAll('option'))if(!option.hasAttribute('value'))option.value=option.textContent;
 const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);const texts=[];while(walker.nextNode())texts.push(walker.currentNode);
 for(const text of texts){if(['SCRIPT','STYLE'].includes(text.parentElement?.tagName))continue;const key=text.textContent.trim();if(key&&english[key])text.textContent=text.textContent.replace(key,t(key));}
 for(const element of document.querySelectorAll('[placeholder],[aria-label],[title]'))for(const attribute of ['placeholder','aria-label','title']){const value=element.getAttribute(attribute);if(value&&english[value])element.setAttribute(attribute,t(value));}
 for(const select of document.querySelectorAll('[data-language]')){select.value=language;select.onchange=()=>{const selected=select.value;if(!supported.has(selected)||selected===language)return;try{localStorage.setItem('atempo.language',selected);}catch{}const url=new URL(location.href);url.searchParams.set('lang',selected);location.replace(url.href);};}
}
