/* ============================================================
   PORTAL-EXTRAS.JS — partilhado pelo Portal do Aluno e do Encarregado
   Horário das aulas, próximas datas, monitor de notificações e teste
   Depende de: firebase-config.js (fbDB), push.js
   ============================================================ */

const DIAS_PT=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];

function htmlHorarioTurma(aulas){
  if(!aulas.length)return '<div class="empty">Horário ainda não publicado.</div>';
  const hoje=new Date().getDay();
  return [1,2,3,4,5,6].map(d=>{
    const doDia=aulas.filter(a=>a.dia===d).sort((a,b)=>a.inicio.localeCompare(b.inicio));
    if(!doDia.length)return '';
    return `<div style="font-weight:700;font-size:.76rem;margin:9px 0 5px;color:${d===hoje?'var(--ac)':'var(--mu)'}">${DIAS_PT[d]}${d===hoje?' · HOJE':''}</div>`+
      doDia.map(a=>`<div class="notif" style="background:rgba(255,255,255,.04);border-color:${d===hoje?'var(--ac)':'rgba(255,255,255,.1)'}"><b>${a.inicio}–${a.fim}</b> · ${a.disciplina}${a.sala?' · Sala '+a.sala:''}</div>`).join('');
  }).join('');
}
async function carregarHorarioPortal(turmas,elId){
  const el=document.getElementById(elId);
  if(!el)return;
  turmas=[...new Set(turmas.filter(Boolean))];
  if(!turmas.length){el.innerHTML='<div class="empty">Sem turma associada.</div>';return}
  el.innerHTML='<div class="empty">A carregar...</div>';
  try{
    let html='';
    for(const t of turmas){
      const snap=await fbDB.collection('horario').where('turma','==',t).get();
      html+=(turmas.length>1?`<div style="font-weight:800;font-size:.8rem;margin-top:6px">${t}</div>`:'')+htmlHorarioTurma(snap.docs.map(d=>d.data()));
    }
    el.innerHTML=html;
  }catch(e){el.innerHTML='<div class="empty">Erro ao carregar horário.</div>';console.error(e);}
}

async function carregarDatasPortal(turmas,elId){
  const el=document.getElementById(elId);
  if(!el)return;
  turmas=[...new Set(turmas.filter(Boolean))];
  el.innerHTML='<div class="empty">A carregar...</div>';
  try{
    const mapa={};
    for(const t of [...turmas,'']){
      const snap=await fbDB.collection('calendario').where('turma','==',t).get();
      snap.forEach(d=>{mapa[d.id]=d.data();});
    }
    const hojeStr=new Date().toISOString().slice(0,10);
    const hoje=new Date(hojeStr+'T00:00:00');
    const ic={exame:'📝',entrega:'📥',reuniao:'👥',feriado:'🏖️',outro:'📌'};
    const eventos=Object.values(mapa).filter(e=>e.data>=hojeStr).sort((a,b)=>a.data.localeCompare(b.data)).slice(0,10);
    if(!eventos.length){el.innerHTML='<div class="empty">Sem datas importantes próximas.</div>';return}
    el.innerHTML=eventos.map(e=>{
      const dias=Math.round((new Date(e.data+'T00:00:00')-hoje)/86400000);
      const q=dias===0?'<b style="color:var(--wn)">Hoje!</b>':dias===1?'Amanhã':'em '+dias+' dias';
      return `<div class="notif" style="background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.1)">${ic[e.tipo]||'📌'} <b>${e.titulo}</b><div style="font-size:.7rem;color:var(--mu);margin-top:3px">${new Date(e.data+'T00:00:00').toLocaleDateString('pt-PT',{day:'2-digit',month:'long'})} · ${q}${e.turma?' · '+e.turma:''}</div></div>`;
    }).join('');
  }catch(e){el.innerHTML='<div class="empty">Erro ao carregar datas.</div>';console.error(e);}
}

// ── MONITOR DE NOTIFICAÇÕES (reforço) ──
// Enquanto o portal está aberto, verifica a cada minuto se há avisos novos e
// mostra-os no ecrã (e como notificação do telemóvel se a app estiver em
// segundo plano). Funciona mesmo que o envio push demore ou falhe.
let _monitorNotif=null;
function iniciarMonitorNotificacoes(chave,consulta,aoHaNovas){
  if(_monitorNotif)clearInterval(_monitorNotif);
  let vistas=[];
  let primeira=true;
  try{const g=localStorage.getItem(chave);if(g){vistas=JSON.parse(g);primeira=false;}}catch(e){}
  const set=new Set(vistas);
  async function ciclo(){
    try{
      const docs=await consulta();
      const validas=docs.filter(d=>{const x=d.data();return !(x.expiraEm&&x.expiraEm<Date.now())});
      const novas=validas.filter(d=>!set.has(d.id));
      if(!primeira&&novas.length){
        novas.forEach(d=>mostrarAvisoLocal(d.data().texto,d.id));
        if(aoHaNovas)aoHaNovas();
      }
      validas.forEach(d=>set.add(d.id));
      primeira=false;
      try{localStorage.setItem(chave,JSON.stringify([...set].slice(-300)));}catch(e){}
    }catch(e){/* sem rede: tenta no próximo ciclo */}
  }
  ciclo();
  _monitorNotif=setInterval(ciclo,60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)ciclo();});
  window.addEventListener('online',ciclo);
}
function mostrarAvisoLocal(texto,id){
  try{
    if(document.hidden&&'Notification' in window&&Notification.permission==='granted'&&navigator.serviceWorker){
      navigator.serviceWorker.getRegistration().then(r=>{if(r)r.showNotification('Sistema C.P.A',{body:texto,icon:'icon-192.png',badge:'icon-192.png',tag:id});});
    }else{
      const box=document.getElementById('toasts');
      if(box){const el=document.createElement('div');el.className='toastm';el.style.background='var(--wn)';el.textContent='🔔 '+texto;box.appendChild(el);setTimeout(()=>el.remove(),6000);}
    }
  }catch(e){}
}

// ── TESTE DE NOTIFICAÇÕES NESTE DISPOSITIVO ──
async function testarNotificacoesPortal(destinatario,tipo,tst){
  try{
    if(!('Notification' in window)){tst('Este navegador não suporta notificações.','error');return}
    if(Notification.permission!=='granted'){
      const ok=await ativarNotificacoesPush(destinatario,tipo,tst,fbDB);
      if(!ok)return;
    }else{
      await pushAutoRegistar(destinatario,tipo,tst,fbDB,'avisoPush');
    }
    const snap=await fbDB.collection('fcm_tokens').where('destinatario','==',destinatario).get();
    await enfileirarPushNotificacao(destinatario,'Sistema C.P.A','🔔 Teste: se vê isto, as notificações estão a funcionar neste dispositivo.');
    tst(`Dispositivos registados: ${snap.size}. Teste enviado — chega em poucos minutos.`,'success');
  }catch(e){console.error(e);tst('Erro no teste: '+(e.message||e.code),'error');}
}

/* ============================================================
   BARRA, BOAS-VINDAS E DOCUMENTOS PDF (Boletim e Extrato Financeiro)
   ============================================================ */
(function injetarEstilosPortal(){
  const st=document.createElement('style');
  st.textContent=`
  .topbar .acoes{display:flex;align-items:center;gap:8px}
  .ibtn{width:36px;height:36px;border-radius:50%;background:var(--ip);border:1px solid var(--br);display:inline-flex;align-items:center;justify-content:center;font-size:1rem;color:var(--tx);text-decoration:none;cursor:pointer;position:relative}
  .ibtn .bdg{position:absolute;top:-4px;right:-4px;min-width:17px;height:17px;border-radius:9px;background:#ef4444;color:#fff;font-size:.62rem;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 4px}
  .avt{width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,var(--ac),var(--ac2));color:#0f1923;font-weight:800;font-size:.78rem;display:inline-flex;align-items:center;justify-content:center}
  .hero{background:linear-gradient(135deg,#5b7cf0,#7b52b8);border-radius:18px;padding:18px 14px;margin-bottom:12px;color:#fff;text-align:center}
  .hero .ha{width:58px;height:58px;border-radius:50%;background:rgba(255,255,255,.22);border:2px solid rgba(255,255,255,.4);margin:0 auto 9px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1.15rem}
  .hero h2{font-size:1.02rem;font-weight:800}
  .hero .sub{font-size:.74rem;opacity:.85;margin:2px 0 12px}
  .hero .lin{background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.22);border-radius:12px;padding:8px 10px;margin-top:7px;display:flex;justify-content:space-between;align-items:center;text-align:left}
  .hero .lin span{font-size:.64rem;opacity:.8;text-transform:uppercase;letter-spacing:.4px}
  .hero .lin b{font-size:.86rem}
  .stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px}
  .stat{background:var(--cd);border:1px solid var(--br);border-left:4px solid var(--ac2);border-radius:14px;padding:13px;text-align:center}
  .stat .n{font-size:1.6rem;font-weight:800}
  .stat .l{font-size:.66rem;color:var(--mu);margin-top:2px;text-transform:uppercase;letter-spacing:.3px}
  .docBtns{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}
  .docBtns .btn{margin-bottom:0}
  .topbar .who{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px}`;
  document.head.appendChild(st);
})();

let _escolaPortal=null;
async function obterEscolaPortal(){
  if(_escolaPortal)return _escolaPortal;
  try{const d=await fbDB.collection('config').doc('escola').get();_escolaPortal=d.exists?d.data():{};}
  catch(e){_escolaPortal={};}
  return _escolaPortal;
}
function iniciaisNome(nome){
  const p=String(nome||'?').trim().split(/\s+/);
  return ((p[0]||'')[0]||'?')+((p.length>1?p[p.length-1][0]:'')||'');
}
function telefoneWhatsApp(contacto){
  const d=String(contacto||'').replace(/[^\d]/g,'');
  if(d.length<8)return '';
  return d.length===9?'258'+d:d;
}
async function prepararBarraPortal(){
  const e=await obterEscolaPortal();
  const a=document.getElementById('btnWhats');
  const tel=telefoneWhatsApp(e.contacto);
  if(a&&tel){a.href='https://wa.me/'+tel;a.style.display='inline-flex';}
}
function actualizarBadgeNotif(n){
  const b=document.getElementById('badgeNotif');
  if(!b)return;
  b.textContent=n>99?'99+':n;
  b.style.display=n>0?'flex':'none';
}

/* ── carregar bibliotecas de PDF se a página ainda não as tem ── */
function carregarScriptPortal(url){
  return new Promise((ok,falha)=>{const s=document.createElement('script');s.src=url;s.onload=ok;s.onerror=falha;document.head.appendChild(s);});
}
async function garantirJsPDF(){
  try{
    if(!(window.jspdf&&window.jspdf.jsPDF)){
      try{await carregarScriptPortal('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');}
      catch(e){await carregarScriptPortal('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');}
    }
    if(!(new window.jspdf.jsPDF()).autoTable){
      try{await carregarScriptPortal('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.25/jspdf.plugin.autotable.min.js');}
      catch(e){await carregarScriptPortal('https://cdn.jsdelivr.net/npm/jspdf-autotable@3.5.25/dist/jspdf.plugin.autotable.min.js');}
    }
    return !!(window.jspdf&&(new window.jspdf.jsPDF()).autoTable);
  }catch(e){console.error(e);return false;}
}
function tostPortal(msg,tipo){
  if(typeof toastAl==='function'&&document.getElementById('moMenuAluno'))return toastAl(msg,tipo);
  if(typeof toastEnc==='function')return toastEnc(msg,tipo);
}
function marcaDagua(doc,texto){
  doc.setFont(undefined,'normal');doc.setFontSize(7.5);doc.setTextColor(232);
  for(let y=8;y<292;y+=6)doc.text(texto,105,y,{align:'center'});
  doc.setTextColor(0);
}
function cabecalhoPdfPortal(doc,e,titulo){
  let y=14;
  if(e.logo){try{doc.addImage(e.logo,'PNG',94,y,22,22);y+=26;}catch(_){}}
  doc.setTextColor(0);doc.setFont(undefined,'bold');doc.setFontSize(11);
  if(e.nome){doc.text(e.nome,105,y,{align:'center'});y+=5;}
  doc.setFont(undefined,'normal');doc.setFontSize(8);doc.setTextColor(90);
  const l2=[e.morada,e.contacto].filter(Boolean).join('  |  ');
  if(l2){doc.text(l2,105,y,{align:'center'});y+=6;}
  doc.setTextColor(0);doc.setFont(undefined,'bold');doc.setFontSize(14);
  doc.text(titulo,105,y+3,{align:'center'});
  return y+10;
}
function nomeFicheiro(s){return String(s||'aluno').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'_')}

/* ── BOLETIM DE NOTAS (PDF) ── */
async function gerarBoletimPDF(a){
  if(!a){return}
  tostPortal('A preparar o boletim...','info');
  if(!(await garantirJsPDF())){tostPortal('Não foi possível carregar a biblioteca de PDF. Verifique a internet e tente de novo.','error');return}
  const e=await obterEscolaPortal();
  const {jsPDF}=window.jspdf,doc=new jsPDF();
  marcaDagua(doc,'ESTE BOLETIM GERADO POR COMPUTADOR, NÃO PODERÁ SERVIR COMO DECLARAÇÃO DE NOTAS PARA OUTROS FINS.');
  let y=cabecalhoPdfPortal(doc,e,'Boletim de Notas');
  doc.setFont(undefined,'normal');doc.setFontSize(10);doc.setTextColor(0);
  const linhas=[`Nome: ${a.nm}`,`ID do Estudante: ${a.mt||'—'}`,`Ano Lectivo: ${a.an||'—'}`,`${[a.cl&&(String(a.cl).includes('ª')?a.cl:a.cl+'ª')+' Classe',a.tr&&'Turma '+a.tr].filter(Boolean).join(' - ')}`,`Data de impressão: ${new Date().toLocaleDateString('pt-PT')}`];
  linhas.forEach((t,i)=>{doc.setFont(undefined,i<2?'bold':'normal');doc.text(t,105,y,{align:'center'});y+=5.5;});
  const disc=Object.entries(a.notas||{}).filter(([d,n])=>n.t1||n.t2||n.t3).sort((p,q)=>p[0].localeCompare(q[0],'pt',{sensitivity:'base'}));
  if(!disc.length){doc.text('Ainda não há notas lançadas.',105,y+10,{align:'center'});}
  else{
    const f=v=>v>0?Number(v).toFixed(1):'—';
    doc.autoTable({
      startY:y+3,
      head:[['Disciplina','1º Trimestre','2º Trimestre','3º Trimestre','Média Final']],
      body:disc.map(([d,n])=>[d,f(n.t1),f(n.t2),f(n.t3),n.media>0?String(Math.round(n.media)):'—']),
      theme:'grid',
      styles:{fontSize:9,halign:'center',lineColor:[60,60,60],fillColor:false,textColor:0},
      headStyles:{fillColor:[74,111,224],textColor:255,fontStyle:'bold'},
      bodyStyles:{fillColor:false},alternateRowStyles:{fillColor:false},
      columnStyles:{0:{halign:'left',fontStyle:'bold'}},
      didParseCell:(dt)=>{
        if(dt.section==='body'&&dt.column.index===4){const v=parseInt(dt.cell.text[0]);if(!isNaN(v)){dt.cell.styles.textColor=v>=10?[16,130,90]:[220,38,38];dt.cell.styles.fontStyle='bold';}}
      }
    });
    y=doc.lastAutoTable.finalY+10;
    doc.setFont(undefined,'bold');doc.setFontSize(13);doc.setTextColor(0);
    doc.text('MFD: '+(a.mg>0?Math.round(a.mg):'—'),105,y,{align:'center'});y+=8;
    doc.setFontSize(12);doc.setTextColor(...(a.apv?[16,130,90]:[220,38,38]));
    doc.text(a.apv?'APROVADO':'REPROVADO',105,y,{align:'center'});y+=8;
  }
  doc.setFont(undefined,'normal');doc.setFontSize(8);doc.setTextColor(110);
  doc.text('Este boletim gerado por computador, não poderá servir como declaração de notas para outros fins.',105,y+4,{align:'center'});
  doc.text('Documento gerado automaticamente pelo Sistema C.P.A em '+new Date().toLocaleString('pt-PT'),105,288,{align:'center'});
  doc.save('Boletim_'+nomeFicheiro(a.nm)+'.pdf');
  tostPortal('Boletim descarregado!','success');
}

/* ── EXTRATO FINANCEIRO (PDF) ── */
const MESES_PT=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
async function gerarExtratoPDF(a){
  if(!a)return;
  tostPortal('A preparar o extrato...','info');
  if(!(await garantirJsPDF())){tostPortal('Não foi possível carregar a biblioteca de PDF. Verifique a internet e tente de novo.','error');return}
  try{
    const e=await obterEscolaPortal();
    const snap=await fbDB.collection('propinas').where('alunoNome','==',a.nm).get();
    const pagos={};
    snap.forEach(d=>{const p=d.data();if(p.mes)pagos[p.mes]=p;});
    const ano=(String(a.an||'').match(/\d{4}/)||[String(new Date().getFullYear())])[0];
    const base=+e.propina||0,dia=Math.min(28,+e.vencDia||5),perc=e.multaPerc!==undefined?+e.multaPerc:20;
    const ini=Math.max(1,Math.min(12,+e.mesIni||2)),fim=Math.max(ini,Math.min(12,+e.mesFim||11));
    const hoje=new Date(new Date().toISOString().slice(0,10)+'T00:00:00');
    let tBase=0,tMulta=0,tPago=0,nPagos=0,nPend=0;
    const fm=v=>Number(v).toLocaleString('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2});
    const corpo=[];
    for(let m=ini;m<=fim;m++){
      const chave=`${ano}-${String(m).padStart(2,'0')}`;
      const venc=new Date(`${chave}-${String(dia).padStart(2,'0')}T00:00:00`);
      const p=pagos[chave];
      const vencStr=venc.toLocaleDateString('pt-PT');
      if(p){
        nPagos++;tBase+=+p.valor||0;tPago+=+p.valor||0;
        const dp=p.dataPagamento?new Date(p.dataPagamento+'T00:00:00').toLocaleDateString('pt-PT'):(p.dt||'');
        corpo.push([`${MESES_PT[m-1]}/${ano}`,'PROPINA',vencStr,'Pago',fm(p.valor||0),'0,00',fm(p.valor||0),dp]);
      }else{
        nPend++;
        const atraso=hoje>venc;
        const multa=atraso&&base?base*perc/100:0;
        tBase+=base;tMulta+=multa;
        corpo.push([`${MESES_PT[m-1]}/${ano}`,'PROPINA',vencStr,atraso?'Em atraso':'A vencer',base?fm(base):'—',fm(multa),base?fm(base+multa):'—','—']);
      }
    }
    const {jsPDF}=window.jspdf,doc=new jsPDF();
    let y=cabecalhoPdfPortal(doc,e,'Extrato Financeiro '+ano);
    doc.setFont(undefined,'normal');doc.setFontSize(9.5);doc.setTextColor(0);
    doc.text(`Nome: ${a.nm}`,14,y);y+=5;
    doc.text(`ID: ${a.mt||'—'}   |   Classe: ${a.cl||'—'}   |   Turma: ${a.tr||'—'}`,14,y);y+=5;
    doc.text('Gerado em: '+new Date().toLocaleString('pt-PT'),14,y);y+=4;
    doc.autoTable({
      startY:y+2,
      head:[['Referência','Descrição','Vencimento','Estado','Base (MT)','Multa (MT)','Total (MT)','Pago em']],
      body:corpo,
      theme:'grid',
      styles:{fontSize:8,halign:'center'},
      headStyles:{fillColor:[74,111,224],textColor:255},
      didParseCell:(dt)=>{
        if(dt.section==='body'&&dt.column.index===3){
          const v=dt.cell.text[0];
          dt.cell.styles.textColor=v==='Pago'?[16,130,90]:v==='Em atraso'?[220,38,38]:[90,90,90];
          dt.cell.styles.fontStyle='bold';
        }
      }
    });
    y=doc.lastAutoTable.finalY+8;
    doc.setFontSize(9);doc.setFont(undefined,'bold');
    [`Referências: ${nPagos+nPend}   |   Pagos: ${nPagos}   |   Pendentes: ${nPend}`,
     `Total pago: MT ${fm(tPago)}`,
     `Multas por atraso: MT ${fm(tMulta)}`,
     `Em dívida (base pendente + multas): MT ${fm(Math.max(0,tBase-tPago)+tMulta)}`].forEach(t=>{doc.text(t,14,y);y+=5;});
    if(!base){
      doc.setFont(undefined,'normal');doc.setFontSize(8);doc.setTextColor(150);
      doc.text('Nota: a escola ainda não definiu o valor da propina mensal, por isso os montantes pendentes não são apresentados.',14,y+2);
    }
    doc.setFont(undefined,'normal');doc.setFontSize(8);doc.setTextColor(120);
    doc.text('Documento gerado automaticamente pelo Sistema C.P.A — não substitui o recibo oficial da escola.',105,288,{align:'center'});
    doc.save('Extrato_'+nomeFicheiro(a.nm)+'_'+ano+'.pdf');
    tostPortal('Extrato descarregado!','success');
  }catch(err){console.error(err);tostPortal('Erro ao gerar o extrato: '+(err.message||err.code),'error');}
}

function htmlEsc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function classeTxt(cl){if(!cl)return '';const c=String(cl);return (c.includes('ª')?c:c+'ª')+' Classe'}
