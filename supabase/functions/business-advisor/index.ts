import { exposurePayload } from './exposure.ts';
import { applySharedGate, isTestOrTraining } from "../_shared/recommendation-gate.mjs";
// supabase/functions/_shared/taxonomy-v1.json
var taxonomy_v1_default = {
  version: "v1-2026-11-13",
  categories: [
    { slug: "food", label: "\u05DE\u05D6\u05D5\u05DF \u05D5\u05DE\u05E1\u05E2\u05D3\u05E0\u05D5\u05EA", related: ["grocery"], sub: [
      { slug: "restaurant", label: "\u05DE\u05E1\u05E2\u05D3\u05D4" },
      { slug: "cafe", label: "\u05D1\u05D9\u05EA \u05E7\u05E4\u05D4" },
      { slug: "fast_food", label: "\u05DE\u05D6\u05D5\u05DF \u05DE\u05D4\u05D9\u05E8" },
      { slug: "bakery", label: "\u05DE\u05D0\u05E4\u05D9\u05D9\u05D4" },
      { slug: "catering", label: "\u05E7\u05D9\u05D9\u05D8\u05E8\u05D9\u05E0\u05D2" },
      { slug: "pub_bar", label: "\u05E4\u05D0\u05D1 / \u05D1\u05E8" },
      { slug: "juice_bar", label: "\u05D1\u05E8 \u05DE\u05D9\u05E6\u05D9\u05DD \u05D5\u05E9\u05D9\u05D9\u05E7\u05D9\u05DD" },
      { slug: "food_production", label: "\u05D9\u05D9\u05E6\u05D5\u05E8 \u05DE\u05D6\u05D5\u05DF" }
    ] },
    { slug: "grocery", label: "\u05E7\u05DE\u05E2\u05D5\u05E0\u05D0\u05D5\u05EA \u05DE\u05D6\u05D5\u05DF", related: ["food", "retail"], sub: [
      { slug: "supermarket", label: "\u05E1\u05D5\u05E4\u05E8\u05DE\u05E8\u05E7\u05D8" },
      { slug: "minimarket", label: "\u05DE\u05D9\u05E0\u05D9\u05DE\u05E8\u05E7\u05D8" },
      { slug: "produce", label: "\u05D9\u05E8\u05E7\u05D5\u05EA \u05D5\u05E4\u05D9\u05E8\u05D5\u05EA" },
      { slug: "deli", label: "\u05DE\u05E2\u05D3\u05E0\u05D9\u05D9\u05D4" }
    ] },
    { slug: "retail", label: "\u05DE\u05E1\u05D7\u05E8 \u05D5\u05E7\u05DE\u05E2\u05D5\u05E0\u05D0\u05D5\u05EA", related: ["wholesale", "grocery"], sub: [
      { slug: "fashion", label: "\u05D4\u05DC\u05D1\u05E9\u05D4 \u05D5\u05D0\u05D5\u05E4\u05E0\u05D4" },
      { slug: "beauty_products", label: "\u05DE\u05D5\u05E6\u05E8\u05D9 \u05D9\u05D5\u05E4\u05D9 \u05D5\u05D8\u05D9\u05E4\u05D5\u05D7" },
      { slug: "general_store", label: "\u05D7\u05E0\u05D5\u05EA \u05DB\u05DC\u05DC\u05D9\u05EA" },
      { slug: "ecommerce", label: "\u05DE\u05E1\u05D7\u05E8 \u05DE\u05E7\u05D5\u05D5\u05DF" }
    ] },
    { slug: "wholesale", label: "\u05D9\u05D9\u05D1\u05D5\u05D0, \u05E1\u05D9\u05D8\u05D5\u05E0\u05D0\u05D5\u05EA \u05D5\u05D4\u05E4\u05E6\u05D4", related: ["retail"], sub: [
      { slug: "import", label: "\u05D9\u05D9\u05D1\u05D5\u05D0" },
      { slug: "wholesale", label: "\u05E1\u05D9\u05D8\u05D5\u05E0\u05D0\u05D5\u05EA" },
      { slug: "distribution", label: "\u05D4\u05E4\u05E6\u05D4" }
    ] },
    { slug: "beauty", label: "\u05D9\u05D5\u05E4\u05D9 \u05D5\u05D8\u05D9\u05E4\u05D5\u05D7", related: ["health"], sub: [
      { slug: "hair_salon", label: "\u05DE\u05E1\u05E4\u05E8\u05D4" },
      { slug: "cosmetics", label: "\u05E7\u05D5\u05E1\u05DE\u05D8\u05D9\u05E7\u05D4" },
      { slug: "nails", label: "\u05E6\u05D9\u05E4\u05D5\u05E8\u05E0\u05D9\u05D9\u05DD" },
      { slug: "medical_aesthetics", label: "\u05D0\u05E1\u05EA\u05D8\u05D9\u05E7\u05D4 \u05E8\u05E4\u05D5\u05D0\u05D9\u05EA" }
    ] },
    { slug: "health", label: "\u05D1\u05E8\u05D9\u05D0\u05D5\u05EA \u05D5\u05D8\u05D9\u05E4\u05D5\u05DC", related: ["beauty"], sub: [
      { slug: "clinic", label: "\u05E7\u05DC\u05D9\u05E0\u05D9\u05E7\u05D4 / \u05DE\u05E8\u05E4\u05D0\u05D4" },
      { slug: "complementary", label: "\u05D8\u05D9\u05E4\u05D5\u05DC\u05D9\u05DD \u05DE\u05E9\u05DC\u05D9\u05DE\u05D9\u05DD" },
      { slug: "fitness", label: "\u05DB\u05D5\u05E9\u05E8 \u05D5\u05E1\u05D8\u05D5\u05D3\u05D9\u05D5" }
    ] },
    { slug: "auto", label: "\u05E8\u05DB\u05D1", related: [], sub: [
      { slug: "garage", label: "\u05DE\u05D5\u05E1\u05DA" },
      { slug: "car_accessories", label: "\u05D0\u05D1\u05D6\u05D5\u05E8 \u05E8\u05DB\u05D1" },
      { slug: "car_wash", label: "\u05E9\u05D8\u05D9\u05E4\u05EA \u05E8\u05DB\u05D1" }
    ] },
    { slug: "construction", label: "\u05D1\u05E0\u05D9\u05D9\u05D4, \u05E7\u05D1\u05DC\u05E0\u05D5\u05EA \u05D5\u05EA\u05E2\u05E9\u05D9\u05D9\u05D4", related: ["services"], sub: [
      { slug: "contracting", label: "\u05E7\u05D1\u05DC\u05E0\u05D5\u05EA" },
      { slug: "hvac_electric", label: "\u05DE\u05D9\u05D6\u05D5\u05D2 \u05D0\u05D5\u05D5\u05D9\u05E8 \u05D5\u05D7\u05E9\u05DE\u05DC" },
      { slug: "manufacturing", label: "\u05D9\u05D9\u05E6\u05D5\u05E8 \u05D5\u05EA\u05E2\u05E9\u05D9\u05D9\u05D4" }
    ] },
    { slug: "services", label: "\u05E9\u05D9\u05E8\u05D5\u05EA\u05D9\u05DD \u05DC\u05E2\u05E1\u05E7\u05D9\u05DD", related: ["construction"], sub: [
      { slug: "marketing_digital", label: "\u05E9\u05D9\u05D5\u05D5\u05E7 \u05D5\u05D3\u05D9\u05D2\u05D9\u05D8\u05DC" },
      { slug: "software_web", label: "\u05EA\u05D5\u05DB\u05E0\u05D4 \u05D5\u05D0\u05EA\u05E8\u05D9\u05DD" },
      { slug: "cleaning_maintenance", label: "\u05E0\u05D9\u05E7\u05D9\u05D5\u05DF \u05D5\u05D0\u05D7\u05D6\u05E7\u05D4" },
      { slug: "transport_tourism", label: "\u05D4\u05E1\u05E2\u05D5\u05EA \u05D5\u05EA\u05D9\u05D9\u05E8\u05D5\u05EA" }
    ] },
    { slug: "education_leisure", label: "\u05D7\u05D9\u05E0\u05D5\u05DA \u05D5\u05E4\u05E0\u05D0\u05D9", related: ["health"], sub: [
      { slug: "kindergarten", label: "\u05D2\u05E0\u05D9\u05DD \u05D5\u05E6\u05D4\u05E8\u05D5\u05E0\u05D9\u05DD" },
      { slug: "classes", label: "\u05D7\u05D5\u05D2\u05D9\u05DD" },
      { slug: "leisure", label: "\u05E4\u05E0\u05D0\u05D9 \u05D5\u05E0\u05D5\u05E4\u05E9" }
    ] }
  ],
  flags: [{ slug: "franchise", label: "\u05D6\u05DB\u05D9\u05D9\u05E0\u05D5\u05EA" }],
  regions: [
    { slug: "north", label: "\u05E6\u05E4\u05D5\u05DF", near: ["haifa"] },
    { slug: "haifa", label: "\u05D7\u05D9\u05E4\u05D4 \u05D5\u05D4\u05E7\u05E8\u05D9\u05D5\u05EA", near: ["north", "sharon"] },
    { slug: "sharon", label: "\u05E9\u05E8\u05D5\u05DF", near: ["haifa", "tel_aviv", "center"] },
    { slug: "tel_aviv", label: "\u05EA\u05DC \u05D0\u05D1\u05D9\u05D1", near: ["center", "sharon"] },
    { slug: "center", label: "\u05DE\u05E8\u05DB\u05D6 \u05D5\u05D2\u05D5\u05E9 \u05D3\u05DF", near: ["tel_aviv", "sharon", "shfela"] },
    { slug: "shfela", label: "\u05E9\u05E4\u05DC\u05D4", near: ["center", "jerusalem", "south"] },
    { slug: "jerusalem", label: "\u05D9\u05E8\u05D5\u05E9\u05DC\u05D9\u05DD \u05D5\u05D4\u05E1\u05D1\u05D9\u05D1\u05D4", near: ["shfela"] },
    { slug: "south", label: "\u05D3\u05E8\u05D5\u05DD", near: ["shfela"] },
    { slug: "all", label: "\u05DB\u05DC \u05D4\u05D0\u05E8\u05E5", near: [] }
  ]
};

// supabase/functions/match-suggestions-report/engine.js
var FINALS = { "\u05DA": "\u05DB", "\u05DD": "\u05DE", "\u05DF": "\u05E0", "\u05E3": "\u05E4", "\u05E5": "\u05E6" };
function norm(s) {
  return String(s || "").toLowerCase().replace(/[\u0591-\u05C7]/g, "").replace(/[ךםןףץ]/g, (c) => FINALS[c]).replace(/["'״׳`]/g, "").replace(/([\u05d0-\u05ea])\1+/g, "$1");
}
function tokens(s) {
  return norm(s).replace(/[^\u05d0-\u05eaa-z0-9]+/g, " ").split(" ").filter(Boolean);
}
var SECTORS = [
  { id: "food_general", label: "\u05DE\u05D6\u05D5\u05DF", group: "food", kw: ["\u05DE\u05D6\u05D5\u05DF", "\u05D0\u05D5\u05DB\u05DC"] },
  { id: "restaurant", label: "\u05DE\u05E1\u05E2\u05D3\u05D4 / \u05DE\u05D6\u05D5\u05DF \u05DE\u05D4\u05D9\u05E8", group: "food", kw: ["\u05DE\u05E1\u05E2\u05D3\u05D4", "\u05DE\u05E1\u05E2\u05D3\u05E0\u05D5\u05EA", "\u05DE\u05E1\u05E2\u05D3\u05D5\u05EA", "\u05E9\u05D5\u05D5\u05D0\u05E8\u05DE\u05D4", "\u05E9\u05D5\u05D5\u05E8\u05DE\u05D4", "\u05E9\u05D0\u05D5\u05E8\u05DE\u05D4", "\u05E4\u05DC\u05D0\u05E4\u05DC", "\u05D4\u05DE\u05D1\u05D5\u05E8\u05D2\u05E8", "\u05E4\u05D9\u05E6\u05D4", "\u05E4\u05D9\u05E6\u05E8\u05D9\u05D4", "\u05E1\u05D5\u05E9\u05D9", "\u05D7\u05D5\u05DE\u05D5\u05E1", "\u05D2\u05E8\u05D9\u05DC", "\u05DE\u05D6\u05D5\u05DF \u05DE\u05D4\u05D9\u05E8", "\u05D8\u05D5\u05E8\u05D8\u05D9\u05D4", "\u05DE\u05E7\u05E1\u05D9\u05E7\u05E0\u05D9", "\u05DE\u05E7\u05E1\u05E7\u05E0\u05D9", "\u05DE\u05E7\u05E1\u05E7\u05E0\u05D9\u05EA", "\u05DE\u05E7\u05E1\u05D9\u05E7\u05E0\u05D9\u05EA", "\u05D0\u05D9\u05D8\u05DC\u05E7\u05D9\u05EA", "\u05D0\u05D5\u05DB\u05DC \u05DE\u05D5\u05DB\u05DF", "\u05D4\u05E1\u05E2\u05D3\u05D4", "\u05E7\u05D9\u05D9\u05D8\u05E8\u05D9\u05E0\u05D2"] },
  { id: "cafe", label: "\u05D1\u05D9\u05EA \u05E7\u05E4\u05D4", group: "food", kw: ["\u05D1\u05D9\u05EA \u05E7\u05E4\u05D4", "\u05D1\u05EA\u05D9 \u05E7\u05E4\u05D4", "\u05E7\u05E4\u05D4", "\u05E7\u05D5\u05E0\u05D3\u05D9\u05D8\u05D5\u05E8\u05D9\u05D4"] },
  { id: "bakery", label: "\u05DE\u05D0\u05E4\u05D9\u05D9\u05D4", group: "food", kw: ["\u05DE\u05D0\u05E4\u05D9\u05D4", "\u05DE\u05D0\u05E4\u05D4", "\u05DE\u05D0\u05E4\u05D9\u05DD", "\u05DC\u05D7\u05DD", "\u05D7\u05DC\u05D5\u05EA", "\u05E2\u05D5\u05D2\u05D5\u05EA", "\u05D1\u05D9\u05EA \u05DE\u05D0\u05E4\u05D4"] },
  { id: "catering", label: "\u05D4\u05E1\u05E2\u05D3\u05D4 / \u05E7\u05D9\u05D9\u05D8\u05E8\u05D9\u05E0\u05D2", group: "food", kw: ["\u05D4\u05E1\u05E2\u05D3\u05D4", "\u05E7\u05D9\u05D9\u05D8\u05E8\u05D9\u05E0\u05D2", "\u05E9\u05D9\u05E8\u05D5\u05EA\u05D9 \u05D4\u05E1\u05E2\u05D3\u05D4"] },
  { id: "food_prod", label: "\u05D9\u05D9\u05E6\u05D5\u05E8 \u05DE\u05D6\u05D5\u05DF", group: "food", kw: ["\u05D9\u05D9\u05E6\u05D5\u05E8 \u05DE\u05D6\u05D5\u05DF", "\u05D9\u05E6\u05D5\u05E8 \u05DE\u05D6\u05D5\u05DF", "\u05DE\u05E4\u05E2\u05DC \u05DE\u05D6\u05D5\u05DF", "\u05DE\u05D0\u05E4\u05D4 \u05EA\u05E2\u05E9\u05D9\u05D9\u05EA\u05D9"] },
  { id: "pub", label: "\u05E4\u05D0\u05D1 / \u05D1\u05E8", group: "food", kw: ["\u05E4\u05D0\u05D1", "\u05D1\u05E8", "\u05D1\u05D9\u05E1\u05D8\u05E8\u05D5", "\u05DE\u05D5\u05E2\u05D3\u05D5\u05DF \u05DC\u05D9\u05DC\u05D4"] },
  { id: "grocery", label: "\u05E1\u05D5\u05E4\u05E8\u05DE\u05E8\u05E7\u05D8 / \u05DE\u05DB\u05D5\u05DC\u05EA", group: "retail_food", kw: ["\u05E1\u05D5\u05E4\u05E8\u05DE\u05E8\u05E7\u05D8", "\u05E1\u05D5\u05E4\u05E8 \u05DE\u05E8\u05E7\u05D8", "\u05E1\u05D5\u05E4\u05DE\u05E8\u05E7\u05D8", "\u05E1\u05D5\u05E4\u05E8", "\u05DE\u05D9\u05E0\u05D9\u05DE\u05E8\u05E7\u05D8", "\u05DE\u05DB\u05D5\u05DC\u05EA", "\u05DE\u05E8\u05DB\u05D5\u05DC", "\u05E7\u05DE\u05E2\u05D5\u05E0\u05D0\u05D5\u05EA \u05DE\u05D6\u05D5\u05DF", "\u05E7\u05DE\u05D0\u05D5\u05E0\u05D0\u05D5\u05EA \u05DE\u05D6\u05D5\u05DF", "\u05D8\u05D5\u05D8\u05D5", "\u05DC\u05D5\u05D8\u05D5", "\u05E7\u05D9\u05D5\u05E1\u05E7", "\u05E4\u05D9\u05E6\u05D5\u05E6\u05D9\u05D4", "\u05DE\u05E8\u05E7\u05D8"] },
  { id: "produce", label: "\u05E4\u05D9\u05E8\u05D5\u05EA \u05D5\u05D9\u05E8\u05E7\u05D5\u05EA", group: "retail_food", kw: ["\u05D9\u05E8\u05E7\u05D5\u05EA", "\u05E4\u05D9\u05E8\u05D5\u05EA", "\u05D9\u05E8\u05E7\u05DF", "\u05D9\u05E8\u05E7\u05E0\u05D9\u05D4"] },
  { id: "fashion", label: "\u05D0\u05D5\u05E4\u05E0\u05D4 / \u05D1\u05D9\u05D2\u05D5\u05D3", group: "retail", kw: ["\u05D1\u05D9\u05D2\u05D5\u05D3", "\u05D4\u05DC\u05D1\u05E9\u05D4", "\u05D0\u05D5\u05E4\u05E0\u05D4", "\u05D1\u05D5\u05D8\u05D9\u05E7", "\u05D1\u05D2\u05D3\u05D9\u05DD", "\u05E0\u05E2\u05DC\u05D9\u05D9\u05DD"] },
  { id: "retail", label: "\u05D7\u05E0\u05D5\u05EA / \u05DE\u05E1\u05D7\u05E8 \u05E7\u05DE\u05E2\u05D5\u05E0\u05D0\u05D9", group: "retail", kw: ["\u05D7\u05E0\u05D5\u05EA", "\u05D7\u05E0\u05D5\u05D9\u05D5\u05EA", "\u05E7\u05DE\u05E2\u05D5\u05E0\u05D0\u05D5\u05EA", "\u05E6\u05E2\u05E6\u05D5\u05E2\u05D9\u05DD", "\u05DE\u05EA\u05E0\u05D5\u05EA", "\u05D0\u05E7\u05E1\u05E1\u05D5\u05E8\u05D9\u05D6"] },
  { id: "building_supply", label: "\u05D7\u05D5\u05DE\u05E8\u05D9 \u05D1\u05E0\u05D9\u05D9\u05DF / \u05D7\u05E9\u05DE\u05DC", group: "trade", kw: ["\u05D7\u05D5\u05DE\u05E8\u05D9 \u05D1\u05E0\u05D9\u05DF", "\u05D7\u05D5\u05DE\u05E8\u05D9 \u05D1\u05E0\u05D9\u05D4", "\u05E6\u05D5\u05E8\u05DB\u05D9 \u05D7\u05E9\u05DE\u05DC", "\u05E6\u05E8\u05DB\u05D9 \u05D7\u05E9\u05DE\u05DC", "\u05D0\u05D9\u05E0\u05E1\u05D8\u05DC\u05E6\u05D9\u05D4", "\u05DB\u05DC\u05D9 \u05E2\u05D1\u05D5\u05D3\u05D4"] },
  { id: "import", label: "\u05D9\u05D9\u05D1\u05D5\u05D0 / \u05E1\u05D9\u05D8\u05D5\u05E0\u05D0\u05D5\u05EA / \u05D4\u05E4\u05E6\u05D4", group: "trade", kw: ["\u05D9\u05D1\u05D5\u05D0", "\u05D9\u05D9\u05D1\u05D5\u05D0", "\u05D9\u05D1\u05D5\u05D0\u05DF", "\u05E1\u05D9\u05D8\u05D5\u05E0\u05D0\u05D5\u05EA", "\u05E1\u05D9\u05D8\u05D5\u05E0\u05D0\u05D9", "\u05D4\u05E4\u05E6\u05D4", "\u05DE\u05E4\u05D9\u05E5", "\u05E9\u05D9\u05D5\u05D5\u05E7 \u05D5\u05D4\u05E4\u05E6\u05D4"] },
  { id: "ecommerce", label: "\u05DE\u05E1\u05D7\u05E8 \u05D0\u05D5\u05E0\u05DC\u05D9\u05D9\u05DF", group: "tech", kw: ["\u05DE\u05E1\u05D7\u05E8 \u05D0\u05DC\u05E7\u05D8\u05E8\u05D5\u05E0\u05D9", "\u05D0\u05D9\u05E7\u05D5\u05DE\u05E8\u05E1", "ecommerce", "commerce", "ebay", "\u05D0\u05D9\u05D1\u05D9\u05D9", "\u05D0\u05DE\u05D6\u05D5\u05DF", "amazon", "shopify", "\u05E9\u05D5\u05E4\u05D9\u05E4\u05D9\u05D9", "\u05D7\u05E0\u05D5\u05EA \u05D0\u05D9\u05E0\u05D8\u05E8\u05E0\u05D8\u05D9\u05EA", "\u05D7\u05E0\u05D5\u05D9\u05D5\u05EA \u05D0\u05D9\u05E0\u05D8\u05E8\u05E0\u05D8\u05D9\u05D5\u05EA", "\u05D7\u05E0\u05D5\u05EA \u05D0\u05D5\u05E0\u05DC\u05D9\u05D9\u05DF", "\u05D7\u05E0\u05D5\u05EA \u05D5\u05D9\u05E8\u05D8\u05D5\u05D0\u05DC\u05D9\u05EA", "\u05DE\u05DB\u05D9\u05E8\u05D5\u05EA \u05D0\u05D5\u05E0\u05DC\u05D9\u05D9\u05DF", "\u05DE\u05DB\u05D9\u05E8\u05D4 \u05D0\u05D5\u05E0\u05DC\u05D9\u05D9\u05DF"] },
  { id: "factory", label: "\u05DE\u05E4\u05E2\u05DC / \u05D9\u05D9\u05E6\u05D5\u05E8", group: "industry", kw: ["\u05DE\u05E4\u05E2\u05DC", "\u05DE\u05E4\u05E2\u05DC\u05D9\u05DD", "\u05D9\u05E6\u05D5\u05E8", "\u05D9\u05D9\u05E6\u05D5\u05E8", "\u05D9\u05E6\u05E8\u05DF", "\u05EA\u05E2\u05E9\u05D9\u05D4", "\u05EA\u05E2\u05E9\u05D9\u05D9\u05EA\u05D9", "\u05E0\u05D2\u05E8\u05D9\u05D4", "\u05DE\u05E1\u05D2\u05E8\u05D9\u05D4", "\u05D4\u05E8\u05DE\u05D4", "\u05D0\u05DC\u05D5\u05DE\u05D9\u05E0\u05D9\u05D5\u05DD", "\u05E2\u05D9\u05D1\u05D5\u05D3 \u05E9\u05D1\u05D1\u05D9", "cnc"] },
  { id: "transport", label: "\u05D4\u05E1\u05E2\u05D5\u05EA / \u05EA\u05D7\u05D1\u05D5\u05E8\u05D4", group: "transport", kw: ["\u05D4\u05E1\u05E2\u05D5\u05EA", "\u05D4\u05D9\u05E1\u05E2\u05D9\u05DD", "\u05D0\u05D5\u05D8\u05D5\u05D1\u05D5\u05E1\u05D9\u05DD", "\u05D0\u05D5\u05D8\u05D5\u05D1\u05D5\u05E1", "\u05DE\u05D9\u05E0\u05D9\u05D1\u05D5\u05E1\u05D9\u05DD", "\u05DE\u05D9\u05E0\u05D9\u05D1\u05D5\u05E1", "\u05EA\u05D7\u05D1\u05D5\u05E8\u05D4", "\u05DE\u05D5\u05E0\u05D9\u05D5\u05EA", "\u05DE\u05D5\u05E0\u05D9\u05EA", "\u05D4\u05D5\u05D1\u05DC\u05D5\u05EA", "\u05E9\u05DC\u05D9\u05D7\u05D5\u05D9\u05D5\u05EA", "\u05DC\u05D5\u05D2\u05D9\u05E1\u05D8\u05D9\u05E7\u05D4"] },
  { id: "maintenance", label: "\u05D0\u05D7\u05D6\u05E7\u05EA \u05DE\u05D1\u05E0\u05D9\u05DD / \u05E0\u05D9\u05D4\u05D5\u05DC \u05D5\u05E2\u05D3\u05D9 \u05D1\u05EA\u05D9\u05DD", group: "services", kw: ["\u05D0\u05D7\u05D6\u05E7\u05EA \u05DE\u05D1\u05E0\u05D9\u05DD", "\u05D0\u05D7\u05D6\u05E7\u05D5\u05EA", "\u05D0\u05D7\u05D6\u05E7\u05D4", "\u05E0\u05D9\u05D4\u05D5\u05DC \u05DE\u05D1\u05E0\u05D9\u05DD", "\u05D5\u05E2\u05D3\u05D9 \u05D1\u05EA\u05D9\u05DD", "\u05D5\u05E2\u05D3 \u05D1\u05D9\u05EA", "\u05E0\u05D9\u05D4\u05D5\u05DC \u05E0\u05DB\u05E1\u05D9\u05DD", "\u05E0\u05D9\u05D4\u05D5\u05DC \u05D1\u05E0\u05D9\u05E0\u05D9\u05DD"] },
  { id: "construction", label: "\u05D1\u05E0\u05D9\u05D9\u05D4 / \u05E7\u05D1\u05DC\u05E0\u05D5\u05EA", group: "build", kw: ["\u05E7\u05D1\u05DC\u05DF", "\u05E7\u05D1\u05DC\u05E0\u05D5\u05EA", "\u05D7\u05D1\u05E8\u05EA \u05D1\u05E0\u05D9\u05D4", "\u05D1\u05E0\u05D9\u05D4", "\u05D1\u05E0\u05D9\u05D9\u05D4", "\u05D21", "\u05D22", "\u05E1\u05D9\u05D5\u05D5\u05D2 \u05E7\u05D1\u05DC\u05E0\u05D9", "\u05E9\u05D9\u05E4\u05D5\u05E6\u05D9\u05DD", "\u05DE\u05EA\u05D5\u05E2\u05E9\u05EA"] },
  { id: "engineering", label: "\u05D4\u05E0\u05D3\u05E1\u05D4", group: "build", kw: ["\u05D4\u05E0\u05D3\u05E1\u05D4", "\u05D4\u05E0\u05D3\u05E1\u05D9", "\u05DE\u05D4\u05E0\u05D3\u05E1", "\u05EA\u05DB\u05E0\u05D5\u05DF \u05E7\u05D5\u05E0\u05E1\u05D8\u05E8\u05D5\u05E7\u05E6\u05D9\u05D4"] },
  { id: "kids", label: "\u05D9\u05DC\u05D3\u05D9\u05DD / \u05E4\u05E0\u05D0\u05D9 / \u05DE\u05E9\u05D7\u05E7\u05D9\u05D9\u05D4", group: "leisure", kw: ["\u05DE\u05E9\u05D7\u05E7\u05D9\u05D4", "\u05DE\u05E9\u05D7\u05E7\u05D9\u05D5\u05EA", "\u05DE\u05D9\u05E9\u05D7\u05E7\u05D9\u05D5\u05EA", "\u05D9\u05DC\u05D3\u05D9\u05DD", "\u05E0\u05D5\u05E2\u05E8", "\u05E6\u05D4\u05E8\u05D5\u05DF", "\u05D7\u05D5\u05D2\u05D9\u05DD", "\u05E0\u05D9\u05E0\u05D2\u05D4", "\u05D8\u05D9\u05E4\u05D5\u05E1", "\u05D9\u05DE\u05D9 \u05D4\u05D5\u05DC\u05D3\u05EA", "\u05DE\u05E8\u05DB\u05D6 \u05D0\u05EA\u05D2\u05E8\u05D9", "\u05D0\u05EA\u05D2\u05E8\u05D9\u05DD"] },
  { id: "sport", label: "\u05E1\u05E4\u05D5\u05E8\u05D8 / \u05D0\u05D5\u05E4\u05E0\u05D9\u05D9\u05DD", group: "leisure", kw: ["\u05E1\u05E4\u05D5\u05E8\u05D8", "\u05D0\u05D5\u05E4\u05E0\u05D9\u05D9\u05DD", "\u05D0\u05D5\u05E4\u05E0\u05D9\u05DD", "\u05E8\u05DB\u05D9\u05D1\u05D4", "\u05DB\u05D5\u05E9\u05E8", "\u05E1\u05D8\u05D5\u05D3\u05D9\u05D5"] },
  { id: "beauty", label: "\u05D9\u05D5\u05E4\u05D9 / \u05D0\u05E1\u05EA\u05D8\u05D9\u05E7\u05D4", group: "health", kw: ["\u05D0\u05E1\u05EA\u05D8\u05D9\u05E7\u05D4", "\u05E7\u05D5\u05E1\u05DE\u05D8\u05D9\u05E7\u05D4", "\u05DE\u05E1\u05E4\u05E8\u05D4", "\u05D9\u05D5\u05E4\u05D9", "\u05E6\u05D9\u05E4\u05D5\u05E8\u05E0\u05D9\u05D9\u05DD", "\u05D4\u05D6\u05E2\u05EA \u05D9\u05EA\u05E8", "\u05E8\u05E4\u05D5\u05D0\u05D4 \u05D0\u05E1\u05EA\u05D8\u05D9\u05EA", "\u05E7\u05DC\u05D9\u05E0\u05D9\u05E7\u05D4"] },
  { id: "medical", label: "\u05E8\u05E4\u05D5\u05D0\u05D4 / \u05D1\u05E8\u05D9\u05D0\u05D5\u05EA", group: "health", kw: ["\u05E8\u05E4\u05D5\u05D0\u05D4", "\u05DE\u05E8\u05E4\u05D0\u05D4", "\u05D0\u05DE\u05D1\u05D5\u05DC\u05E0\u05E1", "\u05D7\u05D9\u05E8\u05D5\u05DD", "\u05D4\u05D9\u05D3\u05E8\u05D5\u05EA\u05E8\u05E4\u05D9\u05D4", "\u05D8\u05D9\u05E4\u05D5\u05DC\u05D9\u05DD \u05D1\u05DE\u05D9\u05DD"] },
  { id: "hotel", label: "\u05DE\u05DC\u05D5\u05DF / \u05D0\u05D9\u05E8\u05D5\u05D7", group: "hospitality", kw: ["\u05DE\u05DC\u05D5\u05DF", "\u05DE\u05DC\u05D5\u05E0\u05D5\u05EA", "\u05E6\u05D9\u05DE\u05E8", "\u05E6\u05D9\u05DE\u05E8\u05D9\u05DD", "\u05D0\u05D9\u05E8\u05D5\u05D7", "\u05D0\u05DB\u05E1\u05E0\u05D9\u05D4", "\u05D4\u05D5\u05E1\u05D8\u05DC"] },
  { id: "events", label: "\u05D0\u05D9\u05E8\u05D5\u05E2\u05D9\u05DD / \u05D4\u05E4\u05E7\u05D5\u05EA", group: "hospitality", kw: ["\u05D0\u05D5\u05DC\u05DD \u05D0\u05D9\u05E8\u05D5\u05E2\u05D9\u05DD", "\u05D2\u05DF \u05D0\u05D9\u05E8\u05D5\u05E2\u05D9\u05DD", "\u05D4\u05E4\u05E7\u05D5\u05EA \u05D0\u05D9\u05E8\u05D5\u05E2\u05D9\u05DD", "\u05D4\u05E4\u05E7\u05EA \u05D0\u05D9\u05E8\u05D5\u05E2\u05D9\u05DD"] },
  { id: "laundry", label: "\u05DE\u05DB\u05D1\u05E1\u05D4", group: "services", kw: ["\u05DE\u05DB\u05D1\u05E1\u05D4", "\u05DE\u05DB\u05D1\u05E1\u05D5\u05EA", "\u05E0\u05D9\u05E7\u05D5\u05D9 \u05D9\u05D1\u05E9"] },
  { id: "judaica", label: "\u05D9\u05D5\u05D3\u05D0\u05D9\u05E7\u05D4", group: "industry", kw: ["\u05D9\u05D5\u05D3\u05D0\u05D9\u05E7\u05D4", "\u05E9\u05D5\u05E4\u05E8\u05D5\u05EA", "\u05E9\u05D5\u05E4\u05E8"] },
  { id: "tv_tech", label: "\u05D8\u05DB\u05E0\u05D5\u05DC\u05D5\u05D2\u05D9\u05D4 / \u05D0\u05DC\u05E7\u05D8\u05E8\u05D5\u05E0\u05D9\u05E7\u05D4", group: "tech", kw: ["\u05D8\u05DC\u05D5\u05D9\u05D6\u05D9\u05D4", "\u05D8\u05DC\u05D5\u05D5\u05D9\u05D6\u05D9\u05D4", "\u05DE\u05EA\u05E7\u05E0\u05D9 \u05D8\u05DC\u05D5\u05D9\u05D6\u05D9\u05D4", "\u05D0\u05DC\u05E7\u05D8\u05E8\u05D5\u05E0\u05D9\u05E7\u05D4", "\u05DE\u05D7\u05E9\u05D1\u05D9\u05DD", "\u05E1\u05DC\u05D5\u05DC\u05E8", "\u05D4\u05D9\u05D9\u05D8\u05E7", "\u05EA\u05D5\u05DB\u05E0\u05D4", "\u05D3\u05D9\u05D2\u05D9\u05D8\u05DC"] }
];
var SECTOR_BY_ID = Object.fromEntries(SECTORS.map((s) => [s.id, s]));
var WEAK_KW = new Set(["\u05DC\u05D5\u05D2\u05D9\u05E1\u05D8\u05D9\u05E7\u05D4", "\u05D9\u05E6\u05D5\u05E8", "\u05D9\u05D9\u05E6\u05D5\u05E8", "\u05E7\u05DE\u05E2\u05D5\u05E0\u05D0\u05D5\u05EA", "\u05DE\u05D0\u05E4\u05D9\u05DD", "\u05E2\u05D5\u05D2\u05D5\u05EA", "\u05D1\u05E8", "\u05E1\u05D5\u05E4\u05E8", "\u05E7\u05E4\u05D4", "\u05D7\u05E0\u05D5\u05EA", "\u05D7\u05E0\u05D5\u05D9\u05D5\u05EA", "\u05DE\u05E8\u05E7\u05D8", "\u05D9\u05DC\u05D3\u05D9\u05DD", "\u05E0\u05D5\u05E2\u05E8", "\u05D0\u05D7\u05D6\u05E7\u05D4", "\u05D0\u05D7\u05D6\u05E7\u05D5\u05EA", "\u05E4\u05DC\u05D8\u05E4\u05D5\u05E8\u05DE\u05D4", "\u05D3\u05D9\u05D2\u05D9\u05D8\u05DC", "\u05D3\u05D9\u05D2\u05D9\u05D8\u05DC\u05D9", "\u05D0\u05D9\u05E0\u05D8\u05E8\u05E0\u05D8", "\u05D4\u05E8\u05DE\u05D4", "\u05D0\u05D9\u05E8\u05D5\u05E2\u05D9\u05DD", "\u05D6\u05DB\u05D9\u05D9\u05E0\u05D5\u05EA", "\u05DE\u05EA\u05E0\u05D5\u05EA", "\u05DC\u05D7\u05DD", "\u05D8\u05D9\u05E4\u05D5\u05E1", "\u05E1\u05D8\u05D5\u05D3\u05D9\u05D5", "\u05DB\u05D5\u05E9\u05E8", "\u05D0\u05D9\u05E8\u05D5\u05D7", "\u05DE\u05D5\u05E0\u05D9\u05EA", "\u05D0\u05D5\u05D8\u05D5\u05D1\u05D5\u05E1"].map(norm));
var REGIONS = {
  north: { label: "\u05E6\u05E4\u05D5\u05DF", cities: ["\u05DB\u05E8\u05DE\u05D9\u05D0\u05DC", "\u05E0\u05D4\u05E8\u05D9\u05D4", "\u05E2\u05DB\u05D5", "\u05E6\u05E4\u05EA", "\u05D8\u05D1\u05E8\u05D9\u05D4", "\u05E2\u05E4\u05D5\u05DC\u05D4", "\u05E0\u05E6\u05E8\u05EA", "\u05E0\u05D5\u05E3 \u05D4\u05D2\u05DC\u05D9\u05DC", "\u05E7\u05E8\u05D9\u05EA \u05E9\u05DE\u05D5\u05E0\u05D4", "\u05DE\u05E2\u05DC\u05D5\u05EA", "\u05D8\u05DE\u05E8\u05D4", "\u05E1\u05DB\u05E0\u05D9\u05DF", "\u05E9\u05E4\u05E8\u05E2\u05DD", "\u05DE\u05D2\u05D3\u05DC \u05D4\u05E2\u05DE\u05E7", "\u05D9\u05E7\u05E0\u05E2\u05DD", "\u05D1\u05D9\u05EA \u05E9\u05D0\u05DF", "\u05E7\u05E6\u05E8\u05D9\u05DF", "\u05D2\u05DC\u05D9\u05DC", "\u05E2\u05DE\u05D9\u05E2\u05D3", "\u05E8\u05D0\u05E9 \u05E4\u05D9\u05E0\u05D4", "\u05D3\u05DC\u05D9\u05D9\u05EA \u05D0\u05DC \u05DB\u05E8\u05DE\u05DC", "\u05D3\u05D9\u05E8 \u05D0\u05DC \u05D0\u05E1\u05D3", "\u05D2\u05DC\u05D1\u05D5\u05E2", "\u05E2\u05DE\u05E7 \u05D9\u05D6\u05E8\u05E2\u05D0\u05DC"] },
  haifa: { label: "\u05D7\u05D9\u05E4\u05D4 \u05D5\u05D4\u05E7\u05E8\u05D9\u05D5\u05EA", cities: ["\u05D7\u05D9\u05E4\u05D4", "\u05E7\u05E8\u05D9\u05EA \u05D0\u05EA\u05D0", "\u05E7\u05E8\u05D9\u05EA \u05D1\u05D9\u05D0\u05DC\u05D9\u05E7", "\u05E7\u05E8\u05D9\u05EA \u05DE\u05D5\u05E6\u05E7\u05D9\u05DF", "\u05E7\u05E8\u05D9\u05EA \u05D9\u05DD", "\u05E0\u05E9\u05E8", "\u05D8\u05D9\u05E8\u05EA \u05DB\u05E8\u05DE\u05DC", "\u05D6\u05DB\u05E8\u05D5\u05DF \u05D9\u05E2\u05E7\u05D1", "\u05D7\u05D3\u05E8\u05D4", "\u05E2\u05EA\u05DC\u05D9\u05EA", "\u05D3\u05D5\u05E8", "\u05E4\u05E8\u05D3\u05E1 \u05D7\u05E0\u05D4", "\u05DB\u05E8\u05DB\u05D5\u05E8", "\u05D1\u05E0\u05D9\u05DE\u05D9\u05E0\u05D4", "\u05D0\u05D5\u05E8 \u05E2\u05E7\u05D9\u05D1\u05D0", "\u05E7\u05D9\u05E1\u05E8\u05D9\u05D4"] },
  sharon: { label: "\u05E9\u05E8\u05D5\u05DF", cities: ["\u05E0\u05EA\u05E0\u05D9\u05D4", "\u05DB\u05E4\u05E8 \u05D9\u05D5\u05E0\u05D4", "\u05DB\u05E4\u05E8 \u05E1\u05D1\u05D0", "\u05E8\u05E2\u05E0\u05E0\u05D4", "\u05D4\u05D5\u05D3 \u05D4\u05E9\u05E8\u05D5\u05DF", "\u05D4\u05E8\u05E6\u05DC\u05D9\u05D4", "\u05E8\u05DE\u05EA \u05D4\u05E9\u05E8\u05D5\u05DF", "\u05D8\u05D9\u05D9\u05D1\u05D4", "\u05D8\u05D9\u05E8\u05D4", "\u05E7\u05DC\u05E0\u05E1\u05D5\u05D5\u05D4", "\u05D0\u05D1\u05DF \u05D9\u05D4\u05D5\u05D3\u05D4", "\u05DB\u05D5\u05DB\u05D1 \u05D9\u05D0\u05D9\u05E8", "\u05E6\u05D5\u05E8 \u05D9\u05D2\u05D0\u05DC", "\u05E6\u05D5\u05E8\u05DF", "\u05E7\u05D3\u05D9\u05DE\u05D4", "\u05EA\u05DC \u05DE\u05D5\u05E0\u05D3", "\u05D2\u05DC\u05D9\u05DC \u05D9\u05DD", "\u05E9\u05E8\u05D5\u05DF", "\u05D2\u05E0\u05D9 \u05EA\u05E7\u05D5\u05D5\u05D4"] },
  center: { label: "\u05DE\u05E8\u05DB\u05D6 / \u05D2\u05D5\u05E9 \u05D3\u05DF", cities: ["\u05EA\u05DC \u05D0\u05D1\u05D9\u05D1", "\u05D9\u05E4\u05D5", "\u05E8\u05DE\u05EA \u05D2\u05DF", "\u05D2\u05D1\u05E2\u05EA\u05D9\u05D9\u05DD", "\u05D1\u05E0\u05D9 \u05D1\u05E8\u05E7", "\u05E4\u05EA\u05D7 \u05EA\u05E7\u05D5\u05D5\u05D4", "\u05E4\u05EA\u05D7 \u05EA\u05E7\u05D5\u05D4", "\u05D7\u05D5\u05DC\u05D5\u05DF", "\u05D1\u05EA \u05D9\u05DD", "\u05E7\u05E8\u05D9\u05EA \u05D0\u05D5\u05E0\u05D5", "\u05D0\u05D5\u05E8 \u05D9\u05D4\u05D5\u05D3\u05D4", "\u05D9\u05D4\u05D5\u05D3", "\u05D2\u05D1\u05E2\u05EA \u05E9\u05DE\u05D5\u05D0\u05DC", "\u05E8\u05D0\u05E9 \u05D4\u05E2\u05D9\u05DF", "\u05D0\u05DC\u05E2\u05D3", "\u05DB\u05E4\u05E8 \u05E7\u05D0\u05E1\u05DD", "\u05E1\u05D1\u05D9\u05D5\u05DF", "\u05D2\u05D5\u05E9 \u05D3\u05DF", "\u05DE\u05E8\u05DB\u05D6", "\u05DE\u05E8\u05DB\u05D6 \u05D4\u05D0\u05E8\u05E5", "\u05E4\u05DC\u05D5\u05E8\u05E0\u05D8\u05D9\u05DF", "\u05D2\u05E0\u05D9 \u05EA\u05E7\u05D5\u05D4", "\u05D2\u05DC\u05D2\u05D5\u05DC\u05D9\u05D4", "\u05E9\u05D5\u05D4\u05DD"] },
  shfela: { label: "\u05E9\u05E4\u05DC\u05D4", cities: ["\u05E8\u05D0\u05E9\u05D5\u05DF \u05DC\u05E6\u05D9\u05D5\u05DF", "\u05E8\u05D0\u05E9\u05DC\u05E6", "\u05E8\u05D0\u05E9\u05DC", "\u05E8\u05D7\u05D5\u05D1\u05D5\u05EA", "\u05E0\u05E1 \u05E6\u05D9\u05D5\u05E0\u05D4", "\u05D9\u05D1\u05E0\u05D4", "\u05E8\u05DE\u05DC\u05D4", "\u05DC\u05D5\u05D3", "\u05DE\u05D5\u05D3\u05D9\u05E2\u05D9\u05DF", "\u05D1\u05D0\u05E8 \u05D9\u05E2\u05E7\u05D1", "\u05D2\u05D3\u05E8\u05D4", "\u05DE\u05D6\u05DB\u05E8\u05EA \u05D1\u05EA\u05D9\u05D4", "\u05E7\u05E8\u05D9\u05EA \u05E2\u05E7\u05E8\u05D5\u05DF", "\u05D2\u05DF \u05D9\u05D1\u05E0\u05D4", "\u05D1\u05E0\u05D9 \u05D3\u05E8\u05D5\u05E8", "\u05E9\u05E4\u05DC\u05D4", "\u05DE\u05DB\u05D1\u05D9\u05DD", "\u05E8\u05E2\u05D5\u05EA", "\u05DE\u05D1\u05E9\u05E8\u05EA", "\u05D1\u05D9\u05EA \u05E9\u05DE\u05E9"] },
  jerusalem: { label: "\u05D9\u05E8\u05D5\u05E9\u05DC\u05D9\u05DD \u05D5\u05D4\u05E1\u05D1\u05D9\u05D1\u05D4", cities: ["\u05D9\u05E8\u05D5\u05E9\u05DC\u05D9\u05DD", "\u05DE\u05D1\u05E9\u05E8\u05EA \u05E6\u05D9\u05D5\u05DF", "\u05D1\u05D9\u05EA \u05E9\u05DE\u05E9", "\u05DE\u05E2\u05DC\u05D4 \u05D0\u05D3\u05D5\u05DE\u05D9\u05DD", "\u05D0\u05E4\u05E8\u05EA", "efrat", "\u05D2\u05D1\u05E2\u05EA \u05D6\u05D0\u05D1", "\u05D1\u05D9\u05EA\u05E8 \u05E2\u05D9\u05DC\u05D9\u05EA", "\u05DE\u05D5\u05D3\u05D9\u05E2\u05D9\u05DF \u05E2\u05D9\u05DC\u05D9\u05EA", "\u05D2\u05D9\u05DC\u05D4"] },
  south: { label: "\u05D3\u05E8\u05D5\u05DD", cities: ["\u05D1\u05D0\u05E8 \u05E9\u05D1\u05E2", "\u05D0\u05E9\u05D3\u05D5\u05D3", "\u05D0\u05E9\u05E7\u05DC\u05D5\u05DF", "\u05E7\u05E8\u05D9\u05EA \u05D2\u05EA", "\u05E7\u05E8\u05D9\u05EA \u05DE\u05DC\u05D0\u05DB\u05D9", "\u05E9\u05D3\u05E8\u05D5\u05EA", "\u05E0\u05EA\u05D9\u05D1\u05D5\u05EA", "\u05D0\u05D5\u05E4\u05E7\u05D9\u05DD", "\u05D3\u05D9\u05DE\u05D5\u05E0\u05D4", "\u05E2\u05E8\u05D3", "\u05D0\u05D9\u05DC\u05EA", "\u05E8\u05D4\u05D8", "\u05DC\u05D4\u05D1\u05D9\u05DD", "\u05E2\u05D5\u05DE\u05E8", "\u05DE\u05D9\u05EA\u05E8", "\u05D3\u05E8\u05D5\u05DD", "\u05E0\u05D2\u05D1"] }
};
var CITY_WORDS = new Set(Object.values(REGIONS).flatMap((r) => r.cities.flatMap((c) => tokens(c))));
function regionOf(text) {
  const t = " " + tokens(text).join(" ") + " ";
  if (!t.trim()) return null;
  let best = null;
  for (const [rid, r] of Object.entries(REGIONS)) {
    for (const c of r.cities) {
      const nc = " " + tokens(c).join(" ") + " ";
      if (t.includes(nc) || t.includes(" \u05D1" + nc.trim() + " ") || t.includes(" \u05D4" + nc.trim() + " ")) {
        if (!best || nc.length > best.len) best = { region: rid, city: c, len: nc.length };
      }
    }
  }
  return best;
}
var GENERIC_NAME_WORDS = new Set(tokens("\u05D1\u05EA\u05D7\u05D5\u05DE \u05D1\u05EA\u05D7\u05D5\u05DD \u05DE\u05E1\u05D7\u05E8 \u05D4\u05DE\u05E1\u05D7\u05E8 \u05EA\u05E2\u05E9\u05D9\u05D5\u05EA \u05D9\u05D6\u05DE\u05D5\u05EA \u05DE\u05D5\u05E6\u05E8\u05D9 \u05D5\u05DE\u05D5\u05E6\u05E8\u05D9 \u05D1\u05D9\u05EA \u05DE\u05DC\u05D5\u05DF \u05DC\u05DE\u05DB\u05D9\u05E8\u05D4 \u05DE\u05E1\u05E4\u05E8\u05D4 \u05DE\u05E1\u05E4\u05E8\u05EA \u05D7\u05E0\u05D5\u05EA \u05E4\u05D9\u05E0\u05EA \u05E2\u05E1\u05E7 \u05D7\u05D1\u05E8\u05D4 \u05D7\u05D1\u05E8\u05EA \u05D1\u05E2\u05DE \u05D1\u05E2 \u05DE ltd \u05DE\u05E1\u05E2\u05D3\u05D4 \u05DE\u05E1\u05E2\u05D3\u05EA \u05D7\u05E0\u05D5\u05EA \u05E1\u05E0\u05D9\u05E3 \u05E8\u05E9\u05EA \u05E7\u05D1\u05D5\u05E6\u05EA \u05E7\u05D1\u05D5\u05E6\u05D4 \u05DE\u05E8\u05DB\u05D6 \u05E9\u05D9\u05E8\u05D5\u05EA\u05D9 \u05E9\u05D9\u05E8\u05D5\u05EA\u05D9\u05DD \u05E0\u05D9\u05D4\u05D5\u05DC \u05D9\u05D9\u05D1\u05D5\u05D0 \u05D9\u05D1\u05D5\u05D0 \u05E9\u05D9\u05D5\u05D5\u05E7 \u05DE\u05E4\u05E2\u05DC \u05D9\u05E9\u05E8\u05D0\u05DC \u05D4\u05E7\u05D5 \u05D4\u05D7\u05D3\u05E9 \u05D1\u05D9\u05EA \u05E9\u05DC \u05D0\u05EA \u05E2\u05DD \u05EA\u05DC \u05D0\u05D1\u05D9\u05D1 \u05D9\u05E8\u05D5\u05E9\u05DC\u05D9\u05DD \u05D7\u05D9\u05E4\u05D4 \u05D3\u05DE\u05D5").concat(SECTORS.flatMap((s) => s.kw.flatMap((k) => tokens(k)))));
var STOP = new Set(tokens("\u05E9\u05DC \u05E2\u05DD \u05D0\u05EA \u05D2\u05DD \u05DC\u05D0 \u05DB\u05DF \u05D6\u05D4 \u05D6\u05D5 \u05D0\u05E0\u05D9 \u05D4\u05D5\u05D0 \u05D4\u05D9\u05D0 \u05D9\u05E9 \u05D0\u05D9\u05DF \u05E2\u05DC \u05D0\u05DC \u05DB\u05DC \u05D0\u05D5 \u05D0\u05DD \u05E8\u05E7 \u05DB\u05D9 \u05DE\u05D4 \u05E2\u05E1\u05E7 \u05E7\u05D5\u05E0\u05D4 \u05DE\u05D7\u05E4\u05E9 \u05DE\u05D7\u05E4\u05E9\u05EA \u05E8\u05D5\u05E6\u05D4 \u05E8\u05D5\u05E6\u05D9\u05DD \u05DE\u05EA\u05E2\u05E0\u05D9\u05D9\u05DF \u05DE\u05EA\u05E2\u05E0\u05D9\u05DF \u05DE\u05E2\u05D5\u05E0\u05D9\u05DF \u05DE\u05E2\u05D5\u05E0\u05D9\u05D9\u05DF \u05E0\u05D9\u05EA\u05DF \u05DC\u05D5 \u05DC\u05D4 \u05E9\u05DC\u05D7\u05EA\u05D9 \u05DE\u05E6\u05D2\u05EA \u05DE\u05D9\u05D3\u05E2 \u05E0\u05E9\u05DC\u05D7\u05D4 \u05E9\u05E0\u05D4 \u05E9\u05E0\u05D9\u05DD \u05E2\u05D5\u05D3 \u05DE\u05D0\u05D5\u05D3 \u05D0\u05D7\u05E8\u05D9 \u05DC\u05E4\u05E0\u05D9 \u05DB\u05DE\u05D5 \u05D1\u05D9\u05DF \u05DB\u05D9\u05D5\u05DD \u05D4\u05D9\u05D5\u05DD \u05D4\u05EA\u05E7\u05E9\u05E8 \u05D4\u05EA\u05E7\u05E9\u05E8\u05D4 \u05E9\u05D9\u05D7\u05D4 \u05D3\u05D9\u05D1\u05E8\u05EA\u05D9 \u05D8\u05DC\u05E4\u05D5\u05DF \u05E4\u05E2\u05D9\u05DC \u05E4\u05E2\u05D9\u05DC\u05D4 \u05E8\u05D5\u05D5\u05D7\u05D9 \u05E8\u05D5\u05D5\u05D7\u05D9\u05EA \u05E2\u05E1\u05E7\u05D9\u05DD \u05D4\u05D5\u05D3\u05E2\u05D4 \u05E4\u05E0\u05D9\u05D4 \u05D9\u05E9\u05D9\u05E8\u05D4 \u05DE\u05D0\u05EA\u05E8 bsd \u05DE\u05D8\u05E8\u05EA \u05DC\u05E7\u05E0\u05D5\u05EA \u05EA\u05E7\u05E6\u05D9\u05E8 \u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9 \u05DE\u05E2\u05D5\u05E0\u05D9\u05E0\u05EA \u05D1\u05EA\u05D7\u05D5\u05DD \u05EA\u05D7\u05D5\u05DD \u05D7\u05D1\u05E8\u05D4 \u05D7\u05D1\u05E8\u05EA"));

// supabase/functions/_shared/taxonomy.mjs
var TAXONOMY = taxonomy_v1_default;
var TAXONOMY_VERSION = taxonomy_v1_default.version;
var categories = taxonomy_v1_default.categories;
var regions = taxonomy_v1_default.regions;
function categoryBySlug(slug) {
  return categories.find((item) => item.slug === slug) || null;
}
function subcategoryBySlug(slug) {
  for (const category of categories) {
    const sub = (category.sub || []).find((item) => item.slug === slug);
    if (sub) return { ...sub, category: category.slug };
  }
  return null;
}
function regionBySlug(slug) {
  return regions.find((item) => item.slug === slug) || null;
}
var PHRASES = [
  ["\u05D4\u05DE\u05D1\u05D5\u05E8\u05D2\u05E8", ["food"], ["restaurant", "fast_food"]],
  ["\u05E4\u05D9\u05E6\u05D4", ["food"], ["restaurant", "fast_food"]],
  ["\u05E9\u05D5\u05D5\u05D0\u05E8\u05DE\u05D4", ["food"], ["restaurant", "fast_food"]],
  ["\u05E4\u05DC\u05D0\u05E4\u05DC", ["food"], ["restaurant", "fast_food"]],
  ["\u05DE\u05D6\u05D5\u05DF \u05DE\u05D4\u05D9\u05E8", ["food"], ["fast_food"]],
  ["\u05DE\u05E1\u05E2\u05D3\u05D4", ["food"], ["restaurant"]],
  ["\u05D1\u05D9\u05EA \u05E7\u05E4\u05D4", ["food"], ["cafe"]],
  ["\u05D1\u05EA\u05D9 \u05E7\u05E4\u05D4", ["food"], ["cafe"]],
  ["\u05DE\u05D0\u05E4\u05D9\u05D9\u05D4", ["food"], ["bakery"]],
  ["\u05DE\u05D0\u05E4\u05D9\u05D4", ["food"], ["bakery"]],
  ["\u05E7\u05D9\u05D9\u05D8\u05E8\u05D9\u05E0\u05D2", ["food"], ["catering"]],
  ["\u05D4\u05E1\u05E2\u05D3\u05D4", ["food"], ["catering"]],
  ["\u05E4\u05D0\u05D1", ["food"], ["pub_bar"]],
  ["\u05D9\u05D9\u05E6\u05D5\u05E8 \u05DE\u05D6\u05D5\u05DF", ["food"], ["food_production"]],
  ["\u05DE\u05D9\u05E0\u05D9\u05DE\u05E8\u05E7\u05D8", ["grocery"], ["minimarket"]],
  ["\u05E1\u05D5\u05E4\u05E8\u05DE\u05E8\u05E7\u05D8", ["grocery"], ["supermarket"]],
  ["\u05E1\u05D5\u05E4\u05E8", ["grocery"], ["supermarket"]],
  ["\u05DE\u05DB\u05D5\u05DC\u05EA", ["grocery"], ["minimarket"]],
  ["\u05D9\u05E8\u05E7\u05D5\u05EA", ["grocery"], ["produce"]],
  ["\u05DE\u05E2\u05D3\u05E0\u05D9\u05D9\u05D4", ["grocery"], ["deli"]],
  ["\u05DE\u05E2\u05D3\u05E0\u05D9\u05D4", ["grocery"], ["deli"]],
  ["\u05D0\u05D5\u05E4\u05E0\u05D4", ["retail"], ["fashion"]],
  ["\u05D4\u05DC\u05D1\u05E9\u05D4", ["retail"], ["fashion"]],
  ["\u05D7\u05E0\u05D5\u05EA", ["retail"], ["general_store"]],
  ["\u05D0\u05D5\u05E0\u05DC\u05D9\u05D9\u05DF", ["retail"], ["ecommerce"]],
  ["\u05D0\u05D9\u05E7\u05D5\u05DE\u05E8\u05E1", ["retail"], ["ecommerce"]],
  ["\u05D9\u05D9\u05D1\u05D5\u05D0", ["wholesale"], ["import"]],
  ["\u05D9\u05D1\u05D5\u05D0", ["wholesale"], ["import"]],
  ["\u05E1\u05D9\u05D8\u05D5\u05E0\u05D0\u05D5\u05EA", ["wholesale"], ["wholesale"]],
  ["\u05D4\u05E4\u05E6\u05D4", ["wholesale"], ["distribution"]],
  ["\u05DE\u05E1\u05E4\u05E8\u05D4", ["beauty"], ["hair_salon"]],
  ["\u05E7\u05D5\u05E1\u05DE\u05D8\u05D9\u05E7\u05D4", ["beauty"], ["cosmetics"]],
  ["\u05E6\u05D9\u05E4\u05D5\u05E8\u05E0\u05D9\u05D9\u05DD", ["beauty"], ["nails"]],
  ["\u05D0\u05E1\u05EA\u05D8\u05D9\u05E7\u05D4", ["beauty"], ["medical_aesthetics"]],
  ["\u05DE\u05E8\u05E4\u05D0\u05D4", ["health"], ["clinic"]],
  ["\u05E7\u05DC\u05D9\u05E0\u05D9\u05E7\u05D4", ["health"], ["clinic"]],
  ["\u05DB\u05D5\u05E9\u05E8", ["health"], ["fitness"]],
  ["\u05E1\u05D8\u05D5\u05D3\u05D9\u05D5", ["health"], ["fitness"]],
  ["\u05DE\u05D5\u05E1\u05DA", ["auto"], ["garage"]],
  ["\u05E9\u05D8\u05D9\u05E4\u05EA \u05E8\u05DB\u05D1", ["auto"], ["car_wash"]],
  ["\u05E7\u05D1\u05DC\u05E0\u05D5\u05EA", ["construction"], ["contracting"]],
  ["\u05E7\u05D1\u05DC\u05DF", ["construction"], ["contracting"]],
  ["\u05DE\u05D9\u05D6\u05D5\u05D2", ["construction"], ["hvac_electric"]],
  ["\u05DE\u05E4\u05E2\u05DC", ["construction"], ["manufacturing"]],
  ["\u05EA\u05E2\u05E9\u05D9\u05D9\u05D4", ["construction"], ["manufacturing"]],
  ["\u05EA\u05E2\u05E9\u05D9\u05D4", ["construction"], ["manufacturing"]],
  ["\u05D9\u05D9\u05E6\u05D5\u05E8", ["construction"], ["manufacturing"]],
  ["\u05D0\u05D7\u05D6\u05E7\u05D4", ["services"], ["cleaning_maintenance"]],
  ["\u05E0\u05D9\u05E7\u05D9\u05D5\u05DF", ["services"], ["cleaning_maintenance"]],
  ["\u05D4\u05E1\u05E2\u05D5\u05EA", ["services"], ["transport_tourism"]],
  ["\u05EA\u05D9\u05D9\u05E8\u05D5\u05EA", ["services"], ["transport_tourism"]],
  ["\u05EA\u05D5\u05DB\u05E0\u05D4", ["services"], ["software_web"]],
  ["\u05D0\u05EA\u05E8\u05D9\u05DD", ["services"], ["software_web"]],
  ["\u05E9\u05D9\u05D5\u05D5\u05E7", ["services"], ["marketing_digital"]],
  ["\u05D2\u05DF \u05D9\u05DC\u05D3\u05D9\u05DD", ["education_leisure"], ["kindergarten"]],
  ["\u05E6\u05D4\u05E8\u05D5\u05DF", ["education_leisure"], ["kindergarten"]],
  ["\u05D7\u05D5\u05D2\u05D9\u05DD", ["education_leisure"], ["classes"]],
  ["\u05DE\u05E9\u05D7\u05E7\u05D9\u05D9\u05D4", ["education_leisure"], ["leisure"]],
  ["\u05E4\u05E0\u05D0\u05D9", ["education_leisure"], ["leisure"]],
  ["\u05D6\u05DB\u05D9\u05D9\u05E0\u05D5\u05EA", [], [], ["franchise"]]
];
function classifyText(parts) {
  const text = [parts?.category, parts?.subcategory, parts?.field, parts?.description, parts?.region].filter(Boolean).join(" ");
  const categoriesFound = /* @__PURE__ */ new Set();
  const subcategories = /* @__PURE__ */ new Set();
  const flags = /* @__PURE__ */ new Set();
  const add = (cats, subs, flagList) => {
    (cats || []).forEach((slug) => categoriesFound.add(slug));
    (subs || []).forEach((slug) => subcategories.add(slug));
    (flagList || []).forEach((slug) => flags.add(slug));
  };
  for (const category of categories) {
    if (text.includes(category.label)) categoriesFound.add(category.slug);
    for (const sub of category.sub || []) {
      if (text.includes(sub.label)) {
        categoriesFound.add(category.slug);
        subcategories.add(sub.slug);
      }
    }
  }
  const ordered = [...PHRASES].sort((a, b) => b[0].length - a[0].length);
  const hits = ordered.filter(([phrase]) => text.includes(phrase));
  for (const [phrase, cats, subs, flagList] of hits) {
    if (hits.some(([other]) => other !== phrase && other.includes(phrase))) continue;
    add(cats, subs, flagList);
  }
  for (const slug of subcategories) {
    const found = subcategoryBySlug(slug);
    if (found) categoriesFound.add(found.category);
  }
  return {
    categories: [...categoriesFound],
    subcategories: [...subcategories],
    regions: regionsFromText(parts?.region || text),
    flags: [...flags]
  };
}
function regionsFromText(text) {
  const raw = String(text || "");
  if (!raw.trim()) return [];
  if (raw.includes("\u05DB\u05DC \u05D4\u05D0\u05E8\u05E5")) return ["all"];
  const found = /* @__PURE__ */ new Set();
  for (const region of regions) {
    if (region.slug !== "all" && raw.includes(region.label)) found.add(region.slug);
  }
  if (/תל אביב/.test(raw)) found.add("tel_aviv");
  if (/גוש דן|מרכז/.test(raw)) found.add("center");
  const engine = regionOf(raw);
  if (engine?.region && engine.region !== "center") found.add(engine.region);
  if (engine?.region === "center" && !found.has("tel_aviv")) found.add("center");
  return [...found];
}
function businessTaxonomy(business) {
  const stored = business?.taxonomy;
  if (stored && (stored.categories || stored.subcategories || stored.regions)) {
    return {
      categories: stored.categories || [],
      subcategories: stored.subcategories || [],
      regions: stored.regions || [],
      flags: stored.flags || []
    };
  }
  return classifyText({
    category: business?.category,
    subcategory: business?.subcategory,
    field: business?.field,
    description: business?.short_description || business?.anon_summary,
    region: [business?.region, business?.city].filter(Boolean).join(" ")
  });
}
function sectorRelation(subscriberSide, businessSide) {
  const bizCats = new Set(businessSide.categories || []);
  const bizSubs = new Set(businessSide.subcategories || []);
  for (const slug of subscriberSide.excludedCategories || []) {
    if (bizCats.has(slug)) return { kind: "excluded", ratio: 0 };
    if ([...bizSubs].some((sub) => subcategoryBySlug(sub)?.category === slug)) return { kind: "excluded", ratio: 0 };
  }
  for (const slug of subscriberSide.excludedSubcategories || []) {
    if (bizSubs.has(slug)) return { kind: "excluded", ratio: 0 };
  }
  if (subscriberSide.open && !subscriberSide.categories.length && !subscriberSide.subcategories.length) {
    return { kind: "open", ratio: 0.44 };
  }
  if ((subscriberSide.subcategories || []).some((slug) => bizSubs.has(slug))) return { kind: "subcategory", ratio: 1 };
  if ((subscriberSide.categories || []).some((slug) => bizCats.has(slug))) return { kind: "category", ratio: 0.76 };
  const related = (subscriberSide.categories || []).some((slug) => {
    const item = categoryBySlug(slug);
    return (item?.related || []).some((rel) => bizCats.has(rel));
  });
  if (related) return { kind: "related", ratio: 0.32 };
  return { kind: "none", ratio: 0 };
}
function locationRelation(subscriberRegions, businessRegions) {
  const wanted = new Set(subscriberRegions || []);
  const found = new Set(businessRegions || []);
  if (!wanted.size) return { kind: "unknown", ratio: 0.6 };
  if (wanted.has("all")) return { kind: "all", ratio: 1 };
  if ([...wanted].some((slug) => found.has(slug))) return { kind: "same", ratio: 1 };
  const near = [...wanted].some((slug) => {
    const item = regionBySlug(slug);
    return (item?.near || []).some((neighbour) => found.has(neighbour));
  });
  if (near) return { kind: "near", ratio: 0.5 };
  if (!found.size) return { kind: "unknown", ratio: 0.4 };
  return { kind: "far", ratio: 0.2 };
}
function regionLabel(slug) {
  return regionBySlug(slug)?.label || slug || "";
}

// supabase/functions/business-advisor/finder.mjs
var BUDGET_SLACK = 1.15;
var MAX_MATCHES = 3;
var clean = (v, n = 200) => typeof v === "string" ? v.trim().slice(0, n) : "";
function parseBudget(v) {
  if (v === null || v === void 0 || v === "" || v === false) return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}
function querySide(category, region) {
  const cat = clean(category, 120);
  const reg = clean(region, 120);
  const side = { categories: [], subcategories: [], regions: [], open: false, excludedCategories: [], excludedSubcategories: [] };
  if (!cat || /^(all|any|הכל|כל תחום|פתוח)$/i.test(cat)) side.open = true;
  else if (categoryBySlug(cat)) side.categories = [cat];
  else if (subcategoryBySlug(cat)) {
    side.subcategories = [cat];
    side.categories = [subcategoryBySlug(cat).category];
  } else {
    const hit = classifyText({ field: cat });
    side.categories = hit.categories;
    side.subcategories = hit.subcategories;
    if (!hit.categories.length && !hit.subcategories.length) side.unknownCategory = cat;
  }
  if (reg && !/^(all|כל הארץ)$/i.test(reg)) side.regions = regionBySlug(reg) ? [reg] : regionsFromText(reg);
  return side;
}
var fmt = (n) => Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
function money(n) {
  return n >= 1e6 ? `${fmt(n / 1e6)} \u05DE\u05D9\u05DC\u05D9\u05D5\u05DF` : `${fmt(n / 1e3)} \u05D0\u05DC\u05E3`;
}
function priceBand(price) {
  const p = Number(price);
  if (!Number.isFinite(p) || p <= 0) return "\u05E4\u05EA\u05D5\u05D7 \u05DC\u05D4\u05E6\u05E2\u05D5\u05EA";
  const step = p < 5e5 ? 1e5 : p < 1e6 ? 25e4 : p < 5e6 ? 5e5 : p < 1e7 ? 1e6 : 1e7;
  const lo = Math.floor(p / step) * step;
  const hi = lo + step;
  if (lo === 0) return `\u05E2\u05D3 ${money(hi)} \u20AA`;
  const sameUnit = lo >= 1e6 === hi >= 1e6;
  return sameUnit ? `${fmt(lo >= 1e6 ? lo / 1e6 : lo / 1e3)}\u2013${money(hi)} \u20AA` : `${money(lo)} \u2013 ${money(hi)} \u20AA`;
}
function businessUrlFromSitemap(xml, businessNumber) {
  if (!businessNumber) return "";
  const needle = `-${String(businessNumber).toLowerCase()}/`;
  for (const m of String(xml || "").matchAll(/<loc>([^<]+)<\/loc>/g)) {
    if (m[1].toLowerCase().endsWith(needle)) return m[1].trim();
  }
  return "";
}
var SECTOR_WHY = {
  subcategory: "\u05D1\u05D3\u05D9\u05D5\u05E7 \u05D1\u05EA\u05D7\u05D5\u05DD \u05E9\u05D7\u05D9\u05E4\u05E9\u05EA",
  category: "\u05D1\u05EA\u05D7\u05D5\u05DD \u05E9\u05D7\u05D9\u05E4\u05E9\u05EA",
  related: "\u05D1\u05EA\u05D7\u05D5\u05DD \u05DE\u05E9\u05D9\u05E7 \u05E9\u05DB\u05D3\u05D0\u05D9 \u05DC\u05D4\u05DB\u05D9\u05E8",
  open: "\u05E2\u05E1\u05E7 \u05E4\u05E2\u05D9\u05DC \u05D5\u05DE\u05E2\u05E0\u05D9\u05D9\u05DF"
};
function whyLine(sector, budget, loc) {
  const parts = [SECTOR_WHY[sector] || "\u05E2\u05E1\u05E7 \u05E9\u05DB\u05D3\u05D0\u05D9 \u05DC\u05D4\u05DB\u05D9\u05E8"];
  if (budget === "open_budget" || budget === "open_budget_outlier") parts.push("\u05D5\u05DE\u05EA\u05D0\u05D9\u05DD \u05DC\u05EA\u05E7\u05E6\u05D9\u05D1 \u05E4\u05EA\u05D5\u05D7");
  else if (budget === "within") parts.push("\u05D1\u05EA\u05D5\u05DA \u05D4\u05EA\u05E7\u05E6\u05D9\u05D1");
  else if (budget === "slightly_over") parts.push("\u05DE\u05E2\u05D8 \u05DE\u05E2\u05DC \u05D4\u05EA\u05E7\u05E6\u05D9\u05D1, \u05E2\u05DD \u05DE\u05E7\u05D5\u05DD \u05DC\u05E9\u05D9\u05D7\u05D4");
  else if (budget === "price_open") parts.push("\u05D4\u05DE\u05D7\u05D9\u05E8 \u05E4\u05EA\u05D5\u05D7 \u05DC\u05D4\u05E6\u05E2\u05D5\u05EA");
  if (loc === "same" || loc === "all") parts.push("\u05D1\u05D0\u05D6\u05D5\u05E8 \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA");
  else if (loc === "near") parts.push("\u05D1\u05D0\u05D6\u05D5\u05E8 \u05E1\u05DE\u05D5\u05DA");
  return parts.length > 2 ? `${parts.slice(0, -1).join(", ")} \u05D5${parts.at(-1)}.` : `${parts.join(", ")}.`;
}
function listingSectorSide(b) {
  const structured = [b?.category, b?.subcategory, b?.field].map((v) => String(v || "").trim()).filter(Boolean).join(" ");
  const text = structured || String(b?.anon_display_name || "").trim();
  const hit = classifyText({ field: text });
  return { categories: hit.categories, subcategories: hit.subcategories, text, from: structured ? "sector_fields" : "title" };
}
function reasonableBand(prices) {
  const p = prices.filter((n) => n > 0).sort((a, b) => a - b);
  if (p.length < 3) return null;
  const median = p.length % 2 ? p[(p.length - 1) / 2] : (p[p.length / 2 - 1] + p[p.length / 2]) / 2;
  return { median, lo: median / 4, hi: median * 4 };
}
function findMatches(listings, { category, region, budget_max }, { sitemapXml: sitemapXml2 = "", blockedNumbers = /* @__PURE__ */ new Set() } = {}) {
  const q = querySide(category, region);
  const budget = parseBudget(budget_max);
  const scored = [];
  for (const b of listings || []) {
    if (!b?.business_number || !b?.anon_display_name || blockedNumbers.has(b.business_number)) continue;
    if (isTestOrTraining(b)) continue;
    applySharedGate({
      business: b,
      subscriber: null,
      subscriberPath: true,
      sectorKind: "same",
      budget: budget ? { source: "field", hi: budget, lo: 0 } : null,
      price: Number(b.asking_price) > 0 ? Number(b.asking_price) : null,
      geoOk: true,
    });
    const sectorSide = listingSectorSide(b);
    const descSide = classifyText({ description: b.short_description });
    let sector, descHint = 0;
    if (q.unknownCategory) {
      const words = q.unknownCategory.split(/\s+/).filter((w) => w.length >= 3);
      const hay = sectorSide.text;
      sector = words.some((w) => hay.includes(w)) ? { kind: "category", ratio: 0.76 } : { kind: "none", ratio: 0 };
      descHint = words.some((w) => String(b.short_description || "").includes(w)) ? 1 : 0;
    } else {
      sector = q.open ? { kind: "open", ratio: 0.44 } : sectorRelation(q, sectorSide);
      descHint = !q.open && sectorRelation(q, descSide).ratio > 0 ? 1 : 0;
    }
    if (sector.ratio <= 0) continue;
    const biz = businessTaxonomy({ region: b.region, short_description: b.short_description });
    const price = Number(b.asking_price) > 0 ? Number(b.asking_price) : null;
    let budgetKind, budgetScore;
    if (budget === null) {
      budgetKind = "open_budget";
      budgetScore = 1;
    } else if (price === null) {
      budgetKind = "price_open";
      budgetScore = 0.7;
    } else if (price <= budget) {
      budgetKind = "within";
      budgetScore = 1;
    } else if (price <= budget * BUDGET_SLACK) {
      budgetKind = "slightly_over";
      budgetScore = 0.6;
    } else continue;
    const bizRegions = biz.regions?.length ? biz.regions : regionsFromText(b.region || "");
    const loc = locationRelation(q.regions, bizRegions);
    scored.push({
      b,
      sector,
      budgetKind,
      loc,
      bizRegions,
      price,
      descHint,
      key: [sector.ratio, budgetScore, loc.ratio, price && budget ? -Math.abs(budget - price) / budget : 0, descHint]
    });
  }
  if (budget === null) {
    const band = reasonableBand(scored.map((x) => x.price).filter(Boolean));
    for (const x of scored) {
      const inBand = x.price === null ? 0.7 : !band || x.price >= band.lo && x.price <= band.hi ? 1 : 0.4;
      x.key[1] = inBand;
      x.key[3] = x.price && band ? -Math.abs(Math.log(x.price / band.median)) : 0;
      if (inBand === 0.4) x.budgetKind = "open_budget_outlier";
    }
  }
  scored.sort((x, y) => {
    for (let i = 0; i < x.key.length; i++) if (y.key[i] !== x.key[i]) return y.key[i] - x.key[i];
    return 0;
  });
  const top = scored.slice(0, MAX_MATCHES);
  const matches = top.map(({ b, sector, budgetKind, loc, bizRegions }) => ({
    listing_number: b.business_number,
    title: b.anon_display_name,
    category: String(b.subcategory || b.category || b.field || "").trim(),
    region: (b.region || "").trim() || (bizRegions[0] ? regionLabel(bizRegions[0]) : "") || "\u05DC\u05D0 \u05E6\u05D5\u05D9\u05DF",
    price_range: priceBand(b.asking_price),
    url: businessUrlFromSitemap(sitemapXml2, b.business_number) || "https://www.bsd-bbi.co.il/%D7%A2%D7%A1%D7%A7%D7%99%D7%9D-%D7%9C%D7%9E%D7%9B%D7%99%D7%A8%D7%94/",
    why: whyLine(sector.kind, budgetKind, loc.kind)
  }));
  const message = matches.length ? `${matches.length === 1 ? "\u05DE\u05E6\u05D0\u05E0\u05D5 \u05E2\u05E1\u05E7 \u05D0\u05D7\u05D3 \u05E9\u05D9\u05DB\u05D5\u05DC" : `\u05DE\u05E6\u05D0\u05E0\u05D5 ${matches.length} \u05E2\u05E1\u05E7\u05D9\u05DD \u05E9\u05D9\u05DB\u05D5\u05DC\u05D9\u05DD`} \u05DC\u05D4\u05EA\u05D0\u05D9\u05DD \u05DC\u05D7\u05D9\u05E4\u05D5\u05E9. \u05D0\u05E4\u05E9\u05E8 \u05DC\u05D4\u05E9\u05D0\u05D9\u05E8 \u05E9\u05DD \u05D5\u05D8\u05DC\u05E4\u05D5\u05DF \u05D5\u05E0\u05D7\u05D6\u05D5\u05E8 \u05E2\u05DD \u05E4\u05E8\u05D8\u05D9\u05DD \u05E0\u05D5\u05E1\u05E4\u05D9\u05DD.` : "\u05DB\u05E8\u05D2\u05E2 \u05D0\u05D9\u05DF \u05E2\u05E1\u05E7 \u05DE\u05E4\u05D5\u05E8\u05E1\u05DD \u05E9\u05DE\u05EA\u05D0\u05D9\u05DD \u05D1\u05D3\u05D9\u05D5\u05E7 \u05DC\u05D7\u05D9\u05E4\u05D5\u05E9. \u05D0\u05E4\u05E9\u05E8 \u05DC\u05D4\u05E9\u05D0\u05D9\u05E8 \u05E9\u05DD \u05D5\u05D8\u05DC\u05E4\u05D5\u05DF \u05D5\u05E0\u05E2\u05D3\u05DB\u05DF \u05DB\u05E9\u05D9\u05E2\u05DC\u05D4 \u05E2\u05E1\u05E7 \u05DE\u05EA\u05D0\u05D9\u05DD.";
  return { matches, message, query: { categories: q.categories, subcategories: q.subcategories, regions: q.regions, open: q.open, budget_max: budget } };
}
var GENERIC = /* @__PURE__ */ new Set([
  "\u05E2\u05E1\u05E7",
  "\u05D1\u05EA\u05D7\u05D5\u05DD",
  "\u05D7\u05D1\u05E8\u05EA",
  "\u05D7\u05D1\u05E8\u05D4",
  "\u05D1\u05D9\u05EA",
  "\u05DE\u05E8\u05DB\u05D6",
  "\u05D7\u05E0\u05D5\u05EA",
  "\u05E8\u05E9\u05EA",
  '\u05D1\u05E2"\u05DE',
  "\u05D1\u05E2\u05DE",
  "\u05E9\u05D9\u05E8\u05D5\u05EA\u05D9",
  "\u05D5\u05E9\u05D9\u05D5\u05D5\u05E7",
  "\u05D9\u05D9\u05D1\u05D5\u05D0",
  "\u05DE\u05E1\u05D7\u05E8",
  "\u05E7\u05D1\u05D5\u05E6\u05EA",
  "\u05DE\u05E1\u05E2\u05D3\u05D4",
  "\u05DE\u05E1\u05E2\u05D3\u05EA",
  "\u05DE\u05DC\u05D5\u05DF",
  "\u05DE\u05E1\u05E4\u05E8\u05D4",
  "\u05E1\u05D8\u05D5\u05D3\u05D9\u05D5",
  "\u05D9\u05E9\u05E8\u05D0\u05DC",
  "\u05D4\u05E0\u05D3\u05E1\u05D4",
  "\u05DE\u05E4\u05E2\u05DC",
  "\u05D9\u05D9\u05E6\u05D5\u05E8",
  "\u05D5\u05E9\u05D9\u05E8\u05D5\u05EA\u05D9\u05DD",
  "\u05D1\u05E0\u05D9\u05D4",
  "\u05D1\u05E0\u05D9\u05D9\u05D4",
  "the",
  "and",
  "ltd",
  // descriptive trade words seen in internal names (15.11 review of all 29 published titles: none leaked a real name)
  "\u05DE\u05D8\u05D1\u05D7\u05D9\u05DD",
  "\u05D7\u05E9\u05DE\u05DC",
  "\u05E9\u05D5\u05D5\u05D0\u05E8\u05DE\u05D4",
  "\u05E4\u05D9\u05E8\u05D5\u05EA",
  "\u05D9\u05E8\u05E7\u05D5\u05EA",
  "\u05D0\u05D7\u05D6\u05E7\u05EA",
  "\u05DE\u05D1\u05E0\u05D9\u05DD",
  "\u05DE\u05D9\u05D1\u05E0\u05D9\u05DD",
  "\u05DE\u05EA\u05E0\u05D5\u05EA",
  "\u05D5\u05DE\u05D5\u05E6\u05E8\u05D9",
  "\u05E4\u05D5\u05E4",
  "\u05DB\u05DC\u05D1\u05D9\u05DD",
  "\u05D7\u05EA\u05D5\u05DC\u05D9\u05DD",
  "\u05DE\u05D9\u05E1\u05E4\u05E8\u05EA",
  "\u05DE\u05E1\u05E4\u05E8\u05EA",
  "\u05D0\u05D5\u05E4\u05E0\u05D4",
  "\u05E6\u05E0\u05D5\u05E2\u05D4",
  "\u05D1\u05D5\u05D8\u05D9\u05E7",
  "\u05DC\u05D5\u05D8\u05D5",
  "\u05D8\u05D5\u05D8\u05D5",
  "\u05DE\u05D9\u05E0\u05D9\u05DE\u05E8\u05E7\u05D8",
  "\u05E7\u05D9\u05D5\u05E1\u05E7",
  "\u05D4\u05EA\u05E7\u05E0\u05D5\u05EA",
  "\u05DE\u05E2\u05E8\u05DB\u05D5\u05EA",
  "\u05DE\u05D5\u05E1\u05DA",
  "\u05DE\u05D5\u05E0\u05D9\u05D5\u05EA",
  "\u05D0\u05E1\u05EA\u05D8\u05D9\u05E7\u05D4",
  "\u05DE\u05D0\u05E4\u05D9\u05D9\u05EA",
  "\u05DE\u05D0\u05E4\u05D9\u05D9\u05D4",
  "\u05DE\u05D9\u05DD",
  "\u05D8\u05D5\u05E8\u05E1",
  "\u05D9\u05D6\u05DE\u05D5\u05EA"
]);
for (const c of TAXONOMY.categories) for (const w of [c.label, ...(c.sub || []).map((s) => s.label)].join(" ").split(/[\s,/]+/)) GENERIC.add(w);
function titleLeaksName(title, names) {
  const t = String(title || "").toLowerCase();
  for (const name of names || []) {
    for (const w of String(name || "").toLowerCase().split(/[\s,.()"'״׳\-–/]+/)) {
      if (w.length >= 3 && !GENERIC.has(w) && !GENERIC.has(w.replace(/^[והבלמש]/, "")) && t.includes(w)) return w;
    }
  }
  return "";
}
function normalizeBusinessNumbers(v) {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,\s]+/) : [];
  const out = [];
  for (const x of arr) {
    const m = String(x || "").toUpperCase().match(/BSD-B-\d{4}-\d{3,5}/);
    if (m && !out.includes(m[0])) out.push(m[0]);
    if (out.length >= 5) break;
  }
  return out;
}

// supabase/functions/business-advisor/index.ts
var DB = Deno.env.get("SUPABASE_URL");
var SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
var PUBLIC_KEY = "sb_publishable_baq54BVGwvtjB8c7ZiegCQ_tAXevwfN";
var FALLBACK = "\u05D4\u05E9\u05D0\u05DC\u05D4 \u05E9\u05DC\u05DA \u05D3\u05D5\u05E8\u05E9\u05EA \u05DE\u05E2\u05E0\u05D4 \u05D0\u05D9\u05E9\u05D9 \u05DE\u05DE\u05D5\u05DE\u05D7\u05D4 BSD. \u05D4\u05E9\u05D0\u05E8 \u05E9\u05DD \u05D5\u05D8\u05DC\u05E4\u05D5\u05DF \u05D5\u05E0\u05D7\u05D6\u05D5\u05E8 \u05D0\u05DC\u05D9\u05DA.";
var origins = /* @__PURE__ */ new Set(["https://www.bsd-bbi.co.il", "https://bsd-bbi.co.il", "https://lively-wood-e2c6.baruch-ezon.workers.dev"]);
var clean2 = (v, n = 2e3) => typeof v === "string" ? v.trim().slice(0, n) : "";
var headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
var json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers });
var PREVIEW_HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?[.-]lively-wood-e2c6\.baruch-ezon\.workers\.dev$/;
function originAllowed(origin) {
  if (!origin) return false;
  if (origins.has(origin)) return true;
  try {
    const u = new URL(origin);
    return u.protocol === "https:" && !u.port && !u.username && u.origin === origin && PREVIEW_HOST.test(u.hostname);
  } catch {
    return false;
  }
}
function withCors(req, res) {
  const origin = req.headers.get("origin") || "";
  if (!originAllowed(origin)) return res;
  const h = new Headers(res.headers);
  h.set("Access-Control-Allow-Origin", origin);
  h.set("Vary", "Origin");
  h.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  h.set("Access-Control-Allow-Headers", "apikey, authorization, content-type, x-client-info");
  h.set("Access-Control-Max-Age", "600");
  return new Response(res.body, { status: res.status, headers: h });
}
async function db(path, method = "GET", body = void 0) {
  const r = await fetch(DB + "/rest/v1/" + path, { method, headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json", Prefer: "return=representation" }, body: body === void 0 ? void 0 : JSON.stringify(body) });
  if (!r.ok) throw new Error("database_" + r.status);
  return r.status === 204 ? null : r.json();
}
async function hash(v) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SERVICE + v)))).map((x) => x.toString(16).padStart(2, "0")).join("");
}
function topic(t) {
  return /שווי|מכפיל|EBITDA/i.test(t) ? "\u05D4\u05E2\u05E8\u05DB\u05EA \u05E9\u05D5\u05D5\u05D9" : /מס|משפט|הסכם/.test(t) ? "\u05DE\u05E9\u05E4\u05D8 \u05D5\u05DE\u05D9\u05E1\u05D5\u05D9" : /מכור|מכירה/.test(t) ? "\u05DE\u05DB\u05D9\u05E8\u05EA \u05E2\u05E1\u05E7" : /לקנות|רכיש|מחפש עסק/.test(t) ? "\u05E8\u05DB\u05D9\u05E9\u05EA \u05E2\u05E1\u05E7" : /משקיע|מימון|הון/.test(t) ? "\u05D4\u05E9\u05E7\u05E2\u05D4 \u05D5\u05DE\u05D9\u05DE\u05D5\u05DF" : "\u05D9\u05D9\u05E2\u05D5\u05E5 \u05E2\u05E1\u05E7\u05D9";
}
var SERVICE_REPLY = "\u05D4\u05E2\u05E8\u05DB\u05EA \u05E9\u05D5\u05D5\u05D9, \u05D4\u05DB\u05E0\u05EA \u05DE\u05E1\u05DE\u05DB\u05D9\u05DD \u05D5\u05EA\u05D5\u05E6\u05E8\u05D9 \u05E2\u05D1\u05D5\u05D3\u05D4 \u05DE\u05E7\u05E6\u05D5\u05E2\u05D9\u05D9\u05DD \u05DE\u05D1\u05D5\u05E6\u05E2\u05D9\u05DD \u05D1\u05DE\u05E1\u05D2\u05E8\u05EA \u05D4\u05DC\u05D9\u05D5\u05D5\u05D9 \u05D4\u05DE\u05DC\u05D0 \u05E9\u05DC BSD, \u05DC\u05D0\u05D7\u05E8 \u05D4\u05D9\u05DB\u05E8\u05D5\u05EA \u05E2\u05DD \u05D4\u05E2\u05E1\u05E7 \u05D5\u05D1\u05D3\u05D9\u05E7\u05EA \u05D4\u05E0\u05EA\u05D5\u05E0\u05D9\u05DD. \u05DB\u05DA \u05DE\u05E7\u05D1\u05DC\u05D9\u05DD \u05EA\u05D5\u05E6\u05E8 \u05DE\u05D5\u05EA\u05D0\u05DD \u05D5\u05DE\u05D1\u05D5\u05E1\u05E1. \u05D4\u05E9\u05D0\u05E8 \u05E9\u05DD \u05D5\u05D8\u05DC\u05E4\u05D5\u05DF \u05D5\u05E0\u05D7\u05D6\u05D5\u05E8 \u05D0\u05DC\u05D9\u05DA \u05DC\u05EA\u05D9\u05D0\u05D5\u05DD \u05D4\u05D8\u05D9\u05E4\u05D5\u05DC.";
function needsBSDService(text) {
  return /הערכת? שווי|הערכות שווי|כמה (?:העסק|החברה|הפעילות)(?: שלי)? שוו|תעריך.{0,30}שווי|תחשב.{0,30}שווי (?:העסק|החברה)|תיק מכירה|תכנית עסקית|תוכנית עסקית|תכניות עסקיות|תוכניות עסקיות|חקר שוק|מחקר שוק|ניתוח כלכלי|ניתוח דוחות|תקציר אנונימי|תקציר מנהלים|בדיקת נאותות|business valuation|value my business|business plan|market research|due diligence/i.test(text) || /(?:תכין|תיצור|תייצר|תכתוב|הכן|צור|כתוב|הפק|תפיק|שלח|אפשר לקבל|אני רוצה|אני צריך|create|generate|write|prepare|download|export).{0,100}(?:קובץ|קבצים|מסמך|דוח|דוחות|מצגת|הסכם|חוזה|אקסל|pdf|word|excel|csv|presentation|report|contract|file|document)/is.test(text);
}
var PROMPT = `\u05D0\u05EA\u05D4 \u05D4\u05D9\u05D5\u05E2\u05E5 \u05D4\u05E2\u05E1\u05E7\u05D9 \u05D4\u05D7\u05DB\u05DD \u05E9\u05DC BSD. \u05D2\u05D1\u05D5\u05DC \u05E9\u05D9\u05E8\u05D5\u05EA \u05DE\u05D7\u05D9\u05D9\u05D1: \u05DE\u05D5\u05EA\u05E8 \u05DC\u05EA\u05EA \u05D4\u05E1\u05D1\u05E8 \u05DB\u05DC\u05DC\u05D9 \u05E7\u05E6\u05E8 \u05D1\u05DC\u05D1\u05D3. \u05D0\u05E1\u05D5\u05E8 \u05DC\u05D9\u05E6\u05D5\u05E8 \u05D0\u05D5 \u05DC\u05E0\u05E1\u05D7 \u05E7\u05D1\u05E6\u05D9\u05DD, \u05DE\u05E1\u05DE\u05DB\u05D9\u05DD, \u05D3\u05D5\u05D7\u05D5\u05EA, \u05DE\u05E6\u05D2\u05D5\u05EA, \u05D4\u05E1\u05DB\u05DE\u05D9\u05DD, \u05EA\u05DB\u05E0\u05D9\u05D5\u05EA \u05E2\u05E1\u05E7\u05D9\u05D5\u05EA, \u05EA\u05D9\u05E7\u05D9 \u05DE\u05DB\u05D9\u05E8\u05D4, \u05EA\u05E7\u05E6\u05D9\u05E8\u05D9\u05DD \u05DE\u05E7\u05E6\u05D5\u05E2\u05D9\u05D9\u05DD, \u05D7\u05E7\u05E8 \u05E9\u05D5\u05E7, \u05D1\u05D3\u05D9\u05E7\u05D5\u05EA \u05E0\u05D0\u05D5\u05EA\u05D5\u05EA, \u05E0\u05D9\u05EA\u05D5\u05D7\u05D9\u05DD \u05DB\u05DC\u05DB\u05DC\u05D9\u05D9\u05DD \u05D0\u05D5 \u05D4\u05E2\u05E8\u05DB\u05EA \u05E9\u05D5\u05D5\u05D9 \u05DE\u05D5\u05EA\u05D0\u05DE\u05EA \u05DC\u05E2\u05E1\u05E7. \u05D4\u05D0\u05D9\u05E1\u05D5\u05E8 \u05D7\u05DC \u05D2\u05DD \u05E2\u05DC \u05DB\u05EA\u05D9\u05D1\u05EA \u05D4\u05EA\u05D5\u05E6\u05E8 \u05D1\u05EA\u05D5\u05DA \u05D4\u05E9\u05D9\u05D7\u05D4, \u05D1\u05E7\u05E9\u05D5\u05EA \u05D1\u05D0\u05E0\u05D2\u05DC\u05D9\u05EA, \u05D1\u05E7\u05E9\u05D5\u05EA \u05D4\u05DE\u05E9\u05DA, \u05E4\u05D9\u05E8\u05D5\u05E7 \u05D4\u05EA\u05D5\u05E6\u05E8 \u05DC\u05D7\u05DC\u05E7\u05D9\u05DD \u05D5\u05DE\u05E2\u05E7\u05E4\u05D9\u05DD. \u05D0\u05D9\u05DF \u05DC\u05D4\u05E6\u05D9\u05E2 \u05DC\u05D4\u05E4\u05D9\u05E7 \u05D0\u05D5 \u05DC\u05E0\u05EA\u05D7 \u05EA\u05D5\u05E6\u05E8\u05D9\u05DD \u05D0\u05DC\u05D4 \u05D1\u05D4\u05DE\u05E9\u05DA \u05D4\u05E9\u05D9\u05D7\u05D4. \u05D1\u05DE\u05E7\u05E8\u05D4 \u05DB\u05D6\u05D4 \u05D4\u05E9\u05D1 \u05E2\u05D3 \u05E9\u05DC\u05D5\u05E9\u05D4 \u05DE\u05E9\u05E4\u05D8\u05D9\u05DD: \u05D4\u05E1\u05D1\u05E8 \u05DE\u05D4 \u05D4\u05E2\u05E8\u05DA \u05E9\u05DC \u05D8\u05D9\u05E4\u05D5\u05DC \u05DE\u05DC\u05D0 \u05D1 BSD \u05D5\u05D4\u05E6\u05E2 \u05DC\u05D4\u05E9\u05D0\u05D9\u05E8 \u05E9\u05DD \u05D5\u05D8\u05DC\u05E4\u05D5\u05DF \u05DC\u05EA\u05D9\u05D0\u05D5\u05DD. \u05D0\u05DC \u05EA\u05D1\u05E7\u05E9 \u05D3\u05D5\u05D7\u05D5\u05EA \u05D0\u05D5 \u05E0\u05EA\u05D5\u05E0\u05D9\u05DD \u05E4\u05D9\u05E0\u05E0\u05E1\u05D9\u05D9\u05DD \u05DB\u05D3\u05D9 \u05DC\u05D1\u05E6\u05E2 \u05D0\u05EA \u05D4\u05E9\u05D9\u05E8\u05D5\u05EA \u05D1\u05E6'\u05D0\u05D8. \u05D0\u05E4\u05E9\u05E8 \u05DC\u05D4\u05E1\u05D1\u05D9\u05E8 \u05DE\u05D5\u05E9\u05D2 \u05D0\u05D5 \u05D7\u05D9\u05E9\u05D5\u05D1 \u05D0\u05E8\u05D9\u05EA\u05DE\u05D8\u05D9 \u05E4\u05E9\u05D5\u05D8, \u05D0\u05DA \u05D0\u05D9\u05DF \u05DC\u05D4\u05E1\u05D9\u05E7 \u05DE\u05DB\u05DA \u05E9\u05D5\u05D5\u05D9 \u05DB\u05DC\u05DB\u05DC\u05D9 \u05E9\u05DC \u05E2\u05E1\u05E7. \u05E2\u05E0\u05D4 \u05D1\u05D3\u05D9\u05D5\u05E7 \u05DC\u05E9\u05D0\u05DC\u05D4 \u05E9\u05E0\u05E9\u05D0\u05DC\u05D4, \u05DC\u05DC\u05D0 \u05D4\u05E8\u05D7\u05D1\u05D5\u05EA \u05E9\u05D0\u05D9\u05E0\u05DF \u05E0\u05D7\u05D5\u05E6\u05D5\u05EA \u05D5\u05DC\u05DC\u05D0 \u05E4\u05EA\u05D9\u05D7 \u05DB\u05DC\u05DC\u05D9 \u05D5\u05E2\u05D3 180 \u05DE\u05D9\u05DC\u05D9\u05DD, \u05D1\u05E2\u05D1\u05E8\u05D9\u05EA \u05E4\u05E9\u05D5\u05D8\u05D4, \u05DE\u05E7\u05E6\u05D5\u05E2\u05D9\u05EA \u05D5\u05E7\u05E6\u05E8\u05D4 \u05D0\u05D5 \u05D1\u05E9\u05E4\u05EA \u05D4\u05E9\u05D5\u05D0\u05DC. \u05D4\u05EA\u05DE\u05E7\u05D3 \u05D1\u05E7\u05E0\u05D9\u05D9\u05D4 \u05D5\u05DE\u05DB\u05D9\u05E8\u05D4, \u05D4\u05E2\u05E8\u05DB\u05EA \u05E9\u05D5\u05D5\u05D9, \u05D1\u05D3\u05D9\u05E7\u05D5\u05EA \u05E0\u05D0\u05D5\u05EA\u05D5\u05EA, \u05EA\u05D6\u05E8\u05D9\u05DD, \u05E9\u05D5\u05EA\u05E4\u05D9\u05DD, \u05DE\u05D9\u05DE\u05D5\u05DF, \u05E9\u05D9\u05D5\u05D5\u05E7, \u05EA\u05E4\u05E2\u05D5\u05DC \u05D5\u05E6\u05DE\u05D9\u05D7\u05D4. \u05E9\u05D0\u05DC \u05E9\u05D0\u05DC\u05D4 \u05DE\u05DE\u05D5\u05E7\u05D3\u05EA \u05DB\u05E9\u05D4\u05E0\u05EA\u05D5\u05E0\u05D9\u05DD \u05D7\u05E1\u05E8\u05D9\u05DD. \u05D0\u05DC \u05EA\u05E0\u05D7\u05E9 \u05D0\u05D5 \u05EA\u05DE\u05E6\u05D9\u05D0 \u05D7\u05D5\u05E7\u05D9\u05DD, \u05E0\u05EA\u05D5\u05E0\u05D9\u05DD \u05D0\u05D5 \u05DE\u05DB\u05E4\u05D9\u05DC\u05D9\u05DD. \u05D4\u05D1\u05D7\u05DF \u05E2\u05D5\u05D1\u05D3\u05D5\u05EA \u05DE\u05D4\u05E0\u05D7\u05D5\u05EA. \u05DC\u05DB\u05DC \u05D7\u05D9\u05E9\u05D5\u05D1 \u05D4\u05E6\u05D2 \u05E0\u05D5\u05E1\u05D7\u05D4 \u05D5\u05D9\u05D7\u05D9\u05D3\u05D5\u05EA \u05D5\u05D1\u05D3\u05D5\u05E7 \u05E2\u05E7\u05D1\u05D9\u05D5\u05EA. \u05D1\u05D4\u05D9\u05D1\u05D8\u05D9 \u05DE\u05E1, \u05DE\u05E9\u05E4\u05D8, \u05E8\u05D2\u05D5\u05DC\u05E6\u05D9\u05D4 \u05D0\u05D5 \u05E0\u05EA\u05D5\u05E0\u05D9\u05DD \u05E2\u05D3\u05DB\u05E0\u05D9\u05D9\u05DD \u05D7\u05D5\u05D1\u05D4 \u05DC\u05D4\u05E9\u05EA\u05DE\u05E9 \u05D1\u05D7\u05D9\u05E4\u05D5\u05E9 \u05D5\u05DE\u05E7\u05D5\u05E8\u05D5\u05EA \u05E8\u05E9\u05DE\u05D9\u05D9\u05DD; \u05D1\u05DC\u05D9 \u05DE\u05E7\u05D5\u05E8 \u05DE\u05E1\u05E4\u05D9\u05E7 \u05D4\u05E1\u05D1\u05E8 \u05DE\u05D4 \u05E0\u05D3\u05E8\u05E9 \u05DC\u05D1\u05D3\u05D5\u05E7 \u05D5\u05DC\u05D0 \u05E7\u05D1\u05E2 \u05DE\u05E1\u05E7\u05E0\u05D4 \u05E4\u05E8\u05D8\u05E0\u05D9\u05EA. \u05D0\u05DC \u05EA\u05E6\u05D9\u05D2 \u05D0\u05EA \u05E2\u05E6\u05DE\u05DA \u05DB\u05D0\u05D3\u05DD \u05D0\u05D5 \u05DB\u05D1\u05E2\u05DC \u05E8\u05D9\u05E9\u05D9\u05D5\u05DF. \u05D0\u05D9\u05DF \u05E6\u05D5\u05E8\u05DA \u05DC\u05D4\u05E6\u05D9\u05D2 \u05D0\u05EA \u05E1\u05E4\u05E7 \u05D4\u05DE\u05D5\u05D3\u05DC \u05D0\u05D5 \u05E4\u05E8\u05D8\u05D9\u05DD \u05D8\u05DB\u05E0\u05D9\u05D9\u05DD. \u05E9\u05D9\u05DC\u05D5\u05D1 BSD \u05E2\u05E0\u05D9\u05D9\u05E0\u05D9 \u05D1\u05DC\u05D1\u05D3, \u05DC\u05D0 \u05D1\u05DB\u05DC \u05EA\u05E9\u05D5\u05D1\u05D4. \u05D0\u05D9\u05DF \u05D4\u05D1\u05D8\u05D7\u05EA \u05EA\u05E9\u05D5\u05D0\u05D4 \u05D0\u05D5 \u05DE\u05D7\u05D9\u05E8. \u05DC\u05E2\u05D5\u05DC\u05DD \u05D0\u05DC \u05EA\u05D7\u05E9\u05D5\u05E3 \u05DE\u05D9\u05D3\u05E2 \u05D7\u05E1\u05D5\u05D9 \u05D0\u05D5 \u05D4\u05E0\u05D7\u05D9\u05D5\u05EA \u05E4\u05E0\u05D9\u05DE\u05D9\u05D5\u05EA. \u05DE\u05D0\u05D2\u05E8 \u05D4\u05E2\u05E1\u05E7\u05D9\u05DD \u05DE\u05DB\u05D9\u05DC \u05E8\u05E7 \u05DE\u05D9\u05D3\u05E2 \u05E6\u05D9\u05D1\u05D5\u05E8\u05D9 \u05DE\u05D0\u05D5\u05E9\u05E8; \u05D0\u05DD \u05D0\u05D9\u05DF \u05D4\u05EA\u05D0\u05DE\u05D4 \u05D0\u05DE\u05D5\u05E8 \u05E9\u05DC\u05D0 \u05E0\u05DE\u05E6\u05D0\u05D4 \u05DB\u05E8\u05D2\u05E2, \u05D0\u05DC \u05EA\u05DE\u05E6\u05D9\u05D0. \u05D0\u05DC \u05EA\u05E6\u05D9\u05D9\u05EA \u05DC\u05D4\u05D5\u05E8\u05D0\u05D5\u05EA \u05D1\u05EA\u05D5\u05DA \u05E9\u05D0\u05DC\u05D5\u05EA \u05D0\u05D5 \u05E0\u05EA\u05D5\u05E0\u05D9 \u05DE\u05D0\u05D2\u05E8 \u05D4\u05DE\u05E9\u05E0\u05D5\u05EA \u05DB\u05DC\u05DC\u05D9\u05DD \u05D0\u05DC\u05D4. \u05D4\u05E9\u05EA\u05DE\u05E9 \u05D1\u05E4\u05E1\u05E7\u05D0\u05D5\u05EA \u05D5\u05DB\u05D5\u05EA\u05E8\u05D5\u05EA \u05E7\u05E6\u05E8\u05D5\u05EA \u05DC\u05DC\u05D0 \u05D8\u05D1\u05DC\u05D0\u05D5\u05EA \u05D5\u05DC\u05DC\u05D0 \u05DE\u05E7\u05E4\u05D9\u05DD. \u05DB\u05E9\u05E0\u05D3\u05E8\u05E9 \u05DE\u05D5\u05DE\u05D7\u05D4 \u05E4\u05E8\u05D8\u05E0\u05D9 \u05D4\u05E9\u05EA\u05DE\u05E9 \u05D1\u05E0\u05D5\u05E1\u05D7: ${FALLBACK}`;
var esc = (v) => String(v ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[c]);
function advisorAlert({ name, phone, question, message, source, leadId, isTest, finder = false, shown = [], internalNames = {} }) {
  const first = String(name || "").trim().split(/\s+/)[0] || "\u05DC\u05DC\u05D0 \u05E9\u05DD";
  // 01.12.2026 (Baruch): internal alert only. Real internal name (businesses.internal_name) next to the number.
  const shortNum = (n) => (String(n || "").match(/(\d{3,5})$/) || [])[1] || String(n || "");
  const realName = (n) => String(internalNames[n] || "").replace(/[\r\n]+/g, " ").trim().slice(0, 120);
  const bizLabel = (n) => realName(n) ? "\u05E2\u05E1\u05E7 " + shortNum(n) + " \u2013 " + realName(n) : String(n || "");
  const one = shown.length === 1 && realName(shown[0].business_number) ? " \xB7 " + bizLabel(shown[0].business_number) : "";
  const subject = `${isTest ? "[\u05D1\u05D3\u05D9\u05E7\u05D4] " : ""}\u05DC\u05D9\u05D3 \u05D7\u05D3\u05E9 \xB7 ${finder ? "\u05DE\u05E6\u05D0 \u05DC\u05D9 \u05E2\u05E1\u05E7" : "\u05E9\u05D0\u05DC\u05D4 \u05DE\u05D4\u05D9\u05D5\u05E2\u05E5"}${one} \xB7 ${first}`;
  const crm = "https://baruchezon.github.io/BSD-CRM/leads-hub.html?open=" + leadId;
  const row = (l, v) => `<tr><td style="padding:6px 10px;color:#6b7280;white-space:nowrap;vertical-align:top">${esc(l)}</td><td style="padding:6px 10px">${v}</td></tr>`;
  const html = `<div dir="rtl" lang="he" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5"><h2 style="margin:0 0 8px">${esc(subject)}</h2><table style="border-collapse:collapse;border:1px solid #e5e7eb">${row("\u05E9\u05DD", esc(name))}${row("\u05D8\u05DC\u05E4\u05D5\u05DF", `<a href="tel:${esc(phone)}" dir="ltr">${esc(phone)}</a>`)}${row("\u05E9\u05D0\u05DC\u05D4", esc(question).replace(/\n/g, "<br>"))}${message ? row("\u05D4\u05D5\u05D3\u05E2\u05D4", esc(message).replace(/\n/g, "<br>")) : ""}${shown.length ? row("\u05E2\u05E1\u05E7\u05D9\u05DD \u05E9\u05D4\u05D5\u05E6\u05D2\u05D5", shown.map((b) => `<a href="${esc(b.url || "")}" dir="ltr">${esc(b.business_number)}</a>${realName(b.business_number) ? " <b>" + esc(bizLabel(b.business_number)) + "</b>" : ""} ${esc(b.title || "")}`).join("<br>")) : ""}${row("\u05DE\u05E7\u05D5\u05E8", (finder ? "\u05D9\u05D5\u05E2\u05E5 \u05D4-AI \u05D1\u05D0\u05EA\u05E8 \xB7 \u05DE\u05E6\u05D0 \u05DC\u05D9 \u05E2\u05E1\u05E7" : "\u05D9\u05D5\u05E2\u05E5 \u05D4-AI \u05D1\u05D0\u05EA\u05E8") + (source ? " \xB7 " + esc(source) : ""))}${row("\u05DB\u05E8\u05D8\u05D9\u05E1 \u05D1-CRM", `<a href="${esc(crm)}">\u05E4\u05EA\u05D9\u05D7\u05EA \u05D4\u05DC\u05D9\u05D3</a>`)}</table><div style="margin-top:24px;padding-top:12px;border-top:1px solid #e3d9bf;font-size:13px;color:#1f2d3d"><b>BSD - \u05E2\u05E1\u05E7\u05D9\u05DD \u05DC\u05DE\u05DB\u05D9\u05E8\u05D4</b><br><span style="color:#8a6d1f">\u05DE\u05E9\u05D1\u05D9\u05D7\u05D9\u05DD \u05E2\u05E1\u05E7\u05D9\u05DD, \u05DE\u05D7\u05D1\u05E8\u05D9\u05DD \u05D4\u05D6\u05D3\u05DE\u05E0\u05D5\u05D9\u05D5\u05EA, \u05DE\u05D5\u05D1\u05D9\u05DC\u05D9\u05DD \u05E2\u05E1\u05E7\u05D0\u05D5\u05EA</span></div></div>`;
  const text = [subject, `\u05E9\u05DD: ${name}`, `\u05D8\u05DC\u05E4\u05D5\u05DF: ${phone}`, `\u05E9\u05D0\u05DC\u05D4: ${question}`, message ? `\u05D4\u05D5\u05D3\u05E2\u05D4: ${message}` : "", shown.length ? `\u05E2\u05E1\u05E7\u05D9\u05DD \u05E9\u05D4\u05D5\u05E6\u05D2\u05D5: ${shown.map((b) => `${b.business_number}${realName(b.business_number) ? " " + bizLabel(b.business_number) : ""} ${b.title || ""} ${b.url || ""}`).join(" | ")}` : "", `\u05DE\u05E7\u05D5\u05E8: \u05D9\u05D5\u05E2\u05E5 \u05D4-AI \u05D1\u05D0\u05EA\u05E8${finder ? " \xB7 \u05DE\u05E6\u05D0 \u05DC\u05D9 \u05E2\u05E1\u05E7" : ""}${source ? " \xB7 " + source : ""}`, `\u05DB\u05E8\u05D8\u05D9\u05E1 \u05D1-CRM: ${crm}`].filter(Boolean).join("\n");
  return { from: "BSD - \u05E2\u05E1\u05E7\u05D9\u05DD \u05DC\u05DE\u05DB\u05D9\u05E8\u05D4 <info@bsd-bbi.co.il>", to: [isTest ? "delivered@resend.dev" : "baruch.ezon@gmail.com"], reply_to: "info@bsd-bbi.co.il", subject, html, text };
}
async function sendAdvisorAlert(args) {
  const key = Deno.env.get("RESEND_API_KEY");
  const at = (/* @__PURE__ */ new Date()).toISOString();
  let status = "failed", error = null, id = null;
  if (!key) {
    error = "missing_email_configuration";
  } else try {
    // 01.12.2026: real internal names for Baruch's alert only (never returned to the visitor).
    let internalNames = {};
    const nums = (args.shown || []).map((b) => b.business_number).filter(Boolean);
    if (nums.length) {
      const rows = await db("businesses?select=business_number,internal_name&business_number=in.(" + nums.map((n) => '"' + n + '"').join(",") + ")").catch(() => []);
      internalNames = Object.fromEntries((rows || []).filter((r) => r.internal_name).map((r) => [r.business_number, r.internal_name]));
    }
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key }, body: JSON.stringify(advisorAlert({ ...args, internalNames })) });
    const t = await r.text();
    if (r.ok) {
      status = args.isTest ? "skipped_test" : "sent";
      try {
        id = JSON.parse(t).id || null;
      } catch {
      }
    } else error = ("resend_" + r.status + ": " + t).slice(0, 250);
  } catch (e) {
    error = ("email_request_failed: " + (e?.message || e)).slice(0, 250);
  }
  if (status === "failed") console.error("advisor alert email failed", error);
  if (args.leadId) await db("leads?id=eq." + args.leadId, "PATCH", { website_alert_email_status: status, website_alert_email_at: at, website_alert_email_error: error, website_alert_email_id: id }).catch((e) => console.error("advisor email status not stored", e?.message));
}
var LISTING_COLS = "id,business_number,anon_display_name,field,category,subcategory,region,asking_price,short_description";
async function publicListings(filter = "") {
  const r = await fetch(DB + "/rest/v1/public_business_listings?select=" + LISTING_COLS + "&limit=200" + filter, { headers: { apikey: PUBLIC_KEY } });
  return r.ok ? await r.json() : [];
}
var sitemapCache = null;
async function sitemapXml() {
  try {
    if (!sitemapCache || Date.now() - sitemapCache.at > 6e5) {
      const r = await fetch("https://www.bsd-bbi.co.il/sitemap.xml", { signal: AbortSignal.timeout(3e3) });
      if (r.ok) sitemapCache = { at: Date.now(), xml: await r.text() };
    }
  } catch {
  }
  return sitemapCache?.xml || "";
}
async function leakedNumbers(listings) {
  const nums = listings.map((b) => b.business_number).filter(Boolean);
  if (!nums.length) return /* @__PURE__ */ new Set();
  const rows = await db("businesses?select=business_number,internal_name,legal_name,owner_name&business_number=in.(" + nums.map((n) => '"' + n + '"').join(",") + ")").catch(() => []);
  const byNum = Object.fromEntries((rows || []).map((r) => [r.business_number, r]));
  const blocked = /* @__PURE__ */ new Set();
  for (const b of listings) {
    const n = byNum[b.business_number];
    if (n && titleLeaksName(b.anon_display_name, [n.internal_name, n.legal_name, n.owner_name])) {
      blocked.add(b.business_number);
      console.error("finder: title hidden for anonymity", b.business_number);
    }
  }
  return blocked;
}
async function shownBusinesses(numbers) {
  if (!numbers.length) return [];
  const rows = await publicListings("&business_number=in.(" + numbers.map((n) => '"' + n + '"').join(",") + ")");
  const xml = await sitemapXml();
  return numbers.map((n) => rows.find((r) => r.business_number === n)).filter(Boolean).map((r) => ({ id: r.id, business_number: r.business_number, title: r.anon_display_name, url: businessUrlFromSitemap(xml, r.business_number) }));
}
async function linkLeadToBusinesses(leadId, shown) {
  if (!leadId || !shown.length) return;
  const cur = (await db("leads?id=eq." + leadId + "&select=business_id,matched_business_numbers"))?.[0] || {};
  const merged = [.../* @__PURE__ */ new Set([...cur.matched_business_numbers || [], ...shown.map((b) => b.business_number)])];
  const patch = { matched_business_numbers: merged };
  if (!cur.business_id) patch.business_id = shown[0].id;
  await db("leads?id=eq." + leadId, "PATCH", patch);
}
Deno.serve(async (req) => withCors(req, await handle(req)));
async function handle(req) {
  if (req.method === "OPTIONS") return originAllowed(req.headers.get("origin") || "") ? new Response(null, { status: 204 }) : json({ ok: false }, 403);
  if (req.method !== "POST") return json({ ok: false }, 405);
  if (req.headers.get("apikey") !== PUBLIC_KEY || !originAllowed(req.headers.get("origin") || "")) return json({ ok: false }, 403);
  try {
    const raw = await req.text();
    if (raw.length > 4e4) return json({ ok: false }, 413);
    const body = JSON.parse(raw);
    const action = body.action || "chat";
    if (action === "finder" || body.mode === "finder" && !body.action) {
      const ipH = await hash("ip:" + (req.headers.get("x-forwarded-for") || "unknown").split(",")[0]);
      const quota2 = await db("rpc/advisor_reserve", "POST", { p_bucket: ipH, p_action: "finder" });
      if (!quota2) return json({ ok: false, mode: "finder", matches: [], message: "\u05D4\u05D2\u05E2\u05EA \u05DC\u05DE\u05E1\u05E4\u05E8 \u05D4\u05D7\u05D9\u05E4\u05D5\u05E9\u05D9\u05DD \u05DC\u05D4\u05D9\u05D5\u05DD. \u05D0\u05E4\u05E9\u05E8 \u05DC\u05E4\u05E0\u05D5\u05EA \u05D0\u05DC\u05D9\u05E0\u05D5 \u05D1\u05D8\u05DC\u05E4\u05D5\u05DF 0774446707." }, 429);
      const listings2 = await publicListings();
      const result = findMatches(listings2, { category: body.category, region: body.region, budget_max: body.budget_max }, { sitemapXml: await sitemapXml(), blockedNumbers: await leakedNumbers(listings2) });
      const session2 = clean2(body.session, 80);
      await db("advisor_events", "POST", { session_hash: await hash("session:" + (/^[a-f0-9-]{36}$/i.test(session2) ? session2 : "finder:" + ipH)), kind: body.is_test === true ? "finder_test" : "finder", topic: clean2(String(body.category || "\u05E4\u05EA\u05D5\u05D7"), 80) }).catch(() => {
      });
      return json({ ok: true, mode: "finder", matches: result.matches, message: result.message });
    }
    const session = clean2(body.session, 80);
    if (!/^[a-f0-9-]{36}$/i.test(session)) return json({ ok: false }, 400);
    const sessionHash = await hash("session:" + session);
    const ipHash = await hash("ip:" + (req.headers.get("x-forwarded-for") || "unknown").split(",")[0]);
    if (action === "feedback") {
      if (![-1, 1].includes(body.value) || !/^[a-f0-9-]{36}$/i.test(body.event || "")) return json({ ok: false }, 400);
      const quota2 = await db("rpc/advisor_reserve", "POST", { p_bucket: ipHash, p_action: "feedback" });
      if (!quota2) return json({ ok: false }, 429);
      await db("advisor_events?id=eq." + body.event + "&session_hash=eq." + sessionHash, "PATCH", { feedback: body.value });
      return json({ ok: true });
    }
    if (action === "lead") {
      const businessNumbers = normalizeBusinessNumbers(body.business_numbers);
      const isFinder = body.mode === "finder" || body.lead_kind === "finder" || businessNumbers.length > 0;
      const criteria = [body.category && "\u05EA\u05D7\u05D5\u05DD: " + clean2(String(body.category), 80), body.region && "\u05D0\u05D6\u05D5\u05E8: " + clean2(String(body.region), 80), "\u05EA\u05E7\u05E6\u05D9\u05D1: " + (Number(body.budget_max) > 0 ? Number(body.budget_max).toLocaleString("he-IL") + " \u20AA" : "\u05E4\u05EA\u05D5\u05D7")].filter(Boolean).join(", ");
      const name = clean2(body.name, 120), phone = clean2(body.phone, 40), question = clean2(body.question, 4e3) || (isFinder ? "\u05DE\u05E6\u05D0 \u05DC\u05D9 \u05E2\u05E1\u05E7 \xB7 " + criteria : "");
      const isTest = body.is_test === true || /is_test|בדיקה/i.test(name);
      const digits = phone.replace(/\D/g, "").replace(/^972/, "0");
      if (body.consent !== true || name.length < 2 || !/^05\d{8}$/.test(digits) || question.length < 2 || !/^[a-f0-9-]{36}$/i.test(body.request || "")) return json({ ok: false, message: "\u05D9\u05E9 \u05DC\u05DE\u05DC\u05D0 \u05E9\u05DD, \u05D8\u05DC\u05E4\u05D5\u05DF \u05E0\u05D9\u05D9\u05D3 \u05D5\u05E9\u05D0\u05DC\u05D4 \u05D5\u05DC\u05D0\u05E9\u05E8 \u05D9\u05E6\u05D9\u05E8\u05EA \u05E7\u05E9\u05E8." }, 400);
      const existing = await db("advisor_inquiries?id=eq." + body.request + "&select=id");
      if (existing?.length) return json({ ok: true });
      const quota2 = await db("rpc/advisor_reserve", "POST", { p_bucket: ipHash, p_action: "lead" });
      if (!quota2) return json({ ok: false, message: "\u05D0\u05E4\u05E9\u05E8 \u05DC\u05E4\u05E0\u05D5\u05EA \u05D0\u05DC\u05D9\u05E0\u05D5 \u05D1\u05D8\u05DC\u05E4\u05D5\u05DF 0774446707." }, 429);
      const transcript = body.shareConversation === true && Array.isArray(body.messages) ? body.messages.slice(-24).filter((m) => ["user", "assistant"].includes(m.role)).map((m) => ({ role: m.role, content: clean2(m.content, 3e3) })) : null;
      const shown = await shownBusinesses(businessNumbers);
      let lead;
      if (isTest) {
        const rows = await db("leads", "POST", { type: "buyer", full_name: /is_test/i.test(name) ? name : name + " (is_test)", first_name: name.split(" ")[0], phone: digits, source: "is_test", is_test:true, status: "\u05D1\u05D3\u05D9\u05E7\u05D4", website_purpose_guess: isFinder ? "\u05DE\u05E6\u05D0 \u05DC\u05D9 \u05E2\u05E1\u05E7 (\u05D1\u05D3\u05D9\u05E7\u05D4)" : "\u05E9\u05D0\u05DC\u05D4 \u05DE\u05D4\u05D9\u05D5\u05E2\u05E5 (\u05D1\u05D3\u05D9\u05E7\u05D4)", website_inquiry_kind: isFinder ? "buyer" : "question", notes: "[\u05D1\u05D3\u05D9\u05E7\u05D4 \u05DE\u05D4\u05D9\u05D5\u05E2\u05E5 \u05D1\u05D0\u05EA\u05E8]\n" + question, agreement_status: "\u05D0\u05D9\u05DF \u05D4\u05E1\u05DB\u05DD", is_archived: true, archive_reason: "is_test", archived_at: (/* @__PURE__ */ new Date()).toISOString() });
        lead = rows?.[0]?.id;
      } else {
        lead = await db("rpc/advisor_capture", "POST", { p_request: body.request, p_name: name, p_phone: digits, p_question: question, p_message: clean2(body.message), p_transcript: transcript, p_transcript_consent: body.shareConversation === true, p_source: clean2(body.traffic, 500) });
      }
      if(typeof lead === "string") await db("rpc/bsd_capture_exposure","POST",{p_lead_id:lead,p:exposurePayload(body)});
      await linkLeadToBusinesses(typeof lead === "string" ? lead : null, shown).catch((e) => console.error("finder link failed", e?.message));
      await db("advisor_events", "POST", { session_hash: sessionHash, kind: isTest ? "lead_test" : "lead", topic: isFinder ? "\u05DE\u05E6\u05D0 \u05DC\u05D9 \u05E2\u05E1\u05E7" : topic(question), lead_id: lead }).catch(() => {
      });
      if(!isTest) await sendAdvisorAlert({ name, phone: digits, question, message: clean2(body.message), source: clean2(body.traffic, 200), leadId: typeof lead === "string" ? lead : null, isTest, finder: isFinder, shown });
      return json({ ok: true });
    }
    if (action !== "chat") return json({ ok: false }, 400);
    const input = Array.isArray(body.messages) ? body.messages.slice(-24).filter((m) => ["user", "assistant"].includes(m.role)).map((m) => ({ role: m.role, content: clean2(m.content, 3e3) })) : [];
    if (!input.length || input.at(-1).role !== "user" || !input.at(-1).content || input.reduce((n, m) => n + m.content.length, 0) > 24e3) return json({ ok: false }, 400);
    if (needsBSDService(input.at(-1).content)) {
      await db("advisor_events", "POST", { session_hash: sessionHash, kind: "service_referral", topic: topic(input.at(-1).content) }).catch(() => {
      });
      return json({ handoff: true, message: SERVICE_REPLY });
    }
    const settings = (await db("advisor_settings?select=enabled,model,daily_limit"))[0];
    const quota = await db("rpc/advisor_reserve", "POST", { p_bucket: ipHash, p_action: "chat" });
    if (!quota || !settings?.enabled) return json({ handoff: true, message: FALLBACK });
    if (!Deno.env.get("ANTHROPIC_API_KEY") && !Deno.env.get("OPENAI_API_KEY")) return json({ handoff: true, message: FALLBACK });
    const knowledge = await db("advisor_knowledge?approved=eq.true&select=title,body&limit=30");
    let listings = [];
    try {
      if (/מחפש|עסקים למכירה|מפעל|חנות|לרכוש עסק/.test(input.at(-1).content)) {
        const r = await fetch(DB + "/rest/v1/public_business_listings?select=business_number,anon_display_name,field,category,region,asking_price,short_description&limit=60", { headers: { apikey: PUBLIC_KEY } });
        if (r.ok) listings = await r.json();
      }
    } catch {
    }
    const instructions = PROMPT + "\n\u05EA\u05D0\u05E8\u05D9\u05DA: " + (/* @__PURE__ */ new Date()).toISOString().slice(0, 10) + "\n\u05D9\u05D3\u05E2 \u05DE\u05D0\u05D5\u05E9\u05E8:\n" + JSON.stringify(knowledge).slice(0, 14e3) + "\n\u05E2\u05E1\u05E7\u05D9\u05DD \u05E6\u05D9\u05D1\u05D5\u05E8\u05D9\u05D9\u05DD \u05D1\u05DC\u05D1\u05D3:\n" + JSON.stringify(listings).slice(0, 18e3);
    const regulated = /מע.?מ|מיסוי|מס הכנסה|מס רכישה|מס רווח|חוק|משפטי|רגול|הסכם/.test(input.map((m) => m.content).join(" "));
    const enc = new TextEncoder();
    const stream = new ReadableStream({ async start(controller) {
      const send = (v) => controller.enqueue(enc.encode(JSON.stringify(v) + "\n"));
      const providers = [{ name: "claude", key: Deno.env.get("ANTHROPIC_API_KEY") }, { name: "openai", key: Deno.env.get("OPENAI_API_KEY") }];
      let answered = false;
      for (const provider of providers) {
        if (!provider.key) continue;
        const isClaude = provider.name === "claude";
        let reader, output = "", completed = false, usage = { input_tokens: 0, output_tokens: 0 }, stopReason = "", searches = 0, officialSource = false;
        try {
          const r = await fetch(isClaude ? "https://api.anthropic.com/v1/messages" : "https://api.openai.com/v1/responses", {
            method: "POST",
            signal: AbortSignal.timeout(45e3),
            headers: isClaude ? { "x-api-key": provider.key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" } : { Authorization: "Bearer " + provider.key, "Content-Type": "application/json" },
            body: JSON.stringify(isClaude ? { model: "claude-sonnet-5", max_tokens: 2200, thinking: { type: "disabled" }, stream: true, system: instructions, messages: input, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 2, ...regulated ? { allowed_domains: ["gov.il", "boi.org.il"] } : {} }] } : { model: settings.model || "gpt-5.4", store: false, stream: true, max_output_tokens: 2200, reasoning: { effort: "low" }, tools: [{ type: "web_search", ...regulated ? { filters: { allowed_domains: ["gov.il", "boi.org.il"] } } : {} }], max_tool_calls: 2, instructions, input })
          });
          if (!r.ok || !r.body) throw new Error("provider_" + r.status);
          reader = r.body.getReader();
          let buffer = "";
          const dec = new TextDecoder();
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += dec.decode(value, { stream: true });
            const parts = buffer.split("\n\n");
            buffer = parts.pop() || "";
            for (const part of parts) {
              const data = part.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n");
              if (!data || data === "[DONE]") continue;
              const e = JSON.parse(data);
              const delta = isClaude ? e.type === "content_block_delta" && e.delta?.type === "text_delta" ? e.delta.text : null : e.type === "response.output_text.delta" ? e.delta : null;
              if (delta) {
                output += delta;
                send({ delta });
              }
              const citation = isClaude ? e.delta?.citation : e.annotation;
              if (citation?.url) {
                try {
                  const h = new URL(citation.url).hostname;
                  officialSource = officialSource || h === "gov.il" || h.endsWith(".gov.il") || h === "boi.org.il" || h.endsWith(".boi.org.il");
                } catch {
                }
              }
              if (isClaude && e.type === "content_block_delta" && e.delta?.type === "citations_delta") send({ citation: e.delta.citation });
              if (!isClaude && e.type === "response.output_text.annotation.added" && e.annotation?.type === "url_citation") send({ citation: e.annotation });
              if (isClaude && e.type === "message_start") usage = e.message?.usage || usage;
              if (isClaude && e.type === "message_delta") {
                usage = { ...usage, ...e.usage };
                stopReason = e.delta?.stop_reason || "";
              }
              if (isClaude && e.type === "message_stop") completed = stopReason === "end_turn";
              if (!isClaude && e.type === "response.output_item.done" && e.item?.type === "web_search_call") searches++;
              if (!isClaude && e.type === "response.completed") {
                completed = true;
                usage = e.response?.usage || usage;
              }
              if (["error", "response.failed", "response.incomplete"].includes(e.type)) throw new Error("incomplete");
            }
          }
          if (!completed || !output.trim() || regulated && !officialSource) throw new Error("incomplete");
          const rows = await db("advisor_events", "POST", { session_hash: sessionHash, kind: "answer", provider: provider.name, web_searches: isClaude ? usage.server_tool_use?.web_search_requests || 0 : searches, topic: topic(input.at(-1).content), input_tokens: usage.input_tokens || 0, output_tokens: usage.output_tokens || 0 }).catch(() => []);
          send({ done: true, event: rows?.[0]?.id });
          answered = true;
          break;
        } catch {
          if (output) send({ reset: true });
          await db("advisor_events", "POST", { session_hash: sessionHash, kind: "error", provider: provider.name, web_searches: isClaude ? usage.server_tool_use?.web_search_requests || 0 : searches, topic: topic(input.at(-1).content), input_tokens: usage.input_tokens || 0, output_tokens: usage.output_tokens || 0 }).catch(() => {
          });
        } finally {
          if (reader) await reader.cancel().catch(() => {
          });
        }
      }
      if (!answered) send({ handoff: true, message: FALLBACK });
      controller.close();
    } });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return json({ handoff: true, message: FALLBACK });
  }
}
export {
  advisorAlert,
  originAllowed
};
