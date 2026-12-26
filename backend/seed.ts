import type { Draft, StudioData, Template, Theme } from "../src/types";

export const SAMPLE_THEME_MINT_ID = "seed-theme-brand-mint";
export const SAMPLE_THEME_NOIR_ID = "seed-theme-noir-poster";
export const SAMPLE_TEMPLATE_FOOTER_ID = "seed-template-minimal-footer";
export const SAMPLE_TEMPLATE_WATERMARK_ID = "seed-template-branded-watermark";
export const SAMPLE_DRAFT_SINGLE_ID = "seed-draft-single-plan";
export const SAMPLE_DRAFT_CAROUSEL_ID = "seed-draft-carousel-steps";

export function buildSeed(): StudioData {
  const createdAt = "2026-01-08T09:00:00.000Z";

  const themes: Theme[] = [
    {
      id: SAMPLE_THEME_MINT_ID,
      name: "Brand Mint",
      isPreset: false,
      bg: "#e9f4ee",
      card: "#ffffff",
      text: "#10231c",
      muted: "#4d6b5f",
      accent: "#0f7a55",
      gradientDir: "diagonal",
      createdAt,
    },
    {
      id: SAMPLE_THEME_NOIR_ID,
      name: "Noir Poster",
      isPreset: false,
      bg: "#14131a",
      card: "#1f1d29",
      text: "#f6f2ff",
      muted: "#b3aec7",
      accent: "#f3b04d",
      gradientDir: "vertical",
      createdAt,
    },
  ];

  const templates: Template[] = [
    {
      id: SAMPLE_TEMPLATE_FOOTER_ID,
      name: "Minimal Footer",
      watermark: { enabled: false, text: "@mybrand", position: "bottom-right", opacity: 0.4, size: 16 },
      footer: { enabled: true, brand: "Brand Mint Studio", contact: "brandmint.co", showPageNumbers: true, showDivider: true },
      frame: { kind: "hairline", thickness: 2, padding: 32, shadow: false },
      createdAt,
    },
    {
      id: SAMPLE_TEMPLATE_WATERMARK_ID,
      name: "Branded Watermark Frame",
      watermark: { enabled: true, text: "@mybrand", position: "center-diagonal", opacity: 0.28, size: 20 },
      footer: { enabled: true, brand: "Brand Mint Studio", contact: "line: @brandmint", showPageNumbers: true, showDivider: true },
      frame: { kind: "editorial", thickness: 3, padding: 40, shadow: true },
      createdAt,
    },
  ];

  const drafts: Draft[] = [
    {
      id: SAMPLE_DRAFT_SINGLE_ID,
      title: "3 ขั้นตอนทำคอนเทนต์ให้คนบันทึก",
      subtitle: "เริ่มจากปัญหาของลูกค้า แล้วเขียนคำโปรยที่ช่วยให้เขาตัดสินใจได้ในบรรทัดเดียว",
      tags: ["คอนเทนต์", "โซเชียล", "Brand Mint"],
      caption:
        "ทำคอนเทนต์ให้คนกดบันทึก ไม่ใช่แค่กดใจ\n\n1. เริ่มจากปัญหาที่ลูกค้าเจอจริงในสัปดาห์นี้\n2. เขียนคำโปรยให้เห็นผลลัพธ์ชัดเจนในหนึ่งบรรทัด\n3. ปิดท้ายด้วยสิ่งที่เขาทำต่อได้ทันที\n\nลองทำตามทั้งสามข้อนี้ แล้วกลับมาดูสถิติว่ามีคนบันทึกเพิ่มขึ้นหรือไม่ #คอนเทนต์ #โซเชียล",
      mode: "single",
      aspect: "4:5",
      themeId: "preset-daylight",
      templateId: SAMPLE_TEMPLATE_FOOTER_ID,
      imageDataUrl: "",
      slides: [
        {
          id: "seed-slide-single-1",
          title: "3 ขั้นตอนทำคอนเทนต์ให้คนบันทึก",
          subtitle: "เริ่มจากปัญหาของลูกค้า แล้วเขียนคำโปรยที่ช่วยให้เขาตัดสินใจได้ในบรรทัดเดียว",
        },
      ],
      updatedAt: "2026-01-09T10:24:00.000Z",
    },
    {
      id: SAMPLE_DRAFT_CAROUSEL_ID,
      title: "เปิดตัวคอลเลกชันใหม่",
      subtitle: "ปัดดูรายละเอียดของใหม่ทั้งชุดได้ในไม่กี่วินาที",
      tags: ["คารูเซล", "เปิดตัวสินค้า"],
      caption:
        "ปัดเพื่อดูของใหม่ทั้งชุดได้เลย\n\nสไลด์ที่ 1 คือภาพรวม สไลด์ถัดไปคือรายละเอียดวัสดุและสิ่งที่คุณจะได้รับ สนใจทักแชตได้ทุกวัน 9:00–20:00 น.",
      mode: "carousel",
      aspect: "1:1",
      themeId: SAMPLE_THEME_NOIR_ID,
      templateId: SAMPLE_TEMPLATE_WATERMARK_ID,
      imageDataUrl: "",
      slides: [
        {
          id: "seed-slide-carousel-1",
          title: "เปิดตัวคอลเลกชันใหม่",
          subtitle: "ออกแบบมาเพื่อใช้ทุกวัน ได้ทั้งงานและวันหยุด",
        },
        {
          id: "seed-slide-carousel-2",
          title: "วัสดุที่เลือกมา",
          subtitle: "น้ำหนักเบา ระบายอากาศได้ดี และดูแลง่าย",
        },
        {
          id: "seed-slide-carousel-3",
          title: "ราคาและโปรโมชัน",
          subtitle: "ช่วงเปิดตัวลด 15% เมื่อสั่งครบสองชิ้น",
        },
        {
          id: "seed-slide-carousel-4",
          title: "วิธีสั่งซื้อ",
          subtitle: "ทักแชตพร้อมบอกขนาดและสีที่ต้องการ ไกด์จะตอบกลับชั่วโมงนี้",
        },
      ],
      updatedAt: "2026-01-10T14:05:00.000Z",
    },
  ];

  return { drafts, themes, templates };
}
