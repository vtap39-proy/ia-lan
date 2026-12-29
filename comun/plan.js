/* =========================================================
   IA-lan · reglas del plan (las usan la app del celular y Coach)
   Semana y fase del plan, sugerencia de carga, sesión de HIIT
   y resumen semanal de peso, cintura y comidas.
   ========================================================= */
const Plan = (() => {
  const num = v => v === '' || v == null || isNaN(Number(v)) ? null : Number(v);
  const dia = iso => { const [y,m,d] = String(iso).split('-').map(Number); return Date.UTC(y, m-1, d) / 864e5; };
  const iso = n => new Date(n*864e5).toISOString().slice(0,10);

  /** Semana del plan: 1, 2, 3… (0 o menos si aún no empieza, null si la rutina no tiene fecha de inicio). */
  const semana = (rut, fecha) => rut && rut.inicio ? Math.floor((dia(fecha) - dia(rut.inicio)) / 7) + 1 : null;
  const ultimaSemana = rut => Math.max(0, ...((rut && rut.fases) || []).map(f => Number(f.hasta)));
  const enFase = (fases, n) => fases.find(f => n >= Number(f.desde) && n <= Number(f.hasta)) || (n < 1 ? fases[0] : fases[fases.length-1]);
  function fase(rut, fecha){
    const n = semana(rut, fecha); if(n == null || !(rut.fases || []).length) return null;
    const tot = ultimaSemana(rut), f = enFase(rut.fases, n);
    return {...f, semana:n, total:tot, antes:n < 1, despues:n > tot, descarga:!!f.descarga && n <= tot};
  }
  /** "10-12 c/brazo" → {min:10, max:12}. Un solo número acepta hasta 2 repeticiones menos. */
  function rango(reps){
    const t = String(reps || ''), r = t.match(/(\d+)\s*[-–a]\s*(\d+)/); if(r) return {min:+r[1], max:+r[2]};
    const u = t.match(/\d+/); return u ? {min:Math.max(1, +u[0]-2), max:+u[0]} : null;
  }
  const series = (e, f) => f && f.descarga ? Math.ceil(Number(e.series)/2) : Number(e.series);

  /** Sesiones terminadas de un ejercicio, de la más vieja a la más nueva. */
  function sesiones(todas, id, excl){
    const g = {};
    (todas || []).forEach(s => { if(s.ejercicio_id === id && s.terminada && s.sesion_id !== excl && (num(s.peso_lb) || num(s.reps))) (g[s.sesion_id] = g[s.sesion_id] || []).push(s); });
    return Object.entries(g).map(([k,v]) => ({id:k, fecha:v[0].fecha, series:v.sort((a,b) => a.serie - b.serie)}))
      .sort((a,b) => (a.fecha + a.id).localeCompare(b.fecha + b.id));
  }

  /**
   * Carga sugerida para la siguiente sesión.
   * Regla del plan: al completar todas las series en el tope de repeticiones, se sube la carga.
   */
  function sugerencia(rut, e, todas, fecha, excl){
    if(e.tipo === 'tiempo') return null;
    const f = fase(rut, fecha), hist = sesiones(todas, e.id, excl), r = rango(e.reps), nota = e.carga_nota ? ` (${e.carga_nota})` : '';
    const util = hist.filter(s => { const x = fase(rut, s.fecha); return !(x && x.descarga) && s.series.some(q => num(q.peso_lb)); });
    const ult = util[util.length-1], ini = num(e.carga_inicial);
    if(!ult) return ini ? {estado:'inicial', peso:ini, texto:`Empieza con ${ini} lb${nota}.`}
                        : {estado:'definir', peso:null, texto:'Por definir: usa un peso con el que termines la serie pudiendo hacer 2 o 3 repeticiones más.'};
    const ss = ult.series.filter(q => num(q.peso_lb)), W = Math.max(...ss.map(q => num(q.peso_lb))), arriba = ss.filter(q => num(q.peso_lb) === W);
    const conReps = arriba.filter(q => num(q.reps)), inc = num(e.incremento_lb) || 5;
    if(f && f.descarga) return {estado:'descarga', peso:W, texto:`Descarga: mismo peso, ${W} lb${nota}, y solo ${series(e, f)} series.`};
    if(!r || !conReps.length) return {estado:'mantener', peso:W, texto:`Repite ${W} lb${nota} y anota las repeticiones para saber cuándo subir.`};
    const reps = conReps.map(q => num(q.reps)), completas = conReps.length === ss.length && ss.length >= Number(e.series);
    const grande = inc / W > .15, tope = grande ? r.max + 2 : r.max;           // salto grande: primero suma repeticiones
    if(completas && reps.every(x => x >= tope)) return {estado:'subir', peso:W + inc, texto:`Sube a ${W + inc} lb${nota}, o al siguiente peso disponible. Completaste todas las series con ${W} lb.`};
    if(completas && reps.every(x => x >= r.max)) return {estado:'mantener', peso:W, texto:`Repite ${W} lb${nota} y llega a ${tope} repeticiones. El siguiente peso es un salto grande.`};
    if(Math.max(...reps) < r.min){
      const antes = Math.max(0, ...hist.flatMap(s => s.series).filter(q => num(q.peso_lb) < W && num(q.reps) >= r.min).map(q => num(q.peso_lb)));
      const p = antes || Math.max(inc, W - inc);
      return p < W ? {estado:'bajar', peso:p, texto:`Baja a ${p} lb${nota}. Con ${W} lb no llegaste a ${r.min} repeticiones.`}
                   : {estado:'mantener', peso:W, texto:`Repite ${W} lb${nota} y busca ${r.min} repeticiones.`}; }
    return {estado:'mantener', peso:W, texto:`Repite ${W} lb${nota}. Cuando hagas ${r.max} en las ${e.series} series, subes.`};
  }

  /** Series ligeras antes del primer ejercicio pesado. */
  const aproximacion = (e, peso) => !peso ? [] : (e.aproximacion || []).map(([p, n]) => { const paso = num(e.paso_lb) || 5; return {peso:Math.max(paso, Math.round(peso*p/100/paso)*paso), reps:n}; });

  /** Intervalos de una sesión de HIIT para la semana del plan. */
  const faseHiit = (h, n) => enFase(h.fases, n == null ? 1 : n);
  function pasosHiit(h, n, lugar, sel){
    const f = faseHiit(h, n), cs = h.cardio[lugar] || h.cardio.gym, c = cs[sel] || cs[0], L = [];
    h.calentamiento.forEach(x => L.push({t:'calienta', n:x.n, seg:Number(x.seg), ronda:0}));
    for(let i = 1; i <= Number(f.rondas); i++){ const a = h.abdomen[(i-1) % h.abdomen.length];
      L.push({t:'fuerte', n:c.n + ' intenso', seg:Number(f.fuerte), ronda:i}, {t:'suave', n:c.n + ' suave', seg:Number(f.suave), ronda:i},
             {t:'abdomen', n:a.n, tip:a.tip, seg:Number(h.abdomen_seg), ronda:i}, {t:'cambio', n:i < Number(f.rondas) ? 'Regresa al cardio' : 'Terminaste las rondas', seg:Number(h.cambio_seg), ronda:i}); }
    L.push({t:'enfria', n:h.enfriamiento.n, seg:Number(h.enfriamiento.seg), ronda:0});
    return L;
  }
  const total = pasos => pasos.reduce((s,p) => s + p.seg, 0);

  /* ---- comida ---- */
  const principales = plan => { const cs = (plan && plan.columnas) || []; return cs.filter(c => c.principal !== false).map(c => c.id); };
  function nutre(plan, b){
    const o = ((plan && plan.opciones) || []).find(x => x.id === b.ref), x = ((plan && plan.extras) || []).find(y => y.id === b.extra);
    return {kcal:(num(o && o.kcal) || 0) + (num(x && x.kcal) || 0), prot:(num(o && o.proteina_g) || 0) + (num(x && x.proteina_g) || 0)};
  }
  const suma = (plan, bs) => bs.filter(b => b.tipo === 'comida').map(b => nutre(plan, b)).reduce((a,b) => ({kcal:a.kcal + b.kcal, prot:a.prot + b.prot}), {kcal:0, prot:0});

  /* ---- seguimiento ---- */
  /** Resumen por semana (lunes a domingo) desde una fecha. */
  function semanas(diario, plan, hoy, desde){
    const pr = principales(plan), g = {}, prom = a => a.length ? a.reduce((s,x) => s + x, 0) / a.length : null;
    (diario || []).filter(r => !desde || r.fecha >= desde).forEach(r => { const d = dia(r.fecha), l = d - ((d + 3) % 7); (g[l] = g[l] || []).push(r); });
    return Object.keys(g).map(Number).sort((a,b) => a-b).map(l => { const R = g[l], v = k => R.map(r => num(r[k])).filter(x => x);
      return {lunes:iso(l), completa:l + 6 < dia(hoy), peso:prom(v('peso_kg')), pesadas:v('peso_kg').length, cintura:prom(v('cintura_cm')), sueno:prom(v('sueno_h')),
        comidas:R.reduce((s,r) => s + Object.keys(r.comidas || {}).filter(c => pr.includes(c)).length, 0)}; });
  }
  /** Reglas de "Cuándo ajustar". Devuelve avisos, vacío si todo va en rango. */
  function avisos(diario, plan, rut, hoy){
    const S = semanas(diario, plan, hoy, rut && rut.inicio).filter(s => s.completa), out = [], u = S.slice(-3);
    const seguidas = u.length === 3 && dia(u[2].lunes) - dia(u[0].lunes) === 14 && u.every(s => s.peso);
    if(seguidas){ const b1 = u[0].peso - u[1].peso, b2 = u[1].peso - u[2].peso;
      if(b1 < .25 && b2 < .25) out.push(u[1].comidas >= 19 && u[2].comidas >= 19
        ? 'Llevas dos semanas bajando menos de 0.25 kg y cumpliste tus comidas. El plan indica quitar 150 kcal al día: por ejemplo, 100 g de arroz o dos tortillas.'
        : 'Llevas dos semanas bajando menos de 0.25 kg, pero no llegaste a 19 de 21 comidas. Antes de quitar calorías, cumple el plan dos semanas.');
      if(b1 > .9 && b2 > .9 && semana(rut, u[0].lunes) !== 1) out.push('Llevas dos semanas bajando más de 0.9 kg. El plan indica agregar 150 kcal al día de arroz o tortilla para cuidar el músculo.'); }
    const malas = (diario || []).filter(r => dia(hoy) - dia(r.fecha) < 7 && dia(hoy) >= dia(r.fecha) && num(r.sueno_h) && num(r.sueno_h) < 6).length;
    if(malas >= 3) out.push(`Dormiste menos de 6 horas ${malas} noches esta semana. Conserva las cargas, pero quita una serie por ejercicio.`);
    return out;
  }
  return {num, semana, fase, rango, series, sesiones, sugerencia, aproximacion, faseHiit, pasosHiit, total, principales, nutre, suma, semanas, avisos, dia, iso};
})();
if(typeof module !== 'undefined') module.exports = Plan;
