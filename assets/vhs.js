// VHS: videos de posteos de X (Twitter) a la galería del iPhone.
//
// Todo pasa en la página, sin a-Shell:
//   link pegado → FxTwitter (o vxTwitter si falla) da los mp4 del posteo
//   → se bajan acá mismo, en la mejor calidad, con sonido
//   → el menú de compartir de iOS ofrece "Guardar video" y quedan en Fotos.
//
// iOS solo abre el menú de compartir justo después de un toque, así que los
// videos se empiezan a bajar apenas se pega el link: cuando se toca
// "Guardar en Fotos" ya están listos y el menú sale al instante.

const VERSION = "0.6.3";
const ARCHIVOS = ["vhs.html", "assets/vhs.js", "assets/estilo.css"];

const $ = (sel) => document.querySelector(sel);
const form = $("#form");
const entrada = form.link;
const boton = $("#guardar");
const estado = $("#estado");
const tapa = $("#tapa");
const AYUDA = estado.innerHTML;

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ------------------------------------------------------------------ link

// x.com/usuario/status/123, twitter.com/i/status/123, mobile.twitter.com/…,
// fxtwitter.com/…, vxtwitter.com/…, fixupx.com/…, y con /video/1 al final.
export function idDePosteo(texto) {
  const m = (texto || "").match(/https?:\/\/(?:[\w-]+\.)*(?:x|twitter|fxtwitter|vxtwitter|fixupx|fixvx|twittpr)\.com\/(?:[^\s/?#]+\/)*?status(?:es)?\/(\d{5,25})/i);
  return m ? m[1] : null;
}

// ------------------------------------------------------------------ videos

// La mejor calidad: el mp4 de más bitrate. FxTwitter ya da ese en url, pero
// por las dudas se mira la lista de variantes.
function mejorMp4(v) {
  const mp4 = (v.variants || [])
    .filter((x) => x.url && /mp4/.test(x.content_type || x.url))
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  return mp4[0]?.url || v.url;
}

async function pedirJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}

async function desdeFx(id) {
  const d = await pedirJson(`https://api.fxtwitter.com/status/${id}`);
  const lista = d.tweet?.media?.videos || [];
  return {
    autor: d.tweet?.author?.screen_name || "",
    videos: lista.map((v) => ({ url: mejorMp4(v), tapa: v.thumbnail_url })).filter((v) => v.url),
  };
}

async function desdeVx(id) {
  const d = await pedirJson(`https://api.vxtwitter.com/Twitter/status/${id}`);
  const lista = (d.media_extended || []).filter((m) => m.type === "video" || m.type === "gif");
  return {
    autor: d.user_screen_name || "",
    videos: lista.map((m) => ({ url: m.url, tapa: m.thumbnail_url })).filter((v) => v.url),
  };
}

export async function videosDelPosteo(id) {
  let fallo;
  let sinVideo = false;
  for (const servicio of [desdeFx, desdeVx]) {
    try {
      const r = await servicio(id);
      if (r.videos.length) return r;
      sinVideo = true;
    } catch (e) {
      fallo = e;
    }
  }
  throw sinVideo ? new Error("sin video") : fallo;
}

// Baja un mp4 entero avisando cuántos MB van.
async function bajar(url, alAvanzar) {
  // X rechaza (403) los pedidos que dicen desde qué página vienen.
  const r = await fetch(url, { referrerPolicy: "no-referrer" });
  if (!r.ok) throw new Error(`${r.status}`);
  const total = Number(r.headers.get("content-length")) || 0;
  if (!r.body) return r.blob();
  const lector = r.body.getReader();
  const partes = [];
  let van = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    partes.push(value);
    van += value.length;
    alAvanzar(van, total);
  }
  return new Blob(partes, { type: "video/mp4" });
}

// ------------------------------------------------------------------ pantalla

function vhs(titulo, sub) {
  const carrete = (x) => `
    <circle class="carrete" cx="${x}" cy="128" r="26"/>
    <g class="giro">${[0, 60, 120].map((a) => `<rect x="${x - 1.5}" y="106" width="3" height="44" rx="1.5" fill="currentColor" transform="rotate(${a} ${x} 128)"/>`).join("")}</g>
    <circle cx="${x}" cy="128" r="7" fill="currentColor"/>`;
  const t = titulo.length > 30 ? titulo.slice(0, 29) + "…" : titulo;
  return `
  <svg class="casete" viewBox="0 0 360 200" role="img" aria-label="VHS: ${esc(titulo)}">
    <rect class="carcasa" x="4" y="4" width="352" height="192" rx="10"/>
    <rect class="etiqueta" x="24" y="18" width="312" height="54" rx="4"/>
    <rect class="r1" x="24.75" y="58" width="310.5" height="4.5"/>
    <rect class="r2" x="24.75" y="62.5" width="310.5" height="4.5"/>
    <rect class="r3" x="24.75" y="67" width="310.5" height="4.5"/>
    <text class="sub-casete" x="38" y="34">VHS · ${esc(sub)}</text>
    <text class="titulo-casete" x="38" y="53">${esc(t)}</text>
    <rect class="ventana" x="70" y="92" width="220" height="72" rx="10"/>
    ${carrete(118)}${carrete(242)}
    <path class="cinta" d="M118 154 L242 154 L242 160 L118 160 Z"/>
    <rect x="150" y="178" width="60" height="8" rx="2" fill="currentColor" opacity=".18"/>
  </svg>`;
}

function pintar(titulo, sub, girando = false) {
  tapa.innerHTML = vhs(titulo, sub);
  document.body.classList.toggle("girando", girando);
}

function decir(html, error = false) {
  estado.innerHTML = html;
  estado.classList.toggle("error", error);
}

let relojAviso;
function avisar(texto, ms = 2600) {
  document.querySelector(".aviso-toast")?.remove();
  const el = document.createElement("div");
  el.className = "aviso-toast";
  el.setAttribute("role", "status");
  el.textContent = texto;
  document.body.append(el);
  clearTimeout(relojAviso);
  relojAviso = setTimeout(() => el.remove(), ms);
}

const mb = (n) => (n / 1e6).toFixed(n < 1e7 ? 1 : 0);

// ------------------------------------------------------------------ preparar

// El trabajo del link actual: { id, promesa, archivos, error, links }.
let actual = null;

function preparar(id) {
  if (actual?.id === id) return actual;
  const trabajo = { id, archivos: null, error: null, links: [] };
  actual = trabajo;
  const vigente = () => actual === trabajo;
  pintar("Buscando el video…", "X", true);
  decir("Leyendo el posteo…");

  trabajo.promesa = (async () => {
    let datos;
    try {
      datos = await videosDelPosteo(id);
    } catch (e) {
      throw new Error(e?.message === "sin video"
        ? "Ese posteo no tiene video."
        : "No pude leer el posteo. Fijate que sea público y que el link esté completo.");
    }
    trabajo.links = datos.videos.map((v) => v.url);
    const n = datos.videos.length;
    const nombre = datos.autor ? "@" + datos.autor : "Posteo de X";
    if (vigente()) pintar(nombre, n === 1 ? "1 video" : `${n} videos`, true);

    const archivos = [];
    for (const [i, v] of datos.videos.entries()) {
      const blob = await bajar(v.url, (van, total) => {
        if (!vigente()) return;
        const cual = n > 1 ? `Video ${i + 1} de ${n}: ` : "Bajando: ";
        decir(cual + (total ? `${Math.round((van / total) * 100)}% · ${mb(total)} MB` : `${mb(van)} MB`));
      }).catch(() => {
        throw new Error("No pude bajar el video.");
      });
      const sufijo = n > 1 ? `-${i + 1}` : "";
      archivos.push(new File([blob], `x-${id}${sufijo}.mp4`, { type: "video/mp4" }));
    }
    return { archivos, nombre };
  })().then(
    ({ archivos, nombre }) => {
      trabajo.archivos = archivos;
      if (!vigente()) return;
      const total = archivos.reduce((a, f) => a + f.size, 0);
      pintar(nombre, `${archivos.length === 1 ? "1 video" : archivos.length + " videos"} · ${mb(total)} MB`);
      decir("Listo. Tocá <b>Guardar en Fotos</b> y después <b>Guardar video</b>.");
      boton.textContent = archivos.length > 1 ? `Guardar ${archivos.length} videos en Fotos` : "Guardar en Fotos";
    },
    (e) => {
      trabajo.error = e;
      if (!vigente()) return;
      pintar("Sin video", "X");
      const abrir = trabajo.links.length
        ? ` <a class="enlace" href="${esc(trabajo.links[0])}" target="_blank" rel="noopener">Abrir el video</a> y guardalo desde ahí.`
        : "";
      decir(esc(e.message) + abrir, true);
    },
  );
  return trabajo;
}

// ------------------------------------------------------------------ guardar

function descargarSueltos(archivos) {
  for (const f of archivos) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
}

// Tiene que llamarse sin esperas desde el toque: si no, iOS no abre el menú.
async function guardar(archivos) {
  if (navigator.canShare?.({ files: archivos })) {
    try {
      await navigator.share({ files: archivos });
      decir("Guardado. Ya está en <b>Fotos</b>. Pegá otro link cuando quieras.");
      return true;
    } catch (e) {
      if (e.name === "AbortError") {
        decir("Cancelado. Tocá <b>Guardar en Fotos</b> de nuevo y elegí <b>Guardar video</b>.");
        return true;
      }
      if (e.name === "NotAllowedError") return false; // se perdió el toque: hace falta otro
      throw e;
    }
  }
  descargarSueltos(archivos);
  decir("Descargado.");
  return true;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = idDePosteo(entrada.value);
  if (!id) return avisar("Ese no es un link de un posteo de X. En X tocá Compartir → Copiar enlace.", 4500);
  const trabajo = preparar(id);
  if (trabajo.archivos) return guardar(trabajo.archivos);

  boton.disabled = true;
  try {
    await trabajo.promesa;
  } finally {
    boton.disabled = false;
  }
  if (!trabajo.archivos || actual !== trabajo) return;
  // Si bajó rápido, iOS todavía acepta abrir el menú; si no, queda un toque más.
  if (!(await guardar(trabajo.archivos).catch(() => false))) {
    decir("Listo. Tocá <b>Guardar en Fotos</b> y después <b>Guardar video</b>.");
  }
});

function alCambiarLink() {
  const id = idDePosteo(entrada.value);
  if (id) preparar(id);
  else if (!entrada.value.trim()) {
    actual = null;
    pintar("Tu próximo video", "X");
    decir(AYUDA);
    boton.textContent = "Guardar en Fotos";
  }
}

entrada.addEventListener("input", alCambiarLink);

$("#pegar").addEventListener("click", async () => {
  try {
    const texto = await navigator.clipboard.readText();
    if (!idDePosteo(texto)) return avisar("Lo que copiaste no es un link de un posteo de X. En X tocá Compartir → Copiar enlace.", 4500);
    entrada.value = texto.trim();
    alCambiarLink();
  } catch {
    avisar("No tengo permiso para leer el portapapeles. Pegalo a mano.");
  }
});

// ------------------------------------------------------------------ arranque

async function versionPublicada() {
  try {
    const r = await fetch("version.json", { cache: "no-store", signal: AbortSignal.timeout(2500) });
    return (await r.json()).version;
  } catch {
    return null;
  }
}

function yaSeIntento(version) {
  try {
    if (sessionStorage.getItem("vhs:recarga") === version) return true;
    sessionStorage.setItem("vhs:recarga", version);
  } catch {}
  return false;
}

async function iniciar() {
  // Mismo tema (claro u oscuro) que se eligió en Lado B.
  try {
    const tema = JSON.parse(localStorage.getItem("ladob:ajustes") || "{}").tema;
    if (tema && tema !== "auto") document.documentElement.dataset.tema = tema;
  } catch {}
  pintar("Tu próximo video", "X");
  $("#version").textContent = `VHS · versión ${VERSION}`;

  const publicada = await versionPublicada();
  if (publicada && publicada !== VERSION && !yaSeIntento(publicada)) {
    // La recarga conserva el #link, así que no se pierde.
    await Promise.all(ARCHIVOS.map((a) => fetch(a, { cache: "reload" }).catch(() => {})));
    location.reload();
    return;
  }

  // Un link que llega en la dirección (vhs.html#https://x.com/…) se prepara solo.
  const llegado = decodeURIComponent(location.hash.slice(1));
  if (idDePosteo(llegado)) {
    entrada.value = llegado;
    history.replaceState(null, "", location.pathname);
    alCambiarLink();
  }
}

iniciar();
