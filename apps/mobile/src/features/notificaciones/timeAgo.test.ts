import "../../lib/i18n";
import { i18n } from "../../lib/i18n";
import { timeAgo } from "./timeAgo";

// Hora local del teléfono: «Ayer» es el día de calendario anterior, no «hace 24 h».
const now = new Date(2030, 9, 16, 10, 0);
const at = (...parts: [number, number, number, number, number]) => new Date(...parts).toISOString();
const ago = (iso: string) => timeAgo(i18n.t, iso, now);

describe("timeAgo", () => {
  it("under a minute is «Ahora»; a whole minute counts", () => {
    expect(ago(at(2030, 9, 16, 9, 59))).toBe("Hace 1 min");
    expect(ago(new Date(now.getTime() - 30_000).toISOString())).toBe("Ahora");
  });

  it("minutes and hours of the same day", () => {
    expect(ago(at(2030, 9, 16, 9, 40))).toBe("Hace 20 min");
    expect(ago(at(2030, 9, 16, 8, 0))).toBe("Hace 2 h");
  });

  it("the previous calendar day is «Ayer», even if it was less than 24 h ago", () => {
    expect(ago(at(2030, 9, 15, 23, 0))).toBe("Ayer");
    expect(ago(at(2030, 9, 15, 8, 0))).toBe("Ayer");
  });

  it("within the week it counts days; older ones show the date", () => {
    expect(ago(at(2030, 9, 14, 12, 0))).toBe("Hace 2 días");
    expect(ago(at(2030, 9, 10, 12, 0))).toBe("Hace 6 días");
    expect(ago(at(2030, 9, 9, 12, 0))).toBe("9 oct 2030");
  });

  it("a date in the future (clock skew) is «Ahora»", () => {
    expect(ago(at(2030, 9, 16, 10, 5))).toBe("Ahora");
  });
});
