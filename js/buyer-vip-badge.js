/* Buyers list: mark cards that belong to a registered VIP client.
   VIP here means an active business-alert subscriber (registered to receive
   businesses/leads) and/or an active VIP login account. Matching is batch-only. */
(function (root) {
  'use strict';

  const TOOLTIP = 'לקוח VIP רשום במערכת לקבלת עסקים';
  const BADGE_HTML = '<span class="buyer-vip-badge" title="' + TOOLTIP + '" aria-label="' + TOOLTIP + '">⭐ VIP</span>';

  function normEmail(value) {
    const email = String(value || '').trim().toLowerCase();
    return email.includes('@') ? email : '';
  }

  function phone9(value) {
    const digits = String(value || '').replace(/\D/g, '');
    return digits.length >= 8 ? digits.slice(-9) : '';
  }

  function isRegisteredVipSubscriber(row) {
    if (!row || row.is_test === true) return false;
    if (row.archived_at) return false;
    return String(row.status || '') === 'active';
  }

  function isActiveVipAccount(row) {
    return !!(row && row.buyer_id && row.status === 'active' && !row.deleted_at);
  }

  function mergeSubscriberSources(rosterRows, listRows) {
    const byId = new Map();
    for (const row of Array.isArray(rosterRows) ? rosterRows : []) {
      if (row && row.id) byId.set(String(row.id), { ...row });
    }
    for (const row of Array.isArray(listRows) ? listRows : []) {
      if (!row || !row.id) continue;
      const prev = byId.get(String(row.id)) || {};
      byId.set(String(row.id), {
        ...prev,
        ...row,
        is_test: prev.is_test === true || row.is_test === true ? true : (prev.is_test ?? row.is_test)
      });
    }
    return [...byId.values()];
  }

  function vipBuyerIdSet(buyers, subscribers, vipAccounts) {
    const ids = new Set();
    const list = Array.isArray(buyers) ? buyers : [];
    const buyerIds = new Set(list.map(b => b && b.id).filter(Boolean));
    const byEmail = new Map();
    const byPhone = new Map();

    function addIndex(map, key, id) {
      if (!key || !id) return;
      const bucket = map.get(key);
      if (bucket) bucket.push(id);
      else map.set(key, [id]);
    }

    for (const buyer of list) {
      if (!buyer || !buyer.id) continue;
      addIndex(byEmail, normEmail(buyer.email), buyer.id);
      addIndex(byPhone, phone9(buyer.phone), buyer.id);
      addIndex(byPhone, phone9(buyer.phone2), buyer.id);
    }

    function markAll(found) {
      (found || []).forEach(id => ids.add(id));
    }

    for (const sub of Array.isArray(subscribers) ? subscribers : []) {
      if (!isRegisteredVipSubscriber(sub)) continue;
      for (const linked of [sub.buyer_id, sub.lead_id, sub.crm_lead_id]) {
        if (linked && buyerIds.has(linked)) ids.add(linked);
      }
      markAll(byEmail.get(normEmail(sub.email)));
      markAll(byPhone.get(phone9(sub.phone) || phone9(sub.phone9)));
    }

    for (const account of Array.isArray(vipAccounts) ? vipAccounts : []) {
      if (isActiveVipAccount(account) && buyerIds.has(account.buyer_id)) ids.add(account.buyer_id);
    }
    return ids;
  }

  function badgeHtml(isVip) {
    return isVip ? BADGE_HTML : '';
  }

  root.BSDBuyerVipBadge = {
    TOOLTIP,
    BADGE_HTML,
    normEmail,
    phone9,
    isRegisteredVipSubscriber,
    isActiveVipAccount,
    mergeSubscriberSources,
    vipBuyerIdSet,
    badgeHtml
  };
})(typeof window !== 'undefined' ? window : globalThis);
