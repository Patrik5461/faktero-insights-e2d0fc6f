import { beforeEach, describe, expect, it, vi } from "vitest";

/** `aiObrazky` — okno Faktero AI s vloženými obrázkami: Claude → Gemini → OpenAI. */

const geminiObrazky = vi.fn();
vi.mock("./gemini.server", () => ({
  geminiObrazky: (...a: unknown[]) => geminiObrazky(...a),
}));
const claudeObrazky = vi.fn();
vi.mock("./anthropic.server", () => ({
  claudeObrazky: (...a: unknown[]) => claudeObrazky(...a),
}));

const fetchMock = vi.fn(async () => ({
  ok: true,
  json: async () => ({ choices: [{ message: { content: "openai" } }] }),
}));

const OBR = [
  { base64: "AAAA", mimeType: "image/jpeg" },
  { base64: "BBBB", mimeType: "image/jpeg" },
];

beforeEach(() => {
  vi.clearAllMocks();
  geminiObrazky.mockReset();
  claudeObrazky.mockReset();
  vi.resetModules();
  vi.stubGlobal("fetch", fetchMock);
  process.env.GEMINI_API_KEY = "g";
  process.env.OPENAI_API_KEY = "o";
  process.env.ANTHROPIC_API_KEY = "a";
  delete process.env.CLAUDE_MODEL;
});

describe("aiObrazky", () => {
  it("Claude dostane všetky obrázky a bežný model", async () => {
    claudeObrazky.mockResolvedValueOnce("claude");
    const { aiObrazky } = await import("./ai.server");
    expect(await aiObrazky(OBR, "pokyn", { ucel: "asistent" })).toBe("claude");
    expect(claudeObrazky.mock.calls[0][0]).toEqual(OBR);
    expect((claudeObrazky.mock.calls[0][2] as { model: string }).model).toBe("claude-haiku-5-5");
    expect(geminiObrazky).not.toHaveBeenCalled();
  });

  it("po zlyhaní Claude a Gemini ide na OpenAI model, ktorý vidí, so všetkými obrázkami", async () => {
    claudeObrazky.mockRejectedValueOnce(new Error("Claude 500"));
    geminiObrazky.mockRejectedValueOnce(new Error("Gemini 500"));
    const { aiObrazky } = await import("./ai.server");
    expect(await aiObrazky(OBR, "pokyn")).toBe("openai");
    const telo = JSON.parse((fetchMock.mock.calls[0] as any)[1].body);
    expect(telo.model).toBe("gpt-4o");
    const obsah = telo.messages[1].content;
    expect(obsah.filter((c: any) => c.type === "image_url")).toHaveLength(2);
    expect(obsah[1].image_url.url).toBe("data:image/jpeg;base64,AAAA");
  });

  it("limity krokov sa zmestia pred nginx (Claude 15 s, Gemini 10 s, spolu < 27 s)", async () => {
    claudeObrazky.mockRejectedValueOnce(new Error("Claude claude-haiku-5-5: časový limit 15 s"));
    geminiObrazky.mockResolvedValueOnce("gemini");
    const { aiObrazky } = await import("./ai.server");
    expect(await aiObrazky(OBR, "pokyn")).toBe("gemini");
    expect((claudeObrazky.mock.calls[0][2] as { limitMs: number }).limitMs).toBeLessThanOrEqual(
      15_000,
    );
    expect((geminiObrazky.mock.calls[0][2] as { limitMs: number }).limitMs).toBeLessThanOrEqual(
      10_000,
    );
  });

  it("OpenAI sa po konci limitu nečaká", async () => {
    vi.useFakeTimers();
    try {
      delete process.env.ANTHROPIC_API_KEY;
      delete process.env.GEMINI_API_KEY;
      fetchMock.mockImplementationOnce(() => new Promise(() => {}) as any);
      const { aiObrazky } = await import("./ai.server");
      const p = aiObrazky(OBR, "pokyn");
      const ocakavanie = expect(p).rejects.toThrow(/časový limit/);
      await vi.advanceTimersByTimeAsync(26_000);
      await ocakavanie;
    } finally {
      vi.useRealTimers();
    }
  });
});
