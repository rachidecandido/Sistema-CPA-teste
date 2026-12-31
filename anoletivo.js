/* ============================================================
   ANOLETIVO.JS — Fecho do Ano Lectivo, Novo Ano, Turmas com Vários
   Professores e Aviso de Notas
   Sistema C.P.A
   Depende de: index.html (PA, isAdm, db, dBol, toast, cfm, logAct, dbK, dbBK),
               escola.js, pauta.js, frequencia.js, sync.js, novidades.js
   ============================================================ */

/* ───────────── AJUDAS ───────────── */
const MIN_NOTAS_AVISO=2; // quantas notas novas têm de se juntar para avisar o aluno/encarregado

function turmaPorNome(nome){return gTurmas().find(t=>t.nome===nome)}
function turmaEncerrada(nome){const t=turmaPorNome(nome);return !!(t&&t.estado==='encerrada')}
function souDonoTurma(t){return !t.donoId||(typeof PA!=='undefined'&&PA&&String(t.donoId)===String(PA.id))}
function podeGerirTurma(t){return (typeof isAdm!=='undefined'&&isAdm)||souDonoTurma(t)}
function labelTrim(t){return {t1:'1º trim.',t2:'2º trim.',t3:'3º trim.'}[t]||t}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

// Abre (criando se preciso) um modal dinâmico
function abrirModalDin(id,html){
  let m=document.getElementById(id);
  if(!m){m=document.createElement('div');m.className='mo';m.id=id;m.innerHTML='<div class="md"></div>';document.body.appendChild(m);}
  m.querySelector('.md').innerHTML=html;
  m.classList.add('open');
}
function fecharModalDin(id){const m=document.getElementById(id);if(m)m.classList.remove('open')}

// Grava em lotes de 400 no Firestore. ops = [fn(batch)]
async function commitEmLotes(ops){
  for(let i=0;i<ops.length;i+=400){
    const batch=fbDB.batch();
    ops.slice(i,i+400).forEach(op=>op(batch));
    await batch.commit();
  }
}

/* ───────────── TURMAS: lista (activas/encerradas) ───────────── */
const _gTurmasTodasBase=gTurmasTodas;
// Por omissão só as turmas activas; passar true para incluir as encerradas
gTurmasTodas=function(incluirEncerradas){
  const lista=gTurmas().filter(t=>incluirEncerradas||t.estado!=='encerrada');
  const nomes=new Set(gTurmas().map(t=>t.nome));
  if(typeof dBol!=='undefined')dBol.forEach(b=>{
    if(b.tr&&!nomes.has(b.tr)&&!b.fechado){nomes.add(b.tr);lista.push({id:'a_'+b.tr,nome:b.tr,classe:b.cl||'',turno:b.tn||'',an:b.an||'',disciplinas:[]});}
  });
  return lista.sort((a,b)=>a.nome.localeCompare(b.nome,'pt',{sensitivity:'base'}));
};

renderTurmas=function(){
  const el=document.getElementById('turList');
  if(!el)return;
  const turmas=gTurmas();
  if(!turmas.length){el.innerHTML='<div class="empty">Nenhuma turma criada ainda.</div>';return}
  const linha=t=>{
    const enc=t.estado==='encerrada';
    const nAl=(typeof dBol!=='undefined'?dBol:[]).filter(b=>b.tr===t.nome).length;
    const docs=(t.docentes||[]).map(d=>esc(d.nome)).join(', ');
    return `<div class="hi"><div style="flex:1;min-width:0">
      <div class="hn">${enc?'🔒 ':''}${esc(t.nome)} ${t.classe?'— '+esc(t.classe)+' Classe':''}</div>
      <div class="hm">${[t.turno,t.an].filter(Boolean).map(esc).join(' · ')} · 👥 ${nAl} alunos${enc?' · Ano encerrado':''}</div>
      ${docs?`<div class="hm">👨‍🏫 ${docs}</div>`:''}
      <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
        ${enc?'':`<button class="bsm" onclick="abrirDocentes('${t.id}')">👥 Professores</button>`}
        ${enc&&!t.migrada?`<button class="bsm" onclick="reabrirTurma('${t.id}')">🔓 Reabrir</button>`:''}
      </div></div>
      <div class="ha"><button class="bsm sx" onclick="delTurma(${typeof t.id==='number'?t.id:`'${t.id}'`})">✕</button></div></div>`;
  };
  const activas=turmas.filter(t=>t.estado!=='encerrada'),enc=turmas.filter(t=>t.estado==='encerrada');
  el.innerHTML=activas.map(linha).join('')+
    (enc.length?`<div style="font-weight:700;font-size:.78rem;margin:12px 0 6px;color:var(--mu)">🔒 Turmas de anos anteriores (só leitura)</div>`+enc.map(linha).join(''):'');
};

// Novas turmas guardam quem é o responsável (dono) e o estado
const _criarTurmaBase=criarTurma;
criarTurma=function(){
  const antes=gTurmas().length;
  _criarTurmaBase();
  const lista=gTurmas();
  if(lista.length>antes&&typeof PA!=='undefined'&&PA){
    const t=lista[lista.length-1];
    if(!t.donoId){t.donoId=PA.id;t.donoNome=PA.nome;t.estado='activa';sTurmas(lista);renderTurmas();}
  }
};

// Cartão "Ano Lectivo" na secção Escola
const _renderEscolaBase=renderEscola;
renderEscola=function(){
  _renderEscolaBase();
  const el=document.getElementById('sec-escola');
  if(!el)return;
  el.insertAdjacentHTML('beforeend',`<div class="card"><div class="ct">📅 Ano Lectivo</div>
    <div style="font-size:.72rem;color:var(--mu);margin-bottom:10px">No fim do ano, lance todas as notas na Pauta e depois <b>encerre o ano</b>: as turmas ficam trancadas (só leitura) e arquivadas. Depois crie as turmas do novo ano, com os alunos aprovados e repetentes.</div>
    <button class="btn bd" style="width:100%;margin-bottom:8px" onclick="abrirEncerramentoAno()">🔒 Encerrar Ano Lectivo</button>
    <button class="btn bs" style="width:100%" onclick="abrirNovoAno()">🆕 Criar Turmas do Novo Ano</button>
  </div>`);
};

/* ───────────── PROFESSORES POR TURMA ───────────── */
async function abrirDocentes(tid){
  const t=gTurmas().find(x=>String(x.id)===String(tid));
  if(!t)return;
  if(!podeGerirTurma(t)){toast('Só o professor responsável pela turma ou o administrador pode atribuir professores.','error');return}
  let profs=gProfs().map(p=>({id:String(p.id),nome:p.nome}));
  try{
    const s=await fbDB.collection('diretorio_prof').get();
    s.forEach(d=>{const x=d.data();if(!profs.some(p=>p.id===String(x.id)))profs.push({id:String(x.id),nome:x.nome});});
  }catch(e){console.error(e);}
  if(typeof PA!=='undefined'&&PA&&!profs.some(p=>p.id===String(PA.id)))profs.push({id:String(PA.id),nome:PA.nome});
  profs.sort((a,b)=>a.nome.localeCompare(b.nome,'pt',{sensitivity:'base'}));
  const disc=disciplinasDaTurma(t.nome,t.classe);
  const atuais={};
  (t.docentes||[]).forEach(d=>{atuais[String(d.profId)]=new Set(d.disciplinas)});
  window._docTurmaId=t.id;
  window._docProfs=profs;
  const blocos=profs.map((p,i)=>`<div style="background:var(--c2);border-radius:10px;padding:10px;margin-bottom:8px">
    <div style="font-weight:700;font-size:.82rem;margin-bottom:6px">👨‍🏫 ${esc(p.nome)}</div>
    <div style="display:flex;flex-wrap:wrap;gap:5px 12px">${disc.map((d,j)=>`<label style="font-size:.72rem;display:flex;align-items:center;gap:4px"><input type="checkbox" class="docChk" data-p="${i}" data-d="${j}" ${atuais[p.id]&&atuais[p.id].has(d)?'checked':''}> ${esc(d)}</label>`).join('')}</div>
  </div>`).join('');
  window._docDisc=disc;
  abrirModalDin('moDocentes',`<div style="font-weight:800;font-size:.95rem;margin-bottom:6px">👥 Professores de ${esc(t.nome)}</div>
    <div style="font-size:.72rem;color:var(--mu);margin-bottom:10px">Marque as disciplinas que cada professor lecciona nesta turma. Cada um só consegue lançar notas nas suas disciplinas. <b>Inclua-se a si próprio</b> nas que lecciona. Se não marcar ninguém, a turma volta a ser livre (qualquer professor lança tudo).</div>
    ${blocos||'<div class="empty">Ainda não há outros professores registados.</div>'}
    <button class="btn" style="margin-top:6px" onclick="salvarDocentes()">💾 Guardar</button>
    <button class="btn sec" onclick="fecharModalDin('moDocentes')">Cancelar</button>`);
}
function salvarDocentes(){
  const turmas=gTurmas();
  const t=turmas.find(x=>String(x.id)===String(window._docTurmaId));
  if(!t)return;
  const mapa={};
  document.querySelectorAll('#moDocentes .docChk:checked').forEach(c=>{
    const p=window._docProfs[+c.dataset.p],d=window._docDisc[+c.dataset.d];
    (mapa[p.id]=mapa[p.id]||{profId:p.id,nome:p.nome,disciplinas:[]}).disciplinas.push(d);
  });
  t.docentes=Object.values(mapa);
  t.docentesIds=t.docentes.map(d=>String(d.profId));
  if(!t.donoId&&typeof PA!=='undefined'&&PA){t.donoId=PA.id;t.donoNome=PA.nome;}
  if(!t.estado)t.estado='activa';
  sTurmas(turmas);
  logAct('Professores da turma actualizados',t.nome+' — '+t.docentes.length+' professores');
  toast('Professores da turma guardados!','success');
  fecharModalDin('moDocentes');
  renderTurmas();
}

// Regista este professor num diretório público (para o poderem escolher nas turmas)
const _activateProfAno=activateProf;
activateProf=function(prof){
  _activateProfAno(prof);
  try{if(typeof fbDB!=='undefined'&&fbDB)fbDB.collection('diretorio_prof').doc(String(prof.id)).set({id:prof.id,nome:prof.nome,av:prof.av||'👨‍🏫'},{merge:true});}catch(e){}
};

// Disciplinas que ESTE professor pode lançar nesta turma (null = todas)
function discEditaveis(turmaNome){
  const t=turmaPorNome(turmaNome);
  if(!t)return null;
  if(t.estado==='encerrada')return new Set();
  if(!t.docentes||!t.docentes.length)return null;
  const meu=new Set();
  (t.docentes||[]).forEach(d=>{if(typeof PA!=='undefined'&&PA&&String(d.profId)===String(PA.id))d.disciplinas.forEach(x=>meu.add(x))});
  return meu;
}
function pautaDiscBloqueada(turmaNome,disc){
  const e=discEditaveis(turmaNome);
  return e!==null&&!e.has(disc);
}

// Lista de alunos de uma turma (para quem não é o dono, vem da nuvem)
window._rosterPartilhado=window._rosterPartilhado||{};
function turmaDeOutro(turmaNome){
  const t=turmaPorNome(turmaNome);
  return !!(t&&t.donoId&&typeof PA!=='undefined'&&PA&&String(t.donoId)!==String(PA.id));
}
function alunosDaTurma(turma){
  if(turmaDeOutro(turma))return window._rosterPartilhado[turma]||[];
  return dBol.filter(b=>b.tr===turma).sort((a,b)=>a.nm.localeCompare(b.nm,'pt',{sensitivity:'base'}));
}
async function carregarRosterPartilhado(turma){
  const t=turmaPorNome(turma);
  if(!t)return;
  const snap=await fbDB.collection('alunos').where('tr','==',turma).get();
  window._rosterPartilhado[turma]=snap.docs
    .map(d=>({...d.data(),_docId:d.id}))
    .filter(x=>x.tipo==='bol'&&String(x.professorId)===String(t.donoId)&&!x.fechado)
    .sort((a,b)=>a.nm.localeCompare(b.nm,'pt',{sensitivity:'base'}));
}

// Pauta: carrega a lista partilhada, preenche classe/ano da turma, bloqueia disciplinas alheias
let _ultimaTurmaPauta='';
const _buildPautaTableAno=buildPautaTable;
buildPautaTable=function(){
  const sel=document.getElementById('ptTurma');
  const turma=sel?sel.value:'';
  if(turma&&turma!==_ultimaTurmaPauta){
    _ultimaTurmaPauta=turma;
    const t=turmaPorNome(turma);
    if(t){
      const ano=document.getElementById('ptAno');if(ano&&t.an)ano.value=t.an;
      const cl=document.getElementById('ptClasse');if(cl&&t.classe)cl.value=t.classe;
    }
  }
  _buildPautaTableAno();
  const wrap=document.getElementById('ptTableWrap');
  if(!turma||!wrap)return;
  const t=turmaPorNome(turma);
  let aviso='';
  if(t&&t.estado==='encerrada')aviso='🔒 Turma encerrada — só leitura.';
  else{
    const e=discEditaveis(turma);
    if(e!==null)aviso=e.size?'👥 Turma com vários professores — só pode lançar: <b>'+[...e].map(esc).join(', ')+'</b>.':'👥 Turma com vários professores — não tem disciplinas atribuídas. Peça ao responsável da turma.';
  }
  if(aviso)wrap.insertAdjacentHTML('afterbegin',`<div class="notif" style="margin-bottom:8px">${aviso}</div>`);
  if(turmaDeOutro(turma)&&!window._rosterPartilhado[turma]){
    wrap.insertAdjacentHTML('afterbegin','<div class="empty">A carregar os alunos da turma...</div>');
    carregarRosterPartilhado(turma).then(()=>buildPautaTable()).catch(e=>{console.error(e);toast('Erro ao carregar a turma: '+(e.message||e.code),'error')});
  }
};
// Frequência: o mesmo para professores que não são donos da turma
const _buildFreqTableAno=buildFreqTable;
buildFreqTable=function(){
  const sel=document.getElementById('frTurma');
  const turma=sel?sel.value:'';
  if(turma&&turmaDeOutro(turma)&&!window._rosterPartilhado[turma]){
    carregarRosterPartilhado(turma).then(()=>buildFreqTable()).catch(e=>console.error(e));
  }
  _buildFreqTableAno();
};

/* ───────────── AVISO AO ALUNO/ENCARREGADO (a cada 2 notas novas) ───────────── */
function registarNotasParaAviso(aluno,mudancas){
  if(!mudancas.length||!(aluno.encEmail||aluno.mt))return;
  const K='cpa_notas_pend';
  let p={};try{p=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
  const chave=String(aluno.id||aluno.nm);
  const reg=p[chave]||{itens:[]};
  reg.nm=aluno.nm;reg.enc=aluno.encEmail||null;reg.mt=aluno.mt||null;
  mudancas.forEach(m=>{
    reg.itens=reg.itens.filter(i=>!(i.d===m.disc&&i.t===m.trim));
    reg.itens.push({d:m.disc,t:m.trim,v:m.v});
  });
  if(reg.itens.length>=MIN_NOTAS_AVISO){
    const lista=reg.itens.map(i=>`${i.d} (${labelTrim(i.t)}): ${i.v}`).join(' · ');
    const media=aluno.mg>0?` Média actual: ${aluno.mg.toFixed(1)}.`:'';
    if(typeof criarNotificacaoEncarregado==='function'&&typeof fbDB!=='undefined'&&fbDB){
      criarNotificacaoEncarregado(reg.enc,reg.nm,`📝 Novas notas de ${reg.nm}: ${lista}.${media}`,reg.mt,{expiraDias:14});
    }
    delete p[chave];
  }else p[chave]=reg;
  try{localStorage.setItem(K,JSON.stringify(p))}catch(e){}
}
function fotografiaNotas(){
  const m={};
  dBol.forEach(b=>{m[b.id]=JSON.stringify(b.notas||{})});
  return m;
}
function avisarMudancasNotas(antes){
  dBol.forEach(b=>{
    let velhas={};
    try{velhas=antes[b.id]?JSON.parse(antes[b.id]):{}}catch(e){}
    const mud=[];
    Object.entries(b.notas||{}).forEach(([disc,n])=>{
      ['t1','t2','t3'].forEach(tr=>{
        const v=n[tr];
        if(v>0&&(!velhas[disc]||velhas[disc][tr]!==v))mud.push({disc,trim:tr,v});
      });
    });
    if(mud.length)registarNotasParaAviso(b,mud);
  });
}
const _saveBolAno=saveBol;
saveBol=function(){
  if(window._editandoBolId){
    const e=dBol.find(x=>x.id===window._editandoBolId);
    if(e&&(e.fechado||turmaEncerrada(e.tr))){toast('🔒 Este aluno pertence a um ano encerrado — só leitura.','error');return}
  }
  const antes=fotografiaNotas();
  _saveBolAno();
  avisarMudancasNotas(antes);
};

/* ───────────── GUARDAR PAUTA (dono, vários professores, bloqueio) ───────────── */
const _salvarPautaAno=salvarPauta;
salvarPauta=async function(){
  const turma=document.getElementById('ptTurma').value;
  if(!turma){toast('Seleccione uma turma!','error');return}
  if(turmaEncerrada(turma)){toast('🔒 Turma encerrada — só leitura.','error');return}
  if(!PA){toast('Entre num perfil de professor!','error');return}
  const edit=discEditaveis(turma);
  if(edit!==null&&edit.size===0){toast('Não tem disciplinas atribuídas nesta turma.','error');return}
  if(turmaDeOutro(turma))return salvarPautaPartilhada(turma,edit);
  // Dono: se a turma é partilhada, junta primeiro as notas lançadas pelos colegas
  if(edit!==null&&typeof pullAlunosFromFirebase==='function')await pullAlunosFromFirebase();
  const antes=fotografiaNotas();
  _salvarPautaAno();
  avisarMudancasNotas(antes);
};
// Professor que NÃO é dono da turma: grava só as suas disciplinas, directamente no registo do aluno
async function salvarPautaPartilhada(turma,edit){
  const trim=document.getElementById('ptTrim').value;
  const roster=window._rosterPartilhado[turma]||[];
  const linhas=[...document.querySelectorAll('#ptTableWrap tbody tr')];
  let n=0,semRegisto=0;
  try{
    for(const tr of linhas){
      const nm=tr.dataset.nome;
      const al=roster.find(a=>a.nm===nm);
      if(!al){semRegisto++;continue}
      const mud=[];
      tr.querySelectorAll('.pt-in').forEach(inp=>{
        if(inp.disabled||inp.value==='')return;
        if(edit&&!edit.has(inp.dataset.disc))return;
        mud.push({disc:inp.dataset.disc,trim,v:parseFloat(inp.value)});
      });
      if(!mud.length)continue;
      const ref=fbDB.collection('alunos').doc(al._docId);
      const novo=await fbDB.runTransaction(async tx=>{
        const s=await tx.get(ref);
        const d=s.data();
        const notas=d.notas||{};
        mud.forEach(m=>{notas[m.disc]=notas[m.disc]||{};notas[m.disc][m.trim]=m.v;});
        let sm=0,qt=0;
        Object.values(notas).forEach(x=>{
          const vs=[x.t1,x.t2,x.t3].filter(v=>v>0);
          if(vs.length){x.media=vs.reduce((a,b)=>a+b,0)/vs.length;sm+=x.media;qt++;}
        });
        const mg=qt>0?sm/qt:0;
        tx.update(ref,{notas,mg,apv:mg>=10,dt:new Date().toLocaleDateString('pt-PT'),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
        return {...d,notas,mg,apv:mg>=10};
      });
      Object.assign(al,novo);
      registarNotasParaAviso(al,mud);
      n++;
    }
    logAct('Notas lançadas (turma partilhada)',turma+' — '+n+' alunos');
    toast(n+' aluno(s) actualizado(s)'+(semRegisto?` · ${semRegisto} sem registo do responsável da turma (ignorados)`:'')+'.','success');
    buildPautaTable();
  }catch(e){console.error(e);toast('Erro ao guardar: '+(e.message||e.code),'error');}
}

/* ───────────── ENCERRAR O ANO LECTIVO ───────────── */
function turmasMinhasActivas(an){
  return gTurmas().filter(t=>t.estado!=='encerrada'&&(an===undefined||(t.an||'')===an)&&podeGerirTurma(t)&&!turmaDeOutro(t.nome));
}
function diagnosticoAno(an){
  const turmas=turmasMinhasActivas(an);
  let nAlunos=0,apv=0,rep=0;
  const incompletos=[];
  turmas.forEach(t=>{
    const disc=disciplinasDaTurma(t.nome,t.classe);
    dBol.filter(b=>b.tr===t.nome&&!b.fechado).forEach(b=>{
      nAlunos++;
      if(b.apv)apv++;else rep++;
      let falta=0;
      disc.forEach(d=>['t1','t2','t3'].forEach(tr=>{if(!(b.notas&&b.notas[d]&&b.notas[d][tr]>0))falta++;}));
      if(falta)incompletos.push({nm:b.nm,tr:t.nome,falta});
    });
  });
  return {turmas,nAlunos,apv,rep,incompletos};
}
function abrirEncerramentoAno(){
  if(typeof PA==='undefined'||!PA){toast('Entre no seu perfil de professor para encerrar as suas turmas.','error');return}
  const anos=[...new Set(gTurmas().filter(t=>t.estado!=='encerrada'&&podeGerirTurma(t)&&!turmaDeOutro(t.nome)).map(t=>t.an||''))];
  if(!anos.length){toast('Não há turmas activas suas para encerrar.','info');return}
  window._anoOpcoes=anos;
  abrirModalDin('moAno',`<div style="font-weight:800;font-size:.95rem;margin-bottom:6px">🔒 Encerrar Ano Lectivo</div>
    <div style="font-size:.72rem;color:var(--mu);margin-bottom:10px">Só encerra as turmas de que é responsável. Depois de encerradas, as notas deixam de poder ser alteradas e os alunos ficam arquivados.</div>
    <div class="fl">Ano lectivo a encerrar</div>
    <select class="fi" id="anoFechar" onchange="actualizarDiagnosticoAno()">${anos.map(a=>`<option value="${esc(a)}">${esc(a||'(sem ano indicado)')}</option>`).join('')}</select>
    <div id="anoDiag" style="margin:8px 0"></div>
    <label style="font-size:.74rem;display:flex;gap:6px;align-items:center;margin-bottom:10px"><input type="checkbox" id="anoNotif" checked> Avisar alunos e encarregados do resultado final</label>
    <button class="btn" style="background:rgba(239,68,68,.15);color:#ef4444" onclick="confirmarEncerramentoAno()">🔒 Encerrar e Trancar Turmas</button>
    <button class="btn sec" onclick="fecharModalDin('moAno')">Cancelar</button>`);
  actualizarDiagnosticoAno();
}
function actualizarDiagnosticoAno(){
  const an=document.getElementById('anoFechar').value;
  const d=diagnosticoAno(an);
  const inc=d.incompletos.sort((a,b)=>b.falta-a.falta);
  document.getElementById('anoDiag').innerHTML=`<div class="notif" style="background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.1)">
    <b>${d.turmas.length}</b> turma(s) · <b>${d.nAlunos}</b> aluno(s)<br>
    ✅ Aprovados: <b>${d.apv}</b> · ❌ Reprovados: <b>${d.rep}</b></div>`+
    (inc.length?`<div class="notif"><b>⚠️ ${inc.length} aluno(s) com notas por lançar</b> (disciplinas × trimestres em falta):<br><span style="font-size:.7rem">${inc.slice(0,8).map(i=>`${esc(i.nm)} (${esc(i.tr)}): ${i.falta}`).join('<br>')}${inc.length>8?'<br>…e mais '+(inc.length-8):''}</span><div style="font-size:.7rem;margin-top:5px">Lance as notas em falta na Pauta antes de encerrar. Quem não tiver notas fica com a situação que tem agora.</div></div>`:'<div class="notif" style="background:rgba(16,185,129,.1);border-color:rgba(16,185,129,.3)">✅ Todas as notas do ano estão lançadas.</div>');
}

// Troca o nome da turma em todo o lado (alunos, frequência, propinas) e marca os alunos
async function renomearTurmaEmTudo(velho,novo,marca){
  const ops=[];
  const aplicar=b=>{
    b.tr=novo;
    Object.keys(marca).forEach(k=>{if(marca[k]===undefined)delete b[k];else b[k]=marca[k];});
  };
  const alterados=[];
  dBol.forEach(b=>{if(b.tr===velho){
    aplicar(b);
    if(marca.fechado)b.resultadoFinal=b.apv?'Aprovado':'Reprovado'; else delete b.resultadoFinal;
    alterados.push({e:b,tipo:'bol'});
  }});
  db.forEach(a=>{if(a.tr===velho){aplicar(a);delete a.resultadoFinal;alterados.push({e:a,tipo:'cpa'});}});
  localStorage.setItem(dbBK(PA.id),JSON.stringify(dBol));
  localStorage.setItem(dbK(PA.id),JSON.stringify(db));
  sFreq(gFreq().map(r=>r.turma===velho?{...r,turma:novo}:r));
  if(typeof gPropinas==='function'&&gPropinas().some(p=>p.turma===velho))sPropinas(gPropinas().map(p=>p.turma===velho?{...p,turma:novo}:p));
  // nuvem
  alterados.forEach(({e,tipo})=>{
    e._syncedAt=Date.now();
    const dados={tr:novo,updatedAt:firebase.firestore.FieldValue.serverTimestamp()};
    Object.keys(marca).forEach(k=>{dados[k]=marca[k]===undefined?firebase.firestore.FieldValue.delete():marca[k]});
    if(tipo==='bol'){dados.resultadoFinal=e.resultadoFinal===undefined?firebase.firestore.FieldValue.delete():e.resultadoFinal;}
    ops.push(b=>b.set(fbDB.collection('alunos').doc(`${PA.id}_${tipo}_${e.id}`),dados,{merge:true}));
  });
  try{
    const fq=await fbDB.collection('frequencia').where('turma','==',velho).get();
    fq.docs.forEach(d=>ops.push(b=>b.update(d.ref,{turma:novo})));
    const pq=await fbDB.collection('propinas').where('turma','==',velho).get();
    pq.docs.forEach(d=>ops.push(b=>b.update(d.ref,{turma:novo})));
  }catch(e){console.error(e);}
  await commitEmLotes(ops);
  return alterados.length;
}

function confirmarEncerramentoAno(){
  const an=document.getElementById('anoFechar').value;
  const notificar=document.getElementById('anoNotif').checked;
  const d=diagnosticoAno(an);
  if(!d.turmas.length){toast('Nenhuma turma para encerrar.','error');return}
  cfm(`Vai encerrar ${d.turmas.length} turma(s) do ano ${an||'(sem ano)'} com ${d.nAlunos} aluno(s). As notas deixam de poder ser alteradas. Continuar?`,async()=>{
    toast('A encerrar o ano... aguarde.','info');
    try{
      const turmas=gTurmas();
      const sufixo=an||String(new Date().getFullYear());
      const avisos=[];
      for(const t of d.turmas){
        const velho=t.nome;
        const novoNome=`${velho} (${sufixo})`;
        const alunosAntes=dBol.filter(b=>b.tr===velho&&!b.fechado).map(b=>({...b}));
        await renomearTurmaEmTudo(velho,novoNome,{fechado:true,anoFecho:an||sufixo});
        const tt=turmas.find(x=>String(x.id)===String(t.id));
        tt.nomeOriginal=velho;tt.nome=novoNome;tt.estado='encerrada';tt.anoFecho=an||sufixo;
        if(notificar)alunosAntes.forEach(b=>avisos.push(b));
      }
      sTurmas(turmas);
      logAct('Ano lectivo encerrado',(an||'sem ano')+' — '+d.turmas.length+' turmas, '+d.nAlunos+' alunos');
      fecharModalDin('moAno');
      if(typeof renderTurmas==='function')renderTurmas();
      toast('🔒 Ano encerrado! Turmas trancadas e arquivadas.','success');
      if(notificar){
        let ok=0;
        for(const b of avisos){
          if(!(b.encEmail||b.mt))continue;
          const sit=b.apv?'APROVADO(A) ✅':'REPROVADO(A) ❌';
          await criarNotificacaoEncarregado(b.encEmail,b.nm,`🎓 Ano lectivo ${an||sufixo} encerrado. Resultado final de ${b.nm}: ${sit} — média ${(b.mg||0).toFixed(1)}.`,b.mt,{idFixo:`fecho_${PA.id}_${b.id}_${sufixo.replace(/[^A-Za-z0-9]/g,'')}`,expiraDias:30});
          ok++;
        }
        if(ok)toast(ok+' aluno(s)/encarregado(s) avisado(s) do resultado final.','success');
      }
    }catch(e){console.error(e);toast('Erro ao encerrar: '+(e.message||e.code),'error');}
  },'🔒','Encerrar Ano Lectivo','🔒 Encerrar','bd');
}

async function reabrirTurma(tid){
  const turmas=gTurmas();
  const t=turmas.find(x=>String(x.id)===String(tid));
  if(!t||t.estado!=='encerrada')return;
  if(t.migrada){toast('Esta turma já foi usada para criar o novo ano — não pode ser reaberta.','error');return}
  if(!podeGerirTurma(t)||turmaDeOutro(t.nome)){toast('Só o responsável da turma pode reabri-la.','error');return}
  const original=t.nomeOriginal||t.nome;
  if(turmas.some(x=>x.nome===original&&x.estado!=='encerrada')){toast('Já existe uma turma activa chamada "'+original+'".','error');return}
  cfm(`Reabrir "${original}"? As notas voltam a poder ser alteradas.`,async()=>{
    try{
      await renomearTurmaEmTudo(t.nome,original,{fechado:false,anoFecho:undefined});
      t.nome=original;t.estado='activa';delete t.anoFecho;delete t.nomeOriginal;
      sTurmas(turmas);
      renderTurmas();
      toast('🔓 Turma reaberta.','success');
    }catch(e){console.error(e);toast('Erro: '+(e.message||e.code),'error');}
  },'🔓','Reabrir Turma','🔓 Reabrir','bc');
}

/* ───────────── CRIAR AS TURMAS DO NOVO ANO ───────────── */
function proximoAnoLectivo(an){
  const m=String(an||'').match(/(\d{4})\D+(\d{4})/);
  if(m)return `${+m[1]+1}/${+m[2]+1}`;
  const s=String(an||'').match(/\d{4}/);
  if(s)return String(+s[0]+1);
  return String(new Date().getFullYear()+1);
}
function classePromovida(classe){
  const n=parseInt(classe);
  if(!n)return {cl:classe||'',fim:false};
  return n>=12?{cl:'',fim:true}:{cl:(n+1)+'ª',fim:false};
}
function nomePromovido(nome,classe){
  const n=parseInt(classe);
  if(n&&String(nome).includes(n+'ª'))return String(nome).replace(n+'ª',(n+1)+'ª');
  return nome;
}
function abrirNovoAno(){
  if(typeof PA==='undefined'||!PA){toast('Entre no seu perfil de professor.','error');return}
  const fechadas=gTurmas().filter(t=>t.estado==='encerrada'&&!t.migrada&&podeGerirTurma(t)&&!turmaDeOutro(t.nome));
  if(!fechadas.length){toast('Primeiro encerre o ano lectivo. Não há turmas encerradas por migrar.','info');return}
  window._novoAnoTurmas=fechadas.map(t=>t.id);
  const anoSug=proximoAnoLectivo(fechadas[0].anoFecho||fechadas[0].an);
  const blocos=fechadas.map((t,i)=>{
    const al=dBol.filter(b=>b.tr===t.nome&&b.fechado);
    const ap=al.filter(b=>b.apv),rp=al.filter(b=>!b.apv);
    const pr=classePromovida(t.classe);
    const orig=t.nomeOriginal||t.nome;
    return `<div style="background:var(--c2);border-radius:10px;padding:10px;margin-bottom:9px">
      <div style="font-weight:700;font-size:.82rem;margin-bottom:6px">🔒 ${esc(orig)} ${t.classe?'('+esc(t.classe)+')':''} — ${ap.length} aprovados · ${rp.length} repetentes</div>
      ${pr.fim?`<div style="font-size:.72rem;color:var(--mu);margin-bottom:6px">🎓 Os aprovados concluem o ensino secundário (não passam para nova turma).</div>`
        :`<div class="fl">Aprovados → nova turma</div><div class="fr"><input class="fi" id="naApr${i}" value="${esc(nomePromovido(orig,t.classe))}"><input class="fi" id="naAprCl${i}" value="${esc(pr.cl)}" placeholder="Classe"></div>`}
      <div class="fl">Repetentes → turma</div><div class="fr"><input class="fi" id="naRep${i}" value="${esc(orig)}"><input class="fi" id="naRepCl${i}" value="${esc(t.classe||'')}" placeholder="Classe"></div>
    </div>`;
  }).join('');
  abrirModalDin('moNovoAno',`<div style="font-weight:800;font-size:.95rem;margin-bottom:6px">🆕 Criar Turmas do Novo Ano</div>
    <div style="font-size:.72rem;color:var(--mu);margin-bottom:10px">Os aprovados passam para a classe seguinte e os repetentes ficam na mesma classe, todos com notas em branco. A matrícula e o PIN do portal mantêm-se. Se a turma dos repetentes tiver o mesmo nome da dos aprovados, ficam juntos numa só turma.</div>
    <div class="fl">Novo ano lectivo</div><input class="fi" id="naAno" value="${esc(anoSug)}" style="margin-bottom:10px">
    ${blocos}
    <label style="font-size:.74rem;display:flex;gap:6px;align-items:center;margin-bottom:10px"><input type="checkbox" id="naNotif" checked> Avisar alunos e encarregados da nova turma</label>
    <button class="btn" onclick="confirmarNovoAno()">🆕 Criar Turmas e Passar os Alunos</button>
    <button class="btn sec" onclick="fecharModalDin('moNovoAno')">Cancelar</button>`);
}
async function confirmarNovoAno(){
  const anoNovo=document.getElementById('naAno').value.trim();
  const notificar=document.getElementById('naNotif').checked;
  if(!anoNovo){toast('Indique o novo ano lectivo!','error');return}
  const turmas=gTurmas();
  const fechadas=window._novoAnoTurmas.map(id=>turmas.find(t=>String(t.id)===String(id))).filter(Boolean);
  const novas={}; // nome -> turma nova
  const jaExiste=n=>turmas.some(t=>t.nome===n&&t.estado!=='encerrada');
  const garantirTurma=(nome,classe,modelo)=>{
    if(novas[nome])return novas[nome];
    if(jaExiste(nome)){toast('Já existe uma turma activa chamada "'+nome+'". Mude o nome.','error');throw new Error('nome repetido');}
    const disc=modelo.disciplinas||[];
    const t={id:Date.now()+Object.keys(novas).length,nome,classe,turno:modelo.turno||'',an:anoNovo,disciplinas:disc,estado:'activa',donoId:PA.id,donoNome:PA.nome};
    const lista=disciplinasDaTurma(nome,classe);
    const dc=(modelo.docentes||[]).map(d=>({...d,disciplinas:d.disciplinas.filter(x=>lista.includes(x)||disc.includes(x))})).filter(d=>d.disciplinas.length);
    if(dc.length){t.docentes=dc;t.docentesIds=dc.map(d=>String(d.profId));}
    novas[nome]=t;
    return t;
  };
  try{
    const ops=[],avisos=[];
    let contador=0,concluintes=0;
    const novosAlunos=[],paraMarcar=[],paraMigrada=[];
    fechadas.forEach((t,i)=>{
      const pr=classePromovida(t.classe);
      const al=dBol.filter(b=>b.tr===t.nome&&b.fechado&&!b.migrado);
      const ap=al.filter(b=>b.apv),rp=al.filter(b=>!b.apv);
      const mover=(lista,nome,classe,rotulo)=>{
        if(!lista.length)return;
        const tn=garantirTurma(nome,classe,t);
        lista.forEach(b=>{
          const n={...b};
          ['_syncedAt','notas','mg','apv','fechado','anoFecho','resultadoFinal','migrado','migradoPara','updatedAt'].forEach(k=>delete n[k]);
          Object.assign(n,{id:Date.now()+(contador++),tr:tn.nome,cl:classe,an:anoNovo,pd:'Anual',notas:{},mg:0,apv:false,dt:new Date().toLocaleDateString('pt-PT')});
          novosAlunos.push(n);
          avisos.push({...n,_rotulo:rotulo});
          paraMarcar.push([b,tn.nome]);
        });
      };
      if(pr.fim){concluintes+=ap.length;}
      else{
        const nomeA=(document.getElementById('naApr'+i).value||'').trim(),clA=(document.getElementById('naAprCl'+i).value||'').trim();
        if(!nomeA)throw new Error('Indique o nome da turma dos aprovados de '+(t.nomeOriginal||t.nome));
        mover(ap,nomeA,clA,'aprovado');
      }
      const nomeR=(document.getElementById('naRep'+i).value||'').trim(),clR=(document.getElementById('naRepCl'+i).value||'').trim();
      if(!nomeR)throw new Error('Indique o nome da turma dos repetentes de '+(t.nomeOriginal||t.nome));
      mover(rp,nomeR,clR,'repetente');
      paraMigrada.push(t);
    });
    paraMarcar.forEach(([b,nome])=>{b.migrado=true;b.migradoPara=nome;});
    paraMigrada.forEach(t=>{t.migrada=true;});
    // guarda tudo
    Object.values(novas).forEach(t=>turmas.push(t));
    novosAlunos.forEach(n=>dBol.push(n));
    localStorage.setItem(dbBK(PA.id),JSON.stringify(dBol));
    novosAlunos.forEach(n=>{
      n._syncedAt=Date.now();
      ops.push(b=>b.set(fbDB.collection('alunos').doc(`${PA.id}_bol_${n.id}`),{...n,tipo:'bol',professorId:PA.id,professorNome:PA.nome,updatedAt:firebase.firestore.FieldValue.serverTimestamp()}));
    });
    dBol.filter(b=>b.migrado).forEach(b=>ops.push(bt=>bt.set(fbDB.collection('alunos').doc(`${PA.id}_bol_${b.id}`),{migrado:true,migradoPara:b.migradoPara},{merge:true})));
    await commitEmLotes(ops);
    sTurmas(turmas);
    logAct('Novo ano lectivo criado',anoNovo+' — '+Object.keys(novas).length+' turmas, '+novosAlunos.length+' alunos');
    fecharModalDin('moNovoAno');
    if(typeof renderTurmas==='function')renderTurmas();
    toast(`🆕 ${Object.keys(novas).length} turma(s) criada(s) com ${novosAlunos.length} aluno(s)`+(concluintes?` · ${concluintes} concluinte(s)`:'')+'.','success');
    if(notificar){
      for(const a of avisos){
        if(!(a.encEmail||a.mt))continue;
        await criarNotificacaoEncarregado(a.encEmail,a.nm,`📅 Novo ano lectivo ${anoNovo}: ${a.nm} (${a._rotulo==='repetente'?'repetente':'aprovado(a)'}) está na turma ${a.tr}${a.cl?' — '+a.cl+' Classe':''}.`,a.mt,{idFixo:`novoano_${PA.id}_${a.id}`,expiraDias:30});
      }
    }
  }catch(e){
    if(e.message!=='nome repetido'){console.error(e);toast('Erro: '+(e.message||e.code),'error');}
  }
}

// Ao abrir a Pauta, volta a preencher classe/ano da turma escolhida
const _renderPautaAno=renderPauta;
renderPauta=function(){_ultimaTurmaPauta='';_renderPautaAno();};
