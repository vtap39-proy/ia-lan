/* =========================================================
   IA-lan-Coach · tablero de computadora (IA-lan 2.0)
   Lee y escribe el Google Sheet a través del Apps Script.
   La dirección /exec se guarda solo en este navegador.
   ========================================================= */
const K_URL = 'ialan_url';               // misma clave que la app del celular
const $ = id => document.getElementById(id);
const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const z = n => String(n).padStart(2, '0');
const clon = o => JSON.parse(JSON.stringify(o));
const isoDate = d => d.getFullYear() + '-' + z(d.getMonth()+1) + '-' + z(d.getDate());
const aFecha = iso => { const [y,m,d] = String(iso).split('-').map(Number); return new Date(y, m-1, d); };
const fechaTxt = iso => aFecha(iso).toLocaleDateString('es-MX', {day:'numeric', month:'short', year:'numeric'});
const fechaCorta = iso => aFecha(iso).toLocaleDateString('es-MX', {day:'numeric', month:'short'});
const num = v => v === '' || v == null || isNaN(Number(v)) ? null : Number(v);
const fmt = (v, d=1) => v == null ? '—' : Number(v).toLocaleString('es-MX', {maximumFractionDigits:d});
const minutos = t => { const [h,m] = String(t || '0:0').split(':').map(Number); return h*60 + (m||0); };
const hora = m => z(Math.floor(m/60)) + ':' + z(m%60);
const DIAS = ['','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
const dow = iso => aFecha(iso).getDay() || 7;

let API = ''; try{ API = JSON.parse(localStorage.getItem(K_URL) || '""'); }catch(e){}
let D = null;                            // datos del Sheet
let VISTA = 'dash';
let SEM = [], semSucia = false, semHist = [], uid = 1;
let RUT = null, rutSucia = false, rutDia = 0;
let periodo = 30, ejSel = null, carga = null;

/* ---------------- API ---------------- */
async function apiGet(p){
  const u = new URL(API); Object.entries(p || {}).forEach(([k,v]) => u.searchParams.set(k, v));
  return revisar(await (await fetch(u, {redirect:'follow'})).json());
}
async function apiPost(b){
  return revisar(await (await fetch(API, {method:'POST', redirect:'follow', headers:{'Content-Type':'text/plain;charset=utf-8'}, body:JSON.stringify(b)})).json());
}
function revisar(r){ if(!r || !r.ok) throw new Error((r && r.error) || 'Respuesta inválida del Sheet'); return r; }

async function cargarDatos(){
  D = await apiGet({accion:'todo'});
  if(!semSucia) reiniciarSemana();
  if(!rutSucia) RUT = D.rutina ? clon(D.rutina) : null;
}
/** Ejecuta una operación con el Sheet bloqueando la pantalla y avisando el resultado. */
async function conBusy(msg, fn){
  const b = document.createElement('div'); b.className = 'busy'; document.body.appendChild(b);
  const t = toast(msg, false, true);
  try{ const r = await fn(); return r === undefined ? true : r; }
  catch(e){ setTimeout(() => toast('No se pudo completar: ' + (e.message === 'Failed to fetch' ? 'sin conexión con el Sheet' : e.message), true), 0); return false; }
  finally{ b.remove(); t.remove(); }
}
function toast(t, bad, fijo){
  $$('.toast').forEach(x => x.remove());
  const d = document.createElement('div'); d.className = 'toast' + (bad ? ' bad' : ''); d.setAttribute('role', 'status'); d.textContent = t;
  document.body.appendChild(d); if(!fijo) setTimeout(() => d.remove(), bad ? 6000 : 3200); return d;
}

/* ---------------- datos ---------------- */
const cfg = () => D.config || {};
const opciones = () => (D.plan && D.plan.opciones) || [];
const columnas = () => (D.plan && D.plan.columnas) || [];
const opcion = id => opciones().find(o => o.id === id);
function colNombre(id){
  const cs = columnas(), c = cs.find(x => x.id === id); if(!c) return id;
  const rep = cs.filter(x => x.nombre === c.nombre);        // dos columnas "Colación" → 1 y 2
  return rep.length > 1 ? c.nombre + ' ' + (rep.indexOf(c) + 1) : c.nombre;
}
const extra = id => ((D.plan && D.plan.extras) || []).find(x => x.id === id);
const HOY = () => isoDate(new Date());
const apiNueva = () => parseFloat(D.version_api) >= 2.1;
const esHiit = key => (diaRut(key) || {}).tipo === 'hiit';
const diaRut = key => ((D.rutina && D.rutina.dias) || []).find(d => d.key === key);
const evals = () => (D.evaluaciones || []).slice().sort((a,b) => String(a.fecha).localeCompare(String(b.fecha)));

/* ---------------- conexión ---------------- */
function pantallaConexion(msg){
  $('root').innerHTML = `<div class="setup"><img src="../assets/icons/logo-512.png" alt=""><h1>IA-lan-Coach</h1>
    <p class="muted">Pega la dirección de tu Apps Script (la que termina en <b>/exec</b>). Se pide una sola vez y se guarda en este navegador.</p>
    <input id="urlIn" aria-label="Dirección del Apps Script" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" spellcheck="false">
    <p class="worse small" id="urlErr">${esc(msg || '')}</p><br><button class="btn pri" id="urlOk">Conectar</button></div>`;
  $('urlIn').value = API;
  $('urlOk').onclick = async () => {
    const u = $('urlIn').value.trim();
    if(!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(u)){ $('urlErr').textContent = 'La dirección debe empezar con https://script.google.com/macros/s/ y terminar en /exec'; return; }
    API = u; localStorage.setItem(K_URL, JSON.stringify(u)); arrancar();
  };
}
async function arrancar(){
  if(!API) return pantallaConexion();
  $('root').innerHTML = `<div class="setup"><img src="../assets/icons/logo-512.png" alt=""><h1>IA-lan-Coach</h1><p class="muted">Leyendo tu Google Sheet…</p></div>`;
  try{ await cargarDatos(); }
  catch(e){ return pantallaConexion('No pude leer tu Sheet. Revisa la dirección y tu conexión.'); }
  marco(); ir('dash');
}
const VISTAS = {dash:'Dashboard', semana:'Semana', rutina:'Rutina', carga:'Cargar archivo', ajustes:'Ajustes'};
function marco(){
  $('root').innerHTML = `<div class="app"><aside><div class="logo"><img src="../assets/icons/icon-192.png" alt="">IA-lan-Coach</div>
    ${Object.entries(VISTAS).map(([k,t]) => `<button class="nav" data-v="${k}">${t}<i class="pend" hidden title="Cambios sin guardar"></i></button>`).join('')}
    <div class="fill"></div><button class="btn" id="exp">Exportar para revisión</button></aside><main id="main"></main></div>`;
  $$('.nav').forEach(b => b.onclick = () => ir(b.dataset.v));
  $('exp').onclick = exportar;
}
function ir(v){ VISTA = v; $$('.nav').forEach(b => b.classList.toggle('on', b.dataset.v === v)); pintar(); scrollTo(0,0); }
function marcas(){ const s = {semana:semSucia, rutina:rutSucia}; $$('.nav').forEach(b => b.querySelector('.pend').hidden = !s[b.dataset.v]); }
function pintar(){ $('tip').style.display = 'none'; ({dash:vDash, semana:vSemana, rutina:vRutina, carga:vCarga, ajustes:vAjustes})[VISTA](); marcas(); }
const cabeza = (t, sub, acts='') => `<div class="head"><div><h1>${t}</h1><p class="muted">${sub}</p></div><div class="acts">${acts}</div></div>`;
addEventListener('beforeunload', e => { if(semSucia || rutSucia) e.preventDefault(); });

/* ---------------- gráficas ---------------- */
function ticks(a, b){
  if(a === b){ a -= 1; b += 1; }
  const bruto = (b-a)/3, p = 10**Math.floor(Math.log10(bruto)), paso = [1,2,5,10].map(k => k*p).find(k => k >= bruto);
  const t = []; for(let v = Math.floor(a/paso)*paso; v < b + paso*.999; v += paso) t.push(+v.toFixed(6)); return t;
}
const pend = [];                         // gráficas por dibujar cuando ya se conoce el ancho
function grafica(o){ const id = 'g' + (uid++); pend.push([id, o]); return `<div class="chart" id="${id}"></div>`; }
function dibujar(){ pend.splice(0).forEach(([id, o]) => { const el = $(id); if(el) (o.barras ? barras : linea)(el, o); }); }
function ejeY(ts, y, W, L){ return ts.map(t => `<line class="gl" x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text x="${L-7}" y="${y(t)+4}" text-anchor="end">${fmt(t)}</text>`).join(''); }
function linea(el, {pts, unidad, meta, alto=150, titulo}){
  const W = el.clientWidth, H = alto, L = 40, R = 44, T = 16, B = 22;
  const ys = pts.map(p => p.y).concat(meta != null ? [meta] : []);
  const ts = ticks(Math.min(...ys), Math.max(...ys));
  const y = v => T + (H-T-B) * (1 - (v - ts[0]) / (ts[ts.length-1] - ts[0]));
  const t0 = +aFecha(pts[0].x), t1 = +aFecha(pts[pts.length-1].x);
  const x = p => t1 === t0 ? (L+W-R)/2 : L + 8 + (W-L-R-8) * (+aFecha(p.x) - t0) / (t1-t0);
  const u = pts[pts.length-1];
  let s = ejeY(ts, y, W, L);
  if(meta != null) s += `<line class="goal" x1="${L}" x2="${W}" y1="${y(meta)}" y2="${y(meta)}"/><text x="${L+4}" y="${y(meta)-5}">Meta ${fmt(meta)}</text>`;
  s += `<path class="ln" d="${pts.map((p,i) => (i?'L':'M') + x(p) + ' ' + y(p.y)).join('')}"/>` + pts.map(p => `<circle class="pt" cx="${x(p)}" cy="${y(p.y)}" r="5"/>`).join('');
  s += `<text class="end" x="${x(u)+9}" y="${y(u.y)+4}">${fmt(u.y)}</text>`;
  s += `<text x="${x(pts[0])}" y="${H-4}" text-anchor="${pts.length>1?'start':'middle'}">${pts[0].x.slice(0,4) !== u.x.slice(0,4) ? fechaTxt(pts[0].x) : fechaCorta(pts[0].x)}</text>`;
  if(pts.length > 1) s += `<text x="${x(u)}" y="${H-4}" text-anchor="end">${fechaCorta(u.x)}</text>`;
  pts.forEach((p,i) => { const a = i ? (x(pts[i-1])+x(p))/2 : L, b = i < pts.length-1 ? (x(p)+x(pts[i+1]))/2 : W;
    s += `<rect class="hit" tabindex="0" x="${a}" y="${T-8}" width="${Math.max(1,b-a)}" height="${H-T-B+12}" data-tip="${esc(fechaTxt(p.x) + '\n' + fmt(p.y) + ' ' + unidad + (p.nota ? '\n' + p.nota : ''))}"/>`; });
  pintarSVG(el, W, H, s, titulo);
}
function barras(el, {pts, unidad, max, alto=150, titulo}){
  const W = el.clientWidth, H = alto, L = 46, T = 10, B = 22;
  const ts = ticks(0, max || Math.max(1, ...pts.map(p => p.y || 0)));
  const y = v => T + (H-T-B) * (1 - v / ts[ts.length-1]);
  const paso = (W-L) / pts.length, an = Math.min(24, Math.max(1.5, paso-2)), base = y(0);
  let s = ejeY(ts, y, W, L);
  pts.forEach((p,i) => { const cx = L + paso*(i+.5), h = base - y(p.y || 0), r = Math.min(4, an/2, h);
    if(h > 0) s += `<path class="bar" d="M${cx-an/2} ${base}v${-(h-r)}q0 ${-r} ${r} ${-r}h${an-2*r}q${r} 0 ${r} ${r}v${h-r}z"/>`;
    s += `<rect class="hit" tabindex="0" x="${L+paso*i}" y="${T}" width="${paso}" height="${H-T-B}" data-tip="${esc(fechaTxt(p.x) + '\n' + (p.y == null ? 'Sin registro' : fmt(p.y,0) + ' ' + unidad) + (p.nota ? '\n' + p.nota : ''))}"/>`; });
  s += `<text x="${L}" y="${H-4}">${fechaCorta(pts[0].x)}</text>`;
  if(pts.length > 1) s += `<text x="${W}" y="${H-4}" text-anchor="end">${fechaCorta(pts[pts.length-1].x)}</text>`;
  pintarSVG(el, W, H, s, titulo);
}
function pintarSVG(el, W, H, s, titulo){
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(titulo || '')}">${s}</svg>`;
  $$('.hit', el).forEach(h => {
    const ver = () => { const t = $('tip'), r = h.getBoundingClientRect(); t.textContent = h.dataset.tip; t.style.display = 'block';
      t.style.left = Math.max(6, Math.min(innerWidth - t.offsetWidth - 6, r.x + r.width/2 - t.offsetWidth/2)) + 'px'; t.style.top = Math.max(6, r.y - t.offsetHeight - 6) + 'px'; };
    h.onpointerenter = ver; h.onfocus = ver; h.onpointerleave = h.onblur = () => $('tip').style.display = 'none';
  });
}
let anchoT; addEventListener('resize', () => { clearTimeout(anchoT); anchoT = setTimeout(() => { if(D && VISTA === 'dash' && $('main')) pintar(); }, 200); });

/* ---------------- DASHBOARD ---------------- */
const MED = [
  {k:'peso_kg', n:'Peso', u:'kg', meta:'meta_peso_kg', bueno:0},
  {k:'grasa_pct', n:'Grasa corporal', u:'%', meta:'meta_grasa_pct', bueno:-1},
  {k:'musculo_kg', n:'Músculo', u:'kg', meta:'meta_musculo_kg', bueno:1},
  {k:'cintura_cm', n:'Cintura', u:'cm', meta:'meta_cintura_cm', bueno:-1}];

/** Sesiones de un ejercicio con su mejor serie. */
function sesiones(id){
  const g = {};
  D.series.filter(s => s.ejercicio_id === id && num(s.peso_lb)).forEach(s => (g[s.sesion_id] = g[s.sesion_id] || []).push(s));
  return Object.values(g).map(ss => {
    const peso = Math.max(...ss.map(s => num(s.peso_lb)));
    let rm = null, mejor = null;
    ss.forEach(s => { const r = num(s.reps); if(!r) return; const v = r === 1 ? num(s.peso_lb) : num(s.peso_lb) * (1 + r/30); if(rm == null || v > rm){ rm = v; mejor = s; } });
    return {fecha:ss[0].fecha, peso, rm, mejor};
  }).sort((a,b) => a.fecha.localeCompare(b.fecha));
}
/** Días del periodo, a partir del primer registro del diario. */
function diasPeriodo(){
  const hoy = new Date(), regs = {}; D.diario.forEach(r => regs[r.fecha] = r);
  let primero = Object.keys(regs).sort()[0]; if(!primero) return [];
  const ini = D.rutina && D.rutina.inicio; if(ini && ini <= HOY() && ini > primero) primero = ini;   // con plan en marcha, cuenta desde su inicio
  const pr = Plan.principales(D.plan);
  const out = [];
  for(let i = periodo-1; i >= 0; i--){ const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()-i), iso = isoDate(d);
    if(iso < primero) continue;
    const plan = D.semana.filter(b => b.dia === dow(iso)), r = regs[iso];
    const com = plan.filter(b => b.tipo === 'comida' && pr.includes(b.columna)).length;
    out.push({fecha:iso, r, com, hechas: r ? Math.min(com || 99, Object.keys(r.comidas || {}).filter(c => pr.includes(c)).length) : 0}); }
  return out;
}
function vDash(){
  const ev = evals(), ult = ev[ev.length-1];
  let h = cabeza(esc(cfg().saludo || 'Hola'), ult ? `Última evaluación: ${fechaTxt(ult.fecha)}${cfg().plan_kcal ? ` · plan de ${fmt(cfg().plan_kcal,0)} kcal` : ''}` : 'Aún no hay evaluaciones. Carga la primera en "Cargar archivo".',
    `<button class="btn" id="act">Actualizar datos</button>`);
  if(planDesfasado()) h += `<div class="note"><span>Hay un plan alimenticio nuevo y tu semana sigue armada con el anterior.</span><button class="btn" id="irSem">Revisar semana</button></div>`;
  if(!apiNueva()) h += `<div class="note"><span>Tu Apps Script es una versión anterior. Actualízalo para guardar peso, cintura, sueño y los extras de comida.</span></div>`;
  h += Plan.avisos(D.diario, D.plan, D.rutina, HOY()).map(t => `<div class="note"><span>${esc(t)}</span></div>`).join('');
  const fz = Plan.fase(D.rutina, HOY());
  if(fz) h += `<div class="card"><h2>${fz.antes ? `Tu plan empieza el ${fechaTxt(D.rutina.inicio)}` : fz.despues ? 'Terminaste las semanas del plan' : `Semana ${fz.semana} de ${fz.total} · ${esc(fz.nombre)}`}</h2><p class="muted">${esc(fz.despues ? 'Exporta tus datos y pide la revisión para definir la siguiente fase.' : `${fz.antes ? 'Primeras semanas: ' : ''}${fz.texto}`)}</p></div>`;
  if(ev.length){
    h += `<div class="grid4">` + MED.map(m => {
      const v = ev.filter(e => num(e[m.k]) != null), a = v[v.length-1], p = v[v.length-2], meta = num(cfg()[m.meta]);
      if(!a) return `<div class="card kpi"><div class="muted small">${m.n}</div><div class="v">—</div></div>`;
      const d = p ? +(a[m.k] - p[m.k]).toFixed(1) : null;
      const cl = !d || !m.bueno ? 'muted' : Math.sign(d) === m.bueno ? 'good' : 'worse';
      const falta = meta == null ? null : +(meta - a[m.k]).toFixed(1);
      const pts = v.map(e => ({x:String(e.fecha), y:num(e[m.k])}));
      return `<div class="card kpi"><div class="muted small">${m.n}</div><div class="v">${fmt(a[m.k])}<small>${m.u}</small></div>
        <div class="tiny ${cl}">${d == null ? 'Primera medición' : d === 0 ? `Sin cambio desde ${fechaCorta(p.fecha)}` : `${d > 0 ? '▲ +' : '▼ '}${fmt(d)} ${m.u} desde ${fechaCorta(p.fecha)}`}</div>
        ${falta == null ? '' : `<div class="tiny muted">${falta === 0 ? 'Meta alcanzada' : `Meta ${fmt(meta)} ${m.u} (${falta > 0 ? '+' : ''}${fmt(falta)})`}</div>`}
        ${grafica({pts, unidad:m.u, meta, titulo:`${m.n} por evaluación`})}</div>`; }).join('') + `</div>`;
    const cols = [['peso_kg','Peso kg'],['grasa_kg','Grasa kg'],['grasa_pct','Grasa %'],['musculo_kg','Músculo kg'],['grasa_visceral','Visceral'],['cintura_cm','Cintura cm'],['cadera_cm','Cadera cm'],['tmb_kcal','TMB kcal'],['puntuacion_inbody','InBody']];
    h += `<details class="card" style="margin-top:14px"><summary style="margin:0">Todas las evaluaciones</summary><div class="scroll"><table><tr><th>Fecha</th>${cols.map(c => `<th class="r">${c[1]}</th>`).join('')}</tr>
      ${ev.slice().reverse().map(e => `<tr><td>${fechaTxt(e.fecha)}</td>${cols.map(c => `<td class="r">${fmt(num(e[c[0]]))}</td>`).join('')}</tr>`).join('')}</table></div></details>`;
  }
  /* mediciones en casa */
  const sm = Plan.semanas(D.diario, D.plan, HOY()), sp = sm.filter(s => s.peso), sc = sm.filter(s => s.cintura);
  if(sp.length || sc.length){
    const ser = (L,k,t,u,m) => L.length ? `<div class="card"><h2>${t}</h2>${grafica({pts:L.map(s => ({x:s.lunes, y:+s[k].toFixed(1), nota:'Semana del ' + fechaCorta(s.lunes)})), unidad:u, meta:num(cfg()[m]), titulo:t})}</div>` : '';
    h += `<h2 class="sec">Peso y cintura por semana</h2><div class="grid2">${ser(sp,'peso','Peso promedio (kg)','kg','meta_peso_kg')}${ser(sc,'cintura','Cintura (cm)','cm','meta_cintura_cm')}</div>`;
  }
  /* constancia */
  const ds = diasPeriodo();
  h += `<div class="head" style="margin:24px 0 10px"><h2 class="sec" style="margin:0">Constancia</h2><div class="seg" id="per">${[7,30,90].map(n => `<button data-n="${n}" class="${n===periodo?'on':''}">${n} días</button>`).join('')}</div></div>`;
  if(!ds.length) h += `<div class="card muted">Todavía no hay registros diarios. Aparecerán cuando marques comidas, agua o pasos en la app del celular.</div>`;
  else{
    const plan = ds.reduce((s,d) => s + d.com, 0), hechas = ds.reduce((s,d) => s + d.hechas, 0);
    const conAgua = ds.filter(d => d.r && d.r.agua_vasos), conPasos = ds.filter(d => d.r && d.r.pasos), prom = (a,f) => a.length ? a.reduce((s,d) => s + f(d), 0)/a.length : null;
    const desde = ds[0].fecha, ses = new Set(D.series.filter(s => s.fecha >= desde && (s.hecha || s.terminada)).map(s => s.sesion_id)).size;
    const planGym = ds.filter(d => D.semana.some(b => b.tipo === 'entreno' && b.dia === dow(d.fecha))).length;
    const tile = (n,v,s) => `<div class="card kpi"><div class="muted small">${n}</div><div class="v">${v}</div><div class="tiny muted">${s}</div></div>`;
    h += `<div class="grid4">${tile('Comidas cumplidas', plan ? Math.round(hechas/plan*100) + '%' : '—', `${hechas} de ${plan} del plan`)}
      ${tile('Entrenamientos', ses, `${planGym} programados en ${ds.length} días`)}
      ${tile('Agua promedio', conAgua.length ? fmt(prom(conAgua, d => d.r.agua_vasos*.5)) + '<small>L</small>' : '—', `meta ${fmt(num(cfg().meta_agua_L) || 3, 2)} L · ${conAgua.length} días con registro`)}
      ${tile('Pasos promedio', conPasos.length ? fmt(prom(conPasos, d => d.r.pasos),0) : '—', `${conPasos.length} días con registro`)}</div>${(q => q.length ? `<p class="small muted" style="margin-top:10px">Sueño promedio: ${fmt(prom(q, d => d.r.sueno_h))} horas en ${q.length} noches con registro.</p>` : '')(ds.filter(d => d.r && d.r.sueno_h))}
      <div class="grid2" style="margin-top:14px"><div class="card"><h2>Comidas del plan cumplidas por día</h2>${grafica({barras:1, max:100, unidad:'%', titulo:'Porcentaje de comidas cumplidas por día', pts:ds.map(d => ({x:d.fecha, y:d.r && d.com ? d.hechas/d.com*100 : null, nota:d.r ? `${d.hechas} de ${d.com} comidas` : ''}))})}</div>
      <div class="card"><h2>Pasos por día</h2>${grafica({barras:1, unidad:'pasos', titulo:'Pasos por día', pts:ds.map(d => ({x:d.fecha, y:(d.r && d.r.pasos) || null}))})}</div></div>
      <details class="card" style="margin-top:14px"><summary style="margin:0">Ver los días en tabla</summary><div class="scroll"><table><tr><th>Día</th><th class="r">Comidas</th><th class="r">Agua L</th><th class="r">Pasos</th></tr>
      ${ds.slice().reverse().map(d => `<tr><td>${fechaTxt(d.fecha)}</td><td class="r">${d.r ? d.hechas : '—'} / ${d.com}</td><td class="r">${d.r && d.r.agua_vasos ? fmt(d.r.agua_vasos*.5) : '—'}</td><td class="r">${d.r && d.r.pasos ? fmt(d.r.pasos,0) : '—'}</td></tr>`).join('')}</table></div></details>`;
  }
  /* fuerza */
  const nombres = {}, tiempo = new Set();
  D.series.forEach(s => nombres[s.ejercicio_id] = s.ejercicio);
  ((D.rutina && D.rutina.dias) || []).forEach(d => d.ejercicios.forEach(e => { if(nombres[e.id]) nombres[e.id] = e.nombre; if(e.tipo === 'tiempo') tiempo.add(e.id); }));
  const ej = Object.keys(nombres).map(id => ({id, n:nombres[id], s:sesiones(id), t:tiempo.has(id)})).filter(e => e.s.length);
  h += `<h2 class="sec">Fuerza</h2>`;
  if(!ej.length) h += `<div class="card muted">Todavía no hay series registradas.</div>`;
  else{
    let sel = ej.find(e => e.id === ejSel) || ej.slice().sort((a,b) => b.s.length - a.s.length)[0]; ejSel = sel.id;
    const uni = sel.t ? 's' : 'lb', pts = sel.s.map(s => ({x:s.fecha, y:sel.t ? s.peso : s.rm && +s.rm.toFixed(1), nota: !sel.t && s.mejor ? `Mejor serie: ${s.mejor.peso_lb} lb × ${s.mejor.reps}` : ''})).filter(p => p.y);
    h += `<div class="grid2"><div class="card"><label class="f">Ejercicio<select id="ej">${ej.map(e => `<option value="${esc(e.id)}" ${e.id===sel.id?'selected':''}>${esc(e.n)}</option>`).join('')}</select></label>
      <p class="small muted" style="margin-top:12px">${sel.t ? 'Mayor tiempo por sesión (segundos)' : '1RM estimado por sesión (lb, fórmula de Epley)'}</p>
      ${pts.length ? grafica({pts, unidad:uni, alto:220, titulo:'Progreso de ' + sel.n}) : '<p class="muted">Faltan repeticiones para estimar el 1RM.</p>'}</div>
      <div class="card scroll"><table><tr><th>Ejercicio</th><th class="r">Sesiones</th><th class="r">Peso máx. último</th><th class="r">Cambio</th></tr>
      ${ej.map(e => { const a = e.s[0], b = e.s[e.s.length-1], d = b.peso - a.peso; return `<tr><td>${esc(e.n)}</td><td class="r">${e.s.length}</td><td class="r">${fmt(b.peso)} ${e.t?'s':'lb'}</td><td class="r">${e.s.length < 2 ? '—' : (d > 0 ? '+' : '') + fmt(d)}</td></tr>`; }).join('')}</table>
      <p class="tiny muted" style="margin-top:8px">El cambio compara la última sesión con la primera registrada.</p></div></div>`;
  }
  const act = ((D.rutina && D.rutina.dias) || []).filter(d => d.tipo !== 'hiit').flatMap(d => d.ejercicios.map(e => [d, e]));
  if(act.some(x => x[1].carga_inicial)) h += `<div class="card scroll" style="margin-top:14px"><h2>Siguiente sesión</h2><table><tr><th>Día</th><th>Ejercicio</th><th class="r">Carga sugerida</th><th>Por qué</th><th>Meta</th></tr>${act.map(([d,e]) => { const g = Plan.sugerencia(D.rutina, e, D.series, HOY()); return `<tr><td>${esc(d.nombre)}</td><td>${esc(e.nombre)}</td><td class="r">${g && g.peso ? g.peso + ' lb' : '—'}</td><td class="small muted">${esc(g ? g.texto : '')}</td><td class="small">${esc(e.meta)}</td></tr>`; }).join('')}</table></div>`;
  $('main').innerHTML = h; dibujar();
  $('act').onclick = async () => { if(await conBusy('Actualizando…', cargarDatos)){ pintar(); toast('Datos actualizados'); } };
  if($('irSem')) $('irSem').onclick = () => ir('semana');
  $$('#per button').forEach(b => b.onclick = () => { periodo = +b.dataset.n; const y = scrollY; pintar(); scrollTo(0,y); });
  if($('ej')) $('ej').onchange = e => { ejSel = e.target.value; const y = scrollY; pintar(); scrollTo(0,y); };
}
const planDesfasado = () => !!(D.plan && D.plan.eval_fecha && cfg().semana_plan && String(cfg().semana_plan) !== String(D.plan.eval_fecha));

/* ---------------- SEMANA (tablero de bloques) ---------------- */
const H0 = 5*60, H1 = 24*60, PX = 72/60, PASO = 15, ALTO = 17;
function reiniciarSemana(){ SEM = D.semana.map(b => ({...b, _id:uid++})); semSucia = false; semHist = []; }
function cambiarSemana(fn){ semHist.push(clon(SEM)); fn(); semSucia = true; pintarTablero(); }
const mismo = (a, b) => a.tipo === b.tipo && (a.tipo === 'entreno' || a.columna === b.columna);
/** Coloca un bloque. Hay un solo bloque por tiempo de comida y día: al mover se intercambia, al agregar se reemplaza. */
function colocar(b, dia, ini){
  const otro = SEM.find(x => x._id !== b._id && x.dia === dia && mismo(x, b)), viejo = SEM.find(x => x._id === b._id);
  const ex = otro ? otro.extra || '' : '';                 // el extra de entreno se queda en su día
  if(otro){ if(viejo){ otro.dia = viejo.dia; otro.extra = viejo.extra || ''; b = {...b, extra:ex}; toast(`Se intercambió con ${DIAS[dia].toLowerCase()}`); } else { SEM = SEM.filter(x => x !== otro); toast(`Se reemplazó ${titulo(otro)}`); } }
  if(b.extra === undefined) b = {...b, extra:ex};
  const nuevo = {...b, dia, inicio:hora(Math.max(H0, Math.min(H1 - b.duracion_min, ini)))};
  if(viejo) Object.assign(viejo, nuevo); else SEM.push({...nuevo, _id:uid++});
}
const conExtra = b => titulo(b) + (extra(b.extra) ? ' + ' + extra(b.extra).nombre : '');
const titulo = b => b.tipo === 'entreno' ? (diaRut(b.ref) ? diaRut(b.ref).titulo : 'Entreno que ya no existe') : (opcion(b.ref) ? opcion(b.ref).titulo : 'Opción que ya no existe');
const perdido = b => b.tipo === 'entreno' ? !diaRut(b.ref) : !opcion(b.ref);

function vSemana(){
  const chips = columnas().map(c => `<h3>${esc(colNombre(c.id))}</h3>` + opciones().filter(o => o.columna === c.id).map(o =>
    `<button class="chip" data-t="comida" data-c="${esc(c.id)}" data-r="${esc(o.id)}" title="${esc(o.items.join('\n'))}">${esc(o.titulo)}</button>`).join('')).join('');
  const gym = ((D.rutina && D.rutina.dias) || []).map(d => `<button class="chip train" data-t="entreno" data-c="" data-r="${esc(d.key)}" title="${esc(d.foco)}">${esc(d.titulo)}</button>`).join('');
  $('main').innerHTML = cabeza('Semana', 'Arrastra los bloques para acomodarlos. Haz clic en uno para cambiar el platillo, la hora o repetirlo.',
    `<button class="btn" id="und">Deshacer</button><button class="btn" id="des">Descartar cambios</button><button class="btn pri" id="gua">Guardar semana</button>`) +
    (planDesfasado() ? `<div class="note"><span>Estos bloques se armaron con el plan anterior. Revisa los platillos y guarda la semana para confirmarla con el plan del ${fechaTxt(D.plan.eval_fecha)}.</span></div>` : '') +
    `<div id="avisoSem"></div><div class="week"><div class="card pal"><p class="small muted">Arrastra una opción a un día.</p>${gym ? `<h3>Entreno</h3>${gym}` : ''}${chips}</div>
     <div class="card board" id="board"><div class="bhead" id="bhead"></div><div class="bbody" id="bbody"></div></div></div>`;
  $('und').onclick = () => { if(semHist.length){ SEM = semHist.pop(); semSucia = semHist.length > 0; pintarTablero(); } };
  $('des').onclick = () => { if(!semSucia) return; preguntar('¿Descartar los cambios de la semana?', 'Vuelve a quedar como está guardada en tu Sheet.', 'Descartar', () => { reiniciarSemana(); pintarTablero(); }); };
  $('gua').onclick = guardarSemana;
  $$('.chip').forEach(c => { const b = {tipo:c.dataset.t, columna:c.dataset.c, ref:c.dataset.r, duracion_min:c.dataset.t !== 'entreno' ? 30 : esHiit(c.dataset.r) ? 15 : 60};
    arrastrable(c, b, () => editarBloque({...b, dia:1, inicio:horaUsual(b)})); });
  pintarTablero(); $('board').scrollTop = 72*5.5;
}
/** Hora más común de ese tiempo de comida en la semana. */
function horaUsual(b){ const n = {}; SEM.filter(x => mismo(x,b)).forEach(x => n[x.inicio] = (n[x.inicio]||0)+1); return (Object.entries(n).sort((a,c) => c[1]-a[1])[0] || ['12:00'])[0]; }

function pintarTablero(){
  $('bhead').innerHTML = '<div></div>' + [1,2,3,4,5,6,7].map(d => { const bs = SEM.filter(b => b.dia === d), n = Plan.suma(D.plan, bs), pr = Plan.principales(D.plan), c = bs.filter(b => b.tipo === 'comida' && pr.includes(b.columna)).length, e = bs.find(b => b.tipo === 'entreno');
    return `<div>${DIAS[d]}<small>${c} comida${c===1?'':'s'}${e ? esHiit(e.ref) ? ' · HIIT' : ' · gym' : ''}</small>${n.kcal ? `<small>${fmt(n.kcal,0)} kcal · ${n.prot} g</small>` : ''}</div>`; }).join('');
  let h = `<div class="hours" style="height:${(H1-H0)*PX}px">`; for(let m = H0+60; m < H1; m += 60) h += `<span style="top:${(m-H0)*PX}px">${hora(m)}</span>`; h += '</div>';
  for(let d = 1; d <= 7; d++){
    const bs = SEM.filter(b => b.dia === d).sort((a,b) => minutos(a.inicio) - minutos(b.inicio) || a._id - b._id);
    // los que se enciman se dibujan lado a lado
    let grupo = [], finG = -1; const pos = {};
    const cerrar = () => { const fines = []; grupo.forEach(b => { let k = fines.findIndex(f => f <= minutos(b.inicio)); if(k < 0) k = fines.length; fines[k] = minutos(b.inicio) + b.duracion_min; pos[b._id] = [k]; }); grupo.forEach(b => pos[b._id].push(fines.length)); };
    bs.forEach(b => { const i = minutos(b.inicio); if(i >= finG && grupo.length){ cerrar(); grupo = []; } grupo.push(b); finG = Math.max(finG, i + b.duracion_min); }); cerrar();
    h += `<div class="col" data-d="${d}">` + bs.map(b => { const [k,n] = pos[b._id], sup = (Math.max(H0, minutos(b.inicio))-H0)*PX, alto = Math.max(ALTO, b.duracion_min*PX-2);
      const et = b.tipo === 'entreno' ? (esHiit(b.ref) ? 'HIIT' : 'Entreno') : colNombre(b.columna), nu = Plan.nutre(D.plan, b);
      return `<div class="blk ${b.tipo==='entreno'?'train':''} ${perdido(b)?'lost':''} ${alto<=36?'uno':''}" role="button" tabindex="0" data-id="${b._id}" title="${esc(`${b.inicio} · ${et}\n${conExtra(b)}${nu.kcal ? `\n${nu.kcal} kcal · ${nu.prot} g de proteína` : ''}`)}" style="top:${sup}px;height:${alto}px;left:calc(${k/n*100}% + 2px);width:calc(${100/n}% - 4px)"><b>${esc(conExtra(b))}</b>${alto > 36 ? `<br>${b.inicio} a ${hora((minutos(b.inicio)+b.duracion_min)%1440)}` : ''}<div class="rs"></div></div>`; }).join('') + '</div>';
  }
  $('bbody').innerHTML = h;
  $$('.blk').forEach(el => { const b = SEM.find(x => x._id === +el.dataset.id);
    arrastrable(el, b, () => editarBloque(b)); el.onkeydown = e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); editarBloque(b); } };
    estirable(el.querySelector('.rs'), el, b); });
  const p = SEM.filter(perdido).length;
  $('avisoSem').innerHTML = p ? `<div class="note err"><span>${p === 1 ? 'Hay 1 bloque' : `Hay ${p} bloques`} en rojo que ya no existe${p===1?'':'n'} en tu plan o rutina. Haz clic para cambiarlo${p===1?'':'s'} o eliminarlo${p===1?'':'s'}.</span></div>` : '';
  $('und').disabled = !semHist.length; $('des').disabled = !semSucia; $('gua').disabled = !semSucia && !planDesfasado(); marcas();
}
function arrastrable(el, b, clic){
  el.onclick = e => { if(el.tagName === 'BUTTON' && e.detail === 0) clic(); };   // teclado
  el.onpointerdown = e => {
    if(e.button || e.target.classList.contains('rs')) return;
    const x0 = e.clientX, y0 = e.clientY, r = el.getBoundingClientRect(), nuevo = !b._id, dy = nuevo ? 10 : y0 - r.y;
    let g = null, marca = null, dest = null, ult = e, tm = null;
    const mover = ev => { ult = ev;
      if(!g){ if(Math.hypot(ev.clientX-x0, ev.clientY-y0) < 5) return;
        g = document.createElement('div'); g.className = 'blk ghost' + (b.tipo === 'entreno' ? ' train' : ''); g.innerHTML = `<b>${esc(conExtra(b))}</b>`; document.body.appendChild(g);
        if(!nuevo) el.classList.add('drag'); marca = document.createElement('div'); marca.className = 'drop'; tm = setInterval(rodar, 30); }
      g.style.left = ev.clientX - 20 + 'px'; g.style.top = ev.clientY - Math.min(dy, 20) + 'px'; ubicar(); };
    const ubicar = () => { const br = $('board').getBoundingClientRect(), dentro = ult.clientX >= br.left && ult.clientX <= br.right && ult.clientY >= br.top && ult.clientY <= br.bottom;
      const c = dentro && $$('.col').find(k => { const q = k.getBoundingClientRect(); return ult.clientX >= q.left && ult.clientX < q.right; });
      $$('.col').forEach(k => k.classList.toggle('over', k === c)); dest = null; marca.remove(); if(!c) return;
      let m = H0 + Math.round((ult.clientY - dy - c.getBoundingClientRect().top)/PX/PASO)*PASO; m = Math.max(H0, Math.min(H1 - b.duracion_min, m));
      dest = {dia:+c.dataset.d, m}; marca.style.top = (m-H0)*PX + 'px'; marca.style.height = Math.max(ALTO, b.duracion_min*PX) + 'px'; marca.textContent = hora(m); c.appendChild(marca); };
    const rodar = () => { const bo = $('board'), q = bo.getBoundingClientRect(); if(ult.clientX < q.left || ult.clientX > q.right) return; const v = ult.clientY < q.top + 60 ? -9 : ult.clientY > q.bottom - 40 ? 9 : 0; if(v){ bo.scrollTop += v; ubicar(); } };
    const fin = ev => { removeEventListener('pointermove', mover); removeEventListener('pointerup', fin); removeEventListener('pointercancel', fin); clearInterval(tm);
      if(!g){ if(ev.type === 'pointerup') clic(); return; }
      g.remove(); marca.remove(); el.classList.remove('drag'); $$('.col').forEach(k => k.classList.remove('over'));
      if(dest && ev.type === 'pointerup' && !(dest.dia === b.dia && hora(dest.m) === b.inicio)) cambiarSemana(() => colocar(b, dest.dia, dest.m)); };
    addEventListener('pointermove', mover); addEventListener('pointerup', fin); addEventListener('pointercancel', fin);
  };
}
function estirable(rs, el, b){
  rs.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); const y0 = e.clientY; let d = b.duracion_min;
    const mover = ev => { d = Math.max(PASO, Math.min(H1 - minutos(b.inicio), b.duracion_min + Math.round((ev.clientY-y0)/PX/PASO)*PASO)); el.style.height = Math.max(ALTO, d*PX-2) + 'px'; };
    const fin = () => { removeEventListener('pointermove', mover); removeEventListener('pointerup', fin); removeEventListener('pointercancel', fin); if(d !== b.duracion_min) cambiarSemana(() => { SEM.find(x => x._id === b._id).duracion_min = d; }); };
    addEventListener('pointermove', mover); addEventListener('pointerup', fin); addEventListener('pointercancel', fin); };
}
function modal(html){
  const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div role="dialog" aria-modal="true">${html}</div>`;
  const antes = document.activeElement; const cerrar = () => { m.remove(); removeEventListener('keydown', k); if(antes && antes.isConnected) antes.focus(); };
  const k = e => { if(e.key === 'Escape') cerrar(); }; addEventListener('keydown', k);
  m.onpointerdown = e => { if(e.target === m) cerrar(); };
  document.body.appendChild(m); const f = m.querySelector('select,input,button'); if(f) f.focus(); return {m, cerrar};
}
function preguntar(t, txt, si, fn){
  const {m, cerrar} = modal(`<h2>${esc(t)}</h2><p class="muted">${esc(txt)}</p><div class="acts" style="margin-top:18px;justify-content:flex-end"><button class="btn" data-x>Cancelar</button><button class="btn pri" data-si>${esc(si)}</button></div>`);
  m.querySelector('[data-x]').onclick = cerrar; m.querySelector('[data-si]').onclick = () => { cerrar(); fn(); };
}
function editarBloque(b){
  const en = b.tipo === 'entreno', nuevo = !b._id;
  const ops = en ? D.rutina.dias.map(d => [d.key, d.titulo]) : opciones().filter(o => o.columna === b.columna).map(o => [o.id, o.titulo]);
  if(perdido(b)) ops.unshift(['', 'Elige una opción']);
  const durs = [...new Set([15,30,45,60,75,90,105,120,b.duracion_min])].sort((a,c) => a-c);
  const {m, cerrar} = modal(`<h2>${nuevo ? 'Agregar' : 'Editar'} ${en ? 'entreno' : esc(colNombre(b.columna).toLowerCase())}</h2>
    <label class="f">${en ? 'Rutina' : 'Platillo'}<select data-k="ref">${ops.map(o => `<option value="${esc(o[0])}" ${o[0]===b.ref?'selected':''}>${esc(o[1])}</option>`).join('')}</select></label><ul class="muted"></ul>
    <div class="row"><label class="f">Día<select data-k="dia">${DIAS.slice(1).map((d,i) => `<option value="${i+1}" ${i+1===b.dia?'selected':''}>${d}</option>`).join('')}</select></label>
    <label class="f">Inicio<input type="time" step="900" data-k="ini" value="${b.inicio}"></label>
    <label class="f">Duración<select data-k="dur">${durs.map(d => `<option value="${d}" ${d===b.duracion_min?'selected':''}>${d} min</option>`).join('')}</select></label></div>
    ${en || !((D.plan && D.plan.extras) || []).length ? '' : `<label class="f" style="margin-top:12px">Extra de entreno<select data-k="ext"><option value="">Ninguno</option>${D.plan.extras.map(x => `<option value="${esc(x.id)}" ${x.id===b.extra?'selected':''}>${esc(x.nombre)} (${fmt(x.kcal,0)} kcal)</option>`).join('')}</select></label>`}
    ${en ? '' : `<p class="small muted" style="margin-top:14px;font-weight:600">Repetir también en</p><div class="dchk">${DIAS.slice(1).map((d,i) => `<label><input type="checkbox" value="${i+1}">${d.slice(0,3)}</label>`).join('')}</div>
      <p class="tiny muted" style="margin-top:6px">Reemplaza ${esc(colNombre(b.columna).toLowerCase())} de esos días.</p>`}
    <div class="acts" style="margin-top:18px;justify-content:space-between">${nuevo ? '<span></span>' : '<button class="btn bad" data-del>Eliminar</button>'}<div class="acts"><button class="btn" data-x>Cancelar</button><button class="btn pri" data-ok>${nuevo ? 'Agregar' : 'Aplicar'}</button></div></div>`);
  const q = k => m.querySelector(`[data-k=${k}]`);
  const lista = () => { const o = en ? null : opcion(q('ref').value); m.querySelector('ul').innerHTML = o ? o.items.map(i => `<li>${esc(i)}</li>`).join('') + (o.kcal ? `<li>${o.kcal} kcal · ${o.proteina_g} g de proteína</li>` : '') : ''; };
  q('ref').onchange = lista; lista(); m.querySelector('[data-x]').onclick = cerrar;
  if(!nuevo) m.querySelector('[data-del]').onclick = () => { cerrar(); cambiarSemana(() => { SEM = SEM.filter(x => x._id !== b._id); }); };
  m.querySelector('[data-ok]').onclick = () => {
    if(!q('ref').value) return toast('Elige una opción', true); if(!q('ini').value) return toast('Escribe la hora de inicio', true);
    const base = {tipo:b.tipo, columna:b.columna, ref:q('ref').value, duracion_min:+q('dur').value}, dia = +q('dia').value, ini = minutos(q('ini').value);
    const extra = $$('.dchk input:checked', m).map(i => +i.value).filter(d => d !== dia); cerrar();
    const ext = q('ext') ? q('ext').value : undefined;
    cambiarSemana(() => { colocar({...base, ...(nuevo ? {} : {_id:b._id})}, dia, ini); const puesto = SEM.find(x => x.dia === dia && mismo(x, base)); if(puesto && ext !== undefined) puesto.extra = ext; extra.forEach(d => colocar(base, d, ini)); if(extra.length) toast(`Repetido en ${extra.length} día${extra.length>1?'s':''} más`); });
  };
}
async function guardarSemana(){
  if(SEM.some(perdido)) return toast('Cambia o elimina los bloques en rojo antes de guardar', true);
  const bloques = SEM.slice().sort((a,b) => a.dia-b.dia || minutos(a.inicio)-minutos(b.inicio)).map(({_id, ...b}) => b);
  // Si un entreno cambió de día, la rutina lo refleja para que la app del celular lo abra ese día
  const mudar = r => { let n = 0; if(!r) return 0; r.dias.forEach(d => { const bs = bloques.filter(b => b.tipo === 'entreno' && b.ref === d.key); if(bs.length === 1 && bs[0].dia !== Number(d.diaSemana)){ d.diaSemana = bs[0].dia; d.nombre = DIAS[bs[0].dia]; n++; } }); if(n) r.dias.sort((a,b) => a.diaSemana - b.diaSemana); return n; };
  const ok = await conBusy('Guardando semana…', async () => {
    await apiPost({accion:'guardarSemana', semana:{tipo:'ialan-semana', eval_fecha:D.plan.eval_fecha, bloques}});
    semSucia = false; semHist = [];
    const r = D.rutina && clon(D.rutina); if(mudar(r)){ await apiPost({accion:'guardarRutina', rutina:r, activar:true}); if(rutSucia) mudar(RUT); }
    await cargarDatos();
  });
  if(VISTA === 'semana') pintar(); if(ok) toast('Semana guardada. La verás en el celular al abrir la app.');
}

/* ---------------- RUTINA ---------------- */
function vRutina(){
  if(!RUT){ $('main').innerHTML = cabeza('Rutina', 'Aún no hay rutina. Cárgala en "Cargar archivo".'); return; }
  rutDia = Math.min(rutDia, RUT.dias.length-1); const d = RUT.dias[rutDia];
  const conocidos = [...new Set(D.series.map(s => s.ejercicio))];
  $('main').innerHTML = cabeza('Rutina', `Versión ${esc(RUT.version)} activa desde ${fechaTxt(RUT.fecha)}`,
    `<button class="btn" id="des" ${rutSucia?'':'disabled'}>Descartar cambios</button><button class="btn" id="nva" ${rutSucia?'':'disabled'}>Guardar como versión nueva</button><button class="btn pri" id="gua" ${rutSucia?'':'disabled'}>Guardar cambios</button>`) +
    `<div class="card grid2"><label class="f">Nombre de la rutina<input data-r="nombre" value="${esc(RUT.nombre)}"></label><label class="f">Notas<input data-r="notas" value="${esc(RUT.notas)}"></label>${RUT.fases ? `<label class="f">Inicio del plan<input type="date" data-r="inicio" value="${esc(RUT.inicio)}"></label>` : ''}</div>${RUT.fases ? `<details class="card"><summary style="margin:0">Progresión por semanas</summary><div class="scroll"><table class="ex fz"><tr><th>De la semana</th><th>A la</th><th>Reserva</th><th>Etapa</th><th>Descarga</th><th>Qué hacer</th></tr>${RUT.fases.map((f,i) => `<tr data-f="${i}">${[['desde','n'],['hasta','n'],['rir'],['nombre']].map(k => `<td><input data-k="${k[0]}" aria-label="${k[0]}" ${k[1] ? 'type="number" min="1"' : ''} value="${esc(f[k[0]])}"></td>`).join('')}<td><input type="checkbox" data-k="descarga" aria-label="Descarga" ${f.descarga?'checked':''}></td><td><input data-k="texto" aria-label="Qué hacer" value="${esc(f.texto)}"></td></tr>`).join('')}</table></div><p class="tiny muted" style="margin-top:8px">En las semanas de descarga la app muestra la mitad de las series.</p></details>` : ''}
    <div class="seg" style="margin-bottom:14px">${RUT.dias.map((x,i) => `<button data-i="${i}" class="${i===rutDia?'on':''}">${esc(x.nombre)} · ${esc(x.titulo)}</button>`).join('')}</div>
    <div class="card"><div class="grid2"><label class="f">Título<input data-d="titulo" value="${esc(d.titulo)}"></label><label class="f">Enfoque<input data-d="foco" value="${esc(d.foco)}"></label></div>
      <label class="f" style="margin-top:12px">Calentamiento<input data-d="calentamiento" value="${esc(d.calentamiento)}"></label>
      <p class="tiny muted" style="margin-top:8px">El día se cambia en "Semana", moviendo el bloque de entreno.</p></div>
    ${d.tipo === 'hiit' ? hiitHTML(d.hiit) : `<div class="card scroll"><table class="ex"><tr><th></th><th>Ejercicio</th><th>Series</th><th>Reps</th>${RUT.fases ? '' : '<th>RIR</th>'}<th>Descanso (s)</th><th>Carga inicial (lb)</th><th>Sube (lb)</th><th title="Alterna una serie con el siguiente ejercicio">Alterna</th><th>Registro</th><th></th></tr>
      ${d.ejercicios.map((e,i) => `<tr data-i="${i}"><td class="muted r">${i+1}</td><td><input data-k="nombre" list="conoc" aria-label="Ejercicio" value="${esc(e.nombre)}" title="${esc(e.tip)}"></td>
        <td><input data-k="series" aria-label="Series" type="number" min="1" max="12" value="${esc(e.series)}"></td><td><input data-k="reps" aria-label="Repeticiones" value="${esc(e.reps)}"></td>
        ${RUT.fases ? '' : `<td><input data-k="rir" aria-label="RIR" value="${esc(e.rir)}"></td>`}<td><input data-k="descanso_s" aria-label="Descanso en segundos" type="number" min="0" max="600" step="15" value="${esc(e.descanso_s)}"></td>
        <td><input data-k="carga_inicial" aria-label="Carga inicial" type="number" min="0" step="any" placeholder="Por definir" title="${esc(e.carga_nota)}" value="${esc(e.carga_inicial)}"></td><td><input data-k="incremento_lb" aria-label="Aumento" type="number" min="0" step="any" value="${esc(e.incremento_lb)}"></td>
        <td style="text-align:center"><input type="checkbox" data-k="alterna" aria-label="Alterna con el siguiente" ${e.alterna?'checked':''} ${i<d.ejercicios.length-1?'':'disabled'}></td>
        <td><select data-k="tipo" aria-label="Tipo de registro"><option value="peso" ${e.tipo!=='tiempo'?'selected':''}>Peso (lb)</option><option value="tiempo" ${e.tipo==='tiempo'?'selected':''}>Tiempo (s)</option></select></td>
        <td style="white-space:nowrap"><button class="btn ico" data-a="up" aria-label="Subir" ${i?'':'disabled'}>↑</button> <button class="btn ico" data-a="down" aria-label="Bajar" ${i<d.ejercicios.length-1?'':'disabled'}>↓</button> <button class="btn ico" data-a="tip">Técnica</button> <button class="btn ico bad" data-a="del">Quitar</button></td></tr>`).join('')}</table>
      <datalist id="conoc">${conocidos.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <button class="btn" id="mas" style="margin-top:10px">Agregar ejercicio</button>
      <p class="tiny muted" style="margin-top:10px">Para cambiar un ejercicio por otro, quítalo y agrega uno nuevo. Si solo le cambias el nombre, conserva el historial de pesos del anterior.</p></div>`}
    <div class="card scroll"><h2>Versiones</h2><table><tr><th>Versión</th><th>Nombre</th><th>Fecha</th><th></th></tr>${D.rutinas.slice().reverse().map(r => `<tr><td>${esc(r.version)}</td><td>${esc(r.nombre)}</td><td>${fechaTxt(r.fecha)}</td><td class="r">${r.activa ? '<span class="good">Activa</span>' : `<button class="btn ico" data-act="${esc(r.version)}">Activar</button>`}</td></tr>`).join('')}</table></div>`;
  const sucia = () => { if(rutSucia) return; rutSucia = true; ['des','nva','gua'].forEach(i => $(i).disabled = false); marcas(); };
  const redo = () => { rutSucia = true; pintar(); };
  $$('[data-r]').forEach(i => i.oninput = () => { RUT[i.dataset.r] = i.value; sucia(); });
  $$('[data-d]', $('main')).forEach(i => i.oninput = () => { d[i.dataset.d] = i.value; sucia(); });
  $$('.seg button').forEach(b => b.onclick = () => { rutDia = +b.dataset.i; pintar(); });
  const comunes = () => {
  $('des').onclick = () => preguntar('¿Descartar los cambios de la rutina?', 'Vuelve a quedar como está guardada en tu Sheet.', 'Descartar', () => { RUT = clon(D.rutina); rutSucia = false; pintar(); });
  $('gua').onclick = () => guardarRutina(false); $('nva').onclick = () => guardarRutina(true);
  $$('[data-act]').forEach(b => b.onclick = () => { if(rutSucia) return toast('Guarda o descarta tus cambios antes de activar otra versión', true);
    preguntar(`¿Activar la versión ${b.dataset.act}?`, 'Será la rutina que veas en el celular. Tus pesos registrados se conservan.', 'Activar', async () => { if(await conBusy('Activando…', async () => { await apiPost({accion:'activarRutina', version:b.dataset.act}); await cargarDatos(); })){ pintar(); acomodarEntrenos('Rutina activada'); } }); });
  };
  $$('.fz tr[data-f]').forEach(tr => $$('[data-k]', tr).forEach(c => c.oninput = () => { const k = c.dataset.k; RUT.fases[+tr.dataset.f][k] = k === 'descarga' ? c.checked : c.type === 'number' ? Number(c.value) : c.value; sucia(); }));
  if(d.tipo === 'hiit'){ comunes(); return atarHiit(d.hiit, sucia); }
  $$('.ex tr[data-i]').forEach(tr => { const i = +tr.dataset.i, e = d.ejercicios[i];
    $$('[data-k]', tr).forEach(c => c.oninput = () => { const k = c.dataset.k; e[k] = c.type === 'checkbox' ? c.checked : c.type === 'number' ? (c.value === '' ? '' : Number(c.value)) : c.value; c.classList.remove('bad'); sucia(); });
    $$('[data-a]', tr).forEach(b => b.onclick = () => { const a = b.dataset.a, L = d.ejercicios;
      if(a === 'tip') return editarTip(e, sucia);
      if(a === 'del') L.splice(i,1); else { const j = a === 'up' ? i-1 : i+1; [L[i], L[j]] = [L[j], L[i]]; } redo(); }); });
  comunes();
  $('mas').onclick = () => { d.ejercicios.push({id:'', carga_inicial:'', incremento_lb:5, nombre:'', series:3, reps:'10-12', rir:'2', descanso_s:90, tipo:'peso', tip:'', links:[]}); redo(); $$('input[data-k=nombre]').pop().focus(); };
}
function hiitHTML(h){
  const lk = x => `<td class="links" style="white-space:nowrap">${(x.links||[]).map(l => `<a href="${esc(l.u)}" target="_blank" rel="noopener">${esc(l.t)}</a>`).join('')}</td>`;
  const inp = (k,v,l) => `<td><input type="number" min="1" data-h="${k}" aria-label="${l}" value="${esc(v)}"></td>`;
  return `<div class="card scroll"><h2>Rondas por semana</h2><table class="ex fz"><tr><th>De la semana</th><th>A la</th><th>Rondas</th><th>Intenso (s)</th><th>Suave (s)</th><th>Intensidad</th></tr>${h.fases.map((f,i) => `<tr data-hf="${i}">${inp('desde',f.desde,'Desde')}${inp('hasta',f.hasta,'Hasta')}${inp('rondas',f.rondas,'Rondas')}${inp('fuerte',f.fuerte,'Intenso')}${inp('suave',f.suave,'Suave')}<td><input data-h="intensidad" aria-label="Intensidad" value="${esc(f.intensidad)}"></td></tr>`).join('')}</table>
    <div class="grid2" style="max-width:420px;margin-top:12px"><label class="f">Abdomen por ronda (s)<input type="number" data-hs="abdomen_seg" value="${esc(h.abdomen_seg)}"></label><label class="f">Cambio (s)<input type="number" data-hs="cambio_seg" value="${esc(h.cambio_seg)}"></label></div></div>
    <div class="card scroll"><h2>Abdomen</h2><table class="fz"><tr><th>Ronda</th><th>Ejercicio</th><th>Enlace de YouTube</th><th></th></tr>${h.abdomen.map((a,i) => `<tr data-ha="${i}"><td>${i+1}</td><td><input data-h="n" aria-label="Ejercicio" value="${esc(a.n)}" title="${esc(a.tip)}"></td><td><input data-h="u" aria-label="Enlace" value="${esc(((a.links||[])[0]||{}).u)}"></td>${lk(a)}</tr>`).join('')}</table></div>
    <div class="card scroll"><h2>Cardio y calentamiento</h2><table>${[['Gimnasio',h.cardio.gym],['Casa',h.cardio.casa],['Calentamiento',h.calentamiento]].flatMap(([t,L]) => L.map(x => `<tr><td class="muted">${t}</td><td>${esc(x.n)}${x.seg ? ` (${x.seg} s)` : ''}</td>${lk(x)}</tr>`)).join('')}</table></div>`;
}
function atarHiit(h, sucia){
  $$('tr[data-hf] [data-h]').forEach(c => c.oninput = () => { h.fases[+c.closest('tr').dataset.hf][c.dataset.h] = c.type === 'number' ? Number(c.value) : c.value; sucia(); });
  $$('[data-hs]').forEach(c => c.oninput = () => { h[c.dataset.hs] = Number(c.value); sucia(); });
  $$('tr[data-ha] [data-h]').forEach(c => c.onchange = () => { const a = h.abdomen[+c.closest('tr').dataset.ha], v = c.value.trim();
    if(c.dataset.h === 'n') a.n = v; else { if(v && !/^https:\/\//.test(v)) return toast('El enlace debe empezar con https://', true); a.links = v ? [{t:'Ver video', u:v}] : []; } sucia(); });
}
function editarTip(e, sucia){
  const l = (e.links && e.links[0]) || {t:'', u:''};
  const {m, cerrar} = modal(`<h2>${esc(e.nombre || 'Ejercicio')}</h2><label class="f">Técnica<textarea rows="4" data-t>${esc(e.tip)}</textarea></label><label class="f" style="margin-top:12px">Enlace a video<input data-u value="${esc(l.u)}" placeholder="https://"></label>
    <div class="acts" style="margin-top:18px;justify-content:flex-end"><button class="btn" data-x>Cancelar</button><button class="btn pri" data-ok>Aplicar</button></div>`);
  m.querySelector('[data-x]').onclick = cerrar;
  m.querySelector('[data-ok]').onclick = () => { const u = m.querySelector('[data-u]').value.trim(); if(u && !/^https:\/\//.test(u)) return toast('El enlace debe empezar con https://', true);
    e.tip = m.querySelector('[data-t]').value; const resto = (e.links || []).slice(1); e.links = u ? [{t: u === l.u ? l.t : 'Ver video', u}, ...resto] : resto; sucia(); cerrar(); };
}
/** Asigna id a los ejercicios nuevos. Si ya tienen historial con ese nombre, lo recupera. */
function asignarIds(r){
  const usados = new Set(); r.dias.forEach(d => d.ejercicios.forEach(e => e.id && usados.add(e.id)));
  r.dias.forEach(d => { const enDia = new Set(d.ejercicios.map(e => e.id).filter(Boolean));
    d.ejercicios.forEach(e => { if(e.id) return; const n = e.nombre.trim().toLowerCase(), viejo = D.series.find(s => s.ejercicio.toLowerCase() === n);
      if(viejo && !enDia.has(viejo.ejercicio_id)) e.id = viejo.ejercicio_id;
      else { const base = n.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,30) || 'ejercicio'; let id = base, k = 2; while(usados.has(id) || D.series.some(s => s.ejercicio_id === id)) id = base + '_' + k++; e.id = id; }
      usados.add(e.id); enDia.add(e.id); }); });
}
function errorHiit(h){
  const n = (v,a,b) => Number.isInteger(v) && v >= a && v <= b;
  if(!h || !Array.isArray(h.fases) || !h.fases.length || !Array.isArray(h.abdomen) || !h.abdomen.length || !h.cardio || !h.cardio.gym || !h.cardio.casa || !Array.isArray(h.calentamiento) || !h.enfriamiento) return 'faltan datos de la sesión';
  if(h.fases.some(f => !n(f.rondas,1,10) || !n(f.fuerte,5,120) || !n(f.suave,5,180) || !n(f.desde,1,99) || !n(f.hasta,f.desde,99))) return 'revisa semanas, rondas y segundos';
  if(!n(h.abdomen_seg,10,120) || !n(h.cambio_seg,5,120)) return 'revisa los segundos de abdomen y cambio';
  return h.abdomen.some(a => !String(a.n || '').trim()) ? 'falta el nombre de un ejercicio' : null;
}
function errorRutina(r){
  for(const [i,d] of r.dias.entries()){ if(d.tipo === 'hiit'){ const e = errorHiit(d.hiit); if(e) return [i, -1, `${d.titulo}: ${e}`]; continue; }
    if(!d.ejercicios.length) return [i, -1, `${d.nombre} se quedó sin ejercicios`];
    for(const [j,e] of d.ejercicios.entries()){
      if(!String(e.nombre || '').trim()) return [i, j, 'Falta el nombre de un ejercicio', 'nombre'];
      if(!Number.isInteger(e.series) || e.series < 1 || e.series > 12) return [i, j, `Revisa las series de ${e.nombre}`, 'series'];
      if(!String(e.reps || '').trim()) return [i, j, `Faltan las repeticiones de ${e.nombre}`, 'reps'];
      if(e.carga_inicial != null && e.carga_inicial !== '' && !(e.carga_inicial > 0)) return [i, j, `Revisa la carga inicial de ${e.nombre}`, 'carga_inicial'];
      if(typeof e.descanso_s !== 'number' || e.descanso_s < 0 || e.descanso_s > 600) return [i, j, `Revisa el descanso de ${e.nombre}`, 'descanso_s']; } }
  return null;
}
async function guardarRutina(nueva){
  const err = errorRutina(RUT);
  if(err){ rutDia = err[0]; pintar(); const c = document.querySelector(`.ex tr[data-i="${err[1]}"] [data-k="${err[3]}"]`); if(c){ c.classList.add('bad'); c.focus(); } return toast(err[2], true); }
  const r = clon(RUT); asignarIds(r); if(nueva){ delete r.version; r.fecha = isoDate(new Date()); }
  if(await conBusy('Guardando rutina…', async () => { await apiPost({accion:'guardarRutina', rutina:r, activar:true}); rutSucia = false; await cargarDatos(); })){ pintar(); toast(nueva ? `Guardada como versión ${D.rutina.version}` : 'Rutina guardada'); }
}
/** Tras cargar o activar una rutina, acomoda los entrenos de la semana en sus días y deja el cambio por guardar. */
function acomodarEntrenos(t){
  const firma = L => L.filter(b => b.tipo === 'entreno').map(b => b.dia + b.ref).sort().join(), ent = SEM.filter(b => b.tipo === 'entreno');
  const nuevos = D.rutina.dias.map(d => { const v = ent.find(b => b.ref === d.key) || ent.find(b => b.dia === Number(d.diaSemana));
    return {dia:Number(d.diaSemana), tipo:'entreno', columna:'', ref:d.key, inicio: v ? v.inicio : horaUsual({tipo:'entreno'}), duracion_min: d.tipo === 'hiit' ? 15 : v ? v.duracion_min : 60, _id:uid++}; });
  if(firma(nuevos) === firma(SEM)) return toast(t);
  semHist.push(clon(SEM)); SEM = SEM.filter(b => b.tipo !== 'entreno').concat(nuevos); semSucia = true;
  ir('semana'); toast(t + '. Acomodé los entrenos en sus días: revisa y guarda la semana.');
}

/* ---------------- CARGAR ARCHIVO ---------------- */
function vCarga(){
  $('main').innerHTML = cabeza('Cargar archivo', 'Sube aquí los archivos .json que te entrega Claude: plan completo, evaluación, rutina o semana.') +
    `<div class="dz" id="dz"><p style="margin-bottom:12px">Arrastra el archivo aquí o</p><button class="btn pri" id="eleg">Elegir archivo</button><input type="file" id="file" accept=".json,application/json" hidden></div><div id="prev"></div>`;
  const dz = $('dz'), f = $('file'); $('eleg').onclick = () => f.click(); f.onchange = () => f.files[0] && leer(f.files[0]);
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); if(e.dataTransfer.files[0]) leer(e.dataTransfer.files[0]); };
  if(carga) previa();
}
async function leer(f){
  carga = null; $('prev').innerHTML = ''; let j;
  const mal = t => $('prev').innerHTML = `<div class="note err"><span>${esc(t)}</span></div>`;
  try{ j = JSON.parse(await f.text()); }catch(e){ return mal('No pude leer el archivo. Debe ser el .json tal como te lo entregó Claude (el PDF se sube a Claude, no aquí).'); }
  const e = validar(j); if(e) return mal(e); carga = j; previa();
}
function validar(j){
  const fecha = f => /^\d{4}-\d{2}-\d{2}$/.test(f || '');
  if(j && j.tipo === 'ialan-export') return 'Este es un archivo de exportación. Se sube a Claude para tu revisión, no se carga en Coach.';
  if(j && j.tipo === 'ialan-evaluacion'){
    if(!fecha(j.fecha)) return 'A la evaluación le falta la fecha.';
    if(!j.mediciones || num(j.mediciones.peso_kg) == null) return 'A la evaluación le faltan las mediciones.';
    if(j.plan){ const p = j.plan, cs = (p.columnas || []).map(c => c.id); if(!Array.isArray(p.opciones) || !p.opciones.length || !cs.length) return 'El plan alimenticio está incompleto.';
      if(p.opciones.some(o => !o.id || !o.titulo || !Array.isArray(o.items) || !cs.includes(o.columna))) return 'Hay opciones del plan con datos incompletos.'; }
    return null; }
  if(j && j.tipo === 'ialan-rutina'){
    if(!Array.isArray(j.dias) || !j.dias.length || j.dias.some(d => !d.key || !(d.diaSemana >= 1 && d.diaSemana <= 7) || !Array.isArray(d.ejercicios))) return 'La rutina tiene días incompletos.';
    if(j.dias.some(d => d.ejercicios.some(e => !e.id))) return 'Hay ejercicios sin identificador.';
    const e = errorRutina(j); return e ? 'La rutina tiene un problema: ' + e[2] + '.' : null; }
  if(j && j.tipo === 'ialan-plan'){
    if(!fecha(j.fecha) || !j.rutina || !j.plan || !j.semana) return 'El plan está incompleto.';
    return validar({...j.rutina, tipo:'ialan-rutina'}) || validar({tipo:'ialan-evaluacion', fecha:j.fecha, mediciones:{peso_kg:1}, plan:j.plan}) || validar({...j.semana, tipo:'ialan-semana'}); }
  if(j && j.tipo === 'ialan-semana') return Array.isArray(j.bloques) && j.bloques.length && j.bloques.every(b => b.dia >= 1 && b.dia <= 7 && ['comida','entreno'].includes(b.tipo) && /^\d{2}:\d{2}$/.test(b.inicio) && b.duracion_min > 0) ? null : 'La semana tiene bloques incompletos.';
  return 'Este archivo no es de IA-lan. Debe ser un plan, una evaluación, una rutina o una semana.';
}
function previa(){
  const j = carga; let h = '', cargar;
  const listo = `<div class="acts" style="margin-top:14px"><button class="btn pri" id="ok">Cargar</button><button class="btn" id="no">Cancelar</button></div>`;
  if(j.tipo === 'ialan-plan'){
    const v = Math.max(0, ...D.rutinas.map(r => Number(r.version) || 0)) + 1, n = D.series.length, nuevas = D.series.filter(s => s.fecha >= j.fecha).length, dd = j.rutina.dias;
    if(!apiNueva()){ $('prev').innerHTML = `<div class="note err"><span>Antes de cargar este plan actualiza tu Apps Script a la versión 2.1. Después recarga esta página.</span></div>`; carga = null; return; }
    h = `<h2>${esc(j.nombre)}</h2><p class="small muted">Empieza el ${fechaTxt(j.fecha)}</p>
      <table style="margin-top:8px"><tr><th>Día</th><th>Sesión</th><th>Contenido</th></tr>${dd.map(d => `<tr><td>${DIAS[d.diaSemana]}</td><td>${esc(d.titulo)}</td><td>${d.tipo === 'hiit' ? d.hiit.abdomen.map(a => esc(a.n)).join(', ') : d.ejercicios.map(e => `${esc(e.nombre)} (${e.series}×${esc(e.reps)}${e.carga_inicial ? `, ${e.carga_inicial} lb` : ''})`).join(', ')}</td></tr>`).join('')}</table>
      <p style="margin-top:12px">${j.plan.opciones.length} opciones de comida, unas <b>${fmt(num(j.plan.kcal),0)} kcal</b> y <b>${fmt(num(j.plan.proteina_g),0)} g</b> de proteína al día. Reemplaza tu plan, tu semana y tus metas actuales. La rutina entra como versión ${v}.</p>
      <label style="display:flex;gap:8px;margin-top:12px;align-items:flex-start"><input type="checkbox" id="rei" style="margin-top:4px" ${n && !nuevas ? 'checked' : ''} ${n ? '' : 'disabled'}><span><b>Empezar sin historial de pesos.</b> ${n ? `Se quitan ${n} series registradas${nuevas ? `, <b class="worse">${nuevas} de ellas de este plan</b>` : ''}.` : 'No hay series registradas.'} Tus evaluaciones y registros diarios se conservan.</span></label>
      <p class="small muted" style="margin-top:8px">Antes de cambiar algo se guarda una copia completa de tu Sheet en tu Drive.</p>`;
    cargar = async () => { const r = await apiPost({accion:'cargarPlan', data:j, reiniciar:$('rei').checked}); semSucia = rutSucia = false; await cargarDatos(); carga = null; ir('semana');
      modal(`<h2>Plan cargado</h2><p>Revisa tu semana y muévela si lo necesitas. En el celular, abre la app para ver los cambios.</p><p class="small" style="margin-top:12px">Copia de seguridad: <a href="${esc(r.respaldo.url)}" target="_blank" rel="noopener">${esc(r.respaldo.nombre)}</a></p><div class="acts" style="margin-top:18px;justify-content:flex-end"><button class="btn pri" data-x>Entendido</button></div>`).m.querySelector('[data-x]').onclick = e => e.target.closest('.modal').remove(); };
  } else if(j.tipo === 'ialan-evaluacion'){
    const ant = evals().filter(e => e.fecha < j.fecha).pop() || {}, ya = evals().some(e => e.fecha === j.fecha);
    h = `<h2>Evaluación del ${fechaTxt(j.fecha)}</h2><p class="small muted">${esc(j.fuente)}</p>${ya ? '<p class="small" style="margin-top:6px"><b>Ya existe una evaluación con esta fecha. Se va a reemplazar.</b></p>' : ''}
      <table style="margin-top:8px;max-width:520px"><tr><th></th><th class="r">Nueva</th><th class="r">${ant.fecha ? fechaTxt(ant.fecha) : 'Anterior'}</th></tr>${MED.map(m => `<tr><td>${m.n}</td><td class="r">${fmt(num(j.mediciones[m.k]))} ${m.u}</td><td class="r">${fmt(num(ant[m.k]))}</td></tr>`).join('')}</table>
      <p style="margin-top:12px">${j.plan ? `Trae un plan de <b>${fmt(num(j.plan.kcal),0)} kcal</b> con ${j.plan.opciones.length} opciones. Pasará a ser tu plan activo y después revisas tu semana.` : 'No trae plan alimenticio. Tu plan y tu semana se quedan igual.'}</p>`;
    cargar = async () => { await apiPost({accion:'importarEvaluacion', data:j}); await cargarDatos(); carga = null; ir(j.plan ? 'semana' : 'dash'); toast('Evaluación cargada' + (j.plan ? '. Ahora revisa tu semana.' : '')); };
  } else if(j.tipo === 'ialan-rutina'){
    const choca = D.rutinas.some(r => String(r.version) === String(j.version)), max = Math.max(0, ...D.rutinas.map(r => Number(r.version) || 0));
    const v = choca || !j.version ? max + 1 : j.version;
    h = `<h2>${esc(j.nombre || 'Rutina')}</h2><p class="small muted">Se guardará como versión ${v}. La actual queda en el historial.</p>${j.notas ? `<p style="margin-top:8px">${esc(j.notas)}</p>` : ''}
      <table style="margin-top:8px"><tr><th>Día</th><th>Entreno</th><th>Ejercicios</th></tr>${j.dias.map(d => `<tr><td>${DIAS[d.diaSemana]}</td><td>${esc(d.titulo)}</td><td>${d.ejercicios.map(e => `${esc(e.nombre)} (${e.series}×${esc(e.reps)})`).join(', ') || 'HIIT'}</td></tr>`).join('')}</table>
      ${rutSucia ? '<p class="worse small" style="margin-top:10px">Tienes cambios sin guardar en Rutina. Se descartan al cargar esta.</p>' : ''}`;
    cargar = async () => { await apiPost({accion:'guardarRutina', rutina:{...j, version:v, fecha:j.fecha || isoDate(new Date())}, activar:true}); rutSucia = false; await cargarDatos(); carga = null; ir('rutina'); acomodarEntrenos('Rutina cargada'); };
  } else {
    h = `<h2>Semana propuesta</h2><p>${j.bloques.filter(b => b.tipo === 'comida').length} comidas y ${j.bloques.filter(b => b.tipo === 'entreno').length} entrenos. Se abre en el tablero para que la revises antes de guardarla.</p>`;
    cargar = async () => { semHist.push(clon(SEM)); SEM = j.bloques.map(b => ({dia:+b.dia, tipo:b.tipo, columna:b.columna || '', ref:b.ref, inicio:b.inicio, duracion_min:+b.duracion_min, extra:b.extra || '', _id:uid++})); semSucia = true; carga = null; ir('semana'); };
  }
  $('prev').innerHTML = `<div class="card">${h}${listo}</div>`;
  $('no').onclick = () => { carga = null; pintar(); }; $('ok').onclick = () => conBusy('Cargando…', cargar);
}

/* ---------------- EXPORTAR ---------------- */
async function exportar(){
  const r = await conBusy('Preparando archivo…', () => apiGet({accion:'exportar'})); if(!r) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 1)], {type:'application/json'}));
  a.download = `ialan-export-${isoDate(new Date())}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Archivo descargado. Súbelo a Claude para tu revisión.');
}

/* ---------------- AJUSTES ---------------- */
const AJ = [['saludo','Saludo','text'],['meta_peso_kg','Meta de peso (kg)'],['meta_grasa_pct','Meta de grasa (%)'],['meta_musculo_kg','Meta de músculo (kg)'],['meta_cintura_cm','Meta de cintura (cm)'],['meta_agua_L','Agua por día (L)'],['meta_pasos','Pasos de lunes a sábado'],['meta_pasos_domingo','Pasos el domingo']];
function vAjustes(){
  $('main').innerHTML = cabeza('Ajustes', 'Las metas aparecen en el dashboard. Agua y pasos también se usan en el celular.') +
    `<div class="card" style="max-width:640px"><div class="grid2">${AJ.map(a => `<label class="f">${a[1]}<input data-c="${a[0]}" ${a[2] ? '' : 'type="number" step="any" min="0"'} value="${esc(cfg()[a[0]])}"></label>`).join('')}</div><button class="btn pri" id="gua" style="margin-top:16px">Guardar ajustes</button></div>
     <div class="card" style="max-width:640px"><h2>Conexión</h2><p class="muted small" style="margin-bottom:10px">La dirección de tu Apps Script está guardada solo en este navegador.</p><button class="btn" id="con">Cambiar dirección</button></div>`;
  $('gua').onclick = async () => {
    const c = $$('[data-c]').filter(i => i.value.trim() !== String(cfg()[i.dataset.c] ?? '')); if($$('[data-c]').some(i => !i.checkValidity())) return toast('Revisa los números', true);
    if(!c.length) return toast('No hay cambios');
    if(await conBusy('Guardando ajustes…', async () => { for(const i of c) await apiPost({accion:'guardarConfig', clave:i.dataset.c, valor:i.value.trim()}); await cargarDatos(); })){ pintar(); toast('Ajustes guardados'); } };
  $('con').onclick = () => { if(semSucia || rutSucia) return toast('Guarda o descarta tus cambios primero', true); pantallaConexion(); };
}
arrancar();
