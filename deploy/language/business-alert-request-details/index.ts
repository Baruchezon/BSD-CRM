// supabase/functions/business-alert-request-details/index.ts
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { Buffer } from "node:buffer";

// copy/he.json
var he_default = {
  tabs: {
    all: "\u05D4\u05DB\u05DC",
    website: "\u05E0\u05E8\u05E9\u05DD \u05D3\u05E8\u05DA \u05D4\u05D0\u05EA\u05E8",
    ourLink: "\u05D9\u05D6\u05D5\u05DD \u05E9\u05DC\u05E0\u05D5"
  },
  badges: {
    website: "\u05E0\u05E8\u05E9\u05DD \u05D3\u05E8\u05DA \u05D4\u05D0\u05EA\u05E8",
    vip: "VIP",
    our_link: "\u05D9\u05D6\u05D5\u05DD \u05E9\u05DC\u05E0\u05D5",
    manual: "\u05D9\u05D6\u05D5\u05DD \u05E9\u05DC\u05E0\u05D5",
    call: "\u05D9\u05D6\u05D5\u05DD \u05E9\u05DC\u05E0\u05D5"
  },
  list: {
    title: "\u05E0\u05E8\u05E9\u05DE\u05D9\u05DD \u05DC\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD",
    intro: "\u05DB\u05D0\u05DF \u05E8\u05D5\u05D0\u05D9\u05DD \u05DE\u05D9 \u05E0\u05E8\u05E9\u05DD \u05DC\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD. \u05D4\u05E8\u05E9\u05D9\u05DE\u05D4 \u05DC\u05E7\u05E8\u05D9\u05D0\u05D4 \u05D1\u05DC\u05D1\u05D3, \u05D5\u05D1\u05DC\u05D9 \u05E9\u05DC\u05D9\u05D7\u05D4.",
    empty: "\u05D0\u05D9\u05DF \u05E0\u05E8\u05E9\u05DE\u05D9\u05DD \u05DC\u05D4\u05E6\u05D2\u05D4 \u05D1\u05DE\u05E1\u05E0\u05DF \u05D4\u05D6\u05D4.",
    columns: {
      name: "\u05E9\u05DD",
      source: "\u05DE\u05E7\u05D5\u05E8",
      looking: "\u05DE\u05D4 \u05DE\u05D7\u05E4\u05E9",
      budget: "\u05EA\u05E7\u05E6\u05D9\u05D1",
      signed: "\u05E0\u05E8\u05E9\u05DD",
      sends: "\u05E9\u05DC\u05D9\u05D7\u05D5\u05EA"
    },
    openBudget: "\u05E4\u05EA\u05D5\u05D7 \u05DC\u05D4\u05E6\u05E2\u05D5\u05EA",
    noSends: "\u05E2\u05D3\u05D9\u05D9\u05DF \u05DC\u05D0 \u05E0\u05E9\u05DC\u05D7",
    sendsCount: "\u05E2\u05E1\u05E7\u05D9\u05DD \u05E0\u05E9\u05DC\u05D7\u05D5"
  },
  filters: {
    search: "\u05D7\u05D9\u05E4\u05D5\u05E9 \u05DC\u05E4\u05D9 \u05E9\u05DD, \u05D8\u05DC\u05E4\u05D5\u05DF \u05D0\u05D5 \u05D0\u05D9\u05DE\u05D9\u05D9\u05DC",
    source: "\u05DE\u05E7\u05D5\u05E8",
    sector: "\u05EA\u05D7\u05D5\u05DD",
    region: "\u05D0\u05D6\u05D5\u05E8",
    budgetMin: "\u05EA\u05E7\u05E6\u05D9\u05D1 \u05DE-",
    budgetMax: "\u05EA\u05E7\u05E6\u05D9\u05D1 \u05E2\u05D3",
    status: "\u05DE\u05E6\u05D1",
    all: "\u05D4\u05DB\u05DC",
    active: "\u05E4\u05E2\u05D9\u05DC",
    unsubscribedEmail: "\u05D4\u05D5\u05E1\u05E8 \u05DE\u05D0\u05D9\u05DE\u05D9\u05D9\u05DC",
    unsubscribedWhatsapp: "\u05D4\u05D5\u05E1\u05E8 \u05DE\u05D5\u05D5\u05D0\u05D8\u05E1\u05D0\u05E4",
    unsubscribedAll: "\u05D4\u05D5\u05E1\u05E8 \u05DE\u05D4\u05DB\u05DC",
    doNotCall: "\u05DC\u05D0 \u05DC\u05D4\u05EA\u05E7\u05E9\u05E8"
  },
  stats: {
    total: "\u05E1\u05D4\u05F4\u05DB \u05E0\u05E8\u05E9\u05DE\u05D9\u05DD",
    week: "\u05D7\u05D3\u05E9\u05D9\u05DD \u05D4\u05E9\u05D1\u05D5\u05E2",
    active: "\u05E4\u05E2\u05D9\u05DC\u05D9\u05DD",
    unsubscribed: "\u05D4\u05D5\u05E1\u05E8\u05D5",
    sends: "\u05E9\u05DC\u05D9\u05D7\u05D5\u05EA",
    bySource: "\u05DC\u05E4\u05D9 \u05DE\u05E7\u05D5\u05E8",
    bySector: "\u05DC\u05E4\u05D9 \u05EA\u05D7\u05D5\u05DD",
    byRegion: "\u05DC\u05E4\u05D9 \u05D0\u05D6\u05D5\u05E8",
    overTime: "\u05D4\u05E8\u05E9\u05DE\u05D5\u05EA \u05DC\u05D0\u05D5\u05E8\u05DA \u05D6\u05DE\u05DF",
    campaigns: "\u05DC\u05E4\u05D9 \u05E7\u05DE\u05E4\u05D9\u05D9\u05DF",
    noCampaign: "\u05D1\u05DC\u05D9 \u05E7\u05DE\u05E4\u05D9\u05D9\u05DF"
  },
  card: {
    close: "\u05E1\u05D2\u05D9\u05E8\u05D4",
    phone: "\u05D8\u05DC\u05E4\u05D5\u05DF",
    email: "\u05D0\u05D9\u05DE\u05D9\u05D9\u05DC",
    channels: "\u05E2\u05E8\u05D5\u05E6\u05D9\u05DD \u05E9\u05D0\u05D5\u05E9\u05E8\u05D5",
    sectors: "\u05EA\u05D7\u05D5\u05DE\u05D9\u05DD",
    budget: "\u05EA\u05E7\u05E6\u05D9\u05D1",
    regions: "\u05D0\u05D6\u05D5\u05E8\u05D9\u05DD",
    freeText: "\u05D1\u05DE\u05D9\u05DC\u05D9\u05DD \u05E9\u05DC\u05D4\u05DD",
    address: "\u05E4\u05E0\u05D9\u05D9\u05D4",
    addressUnknown: "\u05DC\u05D0 \u05E6\u05D5\u05D9\u05DF",
    addressM: "\u05D2\u05D1\u05E8",
    addressF: "\u05D0\u05D9\u05E9\u05D4",
    consent: "\u05D4\u05E1\u05DB\u05DE\u05D4",
    unsubscribe: "\u05DE\u05E6\u05D1 \u05D4\u05E1\u05E8\u05D4",
    utm: "\u05DE\u05E7\u05D5\u05E8 \u05D4\u05D2\u05E2\u05D4",
    dial: "\u05D7\u05D9\u05D5\u05D2",
    whatsapp: "\u05D5\u05D5\u05D0\u05D8\u05E1\u05D0\u05E4",
    mail: "\u05D0\u05D9\u05DE\u05D9\u05D9\u05DC \u05D9\u05D3\u05E0\u05D9",
    doNotCall: "\u05DC\u05D0 \u05DC\u05D4\u05EA\u05E7\u05E9\u05E8",
    unsubEmail: "\u05D4\u05E1\u05E8\u05D4 \u05DE\u05D0\u05D9\u05DE\u05D9\u05D9\u05DC",
    unsubWhatsapp: "\u05D4\u05E1\u05E8\u05D4 \u05DE\u05D5\u05D5\u05D0\u05D8\u05E1\u05D0\u05E4",
    unsubAll: "\u05D4\u05E1\u05E8\u05D4 \u05DE\u05D4\u05DB\u05DC",
    reactivate: "\u05D4\u05D7\u05D6\u05E8\u05D4 \u05DC\u05E4\u05E2\u05D9\u05DC",
    add: "\u05D4\u05D5\u05E1\u05E4\u05EA \u05E0\u05E8\u05E9\u05DD \u05E9\u05D9\u05D6\u05DE\u05E0\u05D5",
    sendsTitle: "\u05DE\u05D4 \u05E0\u05E9\u05DC\u05D7",
    noSends: "\u05E2\u05D3\u05D9\u05D9\u05DF \u05DC\u05D0 \u05E0\u05E9\u05DC\u05D7 \u05E2\u05D3\u05DB\u05D5\u05DF. \u05DB\u05E9\u05EA\u05D9\u05E9\u05DC\u05D7, \u05D4\u05D5\u05D0 \u05D9\u05D5\u05E4\u05D9\u05E2 \u05DB\u05D0\u05DF.",
    internalOnly: "\u05D4\u05E9\u05DD \u05D4\u05E4\u05E0\u05D9\u05DE\u05D9 \u05D2\u05DC\u05D5\u05D9 \u05E8\u05E7 \u05DB\u05D0\u05DF, \u05DC\u05D0 \u05D1\u05E4\u05E0\u05D9\u05D9\u05D4 \u05DC\u05E0\u05E8\u05E9\u05DD."
  },
  manual: {
    title: "\u05E0\u05E8\u05E9\u05DD \u05E9\u05D9\u05D6\u05DE\u05E0\u05D5",
    needConsent: "\u05E6\u05E8\u05D9\u05DA \u05DC\u05E8\u05E9\u05D5\u05DD \u05D0\u05EA \u05E0\u05D5\u05E1\u05D7 \u05D4\u05D4\u05E1\u05DB\u05DE\u05D4 \u05E9\u05E7\u05D9\u05D1\u05DC\u05E0\u05D5, \u05DC\u05E4\u05E0\u05D9 \u05D4\u05E9\u05DE\u05D9\u05E8\u05D4.",
    saved: "\u05E0\u05E9\u05DE\u05E8. \u05EA\u05D5\u05D3\u05D4 \u05E9\u05E8\u05E9\u05DE\u05EA \u05D0\u05EA \u05D4\u05D4\u05E1\u05DB\u05DE\u05D4.",
    sources: {
      link: "\u05E7\u05D9\u05E9\u05D5\u05E8 \u05E9\u05E9\u05DC\u05D7\u05E0\u05D5",
      manual: "\u05D4\u05D5\u05E1\u05E4\u05D4 \u05D9\u05D3\u05E0\u05D9\u05EA",
      call: "\u05E9\u05D9\u05D7\u05EA \u05D8\u05DC\u05E4\u05D5\u05DF"
    }
  },
  footer: {
    phones: [
      { label: "\u05D8\u05DC\u05E4\u05D5\u05DF BSD", display: "077-444-6707", tel: "tel:+972774446707" },
      { label: "\u05E0\u05D9\u05D9\u05D3", display: "054-2424999", tel: "tel:+972542424999" }
    ]
  },
  email: {
    subject: {
      male: "\u05DE\u05E6\u05D0\u05E0\u05D5 \u05E2\u05E1\u05E7 \u05E9\u05DE\u05EA\u05D0\u05D9\u05DD \u05DC\u05E4\u05E8\u05D5\u05E4\u05D9\u05DC \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA",
      female: "\u05DE\u05E6\u05D0\u05E0\u05D5 \u05E2\u05E1\u05E7 \u05E9\u05DE\u05EA\u05D0\u05D9\u05DD \u05DC\u05E4\u05E8\u05D5\u05E4\u05D9\u05DC \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA",
      neutral: "\u05DE\u05E6\u05D0\u05E0\u05D5 \u05E2\u05E1\u05E7 \u05E9\u05DE\u05EA\u05D0\u05D9\u05DD \u05DC\u05E4\u05E8\u05D5\u05E4\u05D9\u05DC \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA"
    },
    headline: {
      male: "\u05E2\u05DC \u05E4\u05D9 \u05D4\u05E1\u05D9\u05E0\u05D5\u05DF \u05E9\u05E2\u05E9\u05D9\u05E0\u05D5 \u05DC\u05E4\u05D9 \u05D4\u05E4\u05E8\u05D5\u05E4\u05D9\u05DC \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA, \u05D4\u05E2\u05E1\u05E7 \u05D4\u05D6\u05D4 \u05DE\u05EA\u05D0\u05D9\u05DD \u05DC\u05DA",
      female: "\u05E2\u05DC \u05E4\u05D9 \u05D4\u05E1\u05D9\u05E0\u05D5\u05DF \u05E9\u05E2\u05E9\u05D9\u05E0\u05D5 \u05DC\u05E4\u05D9 \u05D4\u05E4\u05E8\u05D5\u05E4\u05D9\u05DC \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA, \u05D4\u05E2\u05E1\u05E7 \u05D4\u05D6\u05D4 \u05DE\u05EA\u05D0\u05D9\u05DD \u05DC\u05DA",
      neutral: "\u05E2\u05DC \u05E4\u05D9 \u05D4\u05E1\u05D9\u05E0\u05D5\u05DF \u05E9\u05E2\u05E9\u05D9\u05E0\u05D5 \u05DC\u05E4\u05D9 \u05D4\u05E4\u05E8\u05D5\u05E4\u05D9\u05DC \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA, \u05D4\u05E2\u05E1\u05E7 \u05D4\u05D6\u05D4 \u05DE\u05EA\u05D0\u05D9\u05DD \u05DC\u05DA"
    },
    warm: {
      male: "\u05E8\u05E7 \u05D0\u05DD \u05E0\u05D5\u05D7 \u05DC\u05DA. \u05D0\u05E0\u05D7\u05E0\u05D5 \u05DC\u05D0 \u05E8\u05D5\u05E6\u05D9\u05DD \u05DC\u05D4\u05E2\u05DE\u05D9\u05E1.",
      female: "\u05E8\u05E7 \u05D0\u05DD \u05E0\u05D5\u05D7\u05D4 \u05DC\u05DA. \u05D0\u05E0\u05D7\u05E0\u05D5 \u05DC\u05D0 \u05E8\u05D5\u05E6\u05D9\u05DD \u05DC\u05D4\u05E2\u05DE\u05D9\u05E1.",
      neutral: "\u05E8\u05E7 \u05D0\u05DD \u05D6\u05D4 \u05D6\u05DE\u05DF \u05D8\u05D5\u05D1. \u05D0\u05E0\u05D7\u05E0\u05D5 \u05DC\u05D0 \u05E8\u05D5\u05E6\u05D9\u05DD \u05DC\u05D4\u05E2\u05DE\u05D9\u05E1."
    },
    link: {
      male: "\u05DC\u05E2\u05DE\u05D5\u05D3 \u05D4\u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9",
      female: "\u05DC\u05E2\u05DE\u05D5\u05D3 \u05D4\u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9",
      neutral: "\u05DC\u05E2\u05DE\u05D5\u05D3 \u05D4\u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9"
    },
    unsubscribe: {
      male: "\u05D4\u05E1\u05E8\u05D4 \u05DE\u05E8\u05E9\u05D9\u05DE\u05EA \u05D4\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD",
      female: "\u05D4\u05E1\u05E8\u05D4 \u05DE\u05E8\u05E9\u05D9\u05DE\u05EA \u05D4\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD",
      neutral: "\u05D4\u05E1\u05E8\u05D4 \u05DE\u05E8\u05E9\u05D9\u05DE\u05EA \u05D4\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD"
    },
    signupSubject: {
      male: "\u05E0\u05E8\u05E9\u05DE\u05EA \u05DC\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD \u05E2\u05DC \u05E2\u05E1\u05E7\u05D9\u05DD \u05DC\u05DE\u05DB\u05D9\u05E8\u05D4",
      female: "\u05E0\u05E8\u05E9\u05DE\u05EA \u05DC\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD \u05E2\u05DC \u05E2\u05E1\u05E7\u05D9\u05DD \u05DC\u05DE\u05DB\u05D9\u05E8\u05D4",
      neutral: "\u05E0\u05E8\u05E9\u05DE\u05EA \u05DC\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD \u05E2\u05DC \u05E2\u05E1\u05E7\u05D9\u05DD \u05DC\u05DE\u05DB\u05D9\u05E8\u05D4"
    },
    signupThanks: {
      male: "\u05EA\u05D5\u05D3\u05D4 \u05E9\u05E0\u05E8\u05E9\u05DE\u05EA",
      female: "\u05EA\u05D5\u05D3\u05D4 \u05E9\u05E0\u05E8\u05E9\u05DE\u05EA",
      neutral: "\u05EA\u05D5\u05D3\u05D4 \u05E9\u05E0\u05E8\u05E9\u05DE\u05EA"
    },
    signupBody: {
      male: "\u05D1\u05DC\u05D9 \u05D4\u05E6\u05E4\u05D5\u05EA \u05D5\u05D1\u05DC\u05D9 \u05E1\u05E4\u05D0\u05DD \u2013 \u05E0\u05E9\u05DC\u05D7 \u05DC\u05DA \u05E8\u05E7 \u05E2\u05E1\u05E7\u05D9\u05DD \u05E9\u05D1\u05D0\u05DE\u05EA \u05DE\u05EA\u05D0\u05D9\u05DE\u05D9\u05DD.",
      female: "\u05D1\u05DC\u05D9 \u05D4\u05E6\u05E4\u05D5\u05EA \u05D5\u05D1\u05DC\u05D9 \u05E1\u05E4\u05D0\u05DD \u2013 \u05E0\u05E9\u05DC\u05D7 \u05DC\u05DA \u05E8\u05E7 \u05E2\u05E1\u05E7\u05D9\u05DD \u05E9\u05D1\u05D0\u05DE\u05EA \u05DE\u05EA\u05D0\u05D9\u05DE\u05D9\u05DD.",
      neutral: "\u05D1\u05DC\u05D9 \u05D4\u05E6\u05E4\u05D5\u05EA \u05D5\u05D1\u05DC\u05D9 \u05E1\u05E4\u05D0\u05DD \u2013 \u05E0\u05E9\u05DC\u05D7 \u05DC\u05DA \u05E8\u05E7 \u05E2\u05E1\u05E7\u05D9\u05DD \u05E9\u05D1\u05D0\u05DE\u05EA \u05DE\u05EA\u05D0\u05D9\u05DE\u05D9\u05DD."
    },
    signupKeep: {
      male: "\u05D4\u05E4\u05E8\u05D8\u05D9\u05DD \u05E9\u05DE\u05D5\u05E8\u05D9\u05DD \u05D0\u05E6\u05DC\u05E0\u05D5 \u05D5\u05DE\u05E9\u05DE\u05E9\u05D9\u05DD \u05E8\u05E7 \u05DC\u05E9\u05DC\u05D9\u05D7\u05EA \u05D4\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD \u05D4\u05D0\u05DC\u05D4.",
      female: "\u05D4\u05E4\u05E8\u05D8\u05D9\u05DD \u05E9\u05DE\u05D5\u05E8\u05D9\u05DD \u05D0\u05E6\u05DC\u05E0\u05D5 \u05D5\u05DE\u05E9\u05DE\u05E9\u05D9\u05DD \u05E8\u05E7 \u05DC\u05E9\u05DC\u05D9\u05D7\u05EA \u05D4\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD \u05D4\u05D0\u05DC\u05D4.",
      neutral: "\u05D4\u05E4\u05E8\u05D8\u05D9\u05DD \u05E9\u05DE\u05D5\u05E8\u05D9\u05DD \u05D0\u05E6\u05DC\u05E0\u05D5 \u05D5\u05DE\u05E9\u05DE\u05E9\u05D9\u05DD \u05E8\u05E7 \u05DC\u05E9\u05DC\u05D9\u05D7\u05EA \u05D4\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD \u05D4\u05D0\u05DC\u05D4."
    },
    signupRemove: {
      male: "\u05EA\u05D5\u05DB\u05DC \u05DC\u05D4\u05E1\u05D9\u05E8 \u05D0\u05EA \u05E2\u05E6\u05DE\u05DA \u05D1\u05DB\u05DC \u05E2\u05EA, \u05D1\u05DC\u05D9 \u05E1\u05D9\u05D1\u05D4.",
      female: "\u05EA\u05D5\u05DB\u05DC\u05D9 \u05DC\u05D4\u05E1\u05D9\u05E8 \u05D0\u05EA \u05E2\u05E6\u05DE\u05DA \u05D1\u05DB\u05DC \u05E2\u05EA, \u05D1\u05DC\u05D9 \u05E1\u05D9\u05D1\u05D4.",
      neutral: "\u05D0\u05E4\u05E9\u05E8 \u05DC\u05D4\u05E1\u05D9\u05E8 \u05D0\u05EA \u05E2\u05E6\u05DE\u05DA \u05D1\u05DB\u05DC \u05E2\u05EA, \u05D1\u05DC\u05D9 \u05E1\u05D9\u05D1\u05D4."
    }
  },
  whatsapp: {
    prefill: {
      male: "\u05E9\u05DC\u05D5\u05DD, \u05DB\u05D0\u05DF BSD - \u05E2\u05E1\u05E7\u05D9\u05DD \u05DC\u05DE\u05DB\u05D9\u05E8\u05D4.\n\u05D9\u05E9 \u05E2\u05D3\u05DB\u05D5\u05DF \u05E7\u05E6\u05E8 \u05E9\u05E2\u05E9\u05D5\u05D9 \u05DC\u05D4\u05EA\u05D0\u05D9\u05DD \u05DC\u05DA, \u05E8\u05E7 \u05D0\u05DD \u05E0\u05D5\u05D7 \u05DC\u05DA.\n\u05DC\u05D4\u05E1\u05E8\u05D4 \u05D4\u05E9\u05D1 \u05D4\u05E1\u05E8",
      female: "\u05E9\u05DC\u05D5\u05DD, \u05DB\u05D0\u05DF BSD - \u05E2\u05E1\u05E7\u05D9\u05DD \u05DC\u05DE\u05DB\u05D9\u05E8\u05D4.\n\u05D9\u05E9 \u05E2\u05D3\u05DB\u05D5\u05DF \u05E7\u05E6\u05E8 \u05E9\u05E2\u05E9\u05D5\u05D9 \u05DC\u05D4\u05EA\u05D0\u05D9\u05DD \u05DC\u05DA, \u05E8\u05E7 \u05D0\u05DD \u05E0\u05D5\u05D7\u05D4 \u05DC\u05DA.\n\u05DC\u05D4\u05E1\u05E8\u05D4 \u05D4\u05E9\u05D9\u05D1\u05D9 \u05D4\u05E1\u05E8",
      neutral: "\u05E9\u05DC\u05D5\u05DD, \u05DB\u05D0\u05DF BSD - \u05E2\u05E1\u05E7\u05D9\u05DD \u05DC\u05DE\u05DB\u05D9\u05E8\u05D4.\n\u05D9\u05E9 \u05E2\u05D3\u05DB\u05D5\u05DF \u05E7\u05E6\u05E8 \u05E9\u05E2\u05E9\u05D5\u05D9 \u05DC\u05D4\u05EA\u05D0\u05D9\u05DD \u05DC\u05DA, \u05E8\u05E7 \u05D0\u05DD \u05D6\u05D4 \u05D6\u05DE\u05DF \u05D8\u05D5\u05D1.\n\u05DC\u05D4\u05E1\u05E8\u05D4 \u05D0\u05E4\u05E9\u05E8 \u05DC\u05D4\u05E9\u05D9\u05D1 \u05D4\u05E1\u05E8"
    }
  },
  unsubscribe: {
    successTitle: {
      male: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05D1\u05D4\u05E6\u05DC\u05D7\u05D4",
      female: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05D1\u05D4\u05E6\u05DC\u05D7\u05D4",
      neutral: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05D1\u05D4\u05E6\u05DC\u05D7\u05D4"
    },
    successDetail: {
      male: "\u05EA\u05DE\u05D9\u05D3 \u05EA\u05D5\u05DB\u05DC \u05DC\u05D7\u05D6\u05D5\u05E8.",
      female: "\u05EA\u05DE\u05D9\u05D3 \u05EA\u05D5\u05DB\u05DC\u05D9 \u05DC\u05D7\u05D6\u05D5\u05E8.",
      neutral: "\u05EA\u05DE\u05D9\u05D3 \u05D0\u05E4\u05E9\u05E8 \u05DC\u05D7\u05D6\u05D5\u05E8."
    },
    successAll: {
      male: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05DE\u05DB\u05DC \u05D4\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD. \u05EA\u05DE\u05D9\u05D3 \u05EA\u05D5\u05DB\u05DC \u05DC\u05D7\u05D6\u05D5\u05E8.",
      female: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05DE\u05DB\u05DC \u05D4\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD. \u05EA\u05DE\u05D9\u05D3 \u05EA\u05D5\u05DB\u05DC\u05D9 \u05DC\u05D7\u05D6\u05D5\u05E8.",
      neutral: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05DE\u05DB\u05DC \u05D4\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD. \u05EA\u05DE\u05D9\u05D3 \u05D0\u05E4\u05E9\u05E8 \u05DC\u05D7\u05D6\u05D5\u05E8."
    },
    successEmail: {
      male: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05DE\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9 \u05D4\u05D0\u05D9\u05DE\u05D9\u05D9\u05DC. \u05EA\u05DE\u05D9\u05D3 \u05EA\u05D5\u05DB\u05DC \u05DC\u05D7\u05D6\u05D5\u05E8.",
      female: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05DE\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9 \u05D4\u05D0\u05D9\u05DE\u05D9\u05D9\u05DC. \u05EA\u05DE\u05D9\u05D3 \u05EA\u05D5\u05DB\u05DC\u05D9 \u05DC\u05D7\u05D6\u05D5\u05E8.",
      neutral: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05DE\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9 \u05D4\u05D0\u05D9\u05DE\u05D9\u05D9\u05DC. \u05EA\u05DE\u05D9\u05D3 \u05D0\u05E4\u05E9\u05E8 \u05DC\u05D7\u05D6\u05D5\u05E8."
    },
    successWhatsapp: {
      male: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05DE\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9 \u05D4\u05D5\u05D5\u05D0\u05D8\u05E1\u05D0\u05E4. \u05EA\u05DE\u05D9\u05D3 \u05EA\u05D5\u05DB\u05DC \u05DC\u05D7\u05D6\u05D5\u05E8.",
      female: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05DE\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9 \u05D4\u05D5\u05D5\u05D0\u05D8\u05E1\u05D0\u05E4. \u05EA\u05DE\u05D9\u05D3 \u05EA\u05D5\u05DB\u05DC\u05D9 \u05DC\u05D7\u05D6\u05D5\u05E8.",
      neutral: "\u05D4\u05D5\u05E1\u05E8\u05EA \u05DE\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9 \u05D4\u05D5\u05D5\u05D0\u05D8\u05E1\u05D0\u05E4. \u05EA\u05DE\u05D9\u05D3 \u05D0\u05E4\u05E9\u05E8 \u05DC\u05D7\u05D6\u05D5\u05E8."
    },
    invalidTitle: {
      male: "\u05D4\u05E7\u05D9\u05E9\u05D5\u05E8 \u05D0\u05D9\u05E0\u05D5 \u05EA\u05E7\u05D9\u05DF",
      female: "\u05D4\u05E7\u05D9\u05E9\u05D5\u05E8 \u05D0\u05D9\u05E0\u05D5 \u05EA\u05E7\u05D9\u05DF",
      neutral: "\u05D4\u05E7\u05D9\u05E9\u05D5\u05E8 \u05D0\u05D9\u05E0\u05D5 \u05EA\u05E7\u05D9\u05DF"
    },
    invalidDetail: {
      male: "\u05D4\u05E7\u05D9\u05E9\u05D5\u05E8 \u05D7\u05E1\u05E8 \u05D0\u05D5 \u05D9\u05E9\u05DF. \u05DC\u05D0 \u05D1\u05D5\u05E6\u05E2 \u05E9\u05D9\u05E0\u05D5\u05D9.",
      female: "\u05D4\u05E7\u05D9\u05E9\u05D5\u05E8 \u05D7\u05E1\u05E8 \u05D0\u05D5 \u05D9\u05E9\u05DF. \u05DC\u05D0 \u05D1\u05D5\u05E6\u05E2 \u05E9\u05D9\u05E0\u05D5\u05D9.",
      neutral: "\u05D4\u05E7\u05D9\u05E9\u05D5\u05E8 \u05D7\u05E1\u05E8 \u05D0\u05D5 \u05D9\u05E9\u05DF. \u05DC\u05D0 \u05D1\u05D5\u05E6\u05E2 \u05E9\u05D9\u05E0\u05D5\u05D9."
    }
  },
  pendingApproval: {
    approval: "pending approval",
    financing: {
      male: "\u05D0\u05E0\u05D7\u05E0\u05D5 \u05D2\u05DD \u05DE\u05E1\u05D9\u05D9\u05E2\u05D9\u05DD \u05D1\u05DE\u05D9\u05DE\u05D5\u05DF \u05E8\u05DB\u05D9\u05E9\u05EA \u05D4\u05E2\u05E1\u05E7 \u05D5\u05DE\u05DC\u05D5\u05D5\u05D9\u05DD \u05D0\u05D5\u05EA\u05DA \u05DC\u05D0\u05D5\u05E8\u05DA \u05DB\u05DC \u05D4\u05D3\u05E8\u05DA.",
      female: "\u05D0\u05E0\u05D7\u05E0\u05D5 \u05D2\u05DD \u05DE\u05E1\u05D9\u05D9\u05E2\u05D9\u05DD \u05D1\u05DE\u05D9\u05DE\u05D5\u05DF \u05E8\u05DB\u05D9\u05E9\u05EA \u05D4\u05E2\u05E1\u05E7 \u05D5\u05DE\u05DC\u05D5\u05D5\u05D9\u05DD \u05D0\u05D5\u05EA\u05DA \u05DC\u05D0\u05D5\u05E8\u05DA \u05DB\u05DC \u05D4\u05D3\u05E8\u05DA.",
      neutral: "\u05D0\u05E0\u05D7\u05E0\u05D5 \u05D2\u05DD \u05DE\u05E1\u05D9\u05D9\u05E2\u05D9\u05DD \u05D1\u05DE\u05D9\u05DE\u05D5\u05DF \u05E8\u05DB\u05D9\u05E9\u05EA \u05D4\u05E2\u05E1\u05E7 \u05D5\u05DE\u05DC\u05D5\u05D5\u05D9\u05DD \u05D0\u05D5\u05EA\u05DA \u05DC\u05D0\u05D5\u05E8\u05DA \u05DB\u05DC \u05D4\u05D3\u05E8\u05DA."
    },
    newcomer: {
      male: "\u05D7\u05D3\u05E9 \u05D1\u05E2\u05D5\u05DC\u05DD \u05D4\u05E2\u05E1\u05E7\u05D9\u05DD? \u05D0\u05E0\u05D7\u05E0\u05D5 \u05DB\u05D0\u05DF \u05DB\u05D3\u05D9 \u05DC\u05DC\u05D5\u05D5\u05EA \u05D5\u05DC\u05E2\u05D6\u05D5\u05E8 \u05D1\u05DB\u05DC \u05E9\u05DC\u05D1.",
      female: "\u05D7\u05D3\u05E9\u05D4 \u05D1\u05E2\u05D5\u05DC\u05DD \u05D4\u05E2\u05E1\u05E7\u05D9\u05DD? \u05D0\u05E0\u05D7\u05E0\u05D5 \u05DB\u05D0\u05DF \u05DB\u05D3\u05D9 \u05DC\u05DC\u05D5\u05D5\u05EA \u05D5\u05DC\u05E2\u05D6\u05D5\u05E8 \u05D1\u05DB\u05DC \u05E9\u05DC\u05D1.",
      neutral: "\u05E6\u05E2\u05D3 \u05E8\u05D0\u05E9\u05D5\u05DF \u05D1\u05E2\u05D5\u05DC\u05DD \u05D4\u05E2\u05E1\u05E7\u05D9\u05DD? \u05D0\u05E0\u05D7\u05E0\u05D5 \u05DB\u05D0\u05DF \u05DB\u05D3\u05D9 \u05DC\u05DC\u05D5\u05D5\u05EA \u05D5\u05DC\u05E2\u05D6\u05D5\u05E8 \u05D1\u05DB\u05DC \u05E9\u05DC\u05D1."
    }
  },
  form: {
    thanks: {
      male: "\u05EA\u05D5\u05D3\u05D4 \u05E9\u05E0\u05E8\u05E9\u05DE\u05EA. \u05E0\u05E9\u05DC\u05D7 \u05E2\u05D3\u05DB\u05D5\u05DF \u05E8\u05E7 \u05DB\u05E9\u05DE\u05E9\u05D4\u05D5 \u05DE\u05EA\u05D0\u05D9\u05DD \u05DC\u05DE\u05D4 \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA.",
      female: "\u05EA\u05D5\u05D3\u05D4 \u05E9\u05E0\u05E8\u05E9\u05DE\u05EA. \u05E0\u05E9\u05DC\u05D7 \u05E2\u05D3\u05DB\u05D5\u05DF \u05E8\u05E7 \u05DB\u05E9\u05DE\u05E9\u05D4\u05D5 \u05DE\u05EA\u05D0\u05D9\u05DD \u05DC\u05DE\u05D4 \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA.",
      neutral: "\u05EA\u05D5\u05D3\u05D4 \u05E9\u05E0\u05E8\u05E9\u05DE\u05EA. \u05E0\u05E9\u05DC\u05D7 \u05E2\u05D3\u05DB\u05D5\u05DF \u05E8\u05E7 \u05DB\u05E9\u05DE\u05E9\u05D4\u05D5 \u05DE\u05EA\u05D0\u05D9\u05DD \u05DC\u05DE\u05D4 \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA."
    },
    gentle: {
      male: "\u05EA\u05D5\u05DB\u05DC \u05DC\u05D4\u05E1\u05D9\u05E8 \u05D0\u05EA \u05E2\u05E6\u05DE\u05DA \u05D1\u05DB\u05DC \u05E8\u05D2\u05E2, \u05D1\u05DC\u05D9 \u05E1\u05D9\u05D1\u05D4.",
      female: "\u05EA\u05D5\u05DB\u05DC\u05D9 \u05DC\u05D4\u05E1\u05D9\u05E8 \u05D0\u05EA \u05E2\u05E6\u05DE\u05DA \u05D1\u05DB\u05DC \u05E8\u05D2\u05E2, \u05D1\u05DC\u05D9 \u05E1\u05D9\u05D1\u05D4.",
      neutral: "\u05D0\u05E4\u05E9\u05E8 \u05DC\u05D4\u05E1\u05D9\u05E8 \u05D0\u05EA \u05E2\u05E6\u05DE\u05DA \u05D1\u05DB\u05DC \u05E8\u05D2\u05E2, \u05D1\u05DC\u05D9 \u05E1\u05D9\u05D1\u05D4."
    }
  }
};

// supabase/functions/_shared/business-alert-mail.mjs
var BSD_SLOGAN = "\u05DE\u05E9\u05D1\u05D9\u05D7\u05D9\u05DD \u05E2\u05E1\u05E7\u05D9\u05DD, \u05DE\u05D7\u05D1\u05E8\u05D9\u05DD \u05D4\u05D6\u05D3\u05DE\u05E0\u05D5\u05D9\u05D5\u05EA, \u05DE\u05D5\u05D1\u05D9\u05DC\u05D9\u05DD \u05E2\u05E1\u05E7\u05D0\u05D5\u05EA";
var SUBSCRIBER_FROM_NAME = "BSD - \u05E2\u05E1\u05E7\u05D9\u05DD \u05DC\u05DE\u05DB\u05D9\u05E8\u05D4";
var SUBSCRIBER_FROM_ADDRESS = "info@bsd-bbi.co.il";
var SUBSCRIBER_PHONES = he_default.footer.phones;
var SUBSCRIBER_PHONE = SUBSCRIBER_PHONES[0].display;
function subscriberFromHeader(name = SUBSCRIBER_FROM_NAME, address = SUBSCRIBER_FROM_ADDRESS) {
  const quoted = String(name).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `"${quoted}" <${address}>`;
}
var SUBSCRIBER_FROM = subscriberFromHeader();
function unsubscribeHttpsUrl(supabaseUrl2, token, channel = "all") {
  const base = String(supabaseUrl2 || "https://zcdlegcvfirwzitfxjcs.supabase.co").replace(/\/$/, "");
  const params = new URLSearchParams({ token: String(token || ""), channel });
  return `${base}/functions/v1/business-alert-unsubscribe?${params.toString()}`;
}
function listUnsubscribeHeaders(httpsUrl, address = SUBSCRIBER_FROM_ADDRESS) {
  const mailto = `mailto:${address}?subject=unsubscribe`;
  return {
    "List-Unsubscribe": `<${httpsUrl}>, <${mailto}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"
  };
}

// supabase/functions/_shared/short-links.mjs
var SHORT_LINK_ORIGIN = "https://www.bsd-bbi.co.il";
var SHORT_LINK_PATH = "/s/";
var ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
var CODE_LENGTH = 7;
function shortLinkUrl(code) {
  return `${SHORT_LINK_ORIGIN}${SHORT_LINK_PATH}${code}`;
}
function newShortCode(random = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  const bytes = random(CODE_LENGTH * 2);
  let code = "";
  for (let index = 0; index < bytes.length && code.length < CODE_LENGTH; index += 1) {
    const value = bytes[index];
    if (value >= ALPHABET.length * Math.floor(256 / ALPHABET.length)) continue;
    code += ALPHABET[value % ALPHABET.length];
  }
  while (code.length < CODE_LENGTH) code += ALPHABET[random(1)[0] % ALPHABET.length];
  return code;
}
async function shortCodeFor(supabase2, { kind, subscriberId, businessNumber = "", channel = "" }) {
  const key = { kind, subscriber_id: subscriberId, business_number: businessNumber || "", channel: channel || "" };
  const find = async () => {
    const { data, error } = await supabase2.from("business_alert_short_links").select("code").eq("kind", key.kind).eq("subscriber_id", key.subscriber_id).eq("business_number", key.business_number).eq("channel", key.channel).maybeSingle();
    if (error) throw error;
    return data?.code || null;
  };
  const existing = await find();
  if (existing) return existing;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = newShortCode();
    const { error } = await supabase2.from("business_alert_short_links").insert({ code, ...key });
    if (!error) return code;
    if (error.code !== "23505") throw error;
    const raced = await find();
    if (raced) return raced;
  }
  throw new Error("short_code_unavailable");
}
async function shortLinksLive(supabase2) {
  const { data } = await supabase2.from("business_alert_match_settings").select("short_links_live").eq("id", true).maybeSingle();
  return data?.short_links_live === true;
}
async function buttonLink(supabase2, { live, kind, subscriberId, businessNumber = "", channel = "", fallback = "" }) {
  if (!live || !subscriberId) return fallback;
  const code = await shortCodeFor(supabase2, { kind, subscriberId, businessNumber, channel });
  return shortLinkUrl(code);
}

// supabase/functions/business-alert-request-details/logic.mjs
var DETAIL_WINDOW_MS = 10 * 60 * 1e3;
function chooseAnonymousFile(files) {
  const flagged = (files || []).filter(
    (file) => file?.document_type === "anonymous_summary" && file?.status === "active" && !file?.deleted_at && file?.storage_path
  );
  flagged.sort((left, right) => {
    const version = Number(right.version_number || 0) - Number(left.version_number || 0);
    if (version) return version;
    return String(right.created_at || "").localeCompare(String(left.created_at || ""));
  });
  return flagged[0] || null;
}
function detailAccess({ enabled, allowlist, subscriber }) {
  if (subscriber?.archived_at) return false;
  if (subscriber?.is_test === true) return true;
  if (enabled === true) return true;
  return Array.isArray(allowlist) && allowlist.map(String).includes(String(subscriber?.id || ""));
}
function recentDetailRequest(rows, nowMs) {
  return (rows || []).some((row) => nowMs - Date.parse(row.created_at || 0) < DETAIL_WINDOW_MS);
}
function gentleDetailsCopy(addressForm) {
  const key = addressForm === "female" || addressForm === "f" ? "female" : addressForm === "male" || addressForm === "m" ? "male" : "neutral";
  const line = {
    male: "\u05E7\u05D9\u05D1\u05DC\u05E0\u05D5 \u05D0\u05EA \u05D4\u05D1\u05E7\u05E9\u05D4. \u05E0\u05D7\u05D6\u05D5\u05E8 \u05D0\u05DC\u05D9\u05DA \u05D1\u05D4\u05E7\u05D3\u05DD.",
    female: "\u05E7\u05D9\u05D1\u05DC\u05E0\u05D5 \u05D0\u05EA \u05D4\u05D1\u05E7\u05E9\u05D4. \u05E0\u05D7\u05D6\u05D5\u05E8 \u05D0\u05DC\u05D9\u05D9\u05DA \u05D1\u05D4\u05E7\u05D3\u05DD.",
    neutral: "\u05E7\u05D9\u05D1\u05DC\u05E0\u05D5 \u05D0\u05EA \u05D4\u05D1\u05E7\u05E9\u05D4. \u05E0\u05D7\u05D6\u05D5\u05E8 \u05D0\u05DC\u05D9\u05DA \u05D1\u05D4\u05E7\u05D3\u05DD."
  }[key];
  return { subject: "\u05E7\u05D9\u05D1\u05DC\u05E0\u05D5 \u05D0\u05EA \u05D4\u05D1\u05E7\u05E9\u05D4 \u05DC\u05E4\u05E8\u05D8\u05D9\u05DD", text: line };
}
function isPdfBytes(bytes) {
  return !!bytes && bytes.length > 4 && bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70;
}
function attachmentName(businessNumber) {
  const tail = String(businessNumber || "").match(/(\d{3,6})$/)?.[1] || "BSD";
  return `BSD-anonymous-summary-${tail}.pdf`;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[c]);
}
var TEXT_REMOVAL_LINE = "\u05DC\u05D4\u05E1\u05E8\u05D4 \u05DE\u05E8\u05E9\u05D9\u05DE\u05EA \u05D4\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD \u05D0\u05E4\u05E9\u05E8 \u05DC\u05D4\u05E9\u05D9\u05D1 \u05DC\u05DE\u05D9\u05D9\u05DC \u05D4\u05D6\u05D4 \u05D1\u05DE\u05D9\u05DC\u05D4 \xAB\u05D4\u05E1\u05E8\u05D4\xBB.";
function textButton(label, href, background, color) {
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noreferrer" style="display:inline-block;padding:10px 18px;border-radius:8px;background:${background};color:${color};font-size:14px;font-weight:700;text-decoration:none">${escapeHtml(label)}</a>`;
}
function fileDetailsCopy({ firstName, addressForm, unsubscribeUrl, slogan, replyTo = "info@bsd-bbi.co.il" }) {
  const female = addressForm === "female" || addressForm === "f";
  const name = String(firstName || "").trim();
  const hello = name ? `\u05E9\u05DC\u05D5\u05DD ${name},` : "\u05E9\u05DC\u05D5\u05DD,";
  const body = female ? "\u05DE\u05E6\u05D5\u05E8\u05E3 \u05D4\u05EA\u05E7\u05E6\u05D9\u05E8 \u05D4\u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9 \u05E9\u05DC \u05D4\u05E2\u05E1\u05E7 \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA. \u05D0\u05DD \u05EA\u05E8\u05E6\u05D9 \u05DC\u05E9\u05DE\u05D5\u05E2 \u05E2\u05D5\u05D3, \u05D4\u05E9\u05D9\u05D1\u05D9 \u05DC\u05DE\u05D9\u05D9\u05DC \u05D4\u05D6\u05D4." : "\u05DE\u05E6\u05D5\u05E8\u05E3 \u05D4\u05EA\u05E7\u05E6\u05D9\u05E8 \u05D4\u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9 \u05E9\u05DC \u05D4\u05E2\u05E1\u05E7 \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA. \u05D0\u05DD \u05EA\u05E8\u05E6\u05D4 \u05DC\u05E9\u05DE\u05D5\u05E2 \u05E2\u05D5\u05D3, \u05D4\u05E9\u05D1 \u05DC\u05DE\u05D9\u05D9\u05DC \u05D4\u05D6\u05D4.";
  const removal = "\u05DC\u05D4\u05E1\u05E8\u05D4 \u05DE\u05E8\u05E9\u05D9\u05DE\u05EA \u05D4\u05E2\u05D3\u05DB\u05D5\u05E0\u05D9\u05DD";
  const text = [hello, "", body, "", "\u05D4\u05EA\u05E7\u05E6\u05D9\u05E8 \u05DE\u05E6\u05D5\u05E8\u05E3 \u05DB\u05E7\u05D5\u05D1\u05E5 PDF.", "", slogan || "", "", TEXT_REMOVAL_LINE].filter((l, i, a) => l !== "" || i > 0 && a[i - 1] !== "").join("\n").trim();
  const reply = textButton(female ? "\u05DC\u05D4\u05E9\u05D9\u05D1 \u05DC\u05E0\u05D5" : "\u05DC\u05D4\u05E9\u05D9\u05D1 \u05DC\u05E0\u05D5", `mailto:${replyTo}?subject=${encodeURIComponent("\u05D4\u05EA\u05E7\u05E6\u05D9\u05E8 \u05D4\u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9")}`, "#d4a941", "#0a1d42");
  const remove = unsubscribeUrl ? `<p style="margin:20px 0 0;font-size:13px"><a href="${escapeHtml(unsubscribeUrl)}" target="_blank" rel="noreferrer" style="display:inline-block;padding:6px 12px;border:1px solid #c9d3e0;border-radius:6px;color:#647087;text-decoration:none">${removal}</a></p>` : `<p style="margin:20px 0 0;font-size:13px;color:#647087">${escapeHtml(TEXT_REMOVAL_LINE)}</p>`;
  const html = `<!doctype html><html lang="he" dir="rtl"><body style="margin:0;background:#f4f7fb"><div dir="rtl" lang="he" style="max-width:600px;margin:0 auto;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#102844;text-align:right"><div style="background:#0e1b34;color:#f0d48a;padding:18px 24px;font-size:18px;font-weight:700">BSD - \u05E2\u05E1\u05E7\u05D9\u05DD \u05DC\u05DE\u05DB\u05D9\u05E8\u05D4</div><div style="height:4px;background:linear-gradient(90deg,#b98520,#f0d48a,#b98520)"></div><div style="padding:24px;line-height:1.7"><p style="margin:0 0 12px;font-size:17px">${escapeHtml(hello)}</p><p style="margin:0 0 12px;font-size:17px">${escapeHtml(body)}</p><p style="margin:0 0 18px;font-size:15px;color:#3d4c63">\u{1F4CE} \u05D4\u05EA\u05E7\u05E6\u05D9\u05E8 \u05DE\u05E6\u05D5\u05E8\u05E3 \u05DB\u05E7\u05D5\u05D1\u05E5 PDF.</p><p style="margin:0 0 18px">${reply}</p><p style="margin:0;font-size:14px;color:#8a6d1f">${escapeHtml(slogan || "")}</p>${remove}</div></div></body></html>`;
  return { subject: "\u05D4\u05EA\u05E7\u05E6\u05D9\u05E8 \u05D4\u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9 \u05E9\u05D1\u05D9\u05E7\u05E9\u05EA", text, html };
}
function missingFileAlert({ subscriber, business, businessNumber }) {
  const person = [subscriber?.first_name, subscriber?.last_name].map((v) => String(v || "").trim()).filter(Boolean).join(" ") || "\u05E0\u05E8\u05E9\u05DD \u05DC\u05DC\u05D0 \u05E9\u05DD";
  const phone = String(subscriber?.phone || "").trim();
  const title = String(business?.internal_name || business?.anon_display_name || business?.category || "").trim();
  const label = title ? `${title} (\u05DE\u05E1\u05E4\u05E8 \u05E2\u05E1\u05E7 ${businessNumber})` : `\u05E2\u05E1\u05E7 \u05DE\u05E1\u05E4\u05E8 ${businessNumber}`;
  const subject = `\u05E2\u05D3\u05DB\u05D5\u05DF \u05DE\u05D0\u05DC\u05D3\u05D3 \u05DE\u05E0\u05D4\u05DC \u05D4\u05DE\u05E2\u05E8\u05DB\u05EA: \u05D0\u05D9\u05DF \u05EA\u05E7\u05E6\u05D9\u05E8 \u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9 \u2013 ${title || businessNumber}`;
  const lines = [
    `${person}${phone ? `, \u05D8\u05DC\u05E4\u05D5\u05DF ${phone}` : ""}, \u05D1\u05D9\u05E7\u05E9 \u05E4\u05E8\u05D8\u05D9\u05DD \u05DE\u05D5\u05E8\u05D7\u05D1\u05D9\u05DD \u05E2\u05DC ${label}.`,
    "\u05DC\u05E2\u05E1\u05E7 \u05D4\u05D6\u05D4 \u05E2\u05D3\u05D9\u05D9\u05DF \u05D0\u05D9\u05DF \u05EA\u05E7\u05E6\u05D9\u05E8 \u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9 \u05DE\u05E1\u05D5\u05DE\u05DF, \u05D5\u05DC\u05DB\u05DF \u05E0\u05E9\u05DC\u05D7\u05D4 \u05D0\u05DC\u05D9\u05D5 \u05D4\u05D5\u05D3\u05E2\u05D4 \u05E7\u05E6\u05E8\u05D4 \u05E9\u05E0\u05D7\u05D6\u05D5\u05E8 \u05D0\u05DC\u05D9\u05D5.",
    "\u05DB\u05D3\u05D0\u05D9 \u05DC\u05D4\u05E2\u05DC\u05D5\u05EA \u05EA\u05E7\u05E6\u05D9\u05E8 \u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9 \u05DC\u05E2\u05E1\u05E7 \u05D0\u05D5 \u05DC\u05D7\u05D6\u05D5\u05E8 \u05D0\u05DC\u05D9\u05D5 \u05D1\u05D8\u05DC\u05E4\u05D5\u05DF."
  ];
  const html = `<!doctype html><html lang="he" dir="rtl"><body style="font-family:Arial,Helvetica,sans-serif;direction:rtl;text-align:right;color:#102844;font-size:16px;line-height:1.7">${lines.map((line) => `<p style="margin:0 0 10px">${escapeHtml(line)}</p>`).join("")}</body></html>`;
  return { subject, text: lines.join("\n"), html };
}
function duplicateRequestPage() {
  return "\u05DB\u05D1\u05E8 \u05E9\u05DC\u05D7\u05E0\u05D5 \u05D0\u05DC\u05D9\u05DA \u05D4\u05D9\u05D5\u05DD \u05D0\u05EA \u05D4\u05EA\u05E7\u05E6\u05D9\u05E8 \u05E9\u05DC \u05D4\u05E2\u05E1\u05E7 \u05D4\u05D6\u05D4. \u05D0\u05E4\u05E9\u05E8 \u05DC\u05D7\u05E4\u05E9 \u05D0\u05D5\u05EA\u05D5 \u05D1\u05EA\u05D9\u05D1\u05EA \u05D4\u05DE\u05D9\u05D9\u05DC, \u05D0\u05D5 \u05DC\u05D4\u05E9\u05D9\u05D1 \u05DC\u05DE\u05D9\u05D9\u05DC \u05D5\u05E0\u05D7\u05D6\u05D5\u05E8 \u05D0\u05DC\u05D9\u05DA.";
}

// supabase/functions/business-alert-request-details/index.ts
var supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
var serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
if (!supabaseUrl || !serviceRoleKey) throw new Error("Supabase configuration is missing");
var supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
var BARUCH = "baruch.ezon@gmail.com";
var INTERNAL_FROM = subscriberFromHeader("\u05E2\u05D3\u05DB\u05D5\u05DF \u05DE\u05D0\u05DC\u05D3\u05D3 \u05DE\u05E0\u05D4\u05DC \u05D4\u05DE\u05E2\u05E8\u05DB\u05EA");
var SITE = "https://www.bsd-bbi.co.il";
function removalPageUrl(token) {
  const params = new URLSearchParams({ token, channel: "email" });
  return `${SITE}/${encodeURIComponent("\u05D4\u05E1\u05E8\u05D4")}/?${params.toString()}`;
}
function page(text, status = 200) {
  const body = `<!doctype html><html lang="he" dir="rtl"><body style="font-family:Arial,sans-serif;padding:24px"><p>${text}</p><p>${BSD_SLOGAN}</p></body></html>`;
  return new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
async function sendMail(to, subject, text, html, attachments, extra = {}) {
  if(to!==BARUCH){
    const lang=await supabase.rpc('bsd_english_contact',{p_email:to});
    if(lang.error||lang.data!==false)return {sent:false,error:'english_review_required',id:null};
  }
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return { sent: false, error: "missing_email_configuration", id: null };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      from: extra.from || SUBSCRIBER_FROM,
      reply_to: "info@bsd-bbi.co.il",
      to: [to],
      subject,
      text,
      ...html ? { html } : {},
      ...attachments?.length ? { attachments } : {},
      ...extra.headers ? { headers: extra.headers } : {}
    })
  });
  const payload = await response.json().catch(() => ({}));
  return { sent: response.ok, error: response.ok ? null : `resend_${response.status}`, id: payload?.id || null };
}
async function claimRequest(subscriberId, businessNumber) {
  const { data, error } = await supabase.from("business_alert_detail_requests").insert({ subscriber_id: subscriberId, business_number: businessNumber, outcome: "pending" }).select("id").single();
  if (error?.code === "23505") return null;
  if (error) throw error;
  return data.id;
}
async function finishRequest(id, outcome, fileId) {
  const { error } = await supabase.from("business_alert_detail_requests").update({ outcome, ...fileId ? { file_id: fileId } : {} }).eq("id", id);
  if (error) console.error("detail request outcome was not stored", error.message);
}
async function anonymousPdf(storagePath) {
  const { data, error } = await supabase.storage.from("business-files").download(storagePath);
  if (error || !data) return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  if (!isPdfBytes(bytes)) return null;
  return Buffer.from(bytes).toString("base64");
}
Deno.serve(async (req) => {
  if (req.method !== "GET") return page("\u05D4\u05E7\u05D9\u05E9\u05D5\u05E8 \u05D0\u05D9\u05E0\u05D5 \u05E9\u05DC\u05DD.", 405);
  const url = new URL(req.url);
  const token = url.searchParams.get("token") || "";
  const businessNumber = url.searchParams.get("business") || "";
  if (!token || !businessNumber) return page("\u05D4\u05E7\u05D9\u05E9\u05D5\u05E8 \u05D0\u05D9\u05E0\u05D5 \u05E9\u05DC\u05DD.", 400);
  const { data: subscriber, error: subscriberError } = await supabase.from("business_alert_subscribers").select("id, email, first_name, last_name, phone, address_form, is_test, status, archived_at").eq("unsubscribe_token", token).maybeSingle();
  if (subscriberError) throw subscriberError;
  if (!subscriber?.id) return page("\u05D4\u05E7\u05D9\u05E9\u05D5\u05E8 \u05D0\u05D9\u05E0\u05D5 \u05DE\u05D5\u05DB\u05E8.", 404);
  if (subscriber.archived_at) return page("\u05D4\u05E7\u05D9\u05E9\u05D5\u05E8 \u05D0\u05D9\u05E0\u05D5 \u05E4\u05E2\u05D9\u05DC.", 410);
  const language=await supabase.rpc("bsd_english_contact",{p_email:subscriber.email||null,p_phone:subscriber.phone||null});
  if(language.error||language.data!==false)return new Response("<!doctype html><html lang=en dir=ltr><title>BSD</title><p>Please contact BSD for the English version of these documents.</p><p>BSD Business Brokers Israel | info@bsd-bbi.co.il</p></html>",{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
  const { data: settings } = await supabase.from("business_alert_match_settings").select("request_details_enabled, request_details_allowlist").eq("id", true).maybeSingle();
  const allowed = detailAccess({
    enabled: settings?.request_details_enabled === true,
    allowlist: settings?.request_details_allowlist || [],
    subscriber
  });
  const since = new Date(Date.now() - 10 * 60 * 1e3).toISOString();
  const { data: recent } = await supabase.from("business_alert_detail_requests").select("created_at").eq("subscriber_id", subscriber.id).eq("business_number", businessNumber).gte("created_at", since);
  if (recentDetailRequest(recent || [], Date.now())) return page("\u05D4\u05D1\u05E7\u05E9\u05D4 \u05DB\u05D1\u05E8 \u05E0\u05E7\u05DC\u05D8\u05D4.");
  if (!allowed) {
    await supabase.from("business_alert_detail_requests").insert({
      subscriber_id: subscriber.id,
      business_number: businessNumber,
      outcome: "disabled"
    });
    return page("\u05D4\u05D1\u05E7\u05E9\u05D4 \u05E0\u05E8\u05E9\u05DE\u05D4. \u05D4\u05E9\u05DC\u05D9\u05D7\u05D4 \u05E2\u05D3\u05D9\u05D9\u05DF \u05DB\u05D1\u05D5\u05D9\u05D4.");
  }
  const claimId = await claimRequest(subscriber.id, businessNumber);
  if (!claimId) return page(duplicateRequestPage());
  try {
    const { data: business } = await supabase.from("businesses").select("id, business_number, internal_name, anon_display_name, category").eq("business_number", businessNumber).maybeSingle();
    const { data: files } = business?.id ? await supabase.from("business_sale_files").select("id, document_type, status, deleted_at, version_number, created_at, storage_path, file_name").eq("business_id", business.id).eq("document_type", "anonymous_summary").eq("status", "active").is("deleted_at", null) : { data: [] };
    const file = chooseAnonymousFile(files || []);
    if (file?.storage_path && subscriber.email) {
      const pdf = await anonymousPdf(file.storage_path);
      if (pdf) {
        const live = await shortLinksLive(supabase);
        const removal = await buttonLink(supabase, {
          live,
          kind: "unsubscribe",
          subscriberId: subscriber.id,
          channel: "email",
          fallback: removalPageUrl(token)
        });
        const copy = fileDetailsCopy({ firstName: subscriber.first_name, addressForm: subscriber.address_form, unsubscribeUrl: removal, slogan: BSD_SLOGAN });
        const mail = await sendMail(subscriber.email, copy.subject, copy.text, copy.html, [
          { filename: attachmentName(businessNumber), content: pdf, content_type: "application/pdf" }
        ], { headers: listUnsubscribeHeaders(unsubscribeHttpsUrl(supabaseUrl, token, "email")) });
        await finishRequest(claimId, mail.sent ? "sent_file" : "file_failed", file.id);
        return page(mail.sent ? "\u05E9\u05DC\u05D7\u05E0\u05D5 \u05D0\u05DC\u05D9\u05DA \u05D0\u05EA \u05D4\u05EA\u05E7\u05E6\u05D9\u05E8 \u05D4\u05D0\u05E0\u05D5\u05E0\u05D9\u05DE\u05D9 \u05DB\u05E7\u05D5\u05D1\u05E5 PDF \u05DE\u05E6\u05D5\u05E8\u05E3." : "\u05D4\u05D1\u05E7\u05E9\u05D4 \u05E0\u05E8\u05E9\u05DE\u05D4. \u05D4\u05DE\u05D9\u05D9\u05DC \u05DC\u05D0 \u05D9\u05E6\u05D0.");
      }
      console.error("anonymous summary is not a downloadable PDF", file.id);
    }
    const gentle = gentleDetailsCopy(subscriber.address_form);
    if (subscriber.email) await sendMail(subscriber.email, gentle.subject, `${gentle.text}

${BSD_SLOGAN}`);
    const note = missingFileAlert({ subscriber, business, businessNumber });
    await sendMail(BARUCH, note.subject, note.text, note.html, void 0, { from: INTERNAL_FROM });
    await finishRequest(claimId, "gentle");
    return page(gentle.text);
  } catch (error) {
    await finishRequest(claimId, "file_failed");
    throw error;
  }
});
