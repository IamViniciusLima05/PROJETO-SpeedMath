/* SpeedMath — contas aleatórias, tempo, sequência de acertos e ranking local */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const banco = {
  ler(k, padrao) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? padrao; } catch { return padrao; } },
  salvar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem storage */ } }
};

const NOMES = { relogio: 'Contra o relógio', sobrevivencia: 'Sobrevivência', facil: 'Fácil', medio: 'Médio', dificil: 'Difícil' };
const BASE_PONTOS = { facil: 10, medio: 15, dificil: 20 };
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

/* ---------- Gerador de contas ---------- */
function gerarConta(nivel, n) {
  // n = quantas contas já foram respondidas; o desafio cresce aos poucos
  const ops = { facil: ['+', '−'], medio: ['+', '−', '×'], dificil: ['+', '−', '×', '÷'] }[nivel];
  const op = ops[rnd(0, ops.length - 1)];
  const sobe = Math.min(n, 30) / 30; // 0 → 1
  let a, b, r;
  if (op === '+') {
    const max = { facil: 10 + 30 * sobe, medio: 50 + 150 * sobe, dificil: 100 + 900 * sobe }[nivel];
    a = rnd(2, max); b = rnd(2, max); r = a + b;
  } else if (op === '−') {
    const max = { facil: 12 + 30 * sobe, medio: 60 + 140 * sobe, dificil: 150 + 850 * sobe }[nivel];
    a = rnd(5, max); b = rnd(1, a); if (nivel === 'dificil' && Math.random() < 0.3) [a, b] = [b, a]; // às vezes dá negativo
    r = a - b;
  } else if (op === '×') {
    const max = nivel === 'medio' ? 9 + Math.round(3 * sobe) : 12 + Math.round(13 * sobe);
    a = rnd(2, max); b = rnd(2, nivel === 'medio' ? 10 : 12); r = a * b;
  } else {
    b = rnd(2, 12); r = rnd(2, 12 + Math.round(8 * sobe)); a = b * r; // divisão sempre exata
  }
  return { a, b, op, r, texto: `${a} ${op} ${b}` };
}

/* ---------- Estado ---------- */
let j = null, tick = null;
let ranking = banco.ler('sm_ranking', {});

function iniciar() {
  const modo = document.querySelector('[name=modo]:checked').value, nivel = document.querySelector('[name=nivel]:checked').value;
  banco.salvar('sm_prefs', { modo, nivel, nome: $('#nome').value.trim() });
  j = { modo, nivel, pontos: 0, seq: 0, maxSeq: 0, acertos: 0, erros: 0, pulos: 0, vidas: 3, n: 0, entrada: '', tempos: [], errados: [], fim: false,
    total: modo === 'relogio' ? 60000 : 0, inicio: performance.now(), conta: null, contaInicio: 0, limiteConta: 0, travado: false };
  mostrar('jogo');
  $('#rot-tempo').textContent = modo === 'relogio' ? 'Tempo' : 'Vidas';
  $('#rot-extra').textContent = 'Sequência';
  proxima();
  clearInterval(tick); tick = setInterval(loop, 100);
}
function tempoDaConta() { return Math.max(3000, 10000 - j.n * 250); } // sobrevivência: de 10 s caindo até 3 s
function proxima() {
  j.conta = gerarConta(j.nivel, j.n);
  j.entrada = ''; j.contaInicio = performance.now();
  if (j.modo === 'sobrevivencia') j.limiteConta = tempoDaConta();
  const c = $('#conta'); c.textContent = j.conta.texto + ' ='; c.classList.remove('entra'); void c.offsetWidth; c.classList.add('entra');
  $('#resposta').className = 'resposta'; desenharEntrada(); hud();
}
function loop() {
  if (!j || j.fim) return;
  const agora = performance.now();
  if (j.modo === 'relogio') {
    const resta = Math.max(0, j.total - (agora - j.inicio));
    $('#tempo').textContent = Math.ceil(resta / 1000);
    $('#barra').style.width = `${(resta / j.total) * 100}%`;
    $('.hud__item.tempo').classList.toggle('alerta', resta < 10000);
    if (resta <= 0) terminar();
  } else {
    const resta = Math.max(0, j.limiteConta - (agora - j.contaInicio));
    $('#barra').style.width = `${(resta / j.limiteConta) * 100}%`;
    if (resta <= 0 && !j.travado) { perderVida('⏰ Tempo esgotado!'); }
  }
}
function hud() {
  $('#pontos').textContent = j.pontos;
  $('#extra').textContent = j.seq;
  if (j.modo === 'sobrevivencia') $('#tempo').textContent = '❤️'.repeat(j.vidas) + '🖤'.repeat(3 - j.vidas);
  const m = multiplicador();
  $('#mult').textContent = m > 1 ? `🔥 ${j.seq} seguidas · pontos ×${m}` : '';
}
const multiplicador = () => (j.seq >= 15 ? 4 : j.seq >= 10 ? 3 : j.seq >= 5 ? 2 : 1);
function desenharEntrada() { $('#resposta').innerHTML = j.entrada ? escapar(j.entrada) : '&nbsp;'; }

/* ---------- Respostas ---------- */
function digitar(t) {
  if (!j || j.fim || j.travado) return;
  if (t === 'apagar') j.entrada = j.entrada.slice(0, -1);
  else if (t === '-') j.entrada = j.entrada.startsWith('-') ? j.entrada.slice(1) : '-' + j.entrada;
  else if (t === 'ok') { responder(); return; }
  else if (t === 'pular') { pular(); return; }
  else if (/\d/.test(t) && j.entrada.replace('-', '').length < 6) j.entrada += t;
  desenharEntrada();
  // responde sozinho quando a quantidade de dígitos bate com a resposta certa
  if (String(j.conta.r).length === j.entrada.length && +j.entrada === j.conta.r) responder();
}
function responder() {
  if (!j.entrada || j.entrada === '-') return;
  const ms = performance.now() - j.contaInicio;
  if (+j.entrada === j.conta.r) {
    j.acertos++; j.seq++; j.maxSeq = Math.max(j.maxSeq, j.seq); j.n++; j.tempos.push(ms);
    const rapido = ms < 2500 ? 5 : 0;
    const ganho = (BASE_PONTOS[j.nivel] + rapido) * multiplicador();
    j.pontos += ganho;
    $('#resposta').className = 'resposta certo';
    $('#feedback').textContent = `+${ganho}${rapido ? ' ⚡ rápido!' : ''}`;
    if (j.modo === 'relogio' && j.seq % 5 === 0) { j.total += 3000; $('#feedback').textContent += ' · +3 s'; }
    j.travado = true; setTimeout(() => { j.travado = false; if (!j.fim) proxima(); }, 180);
  } else {
    j.erros++; j.errados.push({ conta: j.conta.texto, certa: j.conta.r, dada: j.entrada });
    if (j.modo === 'sobrevivencia') { perderVida(`✗ Era ${j.conta.r}`); return; }
    j.seq = 0; $('#resposta').className = 'resposta errado'; $('#feedback').textContent = '✗ Tente de novo';
    j.entrada = ''; setTimeout(() => { if (!j.fim) { $('#resposta').className = 'resposta'; desenharEntrada(); } }, 350);
    hud();
  }
}
function pular() {
  j.pulos++; j.seq = 0;
  if (j.modo === 'sobrevivencia') { j.errados.push({ conta: j.conta.texto, certa: j.conta.r, dada: 'pulou' }); perderVida(`Era ${j.conta.r}`); return; }
  if (j.modo === 'relogio') j.total -= 2000; // pular custa 2 segundos
  $('#feedback').textContent = `Era ${j.conta.r} · −2 s`; j.n++; proxima();
}
function perderVida(msg) {
  j.vidas--; j.seq = 0; j.travado = true;
  $('#resposta').className = 'resposta errado'; $('#feedback').textContent = msg; hud();
  if (msg.startsWith('⏰')) j.errados.push({ conta: j.conta.texto, certa: j.conta.r, dada: 'tempo' });
  setTimeout(() => { j.travado = false; if (j.vidas <= 0) terminar(); else { j.n++; proxima(); } }, 900);
}

/* ---------- Fim e ranking ---------- */
const chave = () => `${j.modo}-${j.nivel}`;
function terminar() {
  j.fim = true; clearInterval(tick);
  const nome = $('#nome').value.trim() || 'Jogador';
  const registro = { nome, pontos: j.pontos, acertos: j.acertos, data: Date.now(), id: Math.random() };
  const lista = ranking[chave()] || [];
  const recorde = !lista.length || j.pontos > lista[0].pontos;
  if (j.pontos > 0) { lista.push(registro); lista.sort((a, b) => b.pontos - a.pontos || b.acertos - a.acertos); ranking[chave()] = lista.slice(0, 10); banco.salvar('sm_ranking', ranking); }
  const pos = ranking[chave()]?.findIndex((r) => r.id === registro.id) ?? -1;

  const total = j.acertos + j.erros;
  const media = j.tempos.length ? (j.tempos.reduce((s, x) => s + x, 0) / j.tempos.length / 1000) : 0;
  $('#selo').textContent = recorde && j.pontos > 0 ? '🏆' : pos >= 0 && pos < 3 ? '🎉' : j.acertos >= 10 ? '💪' : '🙂';
  $('#fim-titulo').textContent = recorde && j.pontos > 0 ? 'Novo recorde!' : pos >= 0 ? `Você ficou em ${pos + 1}º!` : 'Fim de jogo!';
  $('#fim-pontos').textContent = j.pontos;
  $('#stats').innerHTML = `
    <div><b>${j.acertos}</b><small>acertos</small></div>
    <div><b>${total ? Math.round((j.acertos / total) * 100) : 0}%</b><small>precisão</small></div>
    <div><b>${media ? media.toFixed(1).replace('.', ',') + ' s' : '—'}</b><small>tempo médio por conta</small></div>
    <div><b>${j.maxSeq}</b><small>maior sequência</small></div>`;
  $('#erros-box').hidden = !j.errados.length;
  $('#erros-sum').textContent = `Contas que você errou (${j.errados.length})`;
  $('#erros').innerHTML = j.errados.slice(-12).map((e) => `<li>${escapar(e.conta)} = <b>${e.certa}</b>${e.dada !== 'tempo' && e.dada !== 'pulou' ? `<span>${escapar(e.dada)}</span>` : `<span style="text-decoration:none">(${e.dada === 'tempo' ? 'tempo' : 'pulou'})</span>`}</li>`).join('');
  desenharRanking($('#ranking-fim'), chave(), registro.id);
  mostrar('fim');
  $('#de-novo').focus();
}
function desenharRanking(el, k, destaque) {
  const lista = ranking[k] || [];
  el.innerHTML = lista.length ? lista.map((r) => `<li class="${r.id === destaque ? 'voce' : ''}"><span>${escapar(r.nome)}<small>${r.acertos} acertos · ${new Date(r.data).toLocaleDateString('pt-BR')}</small></span><b>${r.pontos}</b></li>`).join('') : '<li class="vazio">Ninguém jogou este modo ainda.</li>';
}
let abaRk = 'relogio-facil';
function abrirRanking() {
  const abas = ['relogio', 'sobrevivencia'].flatMap((m) => ['facil', 'medio', 'dificil'].map((n) => [`${m}-${n}`, `${m === 'relogio' ? '⏱' : '❤️'} ${NOMES[n]}`]));
  $('#rk-abas').innerHTML = abas.map(([k, t]) => `<button data-rk="${k}" aria-pressed="${k === abaRk}">${t}</button>`).join('');
  desenharRanking($('#ranking'), abaRk);
  $('#dlg-ranking').showModal();
}
$('#rk-abas').addEventListener('click', (e) => { const b = e.target.closest('[data-rk]'); if (b) { abaRk = b.dataset.rk; abrirRanking(); } });
$('#zerar').addEventListener('click', (e) => {
  if (e.target.textContent !== 'Confirmar: apagar este ranking?') { e.target.textContent = 'Confirmar: apagar este ranking?'; return; }
  delete ranking[abaRk]; banco.salvar('sm_ranking', ranking); e.target.textContent = 'Apagar ranking'; abrirRanking();
});

/* ---------- Navegação ---------- */
function mostrar(t) { ['menu', 'jogo', 'fim'].forEach((x) => { $('#tela-' + x).hidden = x !== t; }); }
$('#jogar').addEventListener('click', iniciar);
$('#de-novo').addEventListener('click', iniciar);
$('#menu').addEventListener('click', () => mostrar('menu'));
$('#sair').addEventListener('click', () => { clearInterval(tick); j = null; mostrar('menu'); });
$('#ver-ranking').addEventListener('click', () => { const m = document.querySelector('[name=modo]:checked').value, n = document.querySelector('[name=nivel]:checked').value; abaRk = `${m}-${n}`; abrirRanking(); });
$$('[data-fechar]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
$('#teclado').addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-t]'); if (!b) return; e.preventDefault(); digitar(b.dataset.t); });
$('#teclado').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b && e.detail === 0) digitar(b.dataset.t); }); // Enter/Espaço no botão focado
document.addEventListener('keydown', (e) => {
  if ($('#tela-jogo').hidden || !j) { if (e.key === 'Enter' && !$('#tela-menu').hidden && e.target.id === 'nome') iniciar(); return; }
  if (/^\d$/.test(e.key)) digitar(e.key);
  else if (e.key === 'Backspace') digitar('apagar');
  else if (e.key === '-') digitar('-');
  else if (e.key === 'Enter') digitar('ok');
  else if (e.key === ' ' || e.key === 'Tab') { e.preventDefault(); digitar('pular'); }
  else if (e.key === 'Escape') $('#sair').click();
  else return;
  e.preventDefault();
});

const p = banco.ler('sm_prefs', null);
if (p) {
  document.querySelector(`[name=modo][value=${p.modo}]`).checked = true;
  document.querySelector(`[name=nivel][value=${p.nivel}]`).checked = true;
  $('#nome').value = p.nome || '';
}
