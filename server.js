const http=require('http'),fs=require('fs'),zlib=require('zlib'),path=require('path'),{WebSocketServer}=require('ws');
const PORT=process.env.PORT||3000,MAX=8,html=fs.readFileSync(path.join(__dirname,'index.html')),gz=zlib.gzipSync(html),salas=new Map();
const srv=http.createServer((q,r)=>{
  if(q.url.split('?')[0]!=='/'){r.writeHead(404);return r.end()}
  const z=/gzip/.test(q.headers['accept-encoding']||'');
  r.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache',...(z&&{'Content-Encoding':'gzip'})});r.end(z?gz:html);
});
const wss=new WebSocketServer({server:srv,maxPayload:2048});
const env=(ws,o)=>ws.readyState===1&&ws.send(JSON.stringify(o));
const codigo=()=>{let c;do c=Array.from({length:5},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[require('crypto').randomInt(32)]).join('');while(salas.has(c));return c};
function salir(ws){const s=ws.sala;if(!s)return;ws.sala=null;s.j.delete(ws);if(!s.j.size)s.vacia=Date.now()}
function entrar(ws,s,m){
  for(const o of s.j)if(o!==ws&&o.token===m.token){salir(o);o.close(4000)}
  if(s.j.size>=MAX)return env(ws,{t:'error',msg:'La sala está llena (8 jugadores)'});
  salir(ws);const usados=new Set([...s.j].map(o=>o.id));let id=0;while(usados.has(id))id++;
  Object.assign(ws,{id,sala:s,token:m.token,nombre:String(m.nombre||'Jugador').slice(0,14),e:null});s.j.add(ws);s.vacia=0;
  env(ws,{t:'dentro',codigo:s.c,id});
}
wss.on('connection',ws=>{
  ws.vivo=true;ws.on('pong',()=>ws.vivo=true);ws.on('error',()=>{});let n=0,seg=0;
  ws.on('message',d=>{
    const ahora=Date.now()/1000|0;if(ahora!==seg){seg=ahora;n=0}if(++n>40)return;
    let m;try{m=JSON.parse(d)}catch{return}
    if(!m||typeof m!=='object')return;
    if(m.t==='crear'){if(salas.size>=500)return;const c=codigo(),s={c,j:new Set(),vacia:Date.now()};salas.set(c,s);entrar(ws,s,m)}
    else if(m.t==='unir'){const s=salas.get(String(m.codigo).toUpperCase());s?entrar(ws,s,m):env(ws,{t:'error',msg:'No existe esa sala'})}
    else if(m.t==='salir'){salir(ws);env(ws,{t:'fuera'})}
  else if(m.t==='chat'&&ws.sala){
  const texto=String(m.texto||'').trim().slice(0,120);
  if(!texto)return;
  const ahora=Date.now();
  if(ws.ultimoChat&&ahora-ws.ultimoChat<700)return;
  ws.ultimoChat=ahora;
  for(const jugador of ws.sala.j){
    env(jugador,{
      t:'chat',
      id:ws.id,
      nombre:ws.nombre,
      texto
    });
  }
}
    else if(m.t==='estado'&&ws.sala&&Array.isArray(m.e)&&m.e.length===8&&m.e.every(Number.isFinite))ws.e=m.e;
  });
  ws.on('close',()=>salir(ws));
});
setInterval(()=>{const ahora=Date.now();for(const [c,s] of salas){
  if(!s.j.size){if(ahora-s.vacia>30*60e3)salas.delete(c);continue}
  const p=[...s.j].map(w=>[w.id,w.nombre,w.e]);for(const w of s.j)if(w.bufferedAmount<65536)env(w,{t:'mundo',p});
}},66);
setInterval(()=>wss.clients.forEach(w=>{if(!w.vivo)return w.terminate();w.vivo=false;w.ping()}),15000);
srv.listen(PORT,()=>console.log('Servidor en http://localhost:'+PORT));
