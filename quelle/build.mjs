import fs from 'fs'; import zlib from 'zlib'; import {createHash} from 'crypto'; import {unzipSync,strFromU8} from 'fflate';
import mod from 'verovio/wasm-hum'; import {VerovioToolkit} from 'verovio/esm';
const rd=f=>fs.readFileSync('src/'+f,'utf8'), want=JSON.parse(rd('sums.json'));
for(const[f,h]of Object.entries(want)){if(f=='L')continue;const g=createHash('sha1').update(rd(f)).digest('hex');console.log(f,g==h?'ok':'ABWEICHUNG '+g);if(g!=h){process.exitCode=1;rd(f).split('\n').forEach((l,i)=>{if(createHash('sha1').update(l).digest('hex').slice(0,2)!=want.L[f].substr(i*2,2))console.log(f,'Zeile',i+1,l.slice(0,90))})}}
if(process.exitCode)process.exit(1);
const G='https://raw.githubusercontent.com/',C=G+'craigsapp/',M=G+'musetrainer/library/master/scores/',B='Ludwig van Beethoven',H='Frédéric Chopin',W='Wolfgang Amadeus Mozart',Sa='C. S. Sapp',Mt='MuseTrainer';
const P=[['mond1','Mondscheinsonate, 1. Satz',B,3,54,C+'beethoven-piano-sonatas/master/kern/sonata14-1.krn',1,'C. S. Sapp (Durand 1915); Fingersätze nach Winterberger 1908 via Mutopia, CC BY-SA 2.5'],
['mond2','Mondscheinsonate, 2. Satz',B,3,168,C+'beethoven-piano-sonatas/master/kern/sonata14-2.krn',0,Sa],['mond3','Mondscheinsonate, 3. Satz',B,5,154,C+'beethoven-piano-sonatas/master/kern/sonata14-3.krn',0,Sa],
['ode','Ode an die Freude (leicht)',B,1,100,M+'Ode_to_Joy_Easy_variation.mxl',0,Mt],['menuett','Menuett in G','Christian Petzold (aus Bachs Notenbüchlein)',1,120,M+'Bach_Minuet_in_G_Major_BWV_Anh._114.mxl',0,Mt],
['praeludium','Präludium in C, BWV 846','Johann Sebastian Bach',2,66,M+'Prelude_I_in_C_major_BWV_846_-_Well_Tempered_Clavier_First_Book.mxl',0,Mt],['gymno','Gymnopédie Nr. 1','Erik Satie',2,66,M+'Gymnopdie_No._1__Satie.mxl',0,Mt],
['chop4','Prélude e-Moll, op. 28 Nr. 4',H,2,56,M+'Prlude_Opus_28_No._4_in_E_Minor__Chopin.mxl',0,Mt],['chop7','Prélude A-Dur, op. 28 Nr. 7',H,2,84,C+'chopin-preludes/master/kern/prelude28-07.krn',0,Sa],
['elise','Für Elise',B,3,62,M+'Fur_Elise_fingered.mxl',0,Mt],['chop20','Prélude c-Moll, op. 28 Nr. 20',H,3,46,C+'chopin-preludes/master/kern/prelude28-20.krn',0,Sa],['walzer','Walzer a-Moll, B. 150',H,3,120,M+'Waltz_in_A_MinorChopin.mxl',0,Mt],
['k545','Sonate C-Dur KV 545, 1. Satz',W,3,126,M+'Mozart_-_Piano_Sonata_No._16_-_Allegro.mxl',0,Mt],['entertainer','The Entertainer','Scott Joplin',4,80,C+'joplin/master/kern/entertainer.krn',0,Sa],['path2','Pathétique, 2. Satz',B,4,54,C+'beethoven-piano-sonatas/master/kern/sonata08-2.krn',0,Sa],
['turca','Türkischer Marsch',W,4,120,M+'WA_Mozart_Marche_Turque_Turkish_March_fingered.mxl',0,Mt],['noct92','Nocturne Es-Dur, op. 9 Nr. 2',H,4,66,M+'Chopin_-_Nocturne_Op_9_No_2_E_Flat_Major.mxl',0,Mt],['noct20','Nocturne cis-Moll, B. 49',H,4,58,M+'Nocturne_No._20_in_C_Minor.mxl',0,Mt],['maple','Maple Leaf Rag','Scott Joplin',5,84,C+'joplin/master/kern/mapleleaf.krn',0,Sa]];
const V=await mod(), out=[];
for(const[id,t,c,l,b,u,ped,q]of P){ const r=await fetch(u);if(!r.ok)throw Error(u+' '+r.status); const tk=new VerovioToolkit(V);tk.setOptions({breaks:'none',footer:'none',header:'none',expandNever:true}); let d;
  if(u.endsWith('mxl')){const z=unzipSync(new Uint8Array(await r.arrayBuffer()));d=strFromU8(z[Object.keys(z).find(n=>n.endsWith('xml')&&!n.includes('META'))])} else d=await r.text();
  if(id=='mond1'){const a=d.indexOf('\n=12\t'),e=d.indexOf('\n=13\t'),x='4BBB 4BB\t.\t12GL\t.\n.\t.\t12c\t.',s=d.slice(a,e);if(s.split(x).length!=2)throw Error('Takt 12');d=d.slice(0,a)+s.replace(x,x.replace('12c','12B'))+d.slice(e)}
  if(id=='praeludium'){const p=d.split(/(?=<measure )/),h=p.shift();p.splice(25,0,p[28]);d=h+p.map((m,i)=>m.replace(/number="\d+"/,`number="${i+1}"`)).join('')}
  if(!tk.loadData(d))throw Error(id); tk.renderToSVG(1); let mei=tk.getMEI(),nm=0,st=0,n=0;const ix={};
  for(const e of tk.renderToTimemap({includeMeasures:true})){if(e.measureOn){nm++;st=e.qstamp} for(const i of e.on||[]){n++;if(id=='mond1')ix[[nm,Math.round((e.qstamp-st)*3),tk.getMIDIValuesForElement(i).pitch]]??=i}}
  if(id=='mond1'){const F={};let k=0;for(const L of rd('fing.txt').trim().split('\n')){const[m,...v]=L.split(' ');F[m]=v.map(x=>{const[o,p,f]=x.split('.'),i=ix[[+m,+o,+p]];if(!i)throw Error('Finger '+m+' '+x);k++;return`<fing startid="#${i}" place="${f.endsWith('b')?'below':'above'}">${[...f.replace('b','')].join('–')}</fing>`}).join('')} let m=0;mei=mei.replace(/<\/measure>/g,x=>(F[++m]||'')+x);console.log('Fingersätze',k)}
  mei=mei.replace(/<pgHead[^]*?<\/pgHead>|<pgFoot[^]*?<\/pgFoot>|<extMeta[^]*?<\/extMeta>/g,'').replace(/>\s+</g,'><'); console.log(id,nm,n); out.push({id,t,c,l,b,ped,q,nm,mei:zlib.gzipSync(mei,{level:9}).toString('base64')}) }
const N='node_modules/',b64=f=>fs.readFileSync(N+f).toString('base64'), css=rd('app.css').replace('BODONI64',()=>b64('@fontsource-variable/bodoni-moda/files/bodoni-moda-latin-wght-normal.woff2')).replace('FIGTREE64',()=>b64('@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2')), vr=zlib.gzipSync(fs.readFileSync(N+'verovio/dist/verovio-toolkit-wasm.js'),{level:9}).toString('base64');
fs.mkdirSync('public',{recursive:true}); fs.writeFileSync('public/index.html',`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>Mondklavier</title><style>${css}</style></head><body>
${rd('body.html')}
<script type="application/json" id="songs-data">${JSON.stringify(out).replace(/</g,'\\u003c')}</script><script type="text/plain" id="vrv">${vr}</script>
<script>${rd('app.js')}</script>
</body></html>`); console.log('fertig',fs.statSync('public/index.html').size);
