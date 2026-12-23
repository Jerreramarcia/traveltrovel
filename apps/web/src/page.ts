import { colors, radius, spacing } from "@app/ui/palette";
import type { InvitationPreview } from "./preview";

// Todo texto que no es nuestro (nombre del viaje, de quien invita, enlaces) pasa por aquí.
export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function parseDate(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

// «14–17 oct 2026 · 3 noches», como el boceto 72.
export function formatDates(startDate: string, endDate: string): string {
  const a = parseDate(startDate);
  const b = parseDate(endDate);
  if (!a || !b) return `${startDate} – ${endDate}`;
  const nights = Math.round(
    (Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000,
  );
  const month = (m: number) => MONTHS[m - 1] ?? "";
  const day = (n: number) => String(n);
  const from = `${day(a.d)} ${month(a.m)}`;
  const to = `${day(b.d)} ${month(b.m)} ${String(b.y)}`;
  let range: string;
  if (a.y === b.y && a.m === b.m) range = `${day(a.d)}–${to}`;
  else if (a.y === b.y) range = `${from} – ${to}`;
  else range = `${from} ${String(a.y)} – ${to}`;
  const nightsText = nights === 1 ? "1 noche" : `${String(nights)} noches`;
  return nights > 0 ? `${range} · ${nightsText}` : range;
}

const px = (n: number): string => `${String(n)}px`;

const FONT_BODY = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

const STYLES = `
*{box-sizing:border-box}
body{margin:0;background:${colors.background};color:${colors.text};font-family:${FONT_BODY}}
main{max-width:430px;margin:0 auto;padding:${px(spacing.lg3)} ${px(spacing.lg3)} ${px(spacing.xl)}}
h1{margin:0 0 ${px(spacing.xs2)};font-size:24px;line-height:1.15;font-weight:700}
p{margin:0}
.hero{position:relative;min-height:200px;border-radius:20px;margin-bottom:${px(spacing.md2)};padding:${px(spacing.lg)};display:flex;flex-direction:column;justify-content:flex-end;color:${colors.white};background:linear-gradient(to top,${colors.overlay},${colors.overlayClear}),linear-gradient(160deg,#E9B8A2,#B8574A)}
.hero .name{font-size:26px;line-height:1.1;font-weight:700;overflow-wrap:anywhere}
.hero .dates{font-size:13.5px}
.lead{font-size:14px;line-height:1.4;color:${colors.textBody};margin-bottom:${px(spacing.md)}}
.card{background:${colors.white};border-radius:14px;padding:${px(spacing.md2)};margin-bottom:${px(spacing.md)};font-size:13.5px;line-height:1.4}
.btn{display:flex;align-items:center;justify-content:center;min-height:48px;border-radius:${px(radius.pill)};padding:0 ${px(spacing.lg2)};font-size:15px;font-weight:600;text-decoration:none;cursor:pointer;font-family:inherit}
.primary{background:${colors.cta};color:${colors.white};border:0}
.secondary{background:transparent;color:${colors.text};border:1.5px solid ${colors.text};width:100%;margin-top:${px(spacing.sm)}}
.hint{font-size:12.5px;line-height:1.4;color:${colors.textSecondary};margin:${px(spacing.sm2)} 0 ${px(spacing.md)}}
.badge{width:72px;height:72px;border-radius:36px;background:${colors.warningLight};color:${colors.warning};display:flex;align-items:center;justify-content:center;margin:${px(spacing.xl * 2)} auto ${px(spacing.lg2)}}
.center{text-align:center}
.center p{font-size:14.5px;line-height:1.5;color:${colors.textBody}}
`;

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>${STYLES}</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
}

const CLOCK_ICON = `<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;

// JavaScript propio y en línea (la CSP solo admite eso). El enlace va en un atributo escapado,
// nunca dentro del código.
const COPY_SCRIPT = `
var b=document.getElementById("copy");
b.addEventListener("click",function(){
  var url=b.getAttribute("data-url")||"";
  var done=function(){b.textContent="Enlace copiado"};
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(url).then(done,function(){window.prompt("Copia este enlace",url)});
  }else{window.prompt("Copia este enlace",url)}
});
`;

export function renderInvitationPage(
  preview: InvitationPreview,
  opts: { appLink: string; pageUrl: string },
): string {
  const name = escapeHtml(preview.trip.name);
  const inviter = escapeHtml(preview.inviterFirstName);
  const dates = escapeHtml(formatDates(preview.trip.startDate, preview.trip.endDate));
  const body = `<div class="hero"><div class="name">${name}</div><div class="dates">${dates}</div></div>
<h1>Te invita ${inviter}</h1>
<p class="lead">Vais ${String(preview.memberCount)}. Únete al viaje desde la app para ver el plan con el grupo.</p>
<a class="btn primary" href="${escapeHtml(opts.appLink)}">Abrir en la app</a>
<p class="hint">Si no se abre, copia este enlace y pégalo en la app, en Mis viajes › Nuevo viaje › Unirme con un enlace.</p>
<button class="btn secondary" id="copy" type="button" data-url="${escapeHtml(opts.pageUrl)}">Copiar enlace</button>
<script>${COPY_SCRIPT}</script>`;
  return layout(`${preview.trip.name} · Invitación`, body);
}

export function renderExpiredPage(): string {
  return layout(
    "Esta invitación ha caducado",
    `<div class="center"><div class="badge">${CLOCK_ICON}</div>
<h1>Esta invitación ha caducado</h1>
<p>Pide a quien te invitó que te envíe otra desde el viaje.</p></div>`,
  );
}

export function renderNotFoundPage(): string {
  return layout(
    "Invitación no encontrada",
    `<div class="center"><div class="badge">${CLOCK_ICON}</div>
<h1>No encontramos esta invitación</h1>
<p>Revisa que el enlace esté completo o pide que te envíen otro.</p></div>`,
  );
}

export function renderUnavailablePage(): string {
  return layout(
    "Invitación no disponible",
    `<div class="center"><div class="badge">${CLOCK_ICON}</div>
<h1>No podemos mostrar la invitación</h1>
<p>Inténtalo de nuevo en unos minutos.</p></div>`,
  );
}
