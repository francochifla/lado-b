// VHS: videos de posteos de X (Twitter) a la galería del iPhone.
//
//   link pegado → FxTwitter (o vxTwitter si falla) da los mp4 del posteo,
//   en la mejor calidad y con sonido
//   → la página abre el atajo "VHS" con esos links
//   → el atajo los baja y los guarda en Fotos, y vuelve a la página.
//
// ¿Por qué un atajo? X no deja que otra página baje sus videos (la página
// solo puede abrirlos para reproducir), y Safari tampoco puede guardar en
// Fotos por su cuenta. El atajo no tiene ninguna de las dos trabas.
// Cómo armarlo: ver abrirInstrucciones() más abajo.

const VERSION = "0.6.1";
const ARCHIVOS = ["vhs.html", "assets/vhs.js", "assets/estilo.css"];
const ATAJO = "VHS";

const $ = (sel) => document.querySelector(sel);
const form = $("#form");
const entrada = form.link;
const boton = $("#guardar");
const estado = $("#estado");
const tapa = $("#tapa");
const hoja = $("#hoja");
const AYUDA = estado.innerHTML;

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const recordar = {
  leer: (k) => { try { return localStorage.getItem("vhs:" + k); } catch { return null; } },
  escribir: (k, v) => { try { localStorage.setItem("vhs:" + k, v); } catch {} },
};

// ------------------------------------------------------------------ link

// x.com/usuario/status/123, twitter.com/i/status/123, mobile.twitter.com/…,
// fxtwitter.com/…, vxtwitter.com/…, fixupx.com/…, y con /video/1 al final.
export function idDePosteo(texto) {
  const m = (texto || "").match(/https?:\/\/(?:[\w-]+\.)*(?:x|twitter|fxtwitter|vxtwitter|fixupx|fixvx|twittpr)\.com\/(?:[^\s/?#]+\/)*?status(?:es)?\/(\d{5,25})/i);
  return m ? m[1] : null;
}

// ------------------------------------------------------------------ videos

// La mejor calidad: el mp4 de más bitrate.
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
    videos: lista.map(mejorMp4).filter(Boolean),
  };
}

async function desdeVx(id) {
  const d = await pedirJson(`https://api.vxtwitter.com/Twitter/status/${id}`);
  const lista = (d.media_extended || []).filter((m) => m.type === "video" || m.type === "gif");
  return {
    autor: d.user_screen_name || "",
    videos: lista.map((m) => m.url).filter(Boolean),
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

const cuantos = (n) => (n === 1 ? "1 video" : `${n} videos`);

// ------------------------------------------------------------------ leer

// El posteo del link actual: { id, promesa, videos, autor, error }.
let actual = null;

function leer(id) {
  if (actual?.id === id) return actual;
  const posteo = { id, videos: null, autor: "", error: null };
  actual = posteo;
  const vigente = () => actual === posteo;
  pintar("Buscando el video…", "X", true);
  decir("Leyendo el posteo…");

  posteo.promesa = videosDelPosteo(id).then(
    ({ videos, autor }) => {
      Object.assign(posteo, { videos, autor });
      if (!vigente()) return;
      pintar(autor ? "@" + autor : "Posteo de X", cuantos(videos.length));
      decir(`Listo: ${cuantos(videos.length)} en la mejor calidad. Tocá <b>Guardar en Fotos</b>.`);
      boton.textContent = videos.length > 1 ? `Guardar ${videos.length} videos en Fotos` : "Guardar en Fotos";
    },
    (e) => {
      posteo.error = e?.message === "sin video"
        ? "Ese posteo no tiene video."
        : "No pude leer el posteo. Fijate que sea público y que el link esté completo.";
      if (!vigente()) return;
      pintar("Sin video", "X");
      decir(esc(posteo.error), true);
    },
  );
  return posteo;
}

// ------------------------------------------------------------------ guardar

// El atajo recibe los links de los mp4, uno por renglón, y al terminar
// vuelve acá con #guardado=N (o #fallo si algo salió mal).
function linkAtajo(videos) {
  const aca = location.origin + location.pathname;
  const p = new URLSearchParams({
    name: ATAJO,
    input: "text",
    text: videos.join("\n"),
    "x-success": `${aca}#guardado=${videos.length}`,
    "x-cancel": aca,
    "x-error": `${aca}#fallo`,
  });
  return "shortcuts://x-callback-url/run-shortcut?" + p.toString().replace(/\+/g, "%20");
}

function guardar(posteo) {
  if (!recordar.leer("atajo")) return abrirInstrucciones(posteo);
  decir("Abriendo Atajos… Si Safari pregunta, tocá <b>Abrir</b>.");
  location.href = linkAtajo(posteo.videos);
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = idDePosteo(entrada.value);
  if (!id) return avisar("Ese no es un link de un posteo de X. En X tocá Compartir → Copiar enlace.", 4500);
  const posteo = leer(id);
  boton.disabled = true;
  try {
    await posteo.promesa;
  } finally {
    boton.disabled = false;
  }
  if (posteo.videos && actual === posteo) guardar(posteo);
});

function alCambiarLink() {
  const id = idDePosteo(entrada.value);
  if (id) leer(id);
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

// ------------------------------------------------------------------ atajo

// Se arma una sola vez. Son cuatro acciones y ninguna se escribe a mano
// salvo el nombre.
function abrirInstrucciones(posteo = null) {
  hoja.innerHTML = `
    <header class="hoja-cabeza">
      <h2>Una sola vez: el atajo VHS</h2>
      <button class="icono" data-cerrar aria-label="Cerrar"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </header>
    <div class="hoja-cuerpo">
      <p class="nota">X no deja que una página baje sus videos, y Safari no puede guardar en Fotos. Un atajo de iOS sí: lo armás una vez (un minuto) y desde ahí cada video va directo a tu galería, sin tocar nada más.</p>
      <ol class="pasos-atajo">
        <li>Abrí la app <b>Atajos</b> → <b>+</b>. Arriba, tocá el nombre y ponele <b>VHS</b> (así, en mayúsculas).</li>
        <li>Agregá <b>Dividir texto</b>. Tocá <i>Texto</i> y elegí <b>Entrada del atajo</b>. Dejá <b>Nuevas líneas</b>.</li>
        <li>Agregá <b>Repetir con cada</b>. Queda sobre <b>Texto dividido</b>.</li>
        <li>Adentro del Repetir, agregá <b>Obtener contenido de URL</b> (queda con <b>Elemento de repetición</b>).</li>
        <li>Abajo, todavía adentro, agregá <b>Guardar en álbum de fotos</b>. Queda con <b>Contenido de la URL</b> → <b>Recientes</b>.</li>
        <li>Tocá <b>OK</b>. La primera vez que lo uses, iOS pide permiso para Fotos y para conectarse a twimg.com: tocá <b>Permitir siempre</b>.</li>
      </ol>
    </div>
    <footer class="hoja-pie">
      <button class="boton primario ancho" data-listo>Ya lo armé${posteo ? ": guardar" : ""}</button>
    </footer>`;
  hoja.querySelector("[data-cerrar]").onclick = () => hoja.close();
  hoja.querySelector("[data-listo]").onclick = () => {
    recordar.escribir("atajo", "1");
    hoja.close();
    if (posteo?.videos) guardar(posteo);
  };
  if (!hoja.open) hoja.showModal();
}

hoja.addEventListener("click", (e) => {
  if (e.target === hoja) hoja.close();
});
$("#como").addEventListener("click", () => abrirInstrucciones());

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

function alVolver() {
  const [clave, valor] = location.hash.slice(1).split("=");
  if (clave === "guardado") {
    history.replaceState(null, "", location.pathname);
    pintar("Guardado", cuantos(Number(valor) || 1));
    decir(`Listo: ${cuantos(Number(valor) || 1)} en <b>Fotos</b>. Pegá otro link cuando quieras.`);
    entrada.value = "";
    boton.textContent = "Guardar en Fotos";
    actual = null;
    return true;
  }
  if (clave === "fallo") {
    history.replaceState(null, "", location.pathname);
    pintar("No se guardó", "X");
    decir('El atajo no pudo guardar el video. Fijate que se llame <b>VHS</b> y que tenga permiso para Fotos. <button class="enlace" type="button" onclick="document.querySelector(\'#como\').click()">Ver cómo armarlo</button>', true);
    return true;
  }
  return false;
}

window.addEventListener("hashchange", alVolver);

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
    // La recarga conserva el #…, así que no se pierde.
    await Promise.all(ARCHIVOS.map((a) => fetch(a, { cache: "reload" }).catch(() => {})));
    location.reload();
    return;
  }

  if (alVolver()) return;
  // Un link que llega en la dirección (vhs.html#https://x.com/…) se lee solo.
  const llegado = decodeURIComponent(location.hash.slice(1));
  if (idDePosteo(llegado)) {
    entrada.value = llegado;
    history.replaceState(null, "", location.pathname);
    alCambiarLink();
  }
}

iniciar();
