import { describe, expect, it } from "vitest";
import { renderExpiredPage, renderInvitationPage, renderNotFoundPage } from "./page";
import type { InvitationPreview } from "./preview";

const preview: InvitationPreview = {
  kind: "link",
  role: "traveler",
  trip: { name: "Kioto", startDate: "2026-10-14", endDate: "2026-10-17" },
  inviterFirstName: "Juanma",
  memberCount: 4,
};
const opts = {
  appLink: "traveltrovel://invitacion/AAAAAAAAAAAAAAAAAAAAAA",
  pageUrl: "https://web.test/i/AAAAAAAAAAAAAAAAAAAAAA",
};

describe("renderInvitationPage", () => {
  it("pinta viaje, fechas, quien invita y miembros", () => {
    const html = renderInvitationPage(preview, opts);
    expect(html).toContain("Kioto");
    expect(html).toContain("14–17 oct 2026");
    expect(html).toContain("Te invita Juanma");
    expect(html).toContain("Vais 4");
  });

  it("escapa el nombre del viaje y de quien invita (Foco 1)", () => {
    const evil = '<script>alert(1)</script> & "x"';
    const html = renderInvitationPage(
      { ...preview, trip: { ...preview.trip, name: evil }, inviterFirstName: evil },
      opts,
    );
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;");
    expect(html).not.toContain("<script>alert(1)");
  });

  it("enlaza «Abrir en la app» y da el texto de respaldo", () => {
    const html = renderInvitationPage(preview, opts);
    expect(html).toContain(`href="traveltrovel://invitacion/AAAAAAAAAAAAAAAAAAAAAA"`);
    expect(html).toContain("Abrir en la app");
    expect(html).toContain(
      "Si no se abre, copia este enlace y pégalo en la app, en Mis viajes › Nuevo viaje › Unirme con un enlace.",
    );
    expect(html).toContain("Copiar enlace");
    expect(html).toContain("https://web.test/i/AAAAAAAAAAAAAAAAAAAAAA");
  });

  it("escapa los enlaces recibidos", () => {
    const html = renderInvitationPage(preview, { appLink: 'x"><b>', pageUrl: 'y"><i>' });
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<i>");
  });
});

describe("páginas de error", () => {
  it("caducada", () => {
    expect(renderExpiredPage()).toContain("Esta invitación ha caducado");
  });
  it("no encontrada", () => {
    expect(renderNotFoundPage()).toContain("<html");
  });
});
