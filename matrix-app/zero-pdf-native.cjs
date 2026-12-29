'use strict';
// Inertly render the saved server HTML, never make a network request, execute
// source markup or re-calculate. This is a PDF typesetting, not HTML screenshot.
const fs=require('node:fs'),path=require('node:path'),PDFDocument=require('pdfkit'),bidi=require('bidi-js')(),parse5=require('parse5');
const root=path.join(__dirname,'pdf-assets'),brand=fs.readFileSync(path.join(__dirname,'public','estate-wide.webp'));
const LIMIT=1_500_000,MAX_PDF=15*1024*1024,MAX_PAGES=100;
const fail=(status,message)=>Object.assign(Error(message),{status});
const clean=s=>String(s??'').replace(/[\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/gu,' ').trim();
const attr=(n,k)=>n.attrs?.find(a=>a.name===k)?.value;
const children=n=>n.childNodes||[];
const text=n=>n.nodeName==='#text'?n.value:n.nodeName==='br'?' ':children(n).map(text).join('');
function runs(s){
 const e=bidi.getEmbeddingLevels(s,'rtl'),order=bidi.getReorderedIndices(s,e),out=[];
 for(const i of order){const level=e.levels[i],p=out.at(-1),step=level%2?-1:1;if(p&&p.level===level&&i===p.indices.at(-1)+step)p.indices.push(i);else out.push({level,indices:[i]});}
 return out.map(({level,indices})=>(level%2?indices.slice().reverse():indices).map(i=>s[i]).join(''));
}
function blocks(html){
 if(typeof html!=='string'||Buffer.byteLength(html)>LIMIT)throw fail(422,'הדוח גדול או אינו תקין');
 const doc=parse5.parse(html),body=children(children(doc).find(n=>n.nodeName==='html')).find(n=>n.nodeName==='body');
 const result=[];let nodes=0;
 const allowed=new Set(['html','head','body','meta','title','style','header','footer','h1','h2','h3','p','small','strong','span','div','section','a','br','table','thead','tbody','tr','th','td','figure','figcaption','img','b','em','ul','li']);
 function inspect(n){if(++nodes>30000)throw fail(422,'הדוח מורכב מדי להפקת PDF');if(n.tagName&&!allowed.has(n.tagName))throw fail(422,'הדוח מכיל רכיב שאינו נתמך ב-PDF');for(const c of children(n))inspect(c)}inspect(body);
 function walk(n){const t=n.nodeName,ct=clean(text(n));
  if(t==='#text'){if(ct)result.push({type:'p',text:ct});return;}
  if(t==='section'){const chapter=/^\d{1,2}$/.test(attr(n,'data-chapter')||'')?+attr(n,'data-chapter'):null;if(attr(n,'data-page-break')==='true')result.push({type:'pageBreak',chapter});else if(chapter)result.push({type:'chapterMarker',chapter});}
  if(t==='figure'&&attr(n,'data-keep-with-caption')==='true'){const start=result.length;for(const c of children(n))walk(c);const blocks=result.splice(start),image=blocks.find(x=>x.type==='image'),caption=blocks.filter(x=>x.type==='figcaption'||x.type==='p').map(x=>x.text).join(' ');if(image&&caption){result.push({...image,type:'figure',caption});return}result.push(...blocks);return;}
  if(['h1','h2','h3','p','small','strong','figcaption','li'].includes(t)){if(ct)result.push({type:t==='p'&&attr(n,'class')?.split(/\s+/).includes('warn')?'warn':t,text:ct,tocEntry:/^\d{1,2}$/.test(attr(n,'data-toc-entry')||'')?+attr(n,'data-toc-entry'):null});return;}
  if(t==='table'){const rows=[];for(const section of children(n))for(const row of children(section))if(row.nodeName==='tr')rows.push({head:section.nodeName==='thead',cells:children(row).filter(x=>['th','td'].includes(x.nodeName)).map(x=>clean(text(x)))});if(rows.length)result.push({type:'table',rows});return;}
  if(t==='img'){const m=attr(n,'src')?.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);if(!m)throw fail(422,'תמונה לא מקומית בדוח');const data=Buffer.from(m[2],'base64');if(data.toString('base64')!==m[2]||data.length>LIMIT)throw fail(422,'תמונה פגומה בדוח');if(m[1]==='png'&&(data.length<24||!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||data.readUInt32BE(16)*data.readUInt32BE(20)>4_000_000))throw fail(422,'תמונת PNG פגומה או גדולה מדי');if(m[1]==='jpeg'&&(data.length<4||data[0]!==255||data[1]!==216))throw fail(422,'תמונת JPEG פגומה');if(m[1]==='webp'&&!data.equals(brand))throw fail(422,'דוח זה מכיל תמונת WebP שטרם נתמכת ב-PDF; השתמשו בתצוגת HTML ובהדפסה');result.push({type:'image',data:m[1]==='webp'?fs.readFileSync(path.join(root,'estate-wide.png')):data,alt:attr(n,'alt')});return;}
  if(t==='footer'){let content='';for(const c of children(n)){if(c.nodeName==='br'){if(clean(content))result.push({type:'footer',text:clean(content)});content='';}else content+=text(c);}if(clean(content))result.push({type:'footer',text:clean(content)});return;}
  if(t==='div'&&attr(n,'role')==='presentation'){const inner=children(n).find(c=>c.nodeName==='div'),style=attr(inner||{},'style')||'',m=style.match(/(?:^|;)width:([0-9]+(?:\.[0-9]+)?)%;background:(#[0-9a-f]{6})(?:;|$)/i);if(m&&Number(m[1])<=100){result.push({type:'bar',fraction:Number(m[1])/100,negative:m[2]==='#8e3030'});return;}}
  if(t==='a'||t==='header'||t==='section'||t==='div'||t==='figure'||t==='span'||t==='body'||t==='ul'){for(const c of children(n))walk(c);return;}
  if(t==='br')return;if(n.tagName&&ct)throw fail(422,'רכיב דוח אינו נתמך ב-PDF');
 }
 walk(body);return result;
}
async function render(html){
 const items=blocks(html),d=new PDFDocument({size:'A4',margin:48,autoFirstPage:false,bufferPages:true,compress:true,info:{Title:'MATRIX · BSD',Author:'BSD נדל״ן'}});const chunks=[];let bytes=0,large=false;
 const done=new Promise((resolve,reject)=>{d.on('data',b=>{bytes+=b.length;if(bytes<=MAX_PDF)chunks.push(b);else large=true});d.on('error',reject);d.on('end',()=>large?reject(fail(422,'ה-PDF גדול מדי')):resolve(Buffer.concat(chunks)))});
 d.registerFont('regular',path.join(root,'DejaVuSans.ttf'));d.registerFont('bold',path.join(root,'DejaVuSans-Bold.ttf'));
 let y=48,pages=0; const margin=48,W=595.28-2*margin,BOTTOM=841.89-52,chapterPages=new Map(),tocPositions=[];
 const font=(size,bold=false)=>d.font(bold?'bold':'regular').fontSize(size);
 const width=s=>runs(s).reduce((n,r)=>n+d.widthOfString(r),0);
 function page(){if(++pages>MAX_PAGES)throw fail(422,'הדוח ארוך מדי להפקה');d.addPage();y=48;if(pages>1){font(10,true);line('BSD נדל״ן | MATRIX',margin,y,W,'#151515');y+=16;d.moveTo(margin,y).lineTo(margin+W,y).lineWidth(0.8).stroke('#b68a29');y+=9;}d.fillColor('#151515');}
 function ensure(h){if(y+h>BOTTOM)page();}
 function line(s,x,yy,w,color='#10261e'){const rr=runs(s),tw=rr.reduce((n,r)=>n+d.widthOfString(r),0);let xx=x+w-tw;d.fillColor(color);for(const r of rr){d.text(r,xx,yy,{lineBreak:false,features:['kern']});xx+=d.widthOfString(r);}}
 function wrap(s,w){const words=clean(s).split(' '),out=[];let ln='';for(let word of words){if(!word)continue;if(width(word)>w){if(ln){out.push(ln);ln='';}let part='';for(const ch of Array.from(word)){if(part&&width(part+ch)>w){out.push(part);part='';}part+=ch;}ln=part;continue;}const next=ln?ln+' '+word:word;if(ln&&width(next)>w){out.push(ln);ln=word;}else ln=next;}if(ln)out.push(ln);return out.length?out:[''];}
 function para(s,{size=11,bold=false,warn=false,heading=false}={}){font(size,bold);const pad=warn?6:0,lh=size*1.48,ls=wrap(s,W-pad*2);if(heading)ensure(lh*ls.length+30);for(const l of ls){ensure(lh+pad*2);font(size,bold);if(warn)d.rect(margin,y,W,lh+2*pad).fill('#f5e9ca');line(l,margin+pad,y+pad,W-2*pad);y+=lh+2*pad;}if(heading){d.moveTo(margin,y+2).lineTo(margin+W,y+2).lineWidth(1).stroke('#b8954a');y+=8;}y+=5;}
 function table(rows){const cols=rows[0].cells.length;if(!cols||rows.some(r=>r.cells.length!==cols))throw fail(422,'מבנה טבלה לא נתמך');const header=rows[0].head?rows[0].cells:null;
 // Wide source tables become labelled records, preserving all values without tiny fonts.
 if(cols>6){for(const row of rows.filter(r=>!r.head)){for(let i=0;i<cols;i++)para((header?.[i]||String(i+1))+': '+row.cells[i],{size:10});y+=8;}return;}
 const ws=cols===2?[W*.45,W*.55]:Array(cols).fill(W/cols),size=cols>4?9.5:10,pad=4,lh=size*1.4;
 function row(r){font(size,r.head);const ls=r.cells.map((c,i)=>wrap(c,ws[i]-pad*2));const count=Math.max(...ls.map(x=>x.length));const whole=count*lh+pad*2;if(whole<=BOTTOM-60&&y+whole>BOTTOM){page();if(header&&!r.head)row(rows[0]);font(size,r.head);}for(let start=0;start<count;){const max=Math.max(1,Math.floor((BOTTOM-y-pad*2)/lh)),take=Math.min(count-start,max),h=take*lh+pad*2;if(y+h>BOTTOM){page();continue;}let right=margin+W;for(let i=0;i<cols;i++){const xx=right-ws[i];d.rect(xx,y,ws[i],h).fillAndStroke(r.head?'#e8ecdf':'#ffffff','#b7c4b9');font(size,r.head);ls[i].slice(start,start+take).forEach((ln,j)=>line(ln,xx+pad,y+pad+j*lh,ws[i]-2*pad));right=xx;}y+=h;start+=take;if(start<count)page();}}
 for(const r of rows){if(y+lh*2+pad*2>BOTTOM){page();if(header&&!r.head)row(rows[0]);}row(r);}y+=8;}
 try{page();for(const it of items){if(it.type==='pageBreak'){if(y>80||pages===1)page();if(it.chapter)chapterPages.set(it.chapter,pages);continue;}if(it.type==='chapterMarker'){ensure(90);chapterPages.set(it.chapter,pages);continue;}if(it.type==='table'){table(it.rows);continue;}if(it.type==='bar'){ensure(14);d.rect(margin,y,W,8).fillAndStroke('#eeeeee','#aab7ac');d.rect(margin+W-W*it.fraction,y,W*it.fraction,8).fill(it.negative?'#8e3030':'#846525');y+=14;continue;}if(it.type==='image'||it.type==='figure'){const im=d.openImage(it.data);if(im.width*im.height>4_000_000)throw fail(422,'תמונה גדולה מדי');const w=Math.min(W,it.data.equals(fs.readFileSync(path.join(root,'estate-wide.png')))?190:W,im.width),h=w*im.height/im.width;let captionHeight=0;if(it.caption){font(10);captionHeight=wrap(it.caption,W).length*15+10;}const scale=Math.min(1,(it.type==='figure'?Math.max(160,530-captionHeight):350)/h);ensure(h*scale+8+captionHeight);d.image(im,margin+W-w*scale,y,{width:w*scale,height:h*scale});y+=h*scale+8;if(it.caption)para(it.caption,{size:10});continue;}if(it.tocEntry){font(11);const height=wrap(it.text,W-45).length*17+5;ensure(height);tocPositions.push({entry:it.tocEntry,page:pages,y});}para(it.text,{size:it.type==='h1'?20:it.type==='h2'?15:it.type==='small'?10:11,bold:['h1','h2','h3','strong','footer'].includes(it.type),warn:it.type==='warn',heading:['h1','h2','h3'].includes(it.type)});}
  for(let i=0;i<pages;i++){d.switchToPage(i);font(9);d.moveTo(margin,802).lineTo(margin+W,802).lineWidth(.7).stroke('#b68a29');d.fillColor('#3a342b').text('MATRIX | BSD',margin,809,{lineBreak:false});font(9);line('עמוד '+(i+1)+' מתוך '+pages,margin,809,W,'#3a342b');}
  for(const t of tocPositions){const found=chapterPages.get(t.entry);if(!found)continue;d.switchToPage(t.page-1);font(10,true);d.fillColor('#3a342b').text(String(found),margin,t.y,{lineBreak:false});}
  d.end();return await done;}catch(e){d.destroy();void done.catch(()=>{});throw e;}
}
module.exports={render,blocks,runs};
