// Seguimiento de OT por responsable (pestaña MIS OT de mobile.html). Usa sb, currentProfile, misotEsc y renderMisOt.
const SEG_RESULTADOS={avisado:'Está en sucursal, avisé',no_atiende:'No atiende',no_esta:'Ya no está',otro:'Otro'};
let _seg={hist:{},suc:{},abierta:null,resultado:'',nota:'',fecha:'',guardando:false,error:''};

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
  return {planta,dias};
}
const segNombrePlanta=p=>segSinAcentos(p).replace(/\b(OAM|CDD|CTP|CLOG|CDP|CT|SUC)\b/g,' ').replace(/[.,\/-]/g,' ').replace(/\s+/g,' ').trim();
const segVigente=ot=>{const h=_seg.hist[ot];return !!h&&h[0].proximo_control>=segHoy();};

async function segCargar(filas){
  const ots=filas.map(o=>o.workorder_number);
  _seg.hist={};_seg.suc={};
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
function segAbrir(ot){_seg.abierta=_seg.abierta===ot?null:ot;_seg.resultado='';_seg.nota='';_seg.fecha='';_seg.error='';renderMisOt();}
function segElegir(r){_seg.resultado=r;_seg.error='';renderMisOt();}

async function segGuardar(ot){
  if(_seg.guardando)return;
  if(!_seg.resultado||!_seg.fecha){_seg.error='Elegí un resultado y la fecha del próximo control.';renderMisOt();return;}
  if(_seg.fecha<segHoy()){_seg.error='El próximo control no puede ser una fecha pasada.';renderMisOt();return;}
  _seg.guardando=true;
  const fila={workorder_number:ot,autor:currentProfile.nombre,resultado:_seg.resultado,nota:_seg.nota.trim()||null,proximo_control:_seg.fecha};
  const{error}=await sb.from('seguimientos_ot').insert(fila);
  _seg.guardando=false;
  if(error){_seg.error='No se pudo guardar: '+error.message;renderMisOt();return;}
  (_seg.hist[ot]=_seg.hist[ot]||[]).unshift({...fila,created_at:new Date().toISOString()});
  segAbrir(ot);
}

// Bloque que va al pie de cada tarjeta de MIS OT.
function segBloque(o){
  const ot=o.workorder_number,e=misotEsc,enSuc=segEnSucursal(o),hist=_seg.hist[ot]||[],ult=hist[0];
  const btn="flex:1;min-height:44px;border-radius:10px;border:1px solid var(--border2);background:transparent;color:var(--teal);font-family:'Inter',sans-serif;display:flex;align-items:center;justify-content:center;text-decoration:none;font-size:13px";
  let h='';
  if(enSuc){
    const ok=segVigente(ot);
    h+=`<div style="margin-top:6px;font-size:12px;font-weight:700;color:${ok?'#6ee7b7':'#fca5a5'}">🏤 ${enSuc.dias} días en sucursal · ${ok?'con seguimiento':'sin seguimiento vigente'}</div>`;
  }
  if(ult)h+=`<div style="margin-top:4px;font-size:12px;color:var(--text-muted)">Último: ${segFecha(ult.created_at)} ${e(SEG_RESULTADOS[ult.resultado])} · control ${segFecha(ult.proximo_control)}</div>`;
  h+=`<button onclick="segAbrir('${e(ot)}')" style="${btn};width:100%;margin-top:8px">${_seg.abierta===ot?'Cerrar':'Seguimiento'}</button>`;
  if(_seg.abierta!==ot)return h;
  const s=_seg.suc[ot];
  if(enSuc){
    const dir=s?[[s.street_name,s.street_number].filter(Boolean).join(' '),s.locality].filter(Boolean).join(', '):'';
    h+=`<div style="margin-top:8px;font-size:12px">Sucursal ${e(s?s.name:enSuc.planta)}${s?'<br>'+e([dir,segHorario(s.hours),s.phone].filter(Boolean).join(' · ')):''}</div>`;
  }
  const tel=v=>String(v||'').split('/')[0].replace(/[^\d+]/g,'');
  const llamar=(txt,n)=>tel(n)?`<a href="tel:${tel(n)}" style="${btn}">📞 ${txt}</a>`:`<span style="${btn};opacity:.4">📞 ${txt}</span>`;
  h+=`<div style="display:flex;gap:8px;margin-top:8px">${enSuc?llamar('Sucursal',s&&s.phone):''}${llamar('Cliente',o.contacto_celular)}<span style="${btn};color:var(--text-muted);opacity:.5" aria-disabled="true">WhatsApp · próximamente</span></div>`;
  h+=`<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px">${Object.entries(SEG_RESULTADOS).map(([k,t])=>`<button onclick="segElegir('${k}')" style="${btn};flex:0 0 auto;padding:0 10px;${_seg.resultado===k?'background:var(--teal);color:#fff':''}">${t}</button>`).join('')}</div>`;
  const campo="width:100%;box-sizing:border-box;min-height:44px;margin-top:4px;border-radius:10px;border:1px solid var(--border2);background:var(--surface);color:inherit;padding:0 10px;font-family:'Inter',sans-serif";
  h+=`<label style="display:block;font-size:12px;margin-top:10px">Nota<input type="text" maxlength="1000" value="${e(_seg.nota)}" oninput="_seg.nota=this.value" style="${campo}"></label>`;
  h+=`<label style="display:block;font-size:12px;margin-top:8px">Próximo control<input type="date" min="${segHoy()}" value="${e(_seg.fecha)}" onchange="_seg.fecha=this.value" style="${campo}"></label>`;
  if(_seg.error)h+=`<div role="alert" style="font-size:12px;color:#fca5a5;margin-top:6px">${e(_seg.error)}</div>`;
  h+=`<button onclick="segGuardar('${e(ot)}')" style="${btn};width:100%;margin-top:10px;background:var(--teal);color:#fff;font-weight:700">Guardar seguimiento</button>`;
  if(hist.length)h+=`<div style="margin-top:10px;border-top:1px solid var(--border2);padding-top:8px;font-size:12px;color:var(--text-muted)">${hist.map(x=>`${segFecha(x.created_at)} · ${e(x.autor)} · ${e(SEG_RESULTADOS[x.resultado])}${x.nota?' · '+e(x.nota):''}`).join('<br>')}</div>`;
  return h;
}
