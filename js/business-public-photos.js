const BSD_PUBLIC_PHOTO_FIELDS = 'id,updated_at,public_listing_photo_paths,public_listing_image_path,public_listing_image_draft_path';
const BSD_PUBLIC_PHOTO_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

function bsdPublicPhotoPaths(biz) {
  const candidates = biz.public_listing_photo_paths ?? [biz.public_listing_image_draft_path, biz.public_listing_image_path];
  return [...new Set(candidates)].filter(path => typeof path === 'string' &&
    path.startsWith('public-listings/' + biz.id + '/') &&
    /^public-listings\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:png|jpe?g|webp)$/.test(path)).slice(0, 4);
}

function bsdRenderPublicPhotos(biz) {
  const container = document.getElementById('bsdPublicPhotoGallery');
  if (!container) return;
  const bucket = window.supabaseClient.storage.from('site-content-images');
  const paths = bsdPublicPhotoPaths(biz);
  document.getElementById('bsdPublicPhotoEmpty').hidden = paths.length > 0;
  container.replaceChildren(...paths.map((path, index) => {
    const selected = index === 0;
    const card = document.createElement('div');
    card.className = 'bsd-public-photo' + (selected ? ' is-selected' : '');
    const url = bucket.getPublicUrl(path).data.publicUrl;
    const image = new Image();
    image.src = url;
    image.alt = selected ? 'התמונה שנבחרה לאתר' : 'תמונה לפייסבוק ' + (index + 1);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'פתח להורדה';
    const primary = document.createElement('button');
    primary.type = 'button';
    primary.className = 'bsd-public-photo-choice';
    primary.setAttribute('aria-pressed', String(selected));
    primary.setAttribute('aria-label', selected ? 'תמונה ' + (index + 1) + ' נבחרה לאתר' : 'בחר תמונה ' + (index + 1) + ' לאתר');
    const badge = document.createElement('span');
    badge.className = 'bsd-public-photo-label';
    badge.textContent = selected ? '✓ נבחר לאתר' : 'בחר לאתר';
    primary.append(image, badge);
    primary.onclick = () => bsdUpdatePublicPhotos(biz.id, { primary: path });
    const channel = document.createElement('span');
    channel.className = 'bsd-public-photo-channel';
    channel.textContent = selected ? 'לאתר ולפייסבוק' : 'לפייסבוק';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn btn-ghost';
    remove.textContent = 'הסר';
    remove.onclick = () => bsdUpdatePublicPhotos(biz.id, { remove: path });
    card.append(primary, channel, link, remove);
    return card;
  }));
}

function bsdPublicPhotoFile(file) {
  const ext = file.name.split('.').pop()?.toLowerCase();
  const type = Object.values(BSD_PUBLIC_PHOTO_TYPES).includes(file.type)
    ? file.type : (!file.type || file.type === 'application/octet-stream') && BSD_PUBLIC_PHOTO_TYPES[ext];
  if (!type || !file.size || file.size > 10 * 1024 * 1024) return null;
  const extension = type === 'image/jpeg' ? 'jpg' : type.split('/')[1];
  return { file, type, extension };
}

async function bsdUploadPublicSiteImage(bizId, input) {
  if (!input?.files?.length) return false;
  const message = document.getElementById('bsdPublicPhotoStatus');
  if (!document.getElementById('bsdPublicPhotoApproved')?.checked) {
    message.textContent = 'הקבצים נבחרו. אשר שהתמונות אנונימיות ולחץ על ״שמור תמונות״.';
    return false;
  }
  if (message.pendingUpload) return message.pendingUpload;
  const files = Array.from(input.files);
  input.disabled = true;
  try {
    const saved = await bsdUpdatePublicPhotos(bizId, { files });
    if (saved) input.value = '';
    return saved;
  } finally {
    input.disabled = false;
  }
}

async function bsdUpdatePublicPhotos(bizId, change) {
  const status = document.getElementById('bsdPublicPhotoStatus');
  if (!status || status.pendingUpload) return false;
  const pending = bsdPersistPublicPhotos(bizId, change);
  status.pendingUpload = pending;
  try {
    return await pending;
  } finally {
    if (status.pendingUpload === pending) status.pendingUpload = null;
  }
}

async function bsdPersistPublicPhotos(bizId, change) {
  const status = document.getElementById('bsdPublicPhotoStatus');
  if (!status || status.dataset.uploadState === 'uploading') return false;
  status.dataset.uploadState = 'uploading';
  status.textContent = 'שומר תמונות…';
  const db = window.supabaseClient;
  const load = async () => {
    const { data, error } = await db.from('businesses').select(BSD_PUBLIC_PHOTO_FIELDS).eq('id', bizId).single();
    if (error || !data) throw error || new Error('כרטיס העסק לא נמצא');
    return data;
  };
  try {
    let fresh = await load();
    const uploaded = [];
    const errors = [];
    if (change.files) {
      const available = 4 - bsdPublicPhotoPaths(fresh).length;
      for (const file of change.files) {
        if (uploaded.length >= available) {
          errors.push('אפשר לשמור עד ארבע תמונות. הסר תמונה קיימת כדי לפנות מקום.');
          break;
        }
        const image = bsdPublicPhotoFile(file);
        if (!image) {
          errors.push(file.name + ' אינו קובץ JPG, PNG או WebP תקין עד 10 מגה.');
          continue;
        }
        const path = 'public-listings/' + bizId + '/' + crypto.randomUUID() + '.' + image.extension;
        try {
          const { error } = await db.storage.from('site-content-images')
            .upload(path, file, { contentType: image.type, upsert: false });
          if (error) throw error;
          uploaded.push(path);
        } catch (error) {
          errors.push(file.name + ' לא עלה: ' + error.message);
        }
      }
      if (!uploaded.length) throw new Error(errors.join(' · '));
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      let paths = bsdPublicPhotoPaths(fresh);
      if (change.remove) paths = paths.filter(path => path !== change.remove);
      if (change.primary) {
        if (!paths.includes(change.primary)) throw new Error('התמונה הוסרה מהכרטיס. בחר תמונה קיימת.');
        paths = [change.primary, ...paths.filter(path => path !== change.primary)];
      }
      if (paths.length + uploaded.length > 4) throw new Error('רשימת התמונות עודכנה במקביל. יש לרענן ולנסות שוב.');
      paths.push(...uploaded);
      let query = db.from('businesses').update({ public_listing_photo_paths: paths }).eq('id', bizId);
      query = fresh.updated_at === null ? query.is('updated_at', null) : query.eq('updated_at', fresh.updated_at);
      const { data, error } = await query.select(BSD_PUBLIC_PHOTO_FIELDS).maybeSingle();
      if (error) throw error;
      if (data) {
        const cached = bsdFindCachedBiz(bizId);
        if (cached) Object.assign(cached, data);
        window.BSDBusinessDistribution?.notify(bizId);
        if (status.isConnected) {
          bsdRenderPublicPhotos(data);
          status.textContent = (change.primary ? 'הבחירה נשמרה. ' : 'נשמרו ' + paths.length + ' מתוך 4 תמונות. ') +
            (paths.length ? 'רק התמונה המסומנת ״נבחר לאתר״ תפורסם באתר לאחר שמירת הכרטיס. ' : '') + errors.join(' · ');
        }
        return true;
      }
      fresh = await load();
    }
    throw new Error('כרטיס העסק עודכן במקביל. אפשר לנסות שוב.');
  } catch (error) {
    status.textContent = 'התמונות לא נשמרו. אפשר להמשיך לפרסום. ' + (error.message || '');
    return false;
  } finally {
    delete status.dataset.uploadState;
  }
}
