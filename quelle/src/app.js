{
'use strict';
const $=i=>document.getElementById(i), esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const NN=['C','Cis','D','Es','E','F','Fis','G','As','A','B','H'], BLK=[1,3,6,8,10], isB=p=>BLK.includes(p%12);
const LV=['','Einstieg','Leicht','Mittel','Schwer','Sehr schwer'];
/* ---------- Speicher ---------- */
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem('mk.'+k))??d}catch{return d}}, save=(k,v)=>{try{localStorage.setItem('mk.'+k,JSON.stringify(v))}catch{}};
const cfg=Object.assign({out:'auto',ch:0,lat:0,names:false,up:false,view:innerHeight<500?'sheet':'both',last:'mond1'},load('cfg',{})), saveCfg=()=>save('cfg',cfg);
const dkey=(d=new Date)=>d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();
const idb=()=>new Promise((r,j)=>{const q=indexedDB.open('mondklavier',1);q.onupgradeneeded=()=>q.result.createObjectStore('songs',{keyPath:'id'});q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
const dbDo=async(m,f)=>{const d=await idb();return new Promise((r,j)=>{const q=f(d.transaction('songs',m).objectStore('songs'));q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)})};
const gunzip=async b64=>{const u=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text()};
const SONGS=JSON.parse($('songs-data').textContent); let own=[];
const prog=id=>load('p.'+id,{bars:{},steps:{}});

/* ---------- Klang ---------- */
let ac, master; try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{} const bufs={}, live={};
function audio(){ if(!ac){ac=new AudioContext({latencyHint:'interactive'});master=ac.createDynamicsCompressor();const g=ac.createGain();g.gain.value=.7;master.connect(g).connect(ac.destination)} if(ac.state!='running')ac.resume(); return ac}
function pbuf(p){ const b=Math.round(p/3)*3; if(!bufs[b]){ const sr=ac.sampleRate,f=440*2**((b-69)/12),n=Math.floor(sr*Math.min(5,2+(96-b)/18)),d=new Float32Array(n);
  const inh=.00012*2**((b-60)/14), H=Math.min(14,Math.floor(sr*.42/f));
  for(let h=1;h<=H;h++){ const fh=f*h*Math.sqrt(1+inh*h*h),w=2*Math.PI*fh/sr,a=Math.abs(Math.sin(h*Math.PI/7.3))/h**1.15,dec=(.55+.03*h*h**.3)*(f/220)**.55/sr; let c=2*Math.cos(w),y1=Math.sin(-w),y2=Math.sin(-2*w),e=a,k=Math.exp(-dec*(1+h*.35)); 
    for(let i=0;i<n;i++){const y=c*y1-y2;y2=y1;y1=y;d[i]+=y*e;e*=k}}
  let m=0;for(let i=0;i<n;i++){const at=Math.min(1,i/(sr*.002));d[i]=(d[i]+(Math.random()-.5)*.25*Math.exp(-i/(sr*.006)))*at*Math.min(1,(n-i)/(sr*.1));m=Math.max(m,Math.abs(d[i]))}
  for(let i=0;i<n;i++)d[i]/=m; bufs[b]=ac.createBuffer(1,n,sr);bufs[b].copyToChannel(d,0)} return [bufs[b],2**((p-b)/12)]}
function synthOn(p,v,at){ audio();const t=at?ac.currentTime+Math.max(0,(at-performance.now())/1000):ac.currentTime,[b,r]=pbuf(p),s=ac.createBufferSource(),g=ac.createGain(),f=ac.createBiquadFilter();
  s.buffer=b;s.playbackRate.value=r;f.type='lowpass';f.frequency.value=600+v*70;g.gain.value=.42*(v/100)**1.6;s.connect(f).connect(g).connect(master);s.start(t);return{s,g}}
function synthOff(n,at,ped){ if(!n)return;const t=at?ac.currentTime+Math.max(0,(at-performance.now())/1000):ac.currentTime,r=ped?1.6:.22;n.g.gain.setTargetAtTime(0,t,r/3);n.s.stop(t+r*2.2)}
function click(hi,at){audio();const t=ac.currentTime+Math.max(0,(at-performance.now())/1000),o=ac.createOscillator(),g=ac.createGain();o.frequency.value=hi?1600:1050;g.gain.setValueAtTime(.25,t);g.gain.exponentialRampToValueAtTime(.001,t+.05);o.connect(g).connect(master);o.start(t);o.stop(t+.06)}

/* ---------- Verbindung ---------- */
const io={midi:null,ins:[],out:null,ble:null,bleC:null,mic:null,pedal:false,down:new Map};
const pianoOut=()=>cfg.out=='auto'&&(io.bleC||io.out);
function send(b,at){ if(io.bleC)bleSend(b,at); else io.out?.send(b,at&&at>performance.now()?at:undefined)}
function onMidi(d,ts){ const s=d[0]&0xf0; if(s==0x90&&d[2])noteOn(d[1],d[2],ts,'midi'); else if(s==0x80||s==0x90)noteOff(d[1]); else if(s==0xb0&&d[1]==64)io.pedal=d[2]>=64 }
/* Eingang: verschiedene Browser liefern Daten als Uint8Array, Array, DataView oder Objekt, teils mehrere Nachrichten am Stück */
const bytes=d=>{ if(d==null)return []; if(d instanceof ArrayBuffer)return [...new Uint8Array(d)]; if(ArrayBuffer.isView(d))return [...new Uint8Array(d.buffer,d.byteOffset,d.byteLength)]; if(typeof d=='string')return (d.match(/[0-9a-f]{2}/gi)||[]).map(x=>parseInt(x,16)); return Array.from(d.length!=null?d:Object.values(d),Number) };
const seen=new WeakSet; let lastSig='',lastT=0,sigN=0;
function recv(e){ if(!e||typeof e=='object'&&seen.has(e))return; if(typeof e=='object')seen.add(e); const b=bytes(e.data??e.detail?.data??e.detail),n=performance.now(); if(!b.length||b[0]>=0xf8)return; const sig=b.join(); if(sig==lastSig&&n-lastT<4)return; lastSig=sig;lastT=n;sigN++;
  const x=e.receivedTime||e.timeStamp,t=x&&Math.abs(n-x)<400?x:n; let st=0; for(let i=0;i<b.length;){ if(b[i]>=0x80){st=b[i++]; if(st>=0xf0){ if(st<0xf8)while(i<b.length&&b[i]<0x80)i++; st=0; continue }} if(!st){i++;continue} const l=(st&0xe0)==0xc0?1:2; if(i+l>b.length)break; onMidi([st,b[i],l==2?b[i+1]:0],t); i+=l } diag(b); if($('dc').open&&S.dcn&&(b[0]&0xf0)==0x90&&b[2]){S.dcn=0;setTimeout(()=>$('dc').open&&$('dc').close(),1100)} }
function diag(b){ const e=$('sig'); if(!e)return; const on=b&&(b[0]&0xf0)==0x90&&b[2]; e.textContent=b?`Signal ${sigN}: ${on?NN[b[1]%12]+(Math.floor(b[1]/12)-1)+' gedrückt':'empfangen'} (${b.slice(0,6).join(' ')})`:io.ins.length?'Noch kein Tastensignal empfangen. Eingänge: '+io.ins.map(i=>i.name||'ohne Name').join(', '):'' }
const rank=n=>/fp-?\s?\d|roland|digital piano/i.test(n)?0:/through|iac|virtual|gs wavetable/i.test(n)?2:1;
const ports=m=>{const r=[];m?.forEach?.(p=>r.push(p));return r}; let scanning=false; const hooked=new WeakSet;
function scan(){ if(scanning||!io.midi)return; scanning=true; try{scan2()}finally{scanning=false} }
function scan2(){ const ins=ports(io.midi.inputs).filter(i=>i.state!='disconnected'&&rank(i.name||'')<2).sort((a,b)=>rank(a.name)-rank(b.name));
  for(const i of ins)if(!hooked.has(i)){hooked.add(i);try{i.onmidimessage=recv}catch{} try{i.addEventListener?.('midimessage',recv)}catch{} try{Promise.resolve(i.open?.()).catch(()=>{})}catch{}}
  io.ins=ins; if(ins.length&&!cfg.midi){cfg.midi=1;saveCfg()} io.out=ports(io.midi.outputs).filter(o=>o.state!='disconnected'&&rank(o.name||'')<2).sort((a,b)=>rank(a.name)-rank(b.name))[0]||null; stat()}
async function usb(quiet){ if(!navigator.requestMIDIAccess)return quiet||stat('Dieser Browser kann kein MIDI. Auf dem iPhone den Link in der App „Web MIDI Browser“ oder „MIDIWeb Browser“ öffnen, sonst Chrome oder Edge nehmen.');
  try{ const m=await navigator.requestMIDIAccess(); io.midi=m; try{m.onstatechange=scan}catch{} scan(); if(!sigN)diag(); if(!io.ins.length&&!quiet)stat('MIDI ist an, aber noch kein Klavier gefunden. Mit Kabel: Anschluss USB COMPUTER prüfen. Auf dem iPhone: das FP-60 zuerst im Bluetooth-MIDI-Menü der Browser-App verbinden, dann hier noch einmal tippen.')}
  catch(e){quiet||stat('MIDI wurde vom Browser nicht freigegeben. Links neben der Adresszeile kannst du MIDI-Geräte zulassen.')}}
const BS='03b80e5a-ede8-4b33-a751-6ce34ec4c700',BC='7772e5db-3868-4112-a1a9-f2669d106bf3';
function parseBle(v){ const out=[];let i=1,st=0;const n=v.length; while(i<n){ if(v[i]&0x80){i++; if(i<n&&v[i]&0x80){st=v[i];i++}} if(!st)break; if(st>=0xf0){ while(i<n&&!(v[i]&0x80))i++; st=0; continue } const l=(st&0xe0)==0xc0?1:2; if(i+l>n)break; out.push([st,v[i],l==2?v[i+1]:0]);i+=l} return out}
async function ble(){ if(!navigator.bluetooth)return stat('Auf dem iPhone verbindet die Browser-App das Klavier selbst: dort Bluetooth MIDI öffnen, FP-60 wählen, danach hier „MIDI verbinden“ tippen. Am Computer geht dieser Knopf in Chrome oder Edge.');
  try{ const d=await navigator.bluetooth.requestDevice({filters:[{services:[BS]},{namePrefix:'FP-60'},{namePrefix:'FP60'},{namePrefix:'Roland'}],optionalServices:[BS]}); stat('Verbinde mit '+d.name+' …');
    const c=await(await(await d.gatt.connect()).getPrimaryService(BS)).getCharacteristic(BC); await c.startNotifications();
    c.addEventListener('characteristicvaluechanged',e=>{const v=e.target.value,t=performance.now();for(const m of parseBle(new Uint8Array(v.buffer,v.byteOffset,v.byteLength)))onMidi(m,t)});
    d.addEventListener('gattserverdisconnected',()=>{io.ble=io.bleC=null;stat('Bluetooth-Verbindung getrennt.')}); io.ble=d;io.bleC=c;stat()}
  catch(e){ if(e.name!='NotFoundError')stat('Bluetooth hat nicht geklappt: '+e.message+'. Mit USB-Kabel geht es sicher.')}}
let bq=Promise.resolve(); function bleSend(b,at){ const go=()=>{const t=Math.floor(performance.now())&8191;bq=bq.then(()=>io.bleC?.writeValueWithoutResponse(new Uint8Array([0x80|t>>7,0x80|t&127,...b]))).catch(()=>{})}; const w=(at||0)-performance.now(); w>4?setTimeout(go,w):go()}
function stat(msg){ const n=io.ble?io.ble.name||'Klavier (Bluetooth)':io.ins[0]?.name||(io.mic?'Mikrofon hört zu':''); document.querySelectorAll('[data-conn]').forEach(b=>{b.classList.toggle('on',!!n);b.children[1].textContent=n||'Klavier verbinden'});
  $('cs').textContent=msg||(n?'Verbunden: '+n+'. Schlag eine Taste an, sie leuchtet unten auf.':'Noch nicht verbunden.'); $('cs').className=msg&&!n?'err':''; $('cm').textContent=io.mic?'Mikrofon aus':'Mikrofon nutzen'}

/* Mikrofon: prüft gezielt, ob die erwarteten Töne neu anklingen */
async function mic(){ if(io.mic){io.mic.getTracks().forEach(t=>t.stop());io.mic=null;return stat()}
  try{ io.mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}}) }catch(e){return stat('Kein Zugriff auf das Mikrofon.')}
  audio(); const a=ac.createAnalyser();a.fftSize=16384;a.smoothingTimeConstant=0;a.minDecibels=-120;ac.createMediaStreamSource(io.mic).connect(a);
  const db=new Float32Array(a.frequencyBinCount),hz=ac.sampleRate/a.fftSize,hist=new Map,last=new Map; stat();
  const pk=f=>{const c=f/hz,w=Math.max(.8,c*.014);let m=-120;for(let i=Math.floor(c-w);i<=Math.ceil(c+w);i++)if(db[i]>m)m=db[i];return m};
  const tick=()=>{ if(!io.mic)return; setTimeout(tick,22); if(S.state!='run'||S.mode=='demo')return hist.clear();
    a.getFloatFrequencyData(db); let fl=0,c=0;for(let i=Math.floor(80/hz);i<4000/hz;i+=3){fl+=db[i];c++} fl/=c; const now=performance.now();
    for(const p of wanted()){ const f=440*2**((p-69)/12),hs=p<48?[2,3,4]:p<72?[1,2,3]:[1,2]; let lo=99,av=0,own=0;for(const h of hs){const F=f*h*(1+.0002*h*h),v=pk(F);av+=v;lo=Math.min(lo,v);if(v>pk(F*1.0595)+1.5&&v>pk(F/1.0595)+1.5)own++} av/=hs.length;
      const q=hist.get(p)||[];q.push([now,av]);while(q[0][0]<now-300)q.shift();hist.set(p,q); const mn=Math.min(...q.map(x=>x[1]));
      if(own>=Math.min(2,hs.length)&&av>-72&&av>fl+17&&lo>fl+7&&av-mn>2.6&&now-(last.get(p)||0)>140){last.set(p,now);q.length=0;noteOn(p,70,now-70,'mic');setTimeout(()=>noteOff(p),160)} } }; tick()}

/* ---------- Stück laden ---------- */
let vrv; function toolkit(){ return vrv??=(async()=>{ const s=document.createElement('script');s.textContent=await gunzip($('vrv').textContent);document.head.append(s); if(!verovio.module.calledRun)await new Promise(r=>verovio.module.onRuntimeInitialized=r); return new verovio.toolkit() })() }
const vo=w=>({breaks:'auto',footer:'none',header:'none',expandNever:true,svgViewBox:true,scale:100,pageWidth:Math.round(w),pageHeight:60000,adjustPageHeight:true,pageMarginTop:60,pageMarginBottom:40,pageMarginLeft:60,pageMarginRight:60,spacingSystem:8,fingeringScale:.8,mnumInterval:0,transpose:'',lyricSize:4.5});
function parseMei(tk,mei){ const doc=new DOMParser().parseFromString(mei,'text/xml'),q=s=>[...doc.getElementsByTagName(s)],id=e=>e.getAttribute('xml:id'),ref=(e,a)=>(e.getAttribute(a)||'').slice(1);
  const el=new Map(q('note').map(n=>[id(n),n])), staves=Math.max(2,...q('staffDef').map(s=>+s.getAttribute('n')||1)), next=new Map, cont=new Set;
  for(const t of q('tie')){const a=ref(t,'startid'),b=ref(t,'endid');if(el.has(a)&&el.has(b)&&a!=b){next.set(a,b);cont.add(b)}}
  const fing=new Map; for(const f of q('fing')){const i=ref(f,'startid');if(i&&!fing.has(i))fing.set(i,f.textContent.trim())}
  const orn=new Set; for(const k of['trill','mordent','turn'])for(const t of q(k))orn.add(ref(t,'startid'));
  const mn=new Map(q('measure').map(m=>[id(m),m.getAttribute('n')])), ms=q('meterSig')[0]||q('scoreDef')[0], cnt=+(ms?.getAttribute('count')||ms?.getAttribute('meter.count')||4),unit=+(ms?.getAttribute('unit')||ms?.getAttribute('meter.unit')||4);
  const on=new Map,off=new Map,bars=[]; let end=0;
  for(const e of tk.renderToTimemap({includeMeasures:true})){ if(e.measureOn)bars.push({q:e.qstamp,n:mn.get(e.measureOn)}); for(const i of e.on||[])on.set(i,e.qstamp); for(const i of e.off||[])off.set(i,e.qstamp); end=Math.max(end,e.qstamp)}
  const notes=[]; for(const[i,qs]of on){ if(cont.has(i)||!el.has(i))continue; const n=el.get(i),ids=[i];let k=i;while(next.has(k)&&!ids.includes(next.get(k))){k=next.get(k);ids.push(k)}
    const par=n.closest('chord'),gr=!!(n.getAttribute('grace')||par?.getAttribute('grace')||n.closest('graceGrp')), st=+(n.closest('staff')?.getAttribute('n')||1);
    notes.push({ids,p:tk.getMIDIValuesForElement(i).pitch,q:qs,d:Math.max(.05,(off.get(k)??qs+.25)-qs),h:st>=staves?'L':'R',g:gr,f:fing.get(i)||fing.get(par&&id(par))||'',o:orn.has(i)||orn.has(par&&id(par))}) }
  return{notes,bars,end,beat:unit>=8?(cnt%3||cnt==3?4/unit:12/unit):1,cnt}}
function parseMidi(buf){ const v=new DataView(buf);let o=0;const u8=()=>v.getUint8(o++),u16=()=>(o+=2,v.getUint16(o-2)),u32=()=>(o+=4,v.getUint32(o-4)),vl=()=>{let r=0,b;do{b=u8();r=r<<7|b&127}while(b&128);return r};
  if(u32()!=0x4d546864)throw Error('keine MIDI-Datei'); const hl=u32();u16();const nt=u16(),div=u16();o+=hl-6; if(div&0x8000)throw Error('SMPTE-Zeitformat wird nicht unterstützt'); const trs=[];let bpm=0,cnt=4,unit=4,ts=0;
  for(let t=0;t<nt&&o<buf.byteLength-8;t++){ o+=4;const e=u32()+o;let at=0,st=0;const open={},ns=[]; while(o<e){ at+=vl();let b=v.getUint8(o);if(b&128){st=b;o++} const k=st&0xf0,ch=st&15;
      if(st==0xff){const ty=u8(),l=vl();if(ty==0x51&&!bpm)bpm=6e7/(v.getUint8(o)<<16|v.getUint16(o+1));if(ty==0x58&&!ts){ts=1;cnt=v.getUint8(o);unit=2**v.getUint8(o+1)}o+=l}
      else if(st>=0xf0){o+=vl()} else{const a=u8(),c=k==0xc0||k==0xd0?0:u8(); if(ch==9)continue; const key=ch*128+a; if(k==0x90&&c){(open[key]??=[]).push({p:a,q:at/div,ch})}else if((k==0x80||k==0x90)&&open[key]?.length){const n=open[key].shift();n.d=Math.max(.05,at/div-n.q);ns.push(n)}} }
    o=e; if(ns.length)trs.push(ns) }
  if(!trs.length)throw Error('keine Noten gefunden'); let gr=trs; if(gr.length==1){const by={};for(const n of gr[0])(by[n.ch]??=[]).push(n);gr=Object.values(by)}
  const avg=a=>a.reduce((s,n)=>s+n.p,0)/a.length; let notes;
  if(gr.length>1){gr.sort((a,b)=>avg(b)-avg(a));notes=gr.flatMap((g,i)=>g.map(n=>({...n,h:i==gr.length-1?'L':'R'})))} else notes=gr[0].map(n=>({...n,h:n.p<60?'L':'R'}));
  for(const n of notes){n.q=Math.round(n.q*48)/48;n.ids=[];n.f=''} const bl=cnt*4/unit,end=Math.max(...notes.map(n=>n.q+n.d)),bars=[];for(let q=0,i=1;q<end-.02;q+=bl)bars.push({q,n:String(i++)});
  return{data:{notes,bars,end,beat:unit>=8&&cnt%3==0&&cnt>3?12/unit:4/unit,cnt},bpm:Math.round(bpm||100)}}

/* ---------- Übungszustand ---------- */
const S={state:'stop',mode:'wait',hand:'B',pct:70,a:0,b:0,pos:0,song:null,groups:[],gi:0};
const MOON=[[1,5,'Nur die Triolen: Gis, Cis, E mit 1–3–5, leise und völlig gleichmäßig. Links Oktaven, weich gebunden.'],[5,10,'Oben beginnt die Melodie auf Gis, mit dem kleinen Finger. Sie singt, die Triolen darunter bleiben leiser.'],[10,15,'Der Klang wechselt nach e-Moll. Achte auf die Auflösungszeichen und die wandernden Bassoktaven.'],[15,23,'Die Melodie pendelt zwischen C, H und Ais. Bass und Melodie zuerst ohne Triolen spielen.'],[23,28,'Fis-Moll: Dasselbe Motiv wie am Anfang, jetzt auf Cis.'],[28,32,'Links liegt lange das tiefe Gis. Die rechte Hand steigt in Schritten auf.'],[32,37,'Gebrochene Akkorde über die ganze rechte Hand. Handgelenk mitführen, Fingersatz genau nehmen.'],[37,42,'Die Bewegung sinkt zurück zum Anfang. Mittelstimme hören: His, Dis, Cis.'],[42,46,'Reprise: wie ab Takt 5.'],[46,51,'Weiter nach E-Dur, danach zieht die Harmonie zurück nach cis-Moll.'],[51,55,'Melodie Cis, D, His. Der Daumen bleibt locker auf Cis.'],[55,60,'Letzte Steigerung und Schlusskadenz. Akkorde im Bass genau mit dem Pedal wechseln.'],[60,66,'Coda: Das Melodiemotiv liegt jetzt links auf Gis, rechts breite Figuren.'],[66,70,'Ausklingen lassen, die beiden Schlussakkorde ganz leise.']];
const STEPS=[['R','wait',60,'Rechts'],['L','wait',60,'Links'],['B','wait',60,'Beide'],['B','tempo',50,'50 %'],['B','tempo',75,'75 %'],['B','tempo',100,'100 %']];
const sections=()=>{const N=S.d.bars.length;if(S.song.id=='mond1')return MOON.map(([a,b,t])=>({a:a-1,b:Math.min(N,b-1)-1,t}));const r=[];for(let i=0;i<N;i+=8)r.push({a:i,b:Math.min(N,i+8)-1});if(r.length>1&&r.at(-1).b-r.at(-1).a<2){r.at(-2).b=r.at(-1).b;r.pop()}return r};
const barAt=q=>{let l=0,h=S.d.bars.length-1;while(l<h){const m=l+h+1>>1;S.d.bars[m].q<=q+1e-4?l=m:h=m-1}return l}, qA=()=>S.rg?S.rg[0]:S.d.bars[S.a].q, qB=()=>S.rg?S.rg[1]:S.d.bars[S.b+1]?.q??S.d.end, leave=()=>{if(S.pv){S.mode=S.pv;S.pv=0}S.rg=null;S.les=null;S.dst=null;S.hd=false;S.free=0}, qps=()=>S.song.b*S.pct/6000;
const mine=n=>S.mode!='demo'&&!n.g&&(S.hand=='B'||n.h==S.hand);
const DC={}; async function dataOf(s){ if(s.midi)return DC[s.id]=s.gen?structuredClone(s.midi):DC[s.id]||structuredClone(s.midi); if(DC[s.id])return DC[s.id];
  const tk=await toolkit();s.xml??=await gunzip(s.mei); if(!s.nn){let k=0;s.nn=1;s.xml=s.xml.replace(/<measure\b[^>]*>/g,m=>(k++,/\bn="/.test(m)?m.replace(/\bn="[^"]*"/,`n="${k}"`):m.replace('<measure',`<measure n="${k}"`))).replace(/<label\b[^>]*>[^<]*<\/label>|<labelAbbr\b[^>]*>[^<]*<\/labelAbbr>/g,'')} tk.setOptions(vo(2800)); if(!tk.loadData(s.xml))throw Error('Noten nicht lesbar'); const d=parseMei(tk,s.xml); d.notes.sort((a,b)=>a.q-b.q||a.p-b.p); return DC[s.id]=d }
async function open(id){ const s=typeof id=='object'?id:[...SONGS,...own].find(x=>x.id==id); if(!s)return; if(!s.gen){cfg.last=id;saveCfg()} leave();S.an=null; stop(); $('lib').hidden=true;$('play').hidden=false;insets();$('load').hidden=false;$('load').textContent='Noten werden gesetzt …';$('side').hidden=true;$('hint').hidden=true;opts(false);$('tt').textContent=s.t; await new Promise(r=>setTimeout(r,30));
  try{ S.d=await dataOf(s);
    S.d.notes.sort((a,b)=>a.q-b.q||a.p-b.p); if(!S.d.notes.length)throw Error('keine Noten enthalten') }catch(e){$('load').textContent='Dieses Stück lässt sich nicht öffnen: '+e.message;return}
  S.song=s;S.p=s.gen?{bars:{},steps:{}}:prog(id);S.a=0;S.b=S.d.bars.length-1;S.step=null; if(!s.gen)credit(); const nx=s.gen?null:nextStep(); let lo=108,hi=21;for(const n of S.d.notes){lo=Math.min(lo,n.p);hi=Math.max(hi,n.p)} S.lo=lo;S.hi=hi;
  render(); if(nx)applyStep(nx,true); else ui(),reset(); $('load').hidden=true; insets(); view(cfg.view); }
function render(){ const sh=$('sheet'); sh.innerHTML='<div id="cur" hidden></div>'; S.el=new Map; S.w=0; if(S.rd=!(land()&&!cfg.ln),!S.rd)return; if(S.song.midi){sh.insertAdjacentHTML('beforeend','<p class="nosheet">MIDI-Dateien enthalten kein Notenbild. Mit einer MusicXML-Datei siehst du hier die Noten.</p>');return}
  vrv.then(tk=>{ const w=sh.clientWidth||1000; S.w=w; tk.setOptions(vo(Math.max(1000,w*(innerHeight<500?2.75:w<700?1.9:1.75)))); tk.loadData(S.song.xml); let h='';for(let i=1;i<=tk.getPageCount();i++)h+=tk.renderToSVG(i); sh.insertAdjacentHTML('beforeend',h); for(const n of S.d.notes)for(const i of n.ids){const e=document.getElementById(i);if(e)S.el.set(i,e)} S.byId=new Map(S.d.notes.flatMap(n=>n.ids.map(i=>[i,n]))); S.cg=-1; mark() }) }
function reset(q){ const a=qA(),b=qB(); S.pos=q??a; S.full=S.pos<=a+.01; S.sess={ok:0,tot:0,extra:0,dev:[],bars:{}}; S.rec=[]; S.takeStart=0;
  const g=[]; for(const n of S.d.notes){ n.s=0;n.pl=false; if(n.q<a-1e-4||n.q>=b-1e-4)continue; if(n.q<S.pos-1e-4){n.s=9;n.pl=true;continue} if(mine(n)){ const l=g.at(-1); if(l&&Math.abs(l.q-n.q)<.02)l.n.push(n); else g.push({q:n.q,n:[n],left:null,bad:0})} }
  for(const x of g)x.left=new Set(x.n.map(n=>n.p)); S.groups=g;S.gi=0;S.ci=null;S.beat=Math.ceil((S.pos-1e-4)/S.d.beat); mark(); }
const curBars=k=>S.sess.bars[k]??={ok:0,tot:0};
function wanted(){ const r=new Set; if(S.mode=='wait'){for(const p of S.groups[S.gi]?.left||[])r.add(p)} else for(const g of S.groups){if(g.q>S.pos+.35*qps())break;if(g.q>S.pos-.4*qps())for(const n of g.n)if(!n.s)r.add(n.p)} return r}
const near=p=>S.d.notes.some(n=>Math.abs(n.q-S.pos)<1.1&&(n.g&&n.p==p||n.o&&Math.abs(n.p-p)<=2));
const hk=(p,o)=>document.querySelector(`#hk [data-p="${p}"]`)?.setAttribute('fill',o?'#ffd06b':isB(p)?'#0e1a33':'#f8f5f0');
function noteOn(p,v,ts,src){ if(p==21&&src=='midi'&&S.state=='run'&&S.mode!='demo'&&S.lo>21)return pause(); if(p==21&&src=='midi'&&S.pv)return preview(); if(p==21&&src=='midi'&&S.state!='run'&&!$('dc').open){ const m=$('dr').open?$('dr').querySelector('.main'):$('play').hidden?$('goD'):$('pl'); if(m){m.click();return} }
  io.down.set(p,{v,c:'plain'}); hk(p,1); if(src!='midi'&&src!='mic'||(src=='midi'&&cfg.out=='pc'&&cfg.thru)){synthOff(live[p]);live[p]=synthOn(p,v)}
  if($('dc').open||S.state!='run'||S.mode=='demo')return; S.rec.push([ts,p,v,1]); S.active=ts; const d=io.down.get(p);
  if(S.mode=='wait'){ let g=S.groups[S.gi]; if(!g)return; if(g.left.has(p)){hit(g,p,d); if(!g.left.size)advance()} else { const nx=S.groups[S.gi+1]; if(g.n.some(n=>n.p==p)||near(p))return; if(g.left.size&&g.left.size<g.n.length&&nx?.left.has(p)&&nx.q-g.q<.2){hit(nx,p,d);return} d.c='bad';g.bad++;(g.eh??=new Set).add(errHand(g,p));S.combo=0;S.sess.extra++;S.msg=[p,performance.now()] } }
  else{ if(S.ci!=null)return; const q=S.pos-(performance.now()-ts+cfg.lat)/1000*qps(),win=.26*qps(); let best,bg; for(const g of S.groups){ if(g.q>q+win)break; if(g.q<q-win)continue; for(const n of g.n)if(!n.s&&n.p==p&&(!best||Math.abs(n.q-q)<Math.abs(best.q-q))){best=n;bg=g} }
    if(best){const dvv=(q-best.q)/qps()*1000;S.sess.dev.push(dvv);if(Math.abs(dvv)<45)best.pf=1;hit(bg,p,d);curBars(barAt(bg.q)).ok++;S.sess.ok++} else if(!near(p)&&src!='mic'){d.c='bad';S.combo=0;S.sess.extra++;curBars(barAt(q)).tot++;S.msg=[p,performance.now()]} } }
function hit(g,p,d){ g.left.delete(p); for(const n of g.n)if(n.p==p){n.s=1;n.v=d.v;d.c=n.h;spark(p,n.h,n.pf?'Perfekt':'');n.pf=0} S.dirty=1 }
function noteOff(p){ io.down.delete(p); hk(p,0); if(live[p]){synthOff(live[p]);live[p]=null} if(S.state=='run')S.rec.push([performance.now(),p,0,0]) }
function advance(){ const g=S.groups[S.gi]; if(S.hd&&!g.bad&&performance.now()-(S.adv||S.st0)>4000)g.bad=1; const k=curBars(barAt(g.q)); k.tot++;S.sess.tot++; {const t=performance.now(),pg=S.groups[S.gi-1],nom=pg?(g.q-pg.q)/qps()*1000:0,ra=S.adv&&nom>30&&t-S.adv<15000?clamp((t-S.adv)/nom,.2,6):null;S.adv=t;if(ra!=null)(S.sess.rt??=[]).push(ra);track(g,g.bad>0,ra)} if(!g.bad){k.ok++;S.sess.ok++} for(const n of S.d.notes)if(!n.pl&&!mine(n)&&n.q<=g.q+.001&&n.q>=qA()-.001)sound(n,0); S.pos=Math.max(S.pos,g.q);S.gi++; while(S.groups[S.gi]&&!S.groups[S.gi].left.size)advance(); if(S.gi>=S.groups.length)S.tail=performance.now()+700; mark() }
/* Begleitstimme / Vorspiel */
const offs=[]; function sound(n,at){ n.pl=true; if(io.mic&&S.mode!='demo')return; const v=n.h=='R'?66:54,vel=S.mode=='demo'?v+(n.d>=.5&&n.h=='R'?12:0):52,end=(at||performance.now())+n.d/qps()*940,ped=S.song.ped&&S.mode=='demo';
  if(pianoOut()){send([0x90|cfg.ch,n.p,vel],at);offs.push([end,()=>send([0x80|cfg.ch,n.p,0])])} else{const h=synthOn(n.p,vel,at);offs.push([end,()=>synthOff(h,0,ped)])} offs.sort((a,b)=>a[0]-b[0]); if(S.mode=='demo'){offs.push([end,()=>io.down.get(n.p)?.demo==n&&io.down.delete(n.p)]);setTimeout(()=>{if(S.state=='run')io.down.set(n.p,{v:vel,c:n.h,demo:n})},Math.max(0,(at||0)-performance.now()))} }
function pedal(on){ if(pianoOut())send([0xb0|cfg.ch,64,on?127:0]) }
function hush(){ while(offs.length)offs.shift()[1](); pedal(false); for(const[k,v]of io.down)if(v.demo)io.down.delete(k) }
function start(){ audio();opts(false);$('hint').hidden=true; if(S.pos>=qB()-.01||S.state=='stop')reset(S.pos>qA()+.01&&S.pos<qB()-.01?S.pos:undefined); S.state='run';S.adv=0;S.st0=performance.now();if(S.pos<=qA()+.01)S.combo=0;S.lt=performance.now();S.tail=0; if(S.mode=='tempo'&&S.ci==null){const n=Math.max(2,Math.round((S.d.bars[1]?.q-S.d.bars[0].q||4)/S.d.beat));const m=n<3?n*2:n;S.cn=n;S.ci=-m*S.d.beat;S.cb=-m} ui() }
function pause(){ if(S.state=='run'){S.state='pause';hush();ui()} }
function stop(){ if(S.state!='stop'){S.state='stop';hush()} }
function finish(){ const ss=S.sess; for(const g of S.groups)if(S.mode=='tempo')for(const p of g.left)curBars(barAt(g.q)); 
  if(S.pv){stop();hush();S.mode=S.pv;S.pv=0;S.pos=qA();reset();ui();return}
  if(S.mode=='demo'){stop();hush();if($('lp').checked){reset(qA());start()}else{S.pos=qA();reset();ui()}return}
  if(S.free){S.lastRec=S.rec;stop();S.pos=qA();reset();ui();dlg('<h3>Schön gespielt</h3><p>Ohne Wertung, einfach Musik.</p>',[['free','Noch einmal',1],['hear','Aufnahme anhören'],['lib','Zur Startseite']]);return}
  const acc=S.mode=='wait'?ss.ok/(ss.tot||1):ss.ok/((ss.tot+ss.extra)||1); if(!S.rg&&!S.song.gen)for(const[k,b]of Object.entries(ss.bars)){const v=b.tot?Math.min(1,b.ok/b.tot):0,o=S.p.bars[k],w=S.mode=='tempo'?1:.7;S.p.bars[k]=+(o==null?v*w*.6:o*.55+v*w*.45).toFixed(3)}
  let done=false; if(acc>=.9&&S.full){const w=S.step||planStep();if(w){S.p.steps[w.k]=1;below();done=true}} if(S.wk&&acc>=.9){S.wk=0;$('lp').checked=false} if(!S.song.gen)save('p.'+S.song.id,S.p); S.lastRec=S.rec; stop(); map(); plan();
  if($('lp').checked&&!done&&!S.les&&!S.ses){ if(cfg.up&&acc>=.98&&S.mode=='tempo'&&S.pct<120){S.pct+=5} flash(Math.round(acc*100)+' % richtig'); {const A=after(acc);if(A.found.length)flash2('Trainer: neue Lektion „'+A.found[0].t+'“')} reset(qA()); setTimeout(()=>{if(S.state=='stop'&&!$('dr').open)start()},900); ui(); return }
  result(acc,done); S.pos=qA();reset();ui() }
function replay(b){ const r=S.lastRec||[]; if(!r.length){b.textContent='Nichts aufgenommen';return} audio(); const t0=r[0][0],n0=performance.now()+100,on={}; for(const[t,p,v,o]of r)setTimeout(()=>{ if(!$('dr').open)return; if(pianoOut())send([(o?0x90:0x80)|cfg.ch,p,v]); else if(o)on[p]=synthOn(p,v); else synthOff(on[p]) },t-t0+100) }
let ft; function flash(t){ $('hint').textContent=t;$('hint').hidden=false;clearTimeout(ft);ft=setTimeout(()=>$('hint').hidden=true,1800) }

/* ---------- Lernplan ---------- */
const stepsOf=()=>sections().flatMap((s,i)=>STEPS.map((x,j)=>({k:i+'.'+j,a:s.a,b:s.b,h:x[0],m:x[1],p:x[2],t:x[3],i,j}))); 
/* passt der freie Durchgang zu einem Schritt im Lernplan, zählt er dafür */
function planStep(){ if(S.les||S.ses||S.rg||S.free||S.song.gen)return null; const m=stepsOf().filter(x=>x.a==S.a&&x.b==S.b&&x.h==S.hand&&x.m==S.mode&&(x.m=='wait'||S.pct>=x.p)); return m.find(x=>!S.p.steps[x.k])||m.at(-1) }
/* beide Hände zusammen geschafft: die leichteren Schritte davor gelten mit */
function below(){ for(const k of Object.keys(S.p.steps)){const[i,j]=k.split('.');if(+j>=2)for(let x=0;x<+j;x++)S.p.steps[i+'.'+x]=1} }
/* frühere Durchgänge nachträglich anrechnen */
function credit(){ const rs=T.runs.filter(r=>r.s==S.song.id&&r.acc>=.9); let n=0; if(rs.length)for(const x of stepsOf()){ if(S.p.steps[x.k])continue; const a=S.d.bars[x.a].q,b=S.d.bars[x.b+1]?.q??S.d.end; if(rs.some(r=>r.h==x.h&&r.m==x.m&&Math.abs(r.a-a)<.05&&Math.abs(r.b-b)<.05&&(r.m=='wait'||r.p>=x.p))){S.p.steps[x.k]=1;n++} } below(); if(n)save('p.'+S.song.id,S.p) }
function nextStep(){ return stepsOf().find(x=>!S.p.steps[x.k]&&hasHand(x)) }
const hasHand=x=>{const lo=S.d.bars[x.a].q,hi=S.d.bars[x.b+1]?.q??S.d.end;const f=S.d.notes.filter(n=>n.q>=lo&&n.q<hi&&!n.g);return x.h=='B'?f.length:f.some(n=>n.h==x.h)};
function applyStep(x,quiet){ stop();leave();S.wk=0;$('lp').checked=false;S.step=x;S.a=x.a;S.b=x.b;S.hand=x.h;S.mode=x.m;S.pct=x.p;S.started=true;reset(qA());ui();plan();if(!quiet)$('side').hidden=true;const t=sections()[x.i].t;if(t)flash2(t) }
function flash2(t){flash(t);clearTimeout(ft);ft=setTimeout(()=>$('hint').hidden=true,9000)}
function plan(){ if($('side').hidden||$('side').dataset.k=='t')return; const nx=nextStep(),done=Object.keys(S.p.steps).length,all=stepsOf().filter(hasHand).length;
  $('side').innerHTML=`<div class="top"><h3>Lernplan</h3><button id="sx">Schließen</button></div><p>${done} von ${all} Schritten geschafft. Ein Schritt zählt ab 90 % richtigen Tönen.</p>${nx?`<button class="main" data-k="${nx.k}">Weiter mit Takt ${nx.a+1}–${nx.b+1}, ${nx.t}</button>`:'<p>Alles geschafft. Jetzt das ganze Stück im Tempo.</p>'} <button id="sw">Ganzes Stück</button><ol>${sections().map((s,i)=>`<li><b>Takt ${s.a+1}–${s.b+1}</b>${s.t?`<p>${s.t}</p>`:''}<div class="st">${STEPS.map((x,j)=>{const k=i+'.'+j,o={a:s.a,b:s.b,h:x[0]};return hasHand(o)?`<button data-k="${k}" class="${S.p.steps[k]?'ok':nx?.k==k?'nx':''}">${x[3]}</button>`:''}).join('')}</div></li>`).join('')}</ol><p style="color:var(--mut);font-size:14px">Noten: ${esc(S.song.q||'eigene Datei')}</p>` }
$('side').onclick=e=>{ const k=e.target.dataset?.k; if(e.target.id=='sx')$('side').hidden=true; if(e.target.id=='sw'){stop();leave();S.step=null;S.a=0;S.b=S.d.bars.length-1;S.hand='B';reset(qA());ui();$('side').hidden=true} if(k)applyStep(stepsOf().find(x=>x.k==k)) };

/* ---------- Querformat am Handy ---------- */
const land=()=>innerHeight<500&&innerWidth>innerHeight;
function insets(){ const p=$('probe'),g=getComputedStyle(p),l=parseFloat(g.paddingLeft)||0,rr=parseFloat(g.paddingRight)||0,o=window.orientation??screen.orientation?.angle; let L=l,R=rr;
  if(land()){ if(!l&&!rr&&/iPhone/.test(navigator.userAgent)&&innerWidth/innerHeight>2)L=R=59; if(o==90)R=Math.min(R,14); else if(o==-90||o==270)L=Math.min(L,14) } const st=$('play').style; st.setProperty('--sl',L+'px');st.setProperty('--sr',R+'px') }
let wasLand; function relayout(){ insets(); const n=land(); if(n!=wasLand){wasLand=n;document.body.classList.toggle('land',n);opts(false)} if(S.d)view(cfg.view) }
function opts(o){ $('play').classList.toggle('opt',o); if(o)$('hint').hidden=true; $('fop').textContent=o?'Fertig':'Optionen'; if(o)pause() }
document.addEventListener('visibilitychange',()=>{if(!document.hidden){wake=null;if(S.state=='run'||S.ses)awake(true)}});
$('fop').onclick=()=>opts(!$('play').classList.contains('opt')); $('scrim').onclick=()=>opts(false); $('fpl').onclick=()=>$('pl').click(); $('fno').onclick=()=>{cfg.ln=!cfg.ln;saveCfg();view(cfg.view)};
addEventListener('resize',()=>{relayout();setTimeout(relayout,350)});
let wake; const awake=async on=>{try{ if(on&&!wake)wake=await navigator.wakeLock?.request('screen'); if(!on){wake?.release();wake=null} }catch{wake=null}};

/* ---------- Oberfläche Üben ---------- */
function ui(){ const rn=S.state=='run'; $('fpv').textContent=S.pv?'Stopp':'Anhören';$('fpl').textContent=rn?'Pause':S.state=='pause'?'Weiter':'Start'; $('play').classList.toggle('running',rn);$('play').classList.toggle('pv',!!S.pv); awake(rn||!!S.ses); if(S.d)$('fst').textContent=S.free?'Einfach spielen':S.dst?`Schritt ${S.dst.i+1} von ${S.dst.n} · ${S.dst.t}`:S.les?S.les.t+' · Stufe '+(Math.min(S.les.st,S.les.sg.length-1)+1)+' von '+S.les.sg.length:`Takt ${S.a+1}–${S.b+1} · ${{L:'Links',R:'Rechts',B:'Beide'}[S.hand]} · ${{wait:'Warten',tempo:'Im Tempo '+S.pct+' %',demo:'Vorspielen'}[S.mode]}`; $('pl').textContent=S.state=='run'?'Pause':S.state=='pause'?'Weiter':'Start'; for(const[i,v]of[['md',S.mode],['hd',S.hand],['vw',cfg.view]])for(const b of $(i).children)b.setAttribute('aria-pressed',b.dataset.v==v);
  $('tp').value=S.pct;$('tpo').textContent=S.pct+' %'; if(S.d){$('ra').value=S.a+1;$('rb').value=S.b+1;$('ra').max=$('rb').max=S.d.bars.length} $('so').value=cfg.out;$('sc').value=cfg.ch;$('sl').value=cfg.lat;$('sn').checked=cfg.names;$('su').checked=cfg.up; map(); const k=S.a+'-'+S.b; if(k!=S.rk&&S.song&&S.d&&W<900){S.rk=k;size()} }
function map(){ if(!S.d)return; const m=$('map'),N=S.d.bars.length; if(m.children.length!=N)m.innerHTML='<i></i>'.repeat(N); for(let i=0;i<N;i++){const v=S.p.bars[i],e=m.children[i];e.className=(i>=S.a&&i<=S.b?'in':'');e.title='Takt '+(i+1)+(v!=null?': '+Math.round(v*100)+' %':'');e.style.background=v==null?'':`color-mix(in srgb,var(--R) ${Math.round(12+v*88)}%,#5a2433)`} S.mb=-1 }
function change(f){ const fr=S.free; $('hint').hidden=true; if(S.song.gen){S.les=S.dst=null;S.hd=false} else leave(); const was=S.state=='run'; stop();S.step=null;S.free=fr;f();reset(S.pos>=qA()&&S.pos<qB()?S.d.bars[barAt(S.pos)].q:qA());ui(); return was }
$('md').onclick=e=>{const v=e.target.dataset.v;if(!v)return; if(S.dst&&v=='demo')return preview(); change(()=>S.mode=v)}; $('hd').onclick=e=>{const v=e.target.dataset.v;if(v)change(()=>S.hand=v)};
$('vw').onclick=e=>{const v=e.target.dataset.v;if(v){cfg.view=v;saveCfg();view(v);ui()}}; function view(v){ if(S.song&&S.d&&!S.rd&&(!land()||cfg.ln)&&!$('play').hidden)setTimeout(render); if(land()){$('stage').className='land'+(cfg.ln&&!S.song?.midi?' notes':'');$('fno').setAttribute('aria-pressed',!!cfg.ln);$('fno').hidden=!!S.song?.midi;size();return} if(S.song?.midi)v='fall';$('stage').className=v=='both'?'':v; size()}
$('tp').oninput=e=>{S.pct=+e.target.value;$('tpo').textContent=S.pct+' %'}; 
for(const i of['ra','rb'])$(i).onchange=()=>{const N=S.d.bars.length,c=x=>Math.min(N,Math.max(1,Math.round(+x)||1))-1;let a=c($('ra').value),b=c($('rb').value);if(b<a)i=='ra'?b=a:a=b;change(()=>{S.a=a;S.b=b})};
$('pl').onclick=()=>S.state=='run'?pause():start(); $('rw').onclick=()=>{stop();reset(qA());ui()}; $('back').onclick=()=>{stop();S.ses=null;$('play').hidden=true;$('lib').hidden=false;lib()}; $('pb').onclick=()=>{const s=$('side'),o=s.hidden||s.dataset.k=='t';if(S.song.gen)return open(cfg.last).then(()=>$('pb').click());s.dataset.k='p';s.hidden=!o;opts(false);plan()};
{ const m=$('map');let s=-1; const at=e=>{const r=m.getBoundingClientRect();return Math.max(0,Math.min(S.d.bars.length-1,Math.floor((e.clientX-r.left-14)/(r.width-28)*S.d.bars.length)))}; m.onpointerdown=e=>{s=at(e);m.setPointerCapture(e.pointerId)}; m.onpointerup=e=>{if(s<0)return;const t=at(e),a=Math.min(s,t),b=Math.max(s,t);s=-1; if(a==b)jump(a); else change(()=>{S.a=a;S.b=b;S.pos=S.d.bars[a].q})} }
/* Vorspielen, ohne den Übungsschritt zu verlassen */
function preview(){ if(!S.d||S.state=='run'&&!S.pv)return; if(S.pv){stop();S.mode=S.pv;S.pv=0;reset(qA());ui();return} opts(false);stop();S.pv=S.mode;S.mode='demo';reset(qA());start() }
$('fpv').onclick=preview;
function jump(k){ if(S.dst)return; const fr=S.free; stop();S.dst=null;if(!S.song.gen)leave();S.free=fr;$('hint').hidden=true; if(k<S.a||k>S.b){S.a=0;S.b=S.d.bars.length-1;S.step=null} S.pos=S.d.bars[k].q; reset(S.pos); S.started=k==S.a; ui() }
$('sheet').onclick=e=>{const g=e.target.closest('g.note,g.measure');if(!g||!S.byId)return; const n=S.byId.get(g.id)||S.byId.get(g.querySelector('g.note')?.id);if(n)jump(barAt(n.q))};
function mark(){ if(!S.d)return; const g=S.mode=='demo'||S.mode=='tempo'?null:S.groups[S.gi]; for(const e of S.lit||[])e.classList.remove('r','l'); S.lit=[]; let ns=g?g.n:(()=>{let q=-1,r=[];for(const n of S.d.notes){if(n.q>S.pos+.01)break;if(n.q>q+.01){q=n.q;r=[]}r.push(n)}if(!r.length)r=S.d.notes.filter(n=>n.q<S.d.notes[0].q+.01);return r})();
  let f; for(const n of ns)for(const i of n.ids.slice(0,1)){const e=S.el?.get(i);if(e){if(!n.s||!g)e.classList.add(n.h=='L'?'l':'r');S.lit.push(e);f??=e}} const c=$('cur'); if(!c)return; if(!f){c.hidden=true;return}
  const sy=f.closest('g.system'),st=$('sheet'),o=st.getBoundingClientRect(),r=f.getBoundingClientRect(),y=(sy||f).getBoundingClientRect(); if(!y.height)return; c.hidden=false;c.style.left=r.left-o.left+st.scrollLeft+'px';c.style.width=Math.max(16,r.width+12)+'px';const top=y.top-o.top+st.scrollTop;c.style.top=top+'px';c.style.height=y.height+'px'; if(S.sy!=top){S.sy=top;st.scrollTop=Math.max(0,y.height+8>st.clientHeight?(()=>{const u=(sy||f).querySelector('g.staff')?.getBoundingClientRect();return u?u.top-o.top+st.scrollTop-6:top})():top-((st.clientHeight-y.height)/2>60?24:6))} }

/* ---------- Tasten & fallende Noten ---------- */
const cv=$('cv'),cx=cv.getContext('2d'); let W=0,H=0,KX={},lo=21,hi=108,ww=0;
function size(){ const d=devicePixelRatio||1; W=cv.clientWidth;H=cv.clientHeight;cv.width=W*d;cv.height=H*d;cx.setTransform(d,0,0,d,0,0); if(!S.d)return; lo=21;hi=108; if(W<1000){let l=S.lo,h=S.hi;if(W<900&&S.song){const a=qA(),b=qB();l=108;h=21;for(const n of S.d.notes)if(n.q>=a&&n.q<b){l=Math.min(l,n.p);h=Math.max(h,n.p)}if(l>h){l=S.lo;h=S.hi}} lo=Math.max(21,l-2);hi=Math.min(108,h+2)} while(isB(lo))lo--;while(isB(hi))hi++; let n=0;for(let p=lo;p<=hi;p++)if(!isB(p))n++; ww=W/n;KX={};let x=0;for(let p=lo;p<=hi;p++){if(isB(p))KX[p]=[x-ww*.31+({1:-.08,3:.08,6:-.1,8:0,10:.1})[p%12]*ww,ww*.62];else{KX[p]=[x,ww];x+=ww}} S.sy=null;mark() }
let rz;const ro=new ResizeObserver(()=>{size();if(S.d&&!S.song.midi&&S.w&&Math.abs($('sheet').clientWidth-S.w)>80){clearTimeout(rz);rz=setTimeout(render,250)}});ro.observe(cv);
const keyH=()=>land()&&H>130?Math.max(84,Math.min(H*.38,ww*5.6)):H<130?H-14:Math.max(76,Math.min(H*.42,ww*6.2)), col=h=>h=='L'?'#7cc7ff':'#ffd06b';
function draw(){ if(!W||!S.d)return; const kh=keyH(),top=H-kh-6,look=land()?Math.max(2,Math.min(6,2.6*qps())):Math.max(2.5,Math.min(8,3.4*qps())),pq=top/look,pos=S.ci!=null&&S.state=='run'?S.pos+S.ci:S.pos; cx.fillStyle='#0e1a33';cx.fillRect(0,0,W,H);
  cx.fillStyle='#122142';for(let p=lo;p<=hi;p++)if(isB(p)&&KX[p])cx.fillRect(KX[p][0],0,KX[p][1],top);
  cx.font='13px Figtree,sans-serif';cx.textAlign='left';for(let i=Math.max(0,barAt(pos)-1);i<S.d.bars.length;i++){const y=top-(S.d.bars[i].q-pos)*pq;if(y<0)break;if(y>top)continue;cx.fillStyle='#2c426a';cx.fillRect(0,y,W,1);cx.fillStyle='#93a5c9';cx.fillText('Takt '+(i+1),6,y-5)}
  const hid=S.hd&&S.mode=='wait'&&S.state=='run'&&!(S.groups[S.gi]?.bad)&&performance.now()-(S.adv||S.st0||0)<4000, want=new Map,qa=qA(),qb=qB(); cx.textAlign='center';
  for(const n of S.d.notes){ if(n.q>pos+look)break; if(n.q+n.d<pos)continue; const k=KX[n.p];if(!k)continue; const y2=Math.min(top,top-(n.q-pos)*pq),y1=Math.max(-20,top-(n.q+n.d-pos)*pq+2); if(y2<=y1)continue; const act=S.mode=='demo'||mine(n),inr=n.q>=qa-.001&&n.q<qb-.001; if(hid&&n.s!=1)continue; cx.globalAlpha=!inr?.15:act?(n.s==2?.35:1):.32; cx.fillStyle=n.s==2?'#ff6257':n.s==1?'#fff':col(n.h); cx.beginPath();cx.roundRect(k[0]+1,y1,k[1]-2,y2-y1,Math.min(5,(y2-y1)/2));cx.fill(); if(n.f&&act&&y2-y1>14&&k[1]>9){cx.fillStyle='#0e1a33';cx.font='700 '+Math.min(15,k[1]+1)+'px Figtree,sans-serif';cx.fillText(n.f.split('–')[0],k[0]+k[1]/2,y2-4)} cx.globalAlpha=1 }
  const g=S.groups[S.gi]; if(S.mode=='wait'&&g&&!hid)for(const n of g.n)if(!n.s)want.set(n.p,n);
  cx.fillStyle='#a3263b';cx.fillRect(0,top,W,6);const ky=top+6;
  for(const bl of[0,1])for(let p=lo;p<=hi;p++){ if(isB(p)!=!!bl)continue; const[x,w]=KX[p],d=io.down.get(p),wn=want.get(p),h=bl?kh*.62:kh; cx.fillStyle=d?(d.c=='bad'?'#ff6257':d.c=='plain'?(bl?'#6f86b3':'#c3cfe6'):col(d.c)):wn?(bl?col(wn.h):`color-mix(in srgb,${col(wn.h)} 62%,#fff)`):bl?'#101828':'#f8f5f0'; cx.beginPath();cx.roundRect(x+.5,ky,w-1,h-(d?0:2),[0,0,bl?3:4,bl?3:4]);cx.fill(); if(bl){cx.fillStyle='#ffffff18';cx.fillRect(x+w*.18,ky,w*.64,h*.86)}
    cx.fillStyle=bl&&!wn&&!d?'#dfe7f7':'#0e1a33'; if(wn&&wn.f){cx.font='700 '+Math.min(20,w)+'px Figtree,sans-serif';cx.fillText(wn.f.split('–')[0],x+w/2,ky+h-10-(!bl&&(cfg.names||p%12==0)?15:0))} if(!bl&&(cfg.names||p%12==0)&&w>11){cx.font=Math.min(13,w*.62)+'px Figtree,sans-serif';cx.fillStyle='#4d5a75';cx.fillText(p%12==0?'C'+(p/12-1):NN[p%12],x+w/2,ky+h-8)} }
  if(land()&&S.d){const a=qA(),f=Math.max(0,Math.min(1,(pos-a)/(qB()-a)));cx.fillStyle='#ffffff22';cx.fillRect(0,0,W,3);cx.fillStyle='#fff';cx.fillRect(0,0,W*f,3)}
  drawFx(top);
  if(io.pedal){cx.fillStyle='#fff';cx.font='600 13px Figtree,sans-serif';cx.textAlign='right';cx.fillText('Pedal',W-8,18);cx.textAlign='center'}
  if(S.ci!=null&&S.state=='run'){cx.fillStyle='#fff';cx.font='500 60px Bodoni,serif';cx.fillText(Math.ceil(-S.ci/S.d.beat),W/2,top*.6)}
  else if(S.msg&&performance.now()-S.msg[1]<900){cx.fillStyle='#ff6257';cx.font='600 15px Figtree,sans-serif';cx.textAlign='center';const k=KX[S.msg[0]];if(k)cx.fillText(NN[S.msg[0]%12],Math.max(20,Math.min(W-20,k[0]+k[1]/2)),top-10)} }

/*TRAINER*/
/* ---------- Taktgeber ---------- */
function frame(){ const now=performance.now(); while(offs.length&&offs[0][0]<=now)offs.shift()[1]();
  if(S.state=='run'){ const dt=Math.min(.25,(now-S.lt)/1000)*qps(),LA=.05*qps(),A=q=>now+(q-S.pos)/qps()*1000; S.lt=now; let moved=S.pos;
    if(S.ci!=null){ S.ci+=dt; while(S.cb*S.d.beat<=S.ci+LA&&S.cb<0){click(S.cb%S.cn==0,now+(S.cb*S.d.beat-S.ci)/qps()*1000);S.cb++} if(S.ci>=0){S.pos+=S.ci;S.ci=null} }
    else{ const lim=S.mode=='wait'?(S.groups[S.gi]?.q??qB()):qB()+.35*qps(); S.pos=Math.min(lim,S.pos+dt);
      for(const n of S.d.notes){ if(n.q>S.pos+LA)break; if(n.pl||mine(n)||n.q>=qB()-1e-4)continue; if(S.mode=='wait'&&S.groups[S.gi]&&n.q>=lim-.001)break; if(S.song.ped&&S.mode=='demo'&&n.h=='L'&&n.d>=.9&&S.lp!=n.q){S.lp=n.q;pedal(false);setTimeout(()=>S.state=='run'&&pedal(true),Math.max(0,A(n.q)-now)+60)} sound(n,Math.max(now,A(n.q))) }
      if($('mt').checked&&S.mode!='wait'){while(S.beat*S.d.beat<=S.pos+LA){const q=S.beat*S.d.beat;click(S.d.bars.some(b=>Math.abs(b.q-q)<.01),A(q));S.beat++}}
      if(S.mode=='tempo'){const w=(.26+Math.max(0,cfg.lat/1000)+(io.mic?.15:0))*qps();for(const g of S.groups){if(g.q>S.pos-w)break;if(g.x)continue;g.x=1;if(g.left.size)g.eh=new Set(g.n.filter(n=>!n.s).map(n=>n.h));track(g,g.left.size>0,null);const ps=new Set(g.n.map(n=>n.p));curBars(barAt(g.q)).tot+=ps.size;S.sess.tot+=ps.size;for(const n of g.n)if(!n.s)n.s=2}}
      if(S.mode=='wait'?S.gi>=S.groups.length&&now>(S.tail||0)&&S.pos>=Math.min(qB()-.3,S.pos):S.pos>=qB()+.34*qps()){ S.groups.length||S.mode=='demo'?finish():(stop(),flash('In diesem Abschnitt hat diese Hand Pause.'),ui()) } }
    if(S.mode!='wait'&&Math.abs(S.pos-(S.mk??-9))>.12){S.mk=S.pos;mark()} else if(S.dirty){S.dirty=0;mark()}
    const b=barAt(S.pos);if(b!=S.mb){$('map').children[S.mb]?.classList.remove('now');$('map').children[b]?.classList.add('now');S.mb=b}
    if(S.mode!='demo'&&now-(S.active||0)<8000){S.sec=(S.sec||0)+dt/qps();if(S.sec>5){const t=load('time',{});t[dkey()]=(t[dkey()]||0)+S.sec;save('time',t);S.sec=0}} }
  if(!$('play').hidden)draw(); requestAnimationFrame(frame) }

/* ---------- Eingabe ohne Klavier ---------- */
{ let cur; const at=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,kh=keyH();if(y<H-kh)return; for(const b of[1,0])for(let p=lo;p<=hi;p++)if(isB(p)==!!b&&(!b||y<H-kh*.38)&&x>=KX[p][0]&&x<KX[p][0]+KX[p][1])return p}; cv.onpointerdown=e=>{cur=at(e);if(cur!=null){cv.setPointerCapture(e.pointerId);noteOn(cur,78,performance.now(),'ui')}}; cv.onpointerup=cv.onpointercancel=()=>{if(cur!=null)noteOff(cur);cur=null} }
const KM={KeyA:60,KeyW:61,KeyS:62,KeyE:63,KeyD:64,KeyF:65,KeyT:66,KeyG:67,KeyY:68,KeyH:69,KeyU:70,KeyJ:71,KeyK:72,KeyO:73,KeyL:74};
addEventListener('keydown',e=>{ if($('play').hidden||document.querySelector('dialog[open]')||/INPUT|SELECT/.test(e.target.tagName)&&e.target.type!='range'&&e.target.type!='checkbox'||e.ctrlKey||e.metaKey)return; if(e.code=='Space'){e.preventDefault();if(!e.repeat)$('pl').click()} else if(e.code=='ArrowLeft'||e.code=='ArrowRight'){if(e.target.type!='range')jump(Math.max(0,Math.min(S.d.bars.length-1,barAt(S.pos)+(e.code=='ArrowLeft'?-1:1))))} else if(KM[e.code]&&!e.repeat)noteOn(KM[e.code],78,performance.now(),'ui') });
addEventListener('keyup',e=>{if(KM[e.code]&&!$('play').hidden)noteOff(KM[e.code]); });
addEventListener('click',e=>{if(e.target.tagName=='BUTTON'&&e.detail&&!$('play').hidden)e.target.blur()});

/* ---------- Mond: Fortschritt ---------- */
const moon=(f,w,g)=>{f=clamp(f,0,1);const r=48,x=Math.abs(1-2*f)*r;return`<svg class="moon" width="${w}" height="${w}" viewBox="-50 -50 100 100" aria-hidden="true">${moonG(f)}</svg>`};
const moonG=f=>{const r=48,x=(Math.abs(1-2*f)*r).toFixed(1);return`<circle r="${r}" fill="#233a63"/>${f>0?`<path d="M0-${r}A${r} ${r} 0 0 1 0 ${r}A${x} ${r} 0 0 ${f<.5?0:1} 0-${r}" fill="#fbecc2"/>`:''}<circle r="${r}" fill="none" stroke="#ffffff" stroke-opacity=".16" stroke-width="1.5"/>`};
/* Jeder Takt ist ein Lichtstreif auf dem Wasser */
function hero(s){ const P=prog(s.id).bars,N=s.nm||1,v=i=>P[i]||0,sum=Object.values(P).reduce((a,b)=>a+b,0)/N,lit=Object.values(P).filter(x=>x>=.75).length,R=Math.max(3,Math.round(Math.sqrt(N/1.7))),row=[];let left=N;for(let r=0;r<R;r++){const n=r==R-1?left:Math.min(left,Math.round(N/R*(.62+.76*r/(R-1||1))));row.push(n);left-=n}
  let k=0,h='';row.forEach((n,r)=>{const y=236+r*(104/R),w=150+r*(240/R),sw=w/Math.max(1,n);for(let i=0;i<n;i++,k++){const j=((k*37)%11-5)*.35;h+=`<rect x="${(210-w/2+i*sw+sw*.12+j).toFixed(1)}" y="${y.toFixed(1)}" width="${(sw*.76).toFixed(1)}" height="${(2.6+r*.35).toFixed(1)}" rx="2" fill="${v(k)?'#fbecc2':'#3b5587'}" opacity="${v(k)?(.3+v(k)*.7).toFixed(2):.75}"><title>Takt ${k+1}: ${Math.round(v(k)*100)} %</title></rect>`}});
  $('sky').innerHTML=`<svg viewBox="0 0 420 345" role="img" aria-label="${lit} von ${N} Takten sitzen"><defs><radialGradient id="gl"><stop offset=".5" stop-color="#fbecc2" stop-opacity="${(.1+sum*.3).toFixed(2)}"/><stop offset="1" stop-color="#fbecc2" stop-opacity="0"/></radialGradient></defs><circle cx="210" cy="112" r="170" fill="url(#gl)"/><g transform="translate(210 112) scale(1.98)">${moonG(Math.max(.035,sum))}</g>${h}</svg>`;
  $('h1').textContent=s.t.replace(/, \d\. Satz.*/,''); const tm=load('time',{}),ds=[1,2,3,4].some(i=>{const d=new Date;d.setDate(d.getDate()-i+1);return tm[dkey(d)]}); $('hp').textContent=!ds&&Object.keys(tm).length?'Schön, dass du wieder da bist. Wir fangen leicht an, mit dem, was du schon kannst.':lit?`${lit} von ${N} Takten sitzen. Mit jedem sicheren Takt wird der Mond voller.`:'Jeder Takt, der sitzt, leuchtet auf dem Wasser. Am Ende ist Vollmond.';
  const D=DAY(); $('goD').textContent=D&&D.i>=D.st.length?'Noch eine Runde':D&&D.i?'Weiterüben':'Heute üben' }
const weekHTML=()=>{const t=load('time',{});return`<div class="wk">${[6,5,4,3,2,1,0].map(i=>{const d=new Date;d.setDate(d.getDate()-i);const m=(t[dkey(d)]||0)/60;return`<span class="${i?'':'td'}" title="${Math.round(m)} Minuten">${moon(m/15,34)}${['So','Mo','Di','Mi','Do','Fr','Sa'][d.getDay()]}</span>`}).join('')}</div>`};

/* ---------- Bibliothek ---------- */
function lib(){ $('trainer').innerHTML=trainerHTML(); const pc=s=>{const p=prog(s.id),n=s.nm||1;return Math.round(Object.values(p.bars).reduce((a,b)=>a+b,0)/n*100)}, row=s=>`<button class="song" data-id="${esc(s.id)}">${moon(pc(s)/100,36)}<span><b>${esc(s.t)}</b><small>${esc(s.c||'Eigene Datei')} · ${s.nm} Takte</small></span><small class="lv">${LV[s.l]||''}</small><small>${pc(s)} %</small></button>`+(s.own?`<button class="txt" data-del="${esc(s.id)}">${esc(s.t)} entfernen</button>`:'');
  $('songs').innerHTML=own.map(row).join('')+SONGS.map(row).join(''); const l=[...SONGS,...own].find(s=>s.id==cfg.last)||SONGS[0]; $('go1').dataset.id=l.id;
  hero(l) }
$('songs').onclick=async e=>{const d=e.target.closest('[data-del]'),b=e.target.closest('[data-id]');if(d){await dbDo('readwrite',s=>s.delete(d.dataset.del));own=own.filter(s=>s.id!=d.dataset.del);lib()}else if(b)open(b.dataset.id)}; $('go1').onclick=()=>playFree(); $('goD').onclick=()=>dayStart();
$('ib').onclick=()=>$('fi').click(); $('fi').onchange=e=>{imp([...e.target.files]);e.target.value=''};
addEventListener('dragover',e=>{e.preventDefault();$('imp').classList.add('drag')});addEventListener('dragleave',()=>$('imp').classList.remove('drag'));addEventListener('drop',e=>{e.preventDefault();$('imp').classList.remove('drag');imp([...e.dataTransfer.files])});
async function imp(fs){ for(const f of fs){ $('im').textContent=f.name+' wird gelesen …';$('im').className=''; try{ const buf=await f.arrayBuffer(),s={id:'u'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),t:f.name.replace(/\.\w+$/,'').replace(/_/g,' '),own:1,l:0};
    if(/\.midi?$/i.test(f.name)){const m=parseMidi(buf);s.midi=m.data;s.b=m.bpm;s.nm=m.data.bars.length}
    else{ const tk=await toolkit();tk.setOptions(vo(2800)); const ok=/\.mxl$/i.test(f.name)?tk.loadZipDataBuffer(buf):tk.loadData(new TextDecoder().decode(buf)); if(!ok)throw Error('Format nicht erkannt'); s.xml=tk.getMEI();const d=parseMei(tk,s.xml);if(!d.notes.length)throw Error('keine Noten enthalten');s.nm=d.bars.length;s.b=Math.round(tk.renderToTimemap({})[0]?.tempo||100) }
    try{await dbDo('readwrite',o=>o.put(s))}catch{} own.unshift(s);lib();$('im').textContent=s.t+' ist da und steht oben in der Liste.' }catch(e){$('im').textContent=f.name+' ließ sich nicht lesen: '+e.message;$('im').className='err'} } }

/* ---------- Start ---------- */
$('sc').innerHTML=Array.from({length:16},(_,i)=>`<option value="${i}">${i+1}</option>`).join('');
document.querySelectorAll('[data-conn]').forEach(b=>b.onclick=()=>{S.dcn=!io.ins.length;ui();stat();$('dc').showModal();if(!sigN)diag()}); $('cu').onclick=()=>usb();$('cb').onclick=ble;$('cm').onclick=mic;$('cx').onclick=()=>$('dc').close();
$('so').onchange=e=>{hush();cfg.out=e.target.value;saveCfg()};$('sc').onchange=e=>{cfg.ch=+e.target.value;saveCfg()};$('sl').onchange=e=>{cfg.lat=+e.target.value||0;saveCfg()};$('sn').onchange=e=>{cfg.names=e.target.checked;saveCfg()};$('su').onchange=e=>{cfg.up=e.target.checked;saveCfg()};
{ const wp=i=>21+12*Math.floor((i+5)/7)+[0,2,4,5,7,9,11][(i+5)%7]-9; let h='',x=0;for(let i=0;i<52;i++)h+=`<rect data-p="${wp(i)}" x="${i*20+.7}" width="18.6" height="140" rx="2" fill="#f8f5f0"/>`;for(let i=0;i<52;i++)if([0,1,3,4,5].includes((i+5)%7))h+=`<rect data-p="${wp(i)+1}" x="${i*20+14}" width="12" height="88" rx="2" fill="#0e1a33"/>`;$('hk').innerHTML=`<svg viewBox="0 0 1040 140" preserveAspectRatio="xMidYMin slice" style="position:static">${h}</svg>` }
S.p={bars:{},steps:{}};S.started=true;
relayout();
dbDo('readonly',s=>s.getAll()).then(r=>{own=(r||[]).reverse();lib()}).catch(()=>{}); lib();stat();
if(/iPhone|iPad/.test(navigator.userAgent))document.body.classList.add('ios'); if(cfg.midi)usb(true); else navigator.permissions?.query({name:'midi'}).then(p=>{if(p.state=='granted')usb(true)}).catch(()=>{});
addEventListener('pagehide',hush); requestAnimationFrame(frame);
window.mk={preview,jump,change,DAY,dayStart,dayPlan,warm,T,analyse,startLesson,report,open,sesStart,active,S,io,parseBle,parseMidi,start,noteOn,noteOff,wanted,cfg};
}
