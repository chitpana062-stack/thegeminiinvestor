import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { FINNHUB_API_KEY, isValidConfiguredKey } from "./src/config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "35mb" }));

interface SlipImageInput {
  imageBase64: string;
  mimeType: string;
}

app.post("/api/scan-slip", async (req, res) => {
  try {
    const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      return res.status(503).json({
        error: "ยังไม่ได้ตั้งค่า API_KEY ในระบบ Secrets กรุณาตั้งค่าก่อนใช้งานสแกนสลิป",
      });
    }

    const body = req.body as {
      images?: SlipImageInput[];
      imageBase64?: string;
      mimeType?: string;
    };

    const images: SlipImageInput[] = Array.isArray(body.images)
      ? body.images.filter((img) => img && img.imageBase64 && img.mimeType)
      : body.imageBase64 && body.mimeType
        ? [{ imageBase64: body.imageBase64, mimeType: body.mimeType }]
        : [];

    if (images.length === 0) {
      return res.status(400).json({ error: "กรุณาอัปโหลดหรือถ่ายรูปสลิปอย่างน้อย 1 รูป" });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const imageParts = images.map((img) => ({
      inlineData: {
        mimeType: img.mimeType,
        data: img.imageBase64,
      },
    }));

    const promptText =
      "อ่านสลิปหรือหน้ายืนยันคำสั่งซื้อ/ขายหุ้นจากรูปภาพที่แนบมาทั้งหมด (รองรับทั้งภาษาไทยและอังกฤษ) " +
      "รูปหนึ่งอาจมี 1 รายการหรือหลายรายการ ให้สกัดทุกรายการออกมาเป็น JSON array:\n" +
      "- symbol: ชื่อย่อหุ้นสหรัฐฯ ตัวพิมพ์ใหญ่ (เช่น NVDA, AAPL)\n" +
      "- side: 'BUY' หรือ 'SELL'\n" +
      "- quantity: จำนวนหุ้น (รองรับเศษส่วน/ทศนิยม)\n" +
      "- price: ราคาต่อหุ้น (ถ้าเห็นยอดเงินรวมแต่ไม่เห็นราคาต่อหุ้น ให้คำนวณจาก ยอดเงินรวม หารด้วย จำนวนหุ้น)\n" +
      "- fee: ค่าธรรมเนียม (ถ้ามี; ถ้าระบุว่าฟรีหรือ 0 ให้ใส่ 0)\n" +
      "- date: วันที่ทำรายการในรูปแบบ YYYY-MM-DD\n" +
      "- currency: สกุลเงิน (เช่น USD)\n" +
      "ถ้าอ่านค่าใดไม่ได้หรือไม่ปรากฏในสลิป ให้ใส่ null ในฟิลด์นั้น ห้ามคาดเดา";

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: {
        parts: [...imageParts, { text: promptText }],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              symbol: {
                type: Type.STRING,
                nullable: true,
                description: "Uppercase stock ticker symbol or null if unreadable",
              },
              side: {
                type: Type.STRING,
                nullable: true,
                enum: ["BUY", "SELL"],
                description: "Trade side BUY or SELL, or null if unreadable",
              },
              quantity: {
                type: Type.NUMBER,
                nullable: true,
                description: "Number of shares traded or null if unreadable",
              },
              price: {
                type: Type.NUMBER,
                nullable: true,
                description: "Price per share (or total amount / quantity) or null if unreadable",
              },
              fee: {
                type: Type.NUMBER,
                nullable: true,
                description: "Fee/commission amount or null if unreadable",
              },
              date: {
                type: Type.STRING,
                nullable: true,
                description: "Trade date in YYYY-MM-DD format or null if unreadable",
              },
              currency: {
                type: Type.STRING,
                nullable: true,
                description: "Currency code e.g. USD or null if unreadable",
              },
            },
            required: ["symbol", "side", "quantity", "price", "fee", "date", "currency"],
          },
        },
      },
    });

    const text = (response.text ?? "[]").trim();
    const parsed = JSON.parse(text);
    const items = Array.isArray(parsed) ? parsed : [];
    return res.json({ items });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "ไม่สามารถอ่านข้อมูลจากสลิปได้";
    console.error("Scan slip error:", err);
    return res.status(500).json({ error: `สแกนสลิปไม่สำเร็จ: ${message}` });
  }
});

function parseJsonObjectFromText(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? cleaned.slice(firstBrace, lastBrace + 1)
      : cleaned;

  try {
    const parsed = JSON.parse(jsonSlice);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function trimSentences(text: string, maxSentences = 3): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const parts = clean.split(/(?<=[.!?])\s+|\s+(?=นอกจากนี้|โดย|ซึ่ง)/);
  if (parts.length <= maxSentences) return clean;
  return parts.slice(0, maxSentences).join(" ").trim();
}

interface FinnhubProfileSource {
  name?: string;
  finnhubIndustry?: string;
  weburl?: string;
  ipo?: string;
  country?: string;
}

async function fetchFinnhubSourceProfile(ticker: string): Promise<FinnhubProfileSource | null> {
  if (!isValidConfiguredKey(FINNHUB_API_KEY)) return null;
  try {
    const url = `https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(ticker)}&token=${encodeURIComponent(FINNHUB_API_KEY.trim())}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as FinnhubProfileSource;
    return data && data.name ? data : null;
  } catch {
    return null;
  }
}

interface WikiSummaryResult {
  title: string;
  extract: string;
  lang: "th" | "en";
}

async function fetchWikipediaSummary(
  companyName: string,
  ticker: string
): Promise<{ th: WikiSummaryResult | null; en: WikiSummaryResult | null }> {
  const headers = { "User-Agent": "TheGeminiinvestor/1.0 (https://thegeminiinvestor.app)" };
  const queryTerm = (companyName || ticker).replace(/,?\s*(Inc\.?|Corp\.?|Corporation|Ltd\.?|PLC)$/i, "").trim();

  let enResult: WikiSummaryResult | null = null;
  let thResult: WikiSummaryResult | null = null;

  try {
    // 1. Search English Wikipedia for exact company page and resolve Thai langlink if present
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      `${queryTerm} company`
    )}&srlimit=3&format=json&utf8=1`;
    const searchRes = await fetch(searchUrl, { headers });
    let enTitle = "";
    if (searchRes.ok) {
      const searchJson = (await searchRes.json()) as {
        query?: { search?: Array<{ title: string }> };
      };
      enTitle = searchJson.query?.search?.[0]?.title ?? "";
    }

    if (enTitle) {
      const [summaryRes, langRes] = await Promise.all([
        fetch(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
            enTitle.replace(/ /g, "_")
          )}`,
          { headers }
        ),
        fetch(
          `https://en.wikipedia.org/w/api.php?action=query&prop=langlinks&lllang=th&titles=${encodeURIComponent(
            enTitle
          )}&format=json&utf8=1`,
          { headers }
        ),
      ]);

      if (summaryRes.ok) {
        const s = (await summaryRes.json()) as { title?: string; extract?: string };
        if (s.extract) {
          enResult = {
            title: s.title || enTitle,
            extract: trimSentences(s.extract, 3),
            lang: "en",
          };
        }
      }

      if (langRes.ok) {
        const lJson = (await langRes.json()) as {
          query?: { pages?: Record<string, { langlinks?: Array<{ "*": string }> }> };
        };
        const pages = lJson.query?.pages ?? {};
        const firstPage = Object.values(pages)[0];
        const thTitle = firstPage?.langlinks?.[0]?.["*"];
        if (thTitle) {
          const thSummaryRes = await fetch(
            `https://th.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
              thTitle.replace(/ /g, "_")
            )}`,
            { headers }
          );
          if (thSummaryRes.ok) {
            const thS = (await thSummaryRes.json()) as { title?: string; extract?: string };
            if (thS.extract) {
              thResult = {
                title: thS.title || thTitle,
                extract: trimSentences(thS.extract, 3),
                lang: "th",
              };
            }
          }
        }
      }
    }
  } catch {
    // ignore Wikipedia fetch errors
  }

  return { th: thResult, en: enResult };
}

app.post("/api/company-profile", async (req, res) => {
  try {
    const body = req.body as {
      ticker?: string;
      companyName?: string;
      industry?: string;
      weburl?: string;
      country?: string;
      ipo?: string;
    };
    const cleanTicker = typeof body.ticker === "string" ? body.ticker.toUpperCase().trim() : "";
    if (!cleanTicker) {
      return res.status(400).json({ error: "กรุณาระบุชื่อย่อหุ้น (ticker)" });
    }

    const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
    const hasGeminiKey = Boolean(apiKey && apiKey !== "MY_GEMINI_API_KEY");

    const promptText =
      `ค้นหาข้อมูลพื้นฐานของบริษัทหุ้นสหรัฐฯ ชื่อย่อ "${cleanTicker}" ด้วย Google Search ` +
      `แล้วตอบกลับเป็น JSON object เพียงอย่างเดียว (ไม่ต้องมีคำอธิบายเพิ่มหรือ markdown) ตามโครงสร้างนี้:\n` +
      `{\n` +
      `  "ticker": "${cleanTicker}",\n` +
      `  "name": "ชื่อบริษัทเต็ม",\n` +
      `  "sector": "กลุ่มอุตสาหกรรมหลักภาษาอังกฤษ เช่น Technology, Industrials, Communication Services, Healthcare",\n` +
      `  "industry": "อุตสาหกรรมย่อยภาษาอังกฤษ เช่น Semiconductors, Software",\n` +
      `  "website": "URL เว็บไซต์ทางการของบริษัท เช่น https://www.nvidia.com",\n` +
      `  "domain": "โดเมนเว็บไซต์ เช่น nvidia.com",\n` +
      `  "ipoYear": "ปี ค.ศ. ที่เข้าตลาด IPO 4 หลัก เช่น 1999 (หรือค่าว่างถ้าไม่ทราบ)",\n` +
      `  "country": "ประเทศที่ตั้งสำนักงานใหญ่ เช่น US",\n` +
      `  "descriptionTh": "คำอธิบายธุรกิจของบริษัทเป็นภาษาไทย 2-3 ประโยค กระชับ ชัดเจน"\n` +
      `}\n` +
      `ห้ามสร้างตัวเลขทางการเงิน (เช่น Market Cap, P/E, EPS, ราคาหุ้น) โดยเด็ดขาด`;

    let parsed: Record<string, unknown> | null = null;
    let lastGeminiError: string | null = null;

    if (hasGeminiKey && apiKey) {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      // 1. Primary: gemini-4-hydrogen + Google Search Grounding
      try {
        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: promptText,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        parsed = parseJsonObjectFromText(response.text ?? "");
      } catch (err: unknown) {
        lastGeminiError = err instanceof Error ? err.message : String(err);
      }

      // 2. Fallback: Fetch Finnhub + Wikipedia source text and summarize with Gemini Lite (no Search quota)
      if (!parsed || typeof parsed.descriptionTh !== "string" || !parsed.descriptionTh.trim()) {
        const finnhubSource = await fetchFinnhubSourceProfile(cleanTicker);
        const resolvedName = body.companyName || finnhubSource?.name || cleanTicker;
        const wiki = await fetchWikipediaSummary(resolvedName, cleanTicker);
        const sourceExcerpt = wiki.en?.extract || wiki.th?.extract || "";

        const fallbackPrompt =
          `สรุปข้อมูลพื้นฐานบริษัทหุ้นสหรัฐฯ "${cleanTicker}" (${resolvedName})` +
          (finnhubSource?.finnhubIndustry ? ` อุตสาหกรรม ${finnhubSource.finnhubIndustry}` : "") +
          (sourceExcerpt ? ` โดยอ้างอิงจากข้อมูลต้นทางนี้:\n"${sourceExcerpt}"\n` : "\n") +
          `ตอบเป็น JSON object เพียงอย่างเดียว:\n` +
          `{"ticker":"${cleanTicker}","name":"${resolvedName}","sector":"กลุ่มอุตสาหกรรมหลักภาษาอังกฤษ เช่น Technology","industry":"${finnhubSource?.finnhubIndustry || ""}","website":"${finnhubSource?.weburl || body.weburl || ""}","domain":"โดเมนเว็บไซต์จริง เช่น nvidia.com","ipoYear":"${(finnhubSource?.ipo || body.ipo || "").slice(0, 4)}","country":"${finnhubSource?.country || body.country || "US"}","descriptionTh":"คำอธิบายธุรกิจภาษาไทย 2-3 ประโยค กระชับ ชัดเจน"}\n` +
          `ห้ามสร้างตัวเลขทางการเงินโดยเด็ดขาด`;

        for (const fallbackModel of ["gemini-3.1-flash-lite", "gemini-4-hydrogen"] as const) {
          try {
            const resp = await ai.models.generateContent({
              model: fallbackModel,
              contents: fallbackPrompt,
              config: {
                responseMimeType: "application/json",
              },
            });
            const candidate = parseJsonObjectFromText(resp.text ?? "");
            if (
              candidate &&
              typeof candidate.descriptionTh === "string" &&
              candidate.descriptionTh.trim()
            ) {
              parsed = candidate;
              lastGeminiError = null;
              break;
            }
          } catch (err: unknown) {
            lastGeminiError = err instanceof Error ? err.message : String(err);
          }
        }
      }
    }

    // 3. Authoritative Source Fallback (Wikipedia + Finnhub) if Gemini is unavailable or quota-limited
    if (!parsed || typeof parsed.descriptionTh !== "string" || !parsed.descriptionTh.trim()) {
      const finnhubSource = await fetchFinnhubSourceProfile(cleanTicker);
      const resolvedName = body.companyName || finnhubSource?.name || cleanTicker;
      const wiki = await fetchWikipediaSummary(resolvedName, cleanTicker);
      const fallbackWebsite = finnhubSource?.weburl || body.weburl || "";
      let fallbackDomain = "";
      if (fallbackWebsite) {
        try {
          fallbackDomain = new URL(fallbackWebsite).hostname.replace(/^www\./, "");
        } catch {
          // ignore
        }
      }
      const directDescription = wiki.th?.extract || wiki.en?.extract || "";
      if (directDescription) {
        return res.json({
          ticker: cleanTicker,
          name: resolvedName,
          sector: finnhubSource?.finnhubIndustry || "",
          industry: finnhubSource?.finnhubIndustry || body.industry || "",
          website: fallbackWebsite,
          domain: fallbackDomain,
          ipoYear: (finnhubSource?.ipo || body.ipo || "").slice(0, 4),
          country: finnhubSource?.country || body.country || "",
          descriptionTh: directDescription,
          partialSource: wiki.th ? "wikipedia-th" : "wikipedia-en",
        });
      }
    }

    if (!parsed) {
      return res.status(502).json({
        error: lastGeminiError
          ? `ไม่สามารถดึงคำอธิบายบริษัทได้ (${lastGeminiError})`
          : "ไม่สามารถดึงคำอธิบายบริษัทจาก AI ได้",
      });
    }

    const websiteStr = typeof parsed.website === "string" ? parsed.website.trim() : "";
    const rawDomain = typeof parsed.domain === "string" ? parsed.domain.trim() : "";
    let domainStr = "";
    if (websiteStr) {
      try {
        domainStr = new URL(websiteStr.startsWith("http") ? websiteStr : `https://${websiteStr}`).hostname.replace(
          /^www\./i,
          ""
        );
      } catch {
        // ignore invalid url
      }
    }
    if (!domainStr && rawDomain && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(rawDomain)) {
      domainStr = rawDomain.replace(/^www\./i, "").toLowerCase();
    }

    return res.json({
      ticker: cleanTicker,
      name: typeof parsed.name === "string" ? parsed.name.trim() : cleanTicker,
      sector: typeof parsed.sector === "string" ? parsed.sector.trim() : "",
      industry: typeof parsed.industry === "string" ? parsed.industry.trim() : "",
      website: websiteStr,
      domain: domainStr,
      ipoYear:
        parsed.ipoYear !== undefined && parsed.ipoYear !== null
          ? String(parsed.ipoYear).trim()
          : "",
      country: typeof parsed.country === "string" ? parsed.country.trim() : "",
      descriptionTh:
        typeof parsed.descriptionTh === "string" ? parsed.descriptionTh.trim() : "",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "ไม่สามารถดึงข้อมูลบริษัทได้";
    console.error("Company profile error:", err);
    return res.status(500).json({ error: `ดึงข้อมูลบริษัทไม่สำเร็จ: ${message}` });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
