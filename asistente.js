// ── ASISTENTE ALLEATA (chat del equipo) ──
// Ventana flotante que consulta a alleata-mcp (POST /portal/ask) con la sesión del portal.
// Los permisos se controlan en el servidor; acá solo se decide si se muestra el botón.
// La conversación vive en la memoria de la página: no se guarda en el navegador.
(function(){
  const URL_ASISTENTE='https://alleata-mcp-production.up.railway.app/portal/ask';
  const ROLES=['admin','ceo','operador','logistica'];
  const EJEMPLOS=['¿Cómo está la OT 26625?','Actualizá la OT 26625','¿Qué OT están vencidas?','Buscá una guía de EPSA o Correo'];

  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Primero se escapa todo; después se reconocen **negrita** y links https.
  const formato=t=>esc(t)
    .replace(/\*\*([^*\n]+)\*\*/g,'<b>$1</b>')
    .replace(/https:\/\/[^\s<)]+[^\s<).,;:]/g,u=>`<a href="${u}" target="_blank" rel="noopener noreferrer">${/lightning\.force\.com/.test(u)?'Abrir en Salesforce ↗':u}</a>`);

  const css=document.createElement('style');
  css.textContent=`
  #asisBtn{position:fixed;right:20px;bottom:20px;z-index:900;width:54px;height:54px;border-radius:50%;border:0;cursor:pointer;background:#1dbf8e;color:#04231a;font-size:24px;box-shadow:0 6px 20px rgba(0,0,0,.35);display:none}
  #asisPanel{position:fixed;right:20px;bottom:84px;z-index:901;width:390px;max-width:calc(100vw - 24px);height:560px;max-height:calc(100vh - 110px);background:#0f2438;border:1px solid rgba(255,255,255,.14);border-radius:14px;box-shadow:0 14px 44px rgba(0,0,0,.5);display:none;flex-direction:column;overflow:hidden;color:#e8f0f7;font-size:13px}
  #asisPanel header{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.1)}
  #asisPanel header small{display:block;color:#a0bdd0;font-size:11px}
  #asisPanel header button{background:none;border:0;color:#a0bdd0;font-size:20px;cursor:pointer}
  #asisMsgs{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px}
  .asisMsg{max-width:88%;padding:9px 11px;border-radius:11px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}
  .asisMsg.yo{align-self:flex-end;background:#1dbf8e;color:#04231a}
  .asisMsg.bot{align-self:flex-start;background:rgba(255,255,255,.07)}
  .asisMsg a{color:#6ee7b7}
  .asisChip{align-self:flex-start;background:none;border:1px solid rgba(255,255,255,.18);color:#a0bdd0;border-radius:16px;padding:6px 11px;cursor:pointer;font-size:12px}
  #asisForm{display:flex;gap:8px;padding:10px;border-top:1px solid rgba(255,255,255,.1)}
  #asisInput{flex:1;resize:none;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);border-radius:9px;color:#e8f0f7;padding:9px 10px;font:inherit}
  #asisEnviar{background:#1dbf8e;color:#04231a;border:0;border-radius:9px;padding:0 14px;font-weight:700;cursor:pointer}
  #asisEnviar:disabled{opacity:.45;cursor:default}
  @media(max-width:600px){#asisPanel{right:12px;bottom:80px}}`;
  document.head.appendChild(css);

  const btn=document.createElement('button');
  btn.id='asisBtn';btn.type='button';btn.title='Asistente Alleata';btn.setAttribute('aria-label','Abrir Asistente Alleata');btn.textContent='💬';
  const panel=document.createElement('div');
  panel.id='asisPanel';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Asistente Alleata');
  panel.innerHTML=`<header><div><b>Asistente Alleata</b><small>OT, envíos, guías y stock</small></div><button type="button" id="asisCerrar" aria-label="Cerrar">×</button></header>
    <div id="asisMsgs" aria-live="polite"></div>
    <form id="asisForm"><textarea id="asisInput" rows="1" maxlength="1500" placeholder="Preguntá por una OT, guía, cliente…"></textarea><button id="asisEnviar" type="submit">Enviar</button></form>`;
  document.body.append(btn,panel);

  const $=id=>document.getElementById(id);
  const msgs=$('asisMsgs'),input=$('asisInput'),enviar=$('asisEnviar');
  let ocupado=false,usuario=null;

  function burbuja(texto,quien){
    const d=document.createElement('div');
    d.className='asisMsg '+quien;
    d.innerHTML=quien==='bot'?formato(texto):esc(texto);
    msgs.appendChild(d);msgs.scrollTop=msgs.scrollHeight;
    return d;
  }

  function saludo(){
    msgs.innerHTML='';
    burbuja('Hola, preguntame por una OT, una guía o el stock. Si el estado no coincide con Salesforce, pedime que actualice la OT.','bot');
    EJEMPLOS.forEach(e=>{
      const c=document.createElement('button');
      c.type='button';c.className='asisChip';c.textContent=e;
      c.onclick=()=>{input.value=e;input.focus();};
      msgs.appendChild(c);
    });
  }

  async function preguntar(texto){
    if(ocupado||!texto)return;
    ocupado=true;enviar.disabled=true;
    burbuja(texto,'yo');
    const espera=burbuja('Consultando…','bot');
    let respuesta;
    try{
      const {data}=await sb.auth.getSession();
      const res=await fetch(URL_ASISTENTE,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(data?.session?.access_token||'')},body:JSON.stringify({text:texto}),signal:AbortSignal.timeout(110000)});
      const j=await res.json().catch(()=>({}));
      respuesta=res.ok?j.reply:(res.status===404?'El asistente todavía no está activado en el servidor.':j.error||'No pude responder ahora.');
    }catch(e){
      respuesta='No pude conectar con el asistente. Probá de nuevo.';
    }
    espera.innerHTML=formato(respuesta);msgs.scrollTop=msgs.scrollHeight;
    ocupado=false;enviar.disabled=false;
  }

  btn.onclick=()=>{const abrir=panel.style.display!=='flex';panel.style.display=abrir?'flex':'none';if(abrir)input.focus();};
  $('asisCerrar').onclick=()=>{panel.style.display='none';};
  $('asisForm').onsubmit=ev=>{ev.preventDefault();const t=input.value.trim();if(!t||ocupado)return;input.value='';preguntar(t);};
  input.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();$('asisForm').requestSubmit();}else if(ev.key==='Escape')panel.style.display='none';};

  // El botón aparece solo con sesión iniciada y rol habilitado; al cambiar de usuario se borra la conversación.
  function revisar(){
    const p=typeof currentProfile!=='undefined'?currentProfile:null;
    const id=p&&ROLES.includes(p.rol)?(p.id||p.email||p.nombre):null;
    if(id===usuario)return;
    usuario=id;
    btn.style.display=id?'block':'none';
    panel.style.display='none';
    saludo();
  }
  setInterval(revisar,800);
})();
