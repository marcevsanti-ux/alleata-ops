// ── DASH DE GONZA Y ANDRÉS (inicio del portal) ──
// admin ve Equipo / Gonza / Andrés; cada responsable ve solo lo suyo.
// Es un filtro de pantalla, no un bloqueo de permisos.
// Las reglas (equipo, estados, plazos y feriados) tienen que coincidir con
// mobile.html (MIS OT) y automations/resumenEquipo.js de alleata-agent.
(function(){
  const EQUIPO=['Gonzalo Marvaldi','Andres Veyga'];
  const CORTO={'Gonzalo Marvaldi':'Gonza','Andres Veyga':'Andrés'};
  const ESTADOS=['Pre-Colecta','Despachado','En Proceso','Reprogramar','Configurar Terminal'];
  const PLAZOS={'ALLEATA':5,'CORREO ARGENTINO':9,'EPSA':9};
  const FERIADOS=['2026-10-12','2026-11-09','2026-11-23','2026-12-08','2026-12-25','2027-01-01','2027-02-08','2027-02-09','2027-03-24','2027-03-26','2027-04-02','2027-05-25','2027-06-21','2027-07-09','2027-08-16','2027-10-11','2027-12-08'];
  const TIPOS=[['instal','Instalación','Instalaciones'],['asist','Asistencia','Asistencias'],['cambio','Cambio','Cambios y rollout']];
  const CUADROS=[['vencida','Vencidas','#fca5a5','rgba(239,68,68,.15)'],['porvencer','Por vencer','#fcd34d','rgba(245,158,11,.15)'],['plazo','En plazo','#6ee7b7','rgba(29,191,142,.15)'],['sin','Sin plazo definido','#a0bdd0','var(--surface)']];
  const COLOR=Object.fromEntries(CUADROS.map(c=>[c[0],c[2]]));
  const MESES=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  let st={filas:[],meses:[],admin:false,quien:'',est:'',usuario:''};

  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const diaAR=v=>new Date(v).toLocaleDateString('en-CA',{timeZone:'America/Argentina/Buenos_Aires'});

  function diasHabiles(desde,hasta){
    const d=new Date(diaAR(desde)+'T00:00:00Z'),fin=new Date(diaAR(hasta)+'T00:00:00Z');
    let n=0;
    while(d<fin){
      d.setUTCDate(d.getUTCDate()+1);
      const w=d.getUTCDay();
      if(w!==0&&w!==6&&!FERIADOS.includes(d.toISOString().slice(0,10)))n++;
    }
    return n;
  }

  function preparar(o){
    const t=(o.record_type||'').toLowerCase();
    const tipo=TIPOS.findIndex(x=>t.startsWith(x[0]));
    const log=(o.logistica||'').toUpperCase().trim();
    const lim=PLAZOS[log]||null;
    const dias=o.sf_created_at?diasHabiles(o.sf_created_at,new Date()):null;
    const est=(!lim||dias===null)?'sin':dias>lim?'vencida':dias>=lim-1?'porvencer':'plazo';
    return {...o,tipo,log,lim,dias,est,atraso:est==='sin'?-9999:dias-lim};
  }

  // Mes actual y los dos anteriores, con cortes a la medianoche argentina (03:00 UTC).
  function ultimosMeses(){
    const [a,m]=diaAR(new Date()).split('-').map(Number);
    const corte=(y,mm)=>new Date(Date.UTC(y,mm,1,3)).toISOString().slice(0,19);
    return [2,1,0].map(k=>{
      const ini=new Date(Date.UTC(a,m-1-k,1));
      const y=ini.getUTCFullYear(),mm=ini.getUTCMonth();
      return {nombre:MESES[mm],desde:corte(y,mm),hasta:corte(y,mm+1),por:{}};
    });
  }

  async function cargar(){
    const cont=document.getElementById('equipoDash');
    if(!cont||!currentProfile)return;
    const nombre=currentProfile.nombre||'';
    const admin=currentProfile.rol==='admin';
    if(!admin&&!EQUIPO.includes(nombre)){cont.style.display='none';cont.innerHTML='';return;}
    if(st.usuario!==nombre)st={filas:[],meses:[],admin,quien:admin?'':nombre,est:'',usuario:nombre};
    st.admin=admin;
    cont.style.display='block';
    if(!cont.innerHTML)cont.innerHTML='<div class="card">Cargando OT del equipo...</div>';
    const quienes=admin?EQUIPO:[nombre];
    try{
      const meses=ultimosMeses();
      const abiertas=sb.from('sf_workorders')
        .select('sf_id,workorder_number,record_type,status,logistica,responsable,cuenta,nombre_comercio,sf_created_at')
        .in('responsable',quienes).in('status',ESTADOS);
      const conteos=meses.flatMap(mes=>quienes.map(async q=>{
        const{count,error}=await sb.from('sf_workorders').select('id',{count:'exact',head:true})
          .eq('responsable',q).gte('fecha_exitoso',mes.desde).lt('fecha_exitoso',mes.hasta);
        if(error)throw error;
        mes.por[q]=count||0;
      }));
      const[{data,error}]=await Promise.all([abiertas,...conteos]);
      if(error)throw error;
      st.filas=(data||[]).map(preparar).filter(o=>o.tipo>=0);
      st.meses=meses;
      pintar();
    }catch(e){
      console.error('[Dash equipo]',e);
      cont.innerHTML='<div class="card">No se pudo cargar el dash del equipo: '+esc(e.message)+'</div>';
    }
  }

  function pintar(){
    const cont=document.getElementById('equipoDash');
    const filas=st.filas.filter(o=>!st.quien||o.responsable===st.quien);
    const n=(l,e)=>l.filter(o=>o.est===e).length;
    const caja='background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px';
    const h3=t=>`<div style="font-size:13px;font-weight:700;margin-bottom:10px">${t}</div>`;

    let h=`<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;margin-bottom:12px">
      <div style="font-size:13px;color:var(--text-muted)">${filas.length} OT abiertas</div><div style="display:flex;gap:8px">`;
    if(st.admin)h+=[['','Equipo'],...EQUIPO.map(e=>[e,CORTO[e]])].map(([v,t])=>
      `<button type="button" data-quien="${esc(v)}" aria-pressed="${st.quien===v}" style="min-height:36px;padding:0 18px;border-radius:8px;border:1px solid var(--border2);background:${st.quien===v?'var(--teal)':'var(--surface)'};color:${st.quien===v?'#06251c':'var(--text)'};font:700 13px 'Inter',sans-serif;cursor:pointer">${t}</button>`).join('');
    h+=`<button type="button" data-recargar aria-label="Actualizar" class="btn-ghost btn-sm">↺</button></div></div>`;

    h+=`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:12px">`+
      CUADROS.map(([id,t,c,bg])=>`<button type="button" data-est="${id}" aria-pressed="${st.est===id}" style="text-align:left;background:${bg};border:2px solid ${st.est===id?c:'transparent'};border-radius:12px;padding:14px;color:${c};font-family:'Inter',sans-serif;cursor:pointer"><div style="font-size:30px;font-weight:800">${n(filas,id)}</div><div style="font-size:12px">${t}</div></button>`).join('')+`</div>`;

    const quienes=st.quien?[st.quien]:(st.admin?EQUIPO:[st.usuario]);
    const tot=st.meses.map(m=>quienes.reduce((s,q)=>s+(m.por[q]||0),0));
    const max=Math.max(1,...tot);
    h+=`<div style="display:flex;flex-wrap:wrap;gap:12px;margin-bottom:12px"><div style="flex:1 1 280px;${caja}">${h3('Exitosas por mes')}`+
      st.meses.map((m,i)=>`<div style="display:flex;align-items:center;gap:10px;font-size:12px;margin-bottom:10px"><span style="width:80px;color:var(--text-mid)">${m.nombre}</span><div style="flex:1;height:10px;background:var(--surface2);border-radius:5px"><div style="width:${Math.round(tot[i]/max*100)}%;height:10px;background:var(--teal);border-radius:5px"></div></div><strong style="width:34px;text-align:right">${tot[i]}</strong></div>`).join('')+`</div>`;

    const logs=[['ALLEATA','Alleata (5 días)'],['CORREO ARGENTINO','Correo Argentino (9)'],['EPSA','EPSA (9)'],[null,'Otras (sin plazo)']];
    h+=`<div style="flex:1 1 300px;${caja}">${h3('Abiertas por logística')}<div style="display:grid;grid-template-columns:2fr 1fr 1fr;gap:8px;font-size:12px"><span style="color:var(--text-muted)">Logística (plazo)</span><span style="color:var(--text-muted);text-align:right">Abiertas</span><span style="color:var(--text-muted);text-align:right">Vencidas</span>`+
      logs.map(([k,t])=>{const l=filas.filter(o=>k?o.log===k:!o.lim);return `<span>${t}</span><span style="text-align:right">${l.length}</span><strong style="text-align:right;color:${COLOR.vencida}">${k?n(l,'vencida'):'—'}</strong>`;}).join('')+`</div></div>`;

    h+=`<div style="flex:1 1 240px;${caja}">${h3('Por prioridad')}`+
      TIPOS.map((t,i)=>{const l=filas.filter(o=>o.tipo===i);return `<div style="display:flex;justify-content:space-between;background:var(--surface2);border-radius:8px;padding:9px 12px;font-size:12px;margin-bottom:8px"><span>${t[2]} · <strong>${l.length}</strong></span><span style="color:${COLOR.vencida}">${n(l,'vencida')} vencidas</span></div>`;}).join('')+`</div></div>`;

    const lista=filas.filter(o=>!st.est||o.est===st.est).sort((a,b)=>b.atraso-a.atraso);
    const titulo=st.est?CUADROS.find(c=>c[0]===st.est)[1]:'Todas las abiertas';
    const th=(t,r)=>`<th style="position:sticky;top:0;background:var(--surface);padding:8px 6px;color:var(--text-muted);text-align:${r?'right':'left'}">${t}</th>`;
    const td='padding:8px 6px;border-top:1px solid var(--border2)';
    h+=`<div style="${caja};margin-bottom:18px">${h3(titulo+' ('+lista.length+')')}<div style="max-height:360px;overflow:auto"><table style="width:100%;min-width:720px;border-collapse:collapse;font-size:12px"><thead><tr>${th('OT')}${th('Cliente')}${th('Tipo')}${th('Logística')}${th('Estado')}${th('Responsable')}${th('Días / plazo',true)}</tr></thead><tbody>`+
      lista.map(o=>{
        const ot=esc((o.workorder_number||'').replace(/^0+/,''));
        const link=o.sf_id?`<a href="https://alleata.lightning.force.com/lightning/r/WorkOrder/${encodeURIComponent(o.sf_id)}/view" target="_blank" rel="noopener" style="color:var(--teal);text-decoration:underline">${ot}</a>`:ot;
        return `<tr><td style="${td};font-weight:700">${link}</td><td style="${td}">${esc((o.cuenta||o.nombre_comercio||'—').replace(/ - SUC.*$/,''))}</td><td style="${td}">${TIPOS[o.tipo][1]}</td><td style="${td}">${esc(o.logistica||'—')}</td><td style="${td}">${esc(o.status)}</td><td style="${td}">${esc(CORTO[o.responsable]||o.responsable)}</td><td style="${td};text-align:right;font-weight:700;color:${COLOR[o.est]}">${o.lim&&o.dias!==null?o.dias+' / '+o.lim:(o.dias??'—')}</td></tr>`;
      }).join('')+`</tbody></table></div></div>`;
    cont.innerHTML=h;
  }

  document.addEventListener('click',ev=>{
    const b=ev.target.closest('#equipoDash button');
    if(!b)return;
    if('recargar' in b.dataset){cargar();return;}
    if('quien' in b.dataset)st.quien=b.dataset.quien;
    else if(b.dataset.est)st.est=st.est===b.dataset.est?'':b.dataset.est;
    pintar();
  });

  window.EquipoDash={cargar};
})();
