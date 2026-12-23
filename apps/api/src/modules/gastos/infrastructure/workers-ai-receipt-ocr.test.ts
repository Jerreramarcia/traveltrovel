import { DomainError } from "@app/shared";
import { describe, expect, it, vi } from "vitest";
import { RECEIPT_PROMPT, WorkersAiReceiptOcr, type AiBinding } from "./workers-ai-receipt-ocr.js";

const MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
const IMAGE = { bytes: new TextEncoder().encode("ticket"), mimeType: "image/png" };

function setup(run: AiBinding["run"], timeoutMs = 1000) {
  const ai = { run: vi.fn(run) };
  return { ai, ocr: new WorkersAiReceiptOcr({ ai, model: MODEL, timeoutMs }) };
}

const unavailable = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return `${String(error.status)} ${error.code}`;
    throw error;
  }
  return "ok";
};

describe("WorkersAiReceiptOcr", () => {
  it("asks for a plain-number total in the prompt", () => {
    expect(RECEIPT_PROMPT).toContain("plain number");
    expect(RECEIPT_PROMPT).toContain("JPY, KRW and ISK");
  });

  it("sends the model the image as a data URL with the extraction prompt", async () => {
    const { ai, ocr } = setup(() =>
      Promise.resolve({
        response: { total: "12,50", currency: "EUR", merchant: "Bar", date: null },
      }),
    );
    await ocr.read(IMAGE);
    const [model, inputs] = ai.run.mock.calls[0] as [string, Record<string, unknown>];
    expect(model).toBe(MODEL);
    const text = JSON.stringify(inputs);
    expect(text).toContain("data:image/png;base64,dGlja2V0");
    expect(text).toContain("total");
    expect(text).toContain("currency");
    expect(text).toContain("merchant");
    expect(text).toContain("date");
  });

  it("reads an object response, keeping a numeric total as a number and tolerating missing fields", async () => {
    const { ocr } = setup(() => Promise.resolve({ response: { total: 12.5, merchant: "Bar" } }));
    expect(await ocr.read(IMAGE)).toEqual({
      total: 12.5,
      currency: null,
      merchant: "Bar",
      date: null,
    });
  });

  it("reads a JSON response wrapped in text or code fences", async () => {
    const wrapped =
      'Aquí tienes:\n```json\n{"total":"5.600","currency":"JPY","merchant":null}\n```';
    const { ocr } = setup(() => Promise.resolve({ response: wrapped }));
    expect(await ocr.read(IMAGE)).toEqual({
      total: "5.600",
      currency: "JPY",
      merchant: null,
      date: null,
    });
  });

  it("gives an empty reading, not an error, for an answer that is not usable JSON", async () => {
    for (const response of ["no se lee nada", "", null, 42, ["a"]]) {
      const { ocr } = setup(() => Promise.resolve({ response }));
      expect(await ocr.read(IMAGE)).toEqual({
        total: null,
        currency: null,
        merchant: null,
        date: null,
      });
    }
  });

  it("drops fields of the wrong type instead of failing", async () => {
    const { ocr } = setup(() =>
      Promise.resolve({ response: { total: { a: 1 }, currency: ["EUR"], merchant: "Bar" } }),
    );
    expect(await ocr.read(IMAGE)).toEqual({
      total: null,
      currency: null,
      merchant: "Bar",
      date: null,
    });
  });

  it("503 RECEIPT_UNAVAILABLE when the binding throws", async () => {
    const { ocr } = setup(() => Promise.reject(new Error("AiError: 3040 capacity")));
    expect(await unavailable(ocr.read(IMAGE))).toBe("503 RECEIPT_UNAVAILABLE");
  });

  it("503 RECEIPT_UNAVAILABLE on timeout", async () => {
    const { ocr } = setup(() => new Promise(() => {}), 20);
    expect(await unavailable(ocr.read(IMAGE))).toBe("503 RECEIPT_UNAVAILABLE");
  });

  it("503 RECEIPT_UNAVAILABLE when there is no AI binding", async () => {
    const ocr = new WorkersAiReceiptOcr({ ai: undefined, model: MODEL, timeoutMs: 1000 });
    expect(await unavailable(ocr.read(IMAGE))).toBe("503 RECEIPT_UNAVAILABLE");
  });

  it("never puts the image or the provider message in the error", async () => {
    const { ocr } = setup(() =>
      Promise.reject(new Error("dGlja2V0 data:image/png;base64,dGlja2V0")),
    );
    const error = await ocr.read(IMAGE).catch((e: unknown) => e);
    if (!(error instanceof DomainError)) throw new Error("se esperaba un DomainError");
    expect(JSON.stringify(error) + error.message).not.toContain("dGlja2V0");
  });
});
