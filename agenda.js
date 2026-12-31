// ── AGENDA DE SEGUIMIENTOS (inicio del portal) ──
// Calendario semanal de las OT a controlar. Comparte datos y formulario con MIS OT (seguimiento.js).
// admin ve Equipo / Gonza / Andrés; cada responsable ve lo suyo.
(function(){
  const EQUIPO=['Gonzalo Marvaldi','Andres Veyga'];
  const CORTO={'Gonzalo Marvaldi':'Gonza','Andres Veyga':'Andrés'};
  // color por responsable: fondo y borde de la tarjeta; el estado sigue en el texto
  const COLOR={'Gonzalo Marvaldi':'#2dd4bf','Andres Veyga':'#c084fc'};
  const ESTADOS=['Pre-Colecta','Despachado','En Proceso','Reprogramar','Configurar Terminal'];
  const DIAS=['Lun','Mar','Mié','Jue','Vie','Sáb'];
  let st={filas:[],quien:'',semana:0,usuario:''};
  const cont=()=>document.getElementById('agendaSeg');
  const cliente=o=>(o.cuenta||o.nombre_comercio||'—').replace(/ - SUC.*$/,'');
  const numero=o=>String(o.workorder_number||'').replace(/^0+/,'');

  function lunes(offset){
    const d=new Date(segHoy()+'T00:00:00Z');
    d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7)+offset*7);
    return d;
  }

  async function cargar(){
    const c=cont();
    if(!c||!currentProfile)return;
    const nombre=currentProfile.nombre||'',admin=currentProfile.rol==='admin';
    if(!admin&&!EQUIPO.includes(nombre)){c.style.display='none';c.innerHTML='';return;}
    if(st.usuario!==nombre){st={filas:[],quien:admin?'':nombre,semana:0,usuario:nombre};_seg.abierta=null;}
    c.style.display='block';
    const{data,error}=await sb.from('sf_workorders')
      .select('sf_id,workorder_number,record_type,status,logistica,responsable,cuenta,nombre_comercio,ciudad,provincia,contacto_celular,observacion_resumen,tracking_envio,fecha_entrada_proceso,historia_ca_envio,estado_ca_envio')
      .in('responsable',admin?EQUIPO:[nombre]).in('status',ESTADOS);
    if(error){c.innerHTML='<div class="card">No se pudo cargar la agenda: '+segEsc(error.message)+'</div>';return;}
    st.filas=(data||[]).filter(o=>/^(instal|asist|cambio)/i.test(o.record_type||''));
    await segCargar(st.filas);
    pintar();
  }

  function pintar(){
    const c=cont();
    if(!c)return;
    const hoy=segHoy(),admin=currentProfile.rol==='admin';
    const agenda=st.filas.filter(o=>(!st.quien||o.responsable===st.quien)&&segFechaAgenda(o));
    const boton=(attr,txt,activo,label,color)=>`<button type="button" ${attr} ${label?`aria-label="${label}"`:''} style="min-height:36px;padding:0 14px;border-radius:8px;border:${color?'2px':'1px'} solid ${color||'var(--border2)'};background:${activo?(color||'var(--teal)'):'var(--surface)'};color:${activo?'#06251c':(color||'var(--text)')};font:700 13px 'Inter',sans-serif;cursor:pointer">${txt}</button>`;
    const item=(o,extra)=>`<button type="button" data-ot="${segEsc(o.workorder_number)}" style="display:block;width:100%;text-align:left;margin-bottom:6px;padding:7px 8px;border-radius:8px;cursor:pointer;font:12px 'Inter',sans-serif;color:var(--text);background:${COLOR[o.responsable]||'#94a3b8'}26;border:2px solid ${_seg.abierta===o.workorder_number?'#fff':(COLOR[o.responsable]||'#94a3b8')}"><span style="display:inline-block;margin-bottom:4px;padding:1px 7px;border-radius:6px;font-weight:700;font-size:11px;color:#06251c;background:${COLOR[o.responsable]||'#94a3b8'}">${segEsc(CORTO[o.responsable]||o.responsable)}</span><br><strong>${segEsc(cliente(o))}</strong><br><span style="font-weight:700;color:${segEstado(o).color}">${segEsc(segEstado(o).texto)}</span><br>OT ${segEsc(numero(o))}${segEnSucursal(o)?' · 🏤 '+segEnSucursal(o).dias+' d<br><strong style="color:'+segPlazo(o).color+'">'+segPlazo(o).texto+'</strong>':''}<br>📞 ${segEsc(o.contacto_celular||'sin teléfono')}${segEnSucursal(o)?'<br>Suc. '+segEsc(_seg.suc[o.workorder_number]?.name||segEnSucursal(o).planta):''}<br><span style="color:var(--text-muted)">${segEsc(extra||'')}</span></button>`;
    const lun=lunes(st.semana);
    const dias=DIAS.map((n,i)=>{const d=new Date(lun);d.setUTCDate(d.getUTCDate()+i);return {n,f:d.toISOString().slice(0,10)};});
    const vencidas=agenda.filter(o=>segFechaAgenda(o)<hoy).sort((a,b)=>segEstado(a).orden-segEstado(b).orden||segFechaAgenda(a).localeCompare(segFechaAgenda(b)));

    let h=`<div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px;margin-bottom:18px;color:var(--text)">
      <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;margin-bottom:12px">
      <div style="font-size:14px;font-weight:700">📅 Agenda de seguimientos · ${segFecha(dias[0].f)} al ${segFecha(dias[5].f)}</div><div style="display:flex;flex-wrap:wrap;gap:8px">`;
    if(admin)h+=[['','Equipo'],...EQUIPO.map(e=>[e,CORTO[e]])].map(([v,t])=>boton(`data-quien="${segEsc(v)}"`,t,st.quien===v,'',COLOR[v])).join('');
    h+=boton('data-sem="-1"','‹',false,'Semana anterior')+boton('data-sem="0"','Hoy',false)+boton('data-sem="1"','›',false,'Semana siguiente')+boton('data-recargar','↺',false,'Actualizar')+`</div></div>`;
    if(vencidas.length)h+=`<div style="font-size:12px;font-weight:700;color:#fca5a5;margin-bottom:6px">Vencidas (${vencidas.length})</div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:6px;margin-bottom:10px">`+
      vencidas.map(o=>item(o,'era el '+segFecha(segFechaAgenda(o)))).join('')+`</div>`;
    h+=`<div style="overflow-x:auto"><div style="display:grid;grid-template-columns:repeat(6,minmax(130px,1fr));gap:8px">`+
      dias.map(d=>{
        const l=d.f<hoy?[]:agenda.filter(o=>segFechaAgenda(o)===d.f).sort((a,b)=>segEstado(a).orden-segEstado(b).orden);
        return `<div style="background:var(--surface2);border-radius:10px;padding:8px;min-height:120px;border:1px solid ${d.f===hoy?'var(--teal)':'transparent'}"><div style="font-size:12px;font-weight:700;margin-bottom:8px">${d.n} ${segFecha(d.f)}${d.f===hoy?' · hoy':''}${l.length?' ('+l.length+')':''}</div>`+
          l.map(o=>item(o)).join('')+`</div>`;
      }).join('')+`</div></div>`;
    if(!agenda.length)h+=`<div style="font-size:12px;color:var(--text-muted);margin-top:8px">No hay controles agendados.</div>`;
    const sel=st.filas.find(o=>o.workorder_number===_seg.abierta);
    if(sel){
      const link=sel.sf_id?`<a href="https://alleata.lightning.force.com/lightning/r/WorkOrder/${encodeURIComponent(sel.sf_id)}/view" target="_blank" rel="noopener" style="color:var(--teal)">Ver en Salesforce</a>`:'';
      h+=`<div style="margin-top:12px;max-width:560px;border:1px solid var(--border2);border-radius:12px;padding:12px"><div style="font-size:14px;font-weight:700">OT ${segEsc(numero(sel))} · ${segEsc(cliente(sel))}</div><div style="font-size:12px;color:var(--text-muted)">${segEsc([sel.logistica,sel.status,sel.ciudad,CORTO[sel.responsable]].filter(Boolean).join(' · '))} ${link}</div>${segBloque(sel)}</div>`;
    }
    h+=`</div>`;
    segPintar=pintar;
    c.innerHTML=h;
  }

  document.addEventListener('click',ev=>{
    const b=ev.target.closest('#agendaSeg button');
    if(!b)return;
    if(b.dataset.ot){segPintar=pintar;segAbrir(b.dataset.ot);return;}
    if('recargar' in b.dataset){cargar();return;}
    if('quien' in b.dataset){st.quien=b.dataset.quien;_seg.abierta=null;}
    else if('sem' in b.dataset)st.semana=b.dataset.sem==='0'?0:st.semana+Number(b.dataset.sem);
    else return;
    pintar();
  });

  window.AgendaSeg={cargar};
})();
