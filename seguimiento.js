// Seguimiento y agenda de OT por responsable. Lo usan MIS OT (mobile.html) y la agenda del portal (agenda.js).
// Usa sb y currentProfile; cada pantalla define segPintar.
const SEG_RESULTADOS={avisado:'Está en sucursal, avisé',no_atiende:'No atiende',no_esta:'Ya no está',otro:'Otro'};
let _seg={hist:{},suc:{},ot:{},copiado:null,abierta:null,resultado:'',nota:'',fecha:'',guardando:false,error:''};

let segPintar=()=>renderMisOt();
const segEsc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Mismos feriados que MIS OT.
const SEG_FERIADOS=['2026-10-12','2026-11-09','2026-11-23','2026-12-08','2026-12-25','2027-01-01','2027-02-08','2027-02-09','2027-03-24','2027-03-26','2027-04-02','2027-05-25','2027-06-21','2027-07-09','2027-08-16','2027-10-11','2027-12-08'];
const segHabil=n=>segSumarHabiles(segHoy(),n);
function segSumarHabiles(desde,n){
  const d=new Date(desde+'T00:00:00Z');
  while(n>0){d.setUTCDate(d.getUTCDate()+1);const w=d.getUTCDay();if(w!==0&&w!==6&&!SEG_FERIADOS.includes(d.toISOString().slice(0,10)))n--;}
  return d.toISOString().slice(0,10);
}
// Fecha en la que una OT abierta aparece en la agenda: el próximo control cargado; sin seguimiento, hoy si espera en sucursal.
const segFechaAgenda=o=>_seg.hist[o.workorder_number]?_seg.hist[o.workorder_number][0].proximo_control:segEnSucursal(o)?segHoy():null;
// Qué se gestionó (aparte de cuándo hay que volver). orden: menor = más prioridad.
function segEstado(o){
  const h=_seg.hist[o.workorder_number]||[],ult=h[0],aviso=h.find(x=>x.resultado==='avisado');
  if(!ult)return {orden:1,color:'#fca5a5',texto:'● Pendiente de contacto'};
  if(ult.resultado==='avisado')return {orden:3,color:'#93c5fd',texto:`✓ Avisado ${segFecha(ult.created_at)} · esperando retiro`};
  const previo=aviso?` · avisado el ${segFecha(aviso.created_at)}`:'';
  if(ult.resultado==='no_atiende')return {orden:2,color:'#fdba74',texto:`↻ Reintentar · ${h.length} ${h.length===1?'intento':'intentos'}${previo}`};
  return {orden:2,color:'#fdba74',texto:`↻ ${SEG_RESULTADOS[ult.resultado]} · ${segFecha(ult.created_at)}${previo}`};
}
const segMomento=f=>new Date(f).toLocaleString('es-AR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Argentina/Buenos_Aires'}).replace(',','');
const segRenglon=x=>`${segMomento(x.created_at)} · ${x.autor} · ${SEG_RESULTADOS[x.resultado]}${x.nota?' · "'+x.nota+'"':''}`;
// Resumen para pegarle a Sales como evidencia de la gestión.
async function segCopiar(ot){
  const c=_seg.ot[ot]||{},h=[...(_seg.hist[ot]||[])].reverse();
  const texto=[`Gestión OT ${String(ot).replace(/^0+/,'')} · ${String(c.cuenta||c.nombre_comercio||'').replace(/ - SUC.*$/,'').trim()}`,
    c.tracking_envio?`Tracking: ${c.tracking_envio}`:null,...h.map(segRenglon),h.length?`Próximo control: ${segFecha(h[h.length-1].proximo_control)}`:null].filter(Boolean).join('\n');
  try{await navigator.clipboard.writeText(texto);_seg.copiado=ot;segPintar();}
  catch(e){prompt('Copiá el texto:',texto);}
}
function segAgendar(n){_seg.fecha=segHabil(n);_seg.error='';segPintar();}
const segSinAcentos=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
const segHoy=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Argentina/Buenos_Aires'});
const segFecha=d=>{const[,m,x]=String(d).slice(0,10).split('-');return x+'/'+m;};

// Lee el último movimiento de CA que deja el tracker: "🚨 24-12-2026 10:10 | INTENTO DE ENTREGA | En espera en sucursal\n📍 PLANTA"
function segEnSucursal(o){
  if(segSinAcentos(o.logistica)!=='CORREO ARGENTINO')return null;
  const lineas=String(o.observacion_resumen||'').split('\n').map(l=>l.trim()).filter(Boolean);
  const m=(lineas[0]||'').match(/(\d{2})-(\d{2})-(\d{4})/);
  if(!m||!segSinAcentos(lineas[0]).includes('EN ESPERA EN SUCURSAL'))return null;
  const planta=(lineas.find(l=>l.startsWith('📍'))||'').replace(/^📍\s*/u,'');
  const dias=Math.max(0,Math.round((Date.parse(segHoy())-Date.parse(`${m[3]}-${m[2]}-${m[1]}`))/86400000));
  return {planta,dias,vence:segSumarHabiles(`${m[3]}-${m[2]}-${m[1]}`,4)};
}
// Correo retiene el envío 4 días hábiles en sucursal (respuesta de CA, 30/12). No cuenta el día de llegada.
function segPlazo(o){
  const s=segEnSucursal(o);
  if(!s)return null;
  const hoy=segHoy();
  if(s.vence<hoy)return {color:'#fca5a5',texto:`⚠️ Plazo vencido el ${segFecha(s.vence)}`};
  if(s.vence===hoy)return {color:'#fca5a5',texto:'⚠️ Hoy es el último día para retirar'};
  return {color:'#fdba74',texto:`⏳ Retirar hasta el ${segFecha(s.vence)}`};
}
const segNombrePlanta=p=>segSinAcentos(p).replace(/\b(OAM|CDD|CTP|CLOG|CDP|CT|SUC)\b/g,' ').replace(/[.,\/-]/g,' ').replace(/\s+/g,' ').trim();
const segVigente=ot=>{const h=_seg.hist[ot];return !!h&&h[0].proximo_control>=segHoy();};

async function segCargar(filas){
  const ots=filas.map(o=>o.workorder_number);
  _seg.hist={};_seg.suc={};_seg.ot=Object.fromEntries(filas.map(o=>[o.workorder_number,o]));
  if(!ots.length)return;
  const{data,error}=await sb.from('seguimientos_ot').select('workorder_number,created_at,autor,resultado,nota,proximo_control')
    .in('workorder_number',ots).order('created_at',{ascending:false});
  if(error)console.warn('[seguimiento]',error.message);
  (data||[]).forEach(s=>(_seg.hist[s.workorder_number]=_seg.hist[s.workorder_number]||[]).push(s));
  // Sucursal de CA: solo se muestra si hay una con el mismo nombre que la planta (no se adivina una dirección).
  await Promise.all(filas.map(async o=>{
    const s=segEnSucursal(o),nombre=s&&segNombrePlanta(s.planta);
    if(!nombre)return;
    const r=await sb.from('sucursales_ca').select('name,province,locality,street_name,street_number,phone,hours').ilike('name',nombre);
    const prov=segSinAcentos(o.provincia);
    const l=(r.data||[]).filter(x=>!prov||segSinAcentos(x.province)===prov);
    if(l.length===1)_seg.suc[o.workorder_number]=l[0];
  }));
}

function segHorario(h){
  const f=v=>Number(v.slice(0,2))+(v.slice(2)==='00'?'':':'+v.slice(2));
  const dia=k=>{const d=h&&h[k];return d&&d.start&&d.end?`${f(d.start)} a ${f(d.end)}`:'';};
  const habiles=['monday','tuesday','wednesday','thursday','friday'].map(dia);
  const semana=habiles.every(x=>x===habiles[0])?habiles[0]&&'Lun a Vie '+habiles[0]:dia('monday')&&'Lun '+dia('monday')+' (otros días pueden variar)';
  return [semana,dia('saturday')&&'Sáb '+dia('saturday')].filter(Boolean).join(', ');
}
function segAbrir(ot){_seg.copiado=null;_seg.abierta=_seg.abierta===ot?null:ot;_seg.resultado='';_seg.nota='';_seg.fecha='';_seg.error='';segPintar();}
function segElegir(r){_seg.resultado=r;_seg.error='';segPintar();}

async function segGuardar(ot){
  if(_seg.guardando)return;
  if(!_seg.resultado||!_seg.fecha){_seg.error='Elegí un resultado y la fecha del próximo control.';segPintar();return;}
  if(_seg.fecha<segHoy()){_seg.error='El próximo control no puede ser una fecha pasada.';segPintar();return;}
  _seg.guardando=true;
  const fila={workorder_number:ot,autor:currentProfile.nombre,resultado:_seg.resultado,nota:_seg.nota.trim()||null,proximo_control:_seg.fecha};
  const{error}=await sb.from('seguimientos_ot').insert(fila);
  _seg.guardando=false;
  if(error){_seg.error='No se pudo guardar: '+error.message;segPintar();return;}
  (_seg.hist[ot]=_seg.hist[ot]||[]).unshift({...fila,created_at:new Date().toISOString()});
  segAbrir(ot);
}

const segTel=v=>String(v||'').split('/')[0].replace(/[^\d+]/g,'');
const segLink=v=>segTel(v)?`<a href="tel:${segTel(v)}" style="color:var(--teal);font-weight:700">${segEsc(v)}</a>`:segEsc(v||'sin dato');
function segDireccion(s){return [[s.street_name,s.street_number].filter(Boolean).join(' '),s.locality].filter(Boolean).join(', ');}
// Los mismos datos que manda Ally: contacto, envío y dónde retirar.
function segDatos(o){
  const e=segEsc,enSuc=segEnSucursal(o),s=_seg.suc[o.workorder_number];
  const caja='margin-top:8px;font-size:12px;line-height:1.6';
  const lineas=String(o.observacion_resumen||'').split('\n').map(l=>l.trim()).filter(Boolean);
  const m=(lineas[0]||'').match(/(\d{2}-\d{2}-\d{4}(?: \d{2}:\d{2})?)\s*\|\s*(.+)/);
  const estado=m?`${m[2].split('|').map(x=>x.trim()).join(' — ')} (${m[1]})`:[o.historia_ca_envio,o.estado_ca_envio].filter(Boolean).join(' — ');
  const esCA=segSinAcentos(o.logistica)==='CORREO ARGENTINO';
  const dias=o.fecha_entrada_proceso?Math.floor((Date.now()-Date.parse(o.fecha_entrada_proceso))/86400000):null;
  let h=`<div style="${caja}">📞 Contacto: ${segLink(o.contacto_celular)}<br>🚚 ${e(o.logistica||'Sin logística')}${o.tracking_envio?'<br>📦 Tracking: <span style="user-select:all">'+e(o.tracking_envio)+'</span>':''}${esCA?'<br>✅ Estado CA: '+e(estado||'sin datos de seguimiento'):''}${dias!==null?'<br>📊 Días activa: '+dias:''}</div>`;
  if(enSuc){
    h+=`<div style="${caja}">🏤 <strong>Retirar en: Sucursal ${e(s?s.name:enSuc.planta||'sin identificar')}</strong>${s?`<br>📍 ${e(segDireccion(s))}<br>🕘 ${e(segHorario(s.hours)||'sin horario')}<br>📞 ${segLink(s.phone)}`:''}<br><strong style="color:${segPlazo(o).color}">${segPlazo(o).texto}</strong></div>`;
  }
  return h;
}

// Bloque que va al pie de cada tarjeta de MIS OT.
function segBloque(o){
  const ot=o.workorder_number,e=segEsc,enSuc=segEnSucursal(o),hist=_seg.hist[ot]||[],ult=hist[0];
  const btn="flex:1;min-height:44px;border-radius:10px;border:1px solid var(--border2);background:transparent;color:var(--teal);font-family:'Inter',sans-serif;display:flex;align-items:center;justify-content:center;text-decoration:none;font-size:13px";
  let h='';
  const est=segEstado(o);
  if(enSuc||ult)h+=`<div style="margin-top:6px;font-size:12px;font-weight:700;color:${est.color}">${e(est.texto)}${enSuc?` · 🏤 ${enSuc.dias} ${enSuc.dias===1?'día':'días'} en sucursal`:''}</div>`;
  if(ult)h+=`<div style="margin-top:4px;font-size:12px;color:var(--text-muted)">Próximo control: ${segFecha(ult.proximo_control)}${ult.proximo_control<segHoy()?' (vencido)':''}</div>`;
  h=segDatos(o)+h;
  h+=`<button onclick="segAbrir('${e(ot)}')" style="${btn};width:100%;margin-top:8px">${_seg.abierta===ot?'Cerrar':'Seguimiento'}</button>`;
  if(_seg.abierta!==ot)return h;
  const s=_seg.suc[ot];
  const llamar=(txt,n)=>segTel(n)?`<a href="tel:${segTel(n)}" style="${btn}">📞 ${txt}</a>`:`<span style="${btn};opacity:.4">📞 ${txt}</span>`;
  h+=`<div style="display:flex;gap:8px;margin-top:8px">${enSuc?llamar('Sucursal',s&&s.phone):''}${llamar('Cliente',o.contacto_celular)}<span style="${btn};color:var(--text-muted);opacity:.5" aria-disabled="true">WhatsApp · próximamente</span></div>`;
  h+=`<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px">${Object.entries(SEG_RESULTADOS).map(([k,t])=>`<button onclick="segElegir('${k}')" style="${btn};flex:0 0 auto;padding:0 10px;${_seg.resultado===k?'background:var(--teal);color:#fff':''}">${t}</button>`).join('')}</div>`;
  const campo="width:100%;box-sizing:border-box;min-height:44px;margin-top:4px;border-radius:10px;border:1px solid var(--border2);background:var(--surface);color:inherit;padding:0 10px;font-family:'Inter',sans-serif";
  h+=`<label style="display:block;font-size:12px;margin-top:10px">Nota<input type="text" maxlength="1000" value="${e(_seg.nota)}" oninput="_seg.nota=this.value" style="${campo}"></label>`;
  h+=`<div style="display:flex;gap:8px;margin-top:8px">${[[1,'Mañana'],[2,'En 2 días']].map(([n,t])=>`<button onclick="segAgendar(${n})" style="${btn};${_seg.fecha===segHabil(n)?'background:var(--teal);color:#fff':''}">${t} (${segFecha(segHabil(n))})</button>`).join('')}</div>`;
  h+=`<label style="display:block;font-size:12px;margin-top:8px">Próximo control<input type="date" min="${segHoy()}" value="${e(_seg.fecha)}" onchange="_seg.fecha=this.value" style="${campo}"></label>`;
  if(_seg.error)h+=`<div role="alert" style="font-size:12px;color:#fca5a5;margin-top:6px">${e(_seg.error)}</div>`;
  h+=`<button onclick="segGuardar('${e(ot)}')" style="${btn};width:100%;margin-top:10px;background:var(--teal);color:#fff;font-weight:700">Guardar seguimiento</button>`;
  if(hist.length){
    h+=`<div style="margin-top:10px;border-top:1px solid var(--border2);padding-top:8px;font-size:12px"><div style="font-weight:700;margin-bottom:4px">Gestión realizada</div>${hist.map(x=>`<div style="border-left:2px solid var(--border2);padding:0 0 6px 8px;color:var(--text-muted)">${e(segRenglon(x))}</div>`).join('')}</div>`;
    h+=`<button onclick="segCopiar('${e(ot)}')" style="${btn};width:100%;margin-top:4px">${_seg.copiado===ot?'✓ Copiado':'Copiar gestión'}</button>`;
  }
  return h;
}
