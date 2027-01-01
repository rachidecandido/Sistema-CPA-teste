/* ============================================================
   DISCIPLINAS.JS — Adicionar / eliminar disciplinas
   Sistema C.P.A
   - Por turma (Pauta e Gestão de Turmas): 📚 Gerir Disciplinas
   - Por aluno (Boletim): ➕ Disciplina e ✕ em cada linha
   Depende de: index.html, escola.js, pauta.js, anoletivo.js, sync.js
   ============================================================ */

/* ───────────── 1. DISCIPLINAS DA TURMA ───────────── */
function discContarNotas(nome,disc){
  return dBol.filter(b=>b.tr===nome&&!b.fechado&&b.notas&&b.notas[disc]&&(b.notas[disc].t1||b.notas[disc].t2||b.notas[disc].t3)).length;
}
function abrirDisciplinasTurma(nomeTurma){
  if(typeof PA==='undefined'||!PA){toast('Entre num perfil de professor!','error');return}
  const nome=nomeTurma||(document.getElementById('ptTurma')||{}).value;
  if(!nome){toast('Seleccione uma turma primeiro!','error');return}
  const t=gTurmas().find(x=>x.nome===nome);
  if(t&&t.estado==='encerrada'){toast('🔒 Turma encerrada — só leitura.','error');return}
  if(turmaDeOutro(nome)||(t&&!podeGerirTurma(t))){toast('Só o professor responsável pela turma pode alterar as disciplinas.','error');return}
  const classe=(t&&t.classe)||(document.getElementById('ptClasse')||{}).value||((dBol.find(b=>b.tr===nome)||{}).cl)||'';
  const lista=disciplinasDaTurma(nome,classe).slice();
  window._discTmp={nome,classe,lista,original:lista.slice()};
  desenharDisciplinas();
}
function desenharDisciplinas(){
  const s=window._discTmp;
  abrirModalDin('moDisc',`<div style="font-weight:800;font-size:.95rem;margin-bottom:4px">📚 Disciplinas de ${esc(s.nome)}</div>
    <div style="font-size:.72rem;color:var(--mu);margin-bottom:10px">Adicione ou elimine disciplinas desta turma. Ao eliminar, as notas dessa disciplina também são apagadas.</div>
    ${s.lista.map((d,i)=>{const n=discContarNotas(s.nome,d);return `<div class="hi"><div style="flex:1;min-width:0"><div class="hn">${esc(d)}</div><div class="hm">${n?n+' aluno(s) com notas':'sem notas lançadas'}</div></div><div class="ha"><button class="bsm sx" onclick="removerDisciplinaTmp(${i})">✕</button></div></div>`}).join('')||'<div class="empty">Sem disciplinas.</div>'}
    <div style="display:flex;gap:7px;margin:10px 0">
      <input class="fi" id="discNova" type="text" placeholder="Nova disciplina..." style="flex:1;margin-bottom:0" onkeydown="if(event.key==='Enter')adicionarDisciplinaTmp()">
      <button class="btn bi" style="width:auto;padding:9px 13px;margin-bottom:0" onclick="adicionarDisciplinaTmp()">➕</button>
    </div>
    <button class="btn" onclick="guardarDisciplinasTurma()">💾 Guardar</button>
    <button class="btn sec" onclick="reporDisciplinasPadrao()">↩️ Repor as disciplinas padrão da classe</button>
    <button class="btn sec" onclick="fecharModalDin('moDisc')">Cancelar</button>`);
}
function adicionarDisciplinaTmp(){
  const inp=document.getElementById('discNova');
  const v=(inp.value||'').trim();
  if(!v){toast('Escreva o nome da disciplina!','error');return}
  const s=window._discTmp;
  if(s.lista.some(d=>d.toLowerCase()===v.toLowerCase())){toast('Essa disciplina já existe.','error');return}
  s.lista.push(v);
  desenharDisciplinas();
}
function removerDisciplinaTmp(i){
  window._discTmp.lista.splice(i,1);
  desenharDisciplinas();
}
function reporDisciplinasPadrao(){
  const s=window._discTmp;
  s.lista=(s.classe&&parseInt(s.classe)<=9?D79:D1012).slice();
  desenharDisciplinas();
}
function recalcularMedias(b){
  let sm=0,qt=0;
  Object.values(b.notas||{}).forEach(n=>{
    const vs=[n.t1,n.t2,n.t3].filter(v=>v>0);
    if(vs.length){n.media=vs.reduce((a,c)=>a+c,0)/vs.length;sm+=n.media;qt++;}
  });
  b.mg=qt>0?sm/qt:0;b.apv=b.mg>=10;
}
async function guardarDisciplinasTurma(){
  const s=window._discTmp;
  if(!s.lista.length){toast('A turma precisa de pelo menos uma disciplina.','error');return}
  const removidas=s.original.filter(d=>!s.lista.includes(d));
  const afectados=removidas.reduce((n,d)=>n+discContarNotas(s.nome,d),0);
  const aplicar=async()=>{
    try{
      const turmas=gTurmas();
      let t=turmas.find(x=>x.nome===s.nome);
      if(!t){
        const ex=dBol.find(b=>b.tr===s.nome)||{};
        t={id:Date.now(),nome:s.nome,classe:s.classe||ex.cl||'',turno:ex.tn||'',an:ex.an||'',disciplinas:[],estado:'activa',donoId:PA.id,donoNome:PA.nome};
        turmas.push(t);
      }
      const padrao=(s.classe&&parseInt(s.classe)<=9?D79:D1012);
      const igualPadrao=s.lista.length===padrao.length&&s.lista.every((d,i)=>d===padrao[i]);
      t.disciplinas=igualPadrao?[]:s.lista.slice();
      if(t.docentes){
        t.docentes.forEach(d=>{d.disciplinas=d.disciplinas.filter(x=>s.lista.includes(x))});
        t.docentes=t.docentes.filter(d=>d.disciplinas.length);
        t.docentesIds=t.docentes.map(d=>String(d.profId));
      }
      sTurmas(turmas);
      if(removidas.length){
        const mexidos=[];
        dBol.forEach(b=>{
          if(b.tr!==s.nome||b.fechado||!b.notas)return;
          let mudou=false;
          removidas.forEach(d=>{if(b.notas[d]){delete b.notas[d];mudou=true}});
          if(mudou){recalcularMedias(b);mexidos.push(b)}
        });
        localStorage.setItem(dbBK(PA.id),JSON.stringify(dBol));
        for(const b of mexidos)await syncAlunoToFirebase(b,'bol');
      }
      logAct('Disciplinas da turma alteradas',s.nome+' — '+s.lista.length+' disciplinas'+(removidas.length?' ('+removidas.length+' eliminadas)':''));
      toast('Disciplinas guardadas!','success');
      fecharModalDin('moDisc');
      if(typeof renderTurmas==='function')renderTurmas();
      const pt=document.getElementById('ptTurma');
      if(pt&&pt.value===s.nome)buildPautaTable();
    }catch(e){console.error(e);toast('Erro ao guardar: '+(e.message||e.code),'error');}
  };
  if(afectados>0){
    cfm(`Vai eliminar ${removidas.length} disciplina(s) com notas de ${afectados} lançamento(s). Essas notas serão apagadas e as médias recalculadas. Continuar?`,aplicar,'🗑','Eliminar Disciplinas','🗑 Eliminar','bd');
  }else aplicar();
}

// Botão "Gerir Disciplinas" na Pauta e na lista de turmas
const _renderPautaDisc=renderPauta;
renderPauta=function(){
  _renderPautaDisc();
  const bg=document.querySelector('#sec-pauta .bg');
  if(bg)bg.insertAdjacentHTML('beforeend','<button class="btn bl" onclick="abrirDisciplinasTurma()">📚 Gerir Disciplinas</button>');
};
const _renderTurmasDisc=renderTurmas;
renderTurmas=function(){
  _renderTurmasDisc();
  document.querySelectorAll('#turList .hi').forEach(row=>{
    const b=row.querySelector('button[onclick^="abrirDocentes"]');
    if(!b)return;
    const nome=(row.querySelector('.hn').textContent||'').split(' — ')[0].trim();
    const novo=document.createElement('button');
    novo.className='bsm';novo.textContent='📚 Disciplinas';
    novo.onclick=()=>abrirDisciplinasTurma(nome);
    b.after(novo);
  });
};

/* ───────────── 2. DISCIPLINAS DE UM ALUNO (Boletim) ───────────── */
function linhaDiscBol(nm){
  const tr=document.createElement('tr');
  tr.dataset.d=nm;
  tr.innerHTML=`<td>${esc(nm)} <span class="bolDelDisc" title="Eliminar disciplina" style="cursor:pointer;color:var(--dg);font-size:.8rem;margin-left:3px" onclick="this.closest('tr').remove();autoCalcBol()">✕</span></td><td><input type="number" class="it t1" min="0" max="20" oninput="vIn(this);autoCalcBol()"></td><td><input type="number" class="it t2" min="0" max="20" oninput="vIn(this);autoCalcBol()"></td><td><input type="number" class="it t3" min="0" max="20" oninput="vIn(this);autoCalcBol()"></td><td class="mc">—</td><td class="sc">—</td>`;
  return tr;
}
function decorarLinhasBol(){
  document.querySelectorAll('#tBol tr').forEach(tr=>{
    if(tr.querySelector('.bolDelDisc'))return;
    const td=tr.firstElementChild;
    td.insertAdjacentHTML('beforeend',' <span class="bolDelDisc" title="Eliminar disciplina" style="cursor:pointer;color:var(--dg);font-size:.8rem;margin-left:3px" onclick="this.closest(\'tr\').remove();autoCalcBol()">✕</span>');
  });
  const tb=document.getElementById('tBol');
  if(tb&&!document.getElementById('bolAddDisc')){
    const tabela=tb.closest('table')||tb;
    tabela.insertAdjacentHTML('afterend',`<div id="bolAddDisc" style="display:flex;gap:7px;margin:8px 0"><input class="fi" id="bolNovaDisc" type="text" placeholder="Nova disciplina deste aluno..." style="flex:1;margin-bottom:0"><button class="btn bi" style="width:auto;padding:9px 13px;margin-bottom:0" onclick="adicionarDiscBol()">➕ Disciplina</button></div>`);
  }
}
function adicionarDiscBol(){
  const inp=document.getElementById('bolNovaDisc');
  const v=(inp.value||'').trim();
  if(!v){toast('Escreva o nome da disciplina!','error');return}
  const existe=[...document.querySelectorAll('#tBol tr')].some(r=>(r.dataset.d||'').toLowerCase()===v.toLowerCase());
  if(existe){toast('Essa disciplina já existe.','error');return}
  document.getElementById('tBol').appendChild(linhaDiscBol(v));
  inp.value='';
}
const _updateBolDiscBase=updateBolDisc;
updateBolDisc=function(){
  _updateBolDiscBase();
  // se a turma tiver disciplinas próprias, usa-as
  const nomeT=(document.getElementById('bTr')||{}).value;
  const t=nomeT&&gTurmas().find(x=>x.nome===nomeT.trim());
  if(t&&t.disciplinas&&t.disciplinas.length){
    const tb=document.getElementById('tBol');
    tb.innerHTML='';
    t.disciplinas.forEach(d=>tb.appendChild(linhaDiscBol(d)));
  }
  decorarLinhasBol();
};
const _loadBolDisc=loadBol;
loadBol=function(id){
  _loadBolDisc(id);
  const b=dBol.find(x=>x.id===id);
  if(!b||!b.notas)return;
  const tb=document.getElementById('tBol');
  const existentes=new Set([...tb.querySelectorAll('tr')].map(r=>r.dataset.d));
  let add=false;
  Object.entries(b.notas).forEach(([d,n])=>{
    if(existentes.has(d))return;
    const tr=linhaDiscBol(d);
    tb.appendChild(tr);
    [['t1',n.t1],['t2',n.t2],['t3',n.t3]].forEach(([k,v])=>{const i=tr.querySelector('.'+k);if(i&&v){i.value=v;vIn(i)}});
    add=true;
  });
  if(add)calcBol(true);
};
document.addEventListener('DOMContentLoaded',()=>{
  const tr=document.getElementById('bTr');
  if(tr)tr.addEventListener('change',()=>{
    const temValores=[...document.querySelectorAll('#tBol input')].some(i=>i.value!=='');
    if(!temValores)updateBolDisc();
  });
  decorarLinhasBol();
});
