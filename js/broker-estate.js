/* Shared broker card. No duplicate contacts in the property workspace. */
const BrokerEstate = (() => {
  const from = new URLSearchParams(location.search).get("from") === "estate";
  const scope = {
    business: "עסקים",
    estate: "נדל״ן",
    both: "עסקים ונדל״ן",
    unclassified: "טרם סווג",
  };
  const categories = [
    "מכירת עסקים",
    "רכישת עסקים",
    "גיוס משקיעים",
    "זכיינות",
    "דירות מגורים",
    "קרקעות",
    "התחדשות עירונית",
    "משרדים",
    "חנויות ומסחר",
    "תעשייה ולוגיסטיקה",
    "מלונאות",
    "שכירות",
    "השקעות בחו״ל",
  ];
  const events = {
    assigned: "נמסר לטיפול",
    transferred: "פרטי הנכס הועברו",
    document: "נשלח חומר",
    returned: "הוחזר",
    closed: "הטיפול הסתיים",
  };
  const channels = {
    email: "דוא״ל",
    wa: "וואטסאפ אישי",
    "077": "וואטסאפ 077",
    phone: "טלפון",
    drive: "Google Drive",
    meeting: "פגישה",
    other: "אחר",
  };
  const options = (map, v) =>
    Object.entries(map)
      .map(
        ([k, s]) =>
          '<option value="' +
          esc(k) +
          '" ' +
          (v === k ? "selected" : "") +
          ">" +
          esc(s) +
          "</option>",
      )
      .join("");
  const isEstate = (b) => ["estate", "both"].includes(b?.broker_scope);
  const $ = (id) => document.getElementById(id);
  const today = () =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jerusalem",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  const link = (a) =>
    '<a class="be-link" href="real-estate.html?asset=' +
    encodeURIComponent(a.id) +
    '">' +
    esc([a.reference_code, a.title].filter(Boolean).join(" · ")) +
    "</a>";
  function setup() {
    const el = $("beFilter");
    el.innerHTML = options(
      {
        all: "כל התחומים",
        estate: "נדל״ן כולל משולבים",
        business: "עסקים כולל משולבים",
        both: "משולבים בלבד",
        unclassified: "טרם סווג",
      },
      from ? "estate" : "all",
    );
    el.onchange = renderTable;
    if (from) $("beHeading").textContent = "מתווכים · Connect360";
  }
  function include(b) {
    const k = $("beFilter").value;
    return (
      !k ||
      k === "all" ||
      b.broker_scope === k ||
      (["estate", "business"].includes(k) && b.broker_scope === "both")
    );
  }
  function badge(b) {
    return (
      '<span class="be-badge">' +
      esc(scope[b.broker_scope] || scope.unclassified) +
      "</span> " +
      esc((b.mandate_categories || []).join(" · "))
    );
  }
  function form(b) {
    const selected = b?.mandate_categories || [];
    return (
      '<section class="field full be-box"><div><strong>תחומי פעילות</strong></div><select id="beScope" aria-label="תחומי פעילות">' +
      options(scope, b?.broker_scope || (from ? "estate" : "business")) +
      '</select><div><strong>קטגוריות שנמסרו לטיפול</strong></div><div class="be-tags">' +
      categories
        .map(
          (c) =>
            '<label><input type="checkbox" value="' +
            esc(c) +
            '" ' +
            (selected.includes(c) ? "checked" : "") +
            ">" +
            esc(c) +
            "</label>",
        )
        .join("") +
      '</div><label>תחומים נוספים בפסיקים<input id="beExtra" maxlength="400" value="' +
      esc(selected.filter((x) => !categories.includes(x)).join(", ")) +
      '"></label></section>'
    );
  }
  function values() {
    return {
      broker_scope: $("beScope").value,
      mandate_categories: [
        ...new Set(
          [...document.querySelectorAll(".be-tags input:checked")]
            .map((x) => x.value)
            .concat(
              $("beExtra")
                .value.split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            ),
        ),
      ],
    };
  }
  async function load(b, editable) {
    const box = $("beLog");
    if (!box) return;
    const sb = window.supabaseClient;
    const { data: role, error } = await sb.rpc("estate_access");
    if (!box.isConnected) return;
    if (error || !role) {
      box.innerHTML = isEstate(b) ? "אין גישה ליומן הנדל״ן בחשבון זה." : "";
      return;
    }
    const canWrite =
      editable &&
      ["admin", "edit"].includes(role) &&
      b.status === "פעיל" &&
      !b.is_archived &&
      isEstate(b);
    async function page(q) {
      let a = [];
      for (let n = 0; ; n += 200) {
        const { data, error } = await q().range(n, n + 199);
        if (error) throw error;
        a.push(...data);
        if (data.length < 200) return a;
      }
    }
    try {
      const [assets, refs, logs] = await Promise.all([
        page(() =>
          sb
            .from("estate_records")
            .select(
              "id,reference_code,title,archived,city:payload->>city,source:payload->>agentId",
            )
            .eq("kind", "asset")
            .order("created_at", { ascending: false })
            .order("id"),
        ),
        page(() =>
          sb
            .from("estate_records")
            .select("asset_id,created_at")
            .eq("kind", "referral")
            .eq("payload->>agentId", b.id)
            .order("created_at", { ascending: false })
            .order("id"),
        ),
        page(() =>
          sb
            .from("broker_property_log")
            .select("*")
            .eq("broker_id", b.id)
            .order("event_date", { ascending: false })
            .order("recorded_at", { ascending: false })
            .order("id"),
        ),
      ]);
      if (!box.isConnected) return;
      const byId = new Map(assets.map((x) => [x.id, x])),
        show = (id) => {
          const a = byId.get(id);
          return !a
            ? "נכס לא זמין"
            : a.archived
              ? esc([a.reference_code, a.title].filter(Boolean).join(" · ")) +
                " · ארכיון"
              : link(a);
        };
      const sent = [],
        seen = new Set();
      for (const e of logs) {
        const a = byId.get(e.asset_id);
        if (!a || a.archived || seen.has(e.asset_id) || e.event === "assigned")
          continue;
        seen.add(e.asset_id);
        if (["transferred", "document"].includes(e.event))
          sent.push({
            business_id: e.id,
            businesses: {
              internal_name: [a.reference_code, a.title]
                .filter(Boolean)
                .join(" · "),
            },
            label: "הנכס " + (a.reference_code || ""),
            date: fmtDate(e.event_date),
          });
      }
      const incoming = [
        ...new Set([
          ...refs.map((x) => x.asset_id),
          ...assets.filter((x) => x.source === b.id).map((x) => x.id),
        ]),
      ];
      box.innerHTML =
        "<h4>נדל״ן · נכסים שהמתווך הביא (" +
        incoming.length +
        ")</h4>" +
        incoming
          .map(
            (id) =>
              "<div>" +
              show(id) +
              (byId.get(id)?.source !== b.id ? " · הפניה קודמת" : "") +
              "</div>",
          )
          .join("") +
        "<h4>טיפול בנכסים וחומרים שהועברו (" +
        logs.length +
        ")</h4>" +
        logs
          .map(
            (e) =>
              '<div class="be-entry">' +
              show(e.asset_id) +
              " · " +
              esc(events[e.event]) +
              " · " +
              esc(fmtDate(e.event_date)) +
              " · " +
              esc(channels[e.channel]) +
              "<br>" +
              esc(e.material) +
              "<br><small>" +
              esc(userName(e.recorded_by)) +
              " · " +
              esc(fmtDateTime(e.recorded_at)) +
              "</small></div>",
          )
          .join("") +
        (!isEstate(b)
          ? "<small>כדי לתעד טיפול בנכס יש לבחור נדל״ן או עסקים ונדל״ן ולשמור את הכרטיס.</small>"
          : "") +
        (canWrite && sent.length
          ? '<button class="btn btn-broker" id="beReminder" type="button">תזכורת על נכסים בוואטסאפ 077</button>'
          : "") +
        (canWrite
          ? '<details><summary>תיעוד טיפול או העברת חומר</summary><div class="be-add"><select id="beAsset" aria-label="נכס"><option value="">בחירת נכס</option>' +
            assets
              .filter((a) => !a.archived)
              .map(
                (a) =>
                  '<option value="' +
                  esc(a.id) +
                  '">' +
                  esc([a.reference_code, a.title].filter(Boolean).join(" · ")) +
                  "</option>",
              )
              .join("") +
            '</select><select id="beEvent" aria-label="פעולה">' +
            options(events) +
            '</select><input type="date" id="beDate" max="' +
            today() +
            '" value="' +
            today() +
            '"><select id="beChannel" aria-label="ערוץ">' +
            options(channels) +
            '</select><textarea id="beMaterial" maxlength="900" placeholder="מה נמסר לטיפול, שם הקובץ או תוכן ההעברה"></textarea><small>התיעוד נשמר מיד ואינו שולח הודעה.</small><button type="button" class="btn btn-primary" id="beRecord">שמירת תיעוד</button></div></details>'
          : "");
      const send = $("beReminder");
      if (send)
        send.onclick = () => window.BSDBrokerFollowup.openEstate(b, sent);
      const record = $("beRecord");
      if (!record) return;
      record.onclick = async () => {
        const entry = {
          asset_id: $("beAsset").value,
          broker_id: b.id,
          event: $("beEvent").value,
          material: $("beMaterial").value.trim(),
          channel: $("beChannel").value,
          event_date: $("beDate").value,
        };
        if (
          !entry.material ||
          !entry.asset_id ||
          !entry.event_date ||
          entry.event_date > today()
        )
          return toast("יש לבחור נכס, תאריך תקין ולפרט את הפעולה");
        record.disabled = true;
        try {
          const { error } = await sb
            .from("broker_property_log")
            .insert(entry)
            .select("id")
            .single();
          if (error) throw error;
          toast("התיעוד נשמר");
          if (box.isConnected) await load(b, editable);
        } catch {
          record.disabled = false;
          toast("שמירת התיעוד לא אומתה. בדקו את היומן לפני ניסיון נוסף");
        }
      };
    } catch {
      if (box.isConnected)
        box.textContent = "טעינת יומן הנדל״ן נכשלה. יש לרענן את הכרטיס.";
    }
  }
  return { setup, include, badge, form, values, load, from };
})();
