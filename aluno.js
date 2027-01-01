/* ============================================================
   ALUNO.JS — Portal do Aluno (login por Matrícula + PIN)
   Fase 4 — Sistema C.P.A
   Depende de: firebase-config.js (fbDB)
   ============================================================ */

let alunoAtual=null;

function toastAl(msg,tipo='success'){
  const el=document.createElement('div');
  el.className='toastm'+(tipo==='error'?' error':'');
  el.textContent=msg;
  document.getElementById('toasts').appendChild(el);
  setTimeout(()=>el.remove(),2600);
}
function mostrarErroAl(msg){
  const e=document.getElementById('errMsg');
  e.textContent=msg;e.style.display='block';
}

async function fazerLoginAluno(){
  const mt=document.getElementById('authMt').value.trim();
  const pin=document.getElementById('authPin').value.trim();
  document.getElementById('errMsg').style.display='none';
  if(!mt||!pin){mostrarErroAl('Preencha a matrícula e o PIN.');return}
  if(!fbDB){mostrarErroAl('Não foi possível ligar ao servidor ('+(window.firebaseInitError||'Firebase não iniciou')+'). Verifique a internet e recarregue a página.');return}
  try{
    const snap=await fbDB.collection('alunos').where('mt','==',mt).get();
    if(snap.empty){mostrarErroAl('Matrícula não encontrada.');return}
    const candidatos=snap.docs.filter(d=>d.data().tipo==='bol'&&d.data().alunoPin===pin);
    if(!candidatos.length){mostrarErroAl('PIN incorrecto.');return}
    // Vários anos: usa o registo do ano actual (não encerrado); senão o mais recente
    candidatos.sort((x,y)=>{
      const a=x.data(),b=y.data();
      if(!!a.fechado!==!!b.fechado)return a.fechado?1:-1;
      return String(b.an||'').localeCompare(String(a.an||''))||((b.updatedAt?.seconds||0)-(a.updatedAt?.seconds||0));
    });
    const doc=candidatos[0];
    alunoAtual={id:doc.id,...doc.data()};
    sessionStorage.setItem('cpa_aluno_sessao',JSON.stringify(alunoAtual));
    mostrarPainelAluno();
  }catch(e){
    console.error(e);
    mostrarErroAl('Erro: '+(e.message||e.code||'falha desconhecida')+'. Verifique a internet e tente novamente.');
  }
}

function sairAluno(){
  sessionStorage.removeItem('cpa_aluno_sessao');
  alunoAtual=null;
  document.getElementById('authArea').style.display='block';
  document.getElementById('appArea').style.display='none';
  document.getElementById('authMt').value='';
  document.getElementById('authPin').value='';
}

function mostrarPainelAluno(){
  document.getElementById('authArea').style.display='none';
  document.getElementById('appArea').style.display='block';
  document.getElementById('quemEsta').textContent='🎓 '+alunoAtual.nm;
  renderNotasAluno();
  renderBoasVindasAluno();
  prepararBarraPortal();
  document.getElementById('avatarTop').textContent=iniciaisNome(alunoAtual.nm);
  carregarMateriaisAluno();
  carregarNotificacoesAluno();
  carregarPropinasAluno();
  carregarAssiduidadeAluno();
  carregarCabecalhoEscola();
  carregarHorarioPortal([alunoAtual.tr],'horarioAlunoList');
  carregarDatasPortal([alunoAtual.tr],'datasAlunoList');
  pushAutoRegistar(alunoAtual.mt,'aluno',toastAl,fbDB,'avisoPush');
  iniciarMonitorNotificacoes('cpa_vistas_aluno_'+alunoAtual.mt,async()=>(await fbDB.collection('notificacoes').where('alunoMt','==',alunoAtual.mt).limit(50).get()).docs,carregarNotificacoesAluno);
}

function closeModalAl(id){document.getElementById(id).classList.remove('open')}

// ── NOTIFICAÇÕES DO ALUNO ──
async function carregarNotificacoesAluno(){
  const el=document.getElementById('notifAlunoList');
  if(!el)return;
  el.innerHTML='<div class="empty">A carregar...</div>';
  try{
    const snap=await fbDB.collection('notificacoes').where('alunoMt','==',alunoAtual.mt).limit(50).get();
    const agora=Date.now();
    const validos=snap.docs.filter(d=>{const x=d.data();if(x.expiraEm&&x.expiraEm<agora){d.ref.delete().catch(()=>{});return false}return true});
    actualizarBadgeNotif(validos.length);
    if(!validos.length){el.innerHTML='<div class="empty">Sem notificações.</div>';return}
    const docsOrdenados=validos.sort((a,b)=>(b.data().data?.seconds||0)-(a.data().data?.seconds||0)).slice(0,20);
    el.innerHTML=docsOrdenados.map(doc=>{
      const n=doc.data();
      const dt=n.data?.toDate?n.data.toDate().toLocaleDateString('pt-PT'):'';
      return `<div class="notif" style="position:relative;padding-right:34px">${n.texto}<div style="color:var(--mu);font-size:.66rem;margin-top:4px">${dt}</div><span onclick="apagarNotificacaoAluno('${doc.id}')" style="position:absolute;top:8px;right:8px;cursor:pointer;font-size:.85rem;color:var(--mu)">✕</span></div>`;
    }).join('');
  }catch(e){el.innerHTML='<div class="empty">Erro: '+(e.message||e.code||'falha desconhecida')+'</div>';console.error(e);}
}
async function apagarNotificacaoAluno(id){
  try{
    await fbDB.collection('notificacoes').doc(id).delete();
    carregarNotificacoesAluno();
  }catch(e){toastAl('Erro ao apagar notificação.','error');console.error(e);}
}

// ── SITUAÇÃO DE PROPINAS DO ALUNO ──
async function carregarPropinasAluno(){
  const el=document.getElementById('propinasAlunoList');
  if(!el)return;
  el.innerHTML='<div class="empty">A carregar...</div>';
  try{
    const snap=await fbDB.collection('propinas').where('alunoNome','==',alunoAtual.nm).get();
    if(snap.empty){el.innerHTML='<div class="empty">Nenhum pagamento registado ainda.</div>';return}
    const resultados=snap.docs.map(d=>d.data()).sort((a,b)=>(b.mes||'').localeCompare(a.mes||''));
    el.innerHTML=resultados.slice(0,12).map(p=>`<div class="notif" style="background:rgba(16,185,129,.1);border-color:rgba(16,185,129,.3)">✅ ${p.mes} — ${p.valor} MT (${p.metodo})</div>`).join('');
  }catch(e){el.innerHTML='<div class="empty">Erro ao carregar propinas.</div>';console.error(e);}
}

// ── ALTERAR PIN ──
function abrirAlterarPin(){
  document.getElementById('pinAtual').value='';
  document.getElementById('pinNovo').value='';
  document.getElementById('pinErro').style.display='none';
  document.getElementById('moPin').classList.add('open');
}
async function confirmarAlterarPin(){
  const atual=document.getElementById('pinAtual').value;
  const novo=document.getElementById('pinNovo').value;
  const erroEl=document.getElementById('pinErro');
  erroEl.style.display='none';
  if(atual!==alunoAtual.alunoPin){erroEl.textContent='PIN actual incorrecto.';erroEl.style.display='block';return}
  if(!/^\d{4}$/.test(novo)){erroEl.textContent='O novo PIN deve ter exactamente 4 dígitos.';erroEl.style.display='block';return}
  try{
    await fbDB.collection('alunos').doc(alunoAtual.id).update({alunoPin:novo});
    alunoAtual.alunoPin=novo;
    sessionStorage.setItem('cpa_aluno_sessao',JSON.stringify(alunoAtual));
    closeModalAl('moPin');
    toastAl('PIN alterado com sucesso!','success');
  }catch(e){
    erroEl.textContent='Erro: '+(e.message||e.code);
    erroEl.style.display='block';
  }
}

function renderNotasAluno(){
  const b=alunoAtual;
  const el=document.getElementById('notasCard');
  let rows='';
  Object.entries(b.notas||{}).forEach(([disc,n])=>{
    if(!n.t1&&!n.t2&&!n.t3)return;
    rows+=`<tr><td>${disc}</td><td>${n.t1||'—'}</td><td>${n.t2||'—'}</td><td>${n.t3||'—'}</td><td style="font-weight:700;color:${n.media>=10?'var(--ok)':'var(--dg)'}">${n.media>0?n.media.toFixed(1):'—'}</td></tr>`;
  });
  el.innerHTML=`
    <div class="mediaBox">
      <div class="n" style="color:${b.apv?'var(--ok)':'var(--dg)'}">${(b.mg||0).toFixed(1)}</div>
      <div style="font-size:.72rem;color:var(--mu)">Média Global</div>
      <span class="st ${b.apv?'apv':'rep'}">${b.apv?'✅ APROVADO':'❌ REPROVADO'}</span>
    </div>
    <div style="font-size:.72rem;color:var(--mu);margin-bottom:9px">${[b.tr,classeTxt(b.cl),b.tn,b.an,b.pd].filter(Boolean).join(' · ')}</div>
    ${rows?`<table><thead><tr><th>Disciplina</th><th>1ºT</th><th>2ºT</th><th>3ºT</th><th>Média</th></tr></thead><tbody>${rows}</tbody></table>`:'<div class="empty">Sem notas lançadas ainda.</div>'}
  `;
}

async function carregarMateriaisAluno(){
  const el=document.getElementById('matAlunoList');
  el.innerHTML='<div class="empty">A carregar...</div>';
  try{
    const snap=await fbDB.collection('materiais').where('turma','==',alunoAtual.tr).get();
    if(snap.empty){el.innerHTML='<div class="empty">Nenhum material disponível para a sua turma ainda.</div>';return}
    const docs=snap.docs.sort((a,b)=>(b.data().data?.seconds||0)-(a.data().data?.seconds||0));
    el.innerHTML=docs.map(doc=>{
      const m=doc.data();
      let acao='';
      if(m.tipo==='link')acao=`<a href="${m.link}" target="_blank">🔗 Abrir Link</a>`;
      else if(m.tipo==='arquivo'){
        acao=m.totalChunks
          ?`<span class="abrirTxt" onclick="baixarMaterialChunked('${doc.id}','${m.nomeArquivo.replace(/'/g,"\\'")}',this)">⬇️ Descarregar</span>`
          :`<a href="${m.conteudoBase64}" download="${m.nomeArquivo}">⬇️ Descarregar</a>`;
      }
      else acao=`<span class="abrirTxt" onclick="this.nextElementSibling.style.display='block';this.style.display='none'">📝 Ler Texto</span><div style="display:none;font-size:.76rem;margin-top:6px;white-space:pre-wrap">${m.texto}</div>`;
      const dataEnv=m.data?.toDate?m.data.toDate().toLocaleString('pt-PT',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
      return `<div class="matItem"><div class="tt">${m.titulo}</div><div class="ds">${[m.disciplina,m.professorNome].filter(Boolean).join(' · ')}${dataEnv?' · 📅 '+dataEnv:''}${m.descricao?' — '+m.descricao:''}</div>${acao}</div>`;
    }).join('');
  }catch(e){el.innerHTML='<div class="empty">Erro ao carregar materiais.</div>';console.error(e);}
}

// Mantém sessão activa ao recarregar a página (dentro da mesma aba)
(function(){
  const salvo=sessionStorage.getItem('cpa_aluno_sessao');
  if(salvo){
    try{alunoAtual=JSON.parse(salvo);mostrarPainelAluno();}catch(e){}
  }
})();

// Reconstrói um ficheiro grande a partir dos seus pedaços ("chunks") e inicia o download
async function baixarMaterialChunked(materialId,nomeArquivo,elClicado){
  const textoOriginal=elClicado.textContent;
  elClicado.textContent='⏳ A preparar...';
  try{
    const snap=await fbDB.collection('materiais').doc(materialId).collection('chunks').get();
    if(snap.empty){toastAl('Não foi possível encontrar as partes deste ficheiro.','error');elClicado.textContent=textoOriginal;return}
    const chunksOrdenados=snap.docs.sort((a,b)=>parseInt(a.id)-parseInt(b.id));
    const dataUrlCompleta=chunksOrdenados.map(d=>d.data().data).join('');
    const a=document.createElement('a');
    a.href=dataUrlCompleta;
    a.download=nomeArquivo;
    document.body.appendChild(a);
    a.click();
    a.remove();
    elClicado.textContent=textoOriginal;
  }catch(e){
    console.error(e);
    toastAl('Erro ao descarregar o ficheiro.','error');
    elClicado.textContent=textoOriginal;
  }
}

// ── ASSIDUIDADE (por mês) ──
function resumoAssiduidade(registos,nome){
  const meses={};
  registos.forEach(r=>{
    const e=(r.lista||[]).find(x=>x.nm===nome);
    if(!e)return;
    const m=(r.data||'').slice(0,7);
    if(!meses[m])meses[m]={p:0,f:0};
    if(e.p)meses[m].p++;else meses[m].f++;
  });
  return Object.keys(meses).sort().reverse().map(m=>{
    const t=meses[m].p+meses[m].f;
    return {mes:m,p:meses[m].p,f:meses[m].f,pct:Math.round(meses[m].p/t*100)};
  });
}
function htmlAssiduidade(linhas){
  const nomeMes=m=>new Date(m+'-01T00:00:00').toLocaleDateString('pt-PT',{month:'long',year:'numeric'});
  return linhas.map(l=>{
    const cor=l.pct>=75?'#10b981':l.pct>=50?'#f59e0b':'#ef4444';
    return `<div class="notif" style="background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.1)"><div style="display:flex;justify-content:space-between;font-weight:700"><span style="text-transform:capitalize">${nomeMes(l.mes)}</span><span style="color:${cor}">${l.pct}%</span></div><div style="height:6px;background:rgba(255,255,255,.08);border-radius:4px;margin:6px 0"><div style="height:100%;width:${l.pct}%;background:${cor};border-radius:4px"></div></div><div style="font-size:.7rem;color:var(--mu)">${l.p} presença${l.p!==1?'s':''} · ${l.f} falta${l.f!==1?'s':''}</div></div>`;
  }).join('');
}

async function carregarAssiduidadeAluno(){
  const el=document.getElementById('assidAlunoList');
  if(!el)return;
  el.innerHTML='<div class="empty">A carregar...</div>';
  try{
    if(!alunoAtual.tr){el.innerHTML='<div class="empty">Sem turma associada.</div>';return}
    const snap=await fbDB.collection('frequencia').where('turma','==',alunoAtual.tr).get();
    const linhas=resumoAssiduidade(snap.docs.map(d=>d.data()),alunoAtual.nm);
    el.innerHTML=linhas.length?htmlAssiduidade(linhas):'<div class="empty">Ainda sem registos de presença.</div>';
  }catch(e){el.innerHTML='<div class="empty">Erro ao carregar assiduidade.</div>';console.error(e);}
}

// Mostra o nome e o logótipo da escola (vêm da nuvem, iguais em qualquer dispositivo)
async function carregarCabecalhoEscola(){
  try{
    const doc=await fbDB.collection('config').doc('escola').get();
    if(!doc.exists)return;
    const e=doc.data();
    const p=document.querySelector('.hdr p');
    if(p&&e.nome)p.textContent=e.nome+' · Sistema C.P.A';
    const ic=document.querySelector('.hdr .ic');
    if(ic&&e.logo)ic.innerHTML=`<img src="${e.logo}" style="width:100%;height:100%;object-fit:cover;border-radius:16px">`;
  }catch(err){console.error(err);}
}

// Cartão de boas-vindas (ano, classe, turma, matrícula) + resumo + documentos
function renderBoasVindasAluno(){
  const b=alunoAtual,el=document.getElementById('heroAluno');
  if(!el)return;
  const nDisc=Object.values(b.notas||{}).filter(n=>n.t1||n.t2||n.t3).length;
  el.innerHTML=`<div class="hero"><div class="ha">${htmlEsc(iniciaisNome(b.nm))}</div>
    <h2>Bem-vindo(a), ${htmlEsc(b.nm)}!</h2><div class="sub">Acompanhe o seu progresso académico</div>
    <div class="lin"><span>Ano lectivo</span><b>${htmlEsc(b.an||'—')}</b></div>
    <div class="lin"><span>Classe</span><b>${htmlEsc(b.cl||'—')}</b></div>
    <div class="lin"><span>Turma</span><b>${htmlEsc(b.tr||'—')}</b></div>
    <div class="lin"><span>Matrícula</span><b>${htmlEsc(b.mt||'—')}</b></div>
    ${b.fechado?'<div class="lin"><span>Estado</span><b>🔒 Ano encerrado</b></div>':''}</div>
    <div class="stats"><div class="stat"><div class="n">${nDisc}</div><div class="l">Disciplinas com notas</div></div>
    <div class="stat" style="border-left-color:${b.apv?'var(--ok)':'var(--dg)'}"><div class="n" style="color:${b.apv?'var(--ok)':'var(--dg)'}">${(b.mg||0).toFixed(1)}</div><div class="l">Média Global</div></div></div>
    <div class="docBtns"><button class="btn" onclick="gerarBoletimPDF(alunoAtual)">📄 Boletim (PDF)</button><button class="btn sec" onclick="gerarExtratoPDF(alunoAtual)">🧾 Extrato Financeiro</button></div>`;
}
