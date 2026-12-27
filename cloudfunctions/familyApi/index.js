const cloud = require('wx-server-sdk');
const crypto = require('crypto');
const https = require('https');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();
const COLLECTIONS = ['mm_families', 'mm_members', 'mm_records', 'mm_plans', 'mm_todos'];
const DB_MAX_LIMIT = 100;
let _collectionsEnsured = false;

function formatBeijingDate(ts) {
  const d = new Date((ts != null ? Number(ts) : Date.now()) + 8 * 3600000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function stripOpenIdFields(val) {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  if (val instanceof Date) return val;
  if (Array.isArray(val)) return val.map(stripOpenIdFields);
  const out = {};
  for (const key of Object.keys(val)) {
    if (/openid/i.test(key)) continue;
    out[key] = stripOpenIdFields(val[key]);
  }
  return out;
}

async function fetchAllDocs(collectionName, query, orderField, orderDir, maxTotal, skipStart) {
  const limitTotal = Math.max(1, Number(maxTotal) || 2000);
  let skip = Math.max(0, Number(skipStart) || 0);
  let all = [];
  while (all.length < limitTotal) {
    const take = Math.min(DB_MAX_LIMIT, limitTotal - all.length);
    let q = db.collection(collectionName).where(query);
    if (orderField) {
      q = q.orderBy(orderField, orderDir || 'desc');
    }
    const res = await q.skip(skip).limit(take).get();
    const rows = (res && res.data) || [];
    all = all.concat(rows);
    if (rows.length < take) break;
    skip += rows.length;
  }
  return all;
}

async function runInChunks(items, chunkSize, fn) {
  const size = Math.max(1, Number(chunkSize) || 10);
  for (let i = 0; i < items.length; i += size) {
    const slice = items.slice(i, i + size);
    await Promise.all(slice.map((item) => fn(item)));
  }
}

async function ensureCollections(force) {
  if (_collectionsEnsured && !force) return;
  await Promise.all(
    COLLECTIONS.map((name) =>
      db.createCollection(name).catch(() => {
        // 集合已存在时忽略错误
      })
    )
  );
  _collectionsEnsured = true;
}

function isCollectionNotFoundError(err) {
  const msg = String((err && (err.errMsg || err.message)) || err || '');
  return /-502005|collection\s+not\s+exists|not\s+exist/i.test(msg);
}

const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function createComplexInviteCode() {
  const len = INVITE_ALPHABET.length;
  const maxUnbiased = Math.floor(256 / len) * len;
  for (let attempt = 0; attempt < 30; attempt++) {
    let raw = '';
    while (raw.length < 12) {
      const buf = crypto.randomBytes(24);
      for (let i = 0; i < buf.length && raw.length < 12; i++) {
        if (buf[i] < maxUnbiased) {
          raw += INVITE_ALPHABET[buf[i] % len];
        }
      }
    }
    if (/[A-Z]/.test(raw) && /[2-9]/.test(raw)) {
      return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
    }
  }
  throw new Error('生成邀请码繁忙，请稍后重试');
}

function normalizeInviteCodeInput(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[－—–_]/g, '-')
    .replace(/\s+/g, '')
    .toUpperCase();
  if (!cleaned) return '';
  const compact = cleaned.replace(/[^A-Z0-9]/g, '');
  if (compact.length === 12) {
    return `${compact.slice(0, 4)}-${compact.slice(4, 8)}-${compact.slice(8, 12)}`;
  }
  if (/^\d{6}$/.test(compact)) {
    return compact;
  }
  return cleaned;
}

async function generateInviteCode() {
  for (let i = 0; i < 20; i++) {
    const code = createComplexInviteCode();
    const existing = await db.collection('mm_families').where({ inviteCode: code }).limit(1).get();
    if (!existing.data || existing.data.length === 0) {
      return code;
    }
  }
  throw new Error('生成邀请码繁忙，请稍后重试');
}

async function getMemberByOpenId(openId) {
  const res = await db.collection('mm_members').where({ openId }).limit(1).get();
  return res.data && res.data.length > 0 ? res.data[0] : null;
}

async function getFamilyContext(openId) {
  const member = await getMemberByOpenId(openId);
  if (!member) {
    return { member: null, family: null, members: [] };
  }
  const [famRes, membersRes] = await Promise.all([
    db.collection('mm_families').doc(member.familyId).get().catch(() => null),
    db
      .collection('mm_members')
      .where({ familyId: member.familyId })
      .orderBy('joinedAt', 'asc')
      .limit(30)
      .get()
  ]);
  const family = famRes ? famRes.data : null;
  if (!family) {
    return { member: null, family: null, members: [] };
  }
  return {
    member,
    family,
    members: (membersRes && membersRes.data) || []
  };
}

async function isFamilyCreator(familyId, openId) {
  const famRes = await db.collection('mm_families').doc(familyId).get().catch(() => null);
  const family = famRes && famRes.data ? famRes.data : null;
  if (!family) return { family: null, isCreator: false };
  if (family.createdBy) {
    return { family, isCreator: family.createdBy === openId };
  }
  const earliestRes = await db
    .collection('mm_members')
    .where({ familyId })
    .orderBy('joinedAt', 'asc')
    .limit(1)
    .get()
    .catch(() => null);
  const first = earliestRes && earliestRes.data && earliestRes.data[0];
  return { family, isCreator: Boolean(first && first.openId === openId) };
}

async function getFamilyContextSafe(openId) {
  try {
    return await getFamilyContext(openId);
  } catch (err) {
    if (isCollectionNotFoundError(err)) {
      await ensureCollections(true);
      return getFamilyContext(openId);
    }
    throw err;
  }
}

async function requireMembership(openId) {
  const member = await getMemberByOpenId(openId);
  if (!member || !member.familyId) {
    throw new Error('请先创建或加入一个家庭');
  }
  return member;
}

function fetchOpenMeteo(lat, lon) {
  return new Promise((resolve, reject) => {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max' +
      '&timezone=Asia%2FShanghai&forecast_days=1';
    const req = https.get(url, { timeout: 6000 }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        try {
          if (res.statusCode !== 200) {
            return reject(new Error(`Weather HTTP ${res.statusCode}`));
          }
          const parsed = JSON.parse(body);
          if (!parsed || !parsed.current) {
            return reject(new Error('Weather payload invalid'));
          }
          resolve(parsed);
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error('Weather request timeout'));
    });
    req.on('error', reject);
  });
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const action = event && event.action;

  try {
    switch (action) {
      case 'bootstrap': {
        const ctx = await getFamilyContextSafe(OPENID);
        return { ok: true, data: ctx };
      }

      case 'getHomeWorkbench': {
        const ctx = await getFamilyContextSafe(OPENID);
        if (!ctx || !ctx.family) {
          return {
            ok: true,
            data: { ctx: ctx || { member: null, family: null, members: [] }, records: [], plans: [], todos: [] }
          };
        }
        const now = Date.now();
        const familyId = ctx.family._id;
        const windowDays = Math.min(90, Math.max(7, Number(event.windowDays) || 30));
        const sinceTs = now - windowDays * 86400000;
        const _ = db.command;
        const [recentRecords, growthRes, bathRes, specialRecords, plans, todos] = await Promise.all([
          fetchAllDocs(
            'mm_records',
            { familyId, recordTime: _.gte(sinceTs) },
            'recordTime',
            'desc',
            600,
            0
          ),
          db
            .collection('mm_records')
            .where({ familyId, type: 'growth' })
            .orderBy('recordTime', 'desc')
            .limit(20)
            .get()
            .then((r) => (r && r.data) || [])
            .catch(() => []),
          db
            .collection('mm_records')
            .where({ familyId, type: 'bath' })
            .orderBy('recordTime', 'desc')
            .limit(20)
            .get()
            .then((r) => (r && r.data) || [])
            .catch(() => []),
          fetchAllDocs('mm_records', { familyId, type: 'special' }, 'recordTime', 'desc', 200, 0).catch(
            () => []
          ),
          fetchAllDocs('mm_plans', { familyId }, 'dueDate', 'asc', 500, 0),
          fetchAllDocs('mm_todos', { familyId }, 'createdAt', 'desc', 500, 0)
        ]);
        const byId = new Map();
        const appendUnique = (arr) => {
          (Array.isArray(arr) ? arr : []).forEach((item) => {
            if (item && item._id && !byId.has(item._id)) {
              byId.set(item._id, item);
            }
          });
        };
        appendUnique(recentRecords);
        appendUnique(growthRes);
        appendUnique(bathRes);
        appendUnique(specialRecords);
        const records = Array.from(byId.values()).sort(
          (a, b) => (Number(b.recordTime) || 0) - (Number(a.recordTime) || 0)
        );
        return {
          ok: true,
          data: {
            ctx,
            records,
            plans,
            todos,
            windowDays,
            serverTime: now
          }
        };
      }

      case 'createFamily': {
        await ensureCollections();
        const babyInput = event.baby || {};
        const role = event.role || '妈妈';
        const inviteCode = await generateInviteCode();
        const now = Date.now();

        const baby = {
          name: babyInput.name || '小宝宝',
          gender: babyInput.gender === 'girl' ? 'girl' : 'boy',
          birthDate: babyInput.birthDate || '2025-05-01',
          allergies: babyInput.allergies || '',
          avatar: babyInput.avatar || '',
          bloodType: babyInput.bloodType || '',
          birthWeightKg: babyInput.birthWeightKg || '',
          birthHeightCm: babyInput.birthHeightCm || '',
          medicalCardNo: babyInput.medicalCardNo || ''
        };

        const famAdd = await db.collection('mm_families').add({
          data: {
            inviteCode,
            baby,
            createdBy: OPENID,
            createdAt: now,
            updatedAt: now
          }
        });

        const existingMember = await getMemberByOpenId(OPENID);
        if (existingMember) {
          await db.collection('mm_members').doc(existingMember._id).update({
            data: {
              familyId: famAdd._id,
              role,
              joinedAt: now
            }
          });
        } else {
          await db.collection('mm_members').add({
            data: {
              familyId: famAdd._id,
              openId: OPENID,
              role,
              joinedAt: now
            }
          });
        }

        const ctx = await getFamilyContext(OPENID);
        return { ok: true, data: ctx };
      }

      case 'joinFamily': {
        await ensureCollections();
        const rawCode = String(event.inviteCode || '').trim();
        const inviteCode = normalizeInviteCodeInput(rawCode);
        const role = event.role || '爸爸';
        if (!inviteCode) {
          return { ok: false, error: '请输入家庭邀请码' };
        }

        let famRes = await db.collection('mm_families').where({ inviteCode }).limit(1).get();
        if ((!famRes.data || famRes.data.length === 0) && rawCode && rawCode !== inviteCode) {
          famRes = await db.collection('mm_families').where({ inviteCode: rawCode }).limit(1).get();
        }
        if (!famRes.data || famRes.data.length === 0) {
          return { ok: false, error: '未找到该邀请码对应的家庭，请检查后再试' };
        }

        const targetFamily = famRes.data[0];
        const now = Date.now();
        const existingMember = await getMemberByOpenId(OPENID);

        if (existingMember) {
          await db.collection('mm_members').doc(existingMember._id).update({
            data: {
              familyId: targetFamily._id,
              role,
              joinedAt: now
            }
          });
        } else {
          await db.collection('mm_members').add({
            data: {
              familyId: targetFamily._id,
              openId: OPENID,
              role,
              joinedAt: now
            }
          });
        }

        const ctx = await getFamilyContext(OPENID);
        return { ok: true, data: ctx };
      }

      case 'updateBaby': {
        const member = await requireMembership(OPENID);
        const famRes = await db.collection('mm_families').doc(member.familyId).get().catch(() => null);
        const prevBaby = (famRes && famRes.data && famRes.data.baby) || {};
        const babyInput = event.baby || {};
        const pick = (key, fallback) =>
          Object.prototype.hasOwnProperty.call(babyInput, key) ? babyInput[key] : prevBaby[key] != null ? prevBaby[key] : fallback;
        const baby = {
          name: pick('name', '小宝宝') || '小宝宝',
          gender: pick('gender', 'boy') === 'girl' ? 'girl' : 'boy',
          birthDate: String(pick('birthDate', '') || '').trim(),
          allergies: pick('allergies', ''),
          avatar: pick('avatar', ''),
          bloodType: pick('bloodType', ''),
          birthWeightKg: pick('birthWeightKg', ''),
          birthHeightCm: pick('birthHeightCm', ''),
          medicalCardNo: pick('medicalCardNo', '')
        };
        await db.collection('mm_families').doc(member.familyId).update({
          data: {
            baby,
            updatedAt: Date.now()
          }
        });
        const ctx = await getFamilyContext(OPENID);
        return { ok: true, data: ctx };
      }

      case 'updateMemberRole': {
        const member = await requireMembership(OPENID);
        const role = String(event.role || member.role || '妈妈').trim() || '妈妈';
        const patch = { role };
        if (Object.prototype.hasOwnProperty.call(event, 'nickname')) {
          patch.nickname = String(event.nickname || '').trim().slice(0, 16);
        }
        await db.collection('mm_members').doc(member._id).update({
          data: patch
        });
        const ctx = await getFamilyContext(OPENID);
        return { ok: true, data: ctx };
      }

      case 'removeMember': {
        const member = await requireMembership(OPENID);
        const { isCreator } = await isFamilyCreator(member.familyId, OPENID);
        if (!isCreator) {
          return { ok: false, error: '仅家庭创建者可移出成员' };
        }
        const targetId = String(event.memberId || '').trim();
        if (!targetId) return { ok: false, error: '缺少成员ID' };
        if (targetId === member._id) {
          return { ok: false, error: '不能移除自己，如需退出请使用退出家庭' };
        }
        const targetRes = await db.collection('mm_members').doc(targetId).get().catch(() => null);
        if (!targetRes || !targetRes.data || targetRes.data.familyId !== member.familyId) {
          return { ok: false, error: '成员不存在或无权限移除' };
        }
        await db.collection('mm_members').doc(targetId).remove();
        const ctx = await getFamilyContext(OPENID);
        return { ok: true, data: ctx };
      }

      case 'leaveFamily': {
        const member = await requireMembership(OPENID);
        const { family, isCreator } = await isFamilyCreator(member.familyId, OPENID);
        await db.collection('mm_members').doc(member._id).remove();
        // 若创建者退出且家庭仍有其他成员，将创建者身份移交给最早加入的剩余成员
        if (family && isCreator) {
          const remainRes = await db
            .collection('mm_members')
            .where({ familyId: member.familyId })
            .orderBy('joinedAt', 'asc')
            .limit(1)
            .get()
            .catch(() => null);
          const nextOwner = remainRes && remainRes.data && remainRes.data[0];
          if (nextOwner && nextOwner.openId) {
            await db
              .collection('mm_families')
              .doc(member.familyId)
              .update({
                data: {
                  createdBy: nextOwner.openId,
                  updatedAt: Date.now()
                }
              })
              .catch(() => {});
          }
        }
        return { ok: true, data: { member: null, family: null, members: [] } };
      }

      case 'regenerateInviteCode': {
        const member = await requireMembership(OPENID);
        const { isCreator } = await isFamilyCreator(member.familyId, OPENID);
        if (!isCreator) {
          return { ok: false, error: '仅家庭创建者可重置邀请码' };
        }
        const newCode = await generateInviteCode();
        await db.collection('mm_families').doc(member.familyId).update({
          data: {
            inviteCode: newCode,
            updatedAt: Date.now()
          }
        });
        const ctx = await getFamilyContext(OPENID);
        return { ok: true, data: ctx };
      }

      case 'setSickDismissedAt': {
        const member = await requireMembership(OPENID);
        const ts = Number(event.sickDismissedAt) || 0;
        const now = Date.now();
        await db.collection('mm_families').doc(member.familyId).update({
          data: {
            sickDismissedAt: ts,
            updatedAt: now
          }
        });
        return { ok: true, data: ts };
      }

      case 'setFamilyPrefs': {
        const member = await requireMembership(OPENID);
        const patch = event.prefs && typeof event.prefs === 'object' ? event.prefs : {};
        const famRes = await db.collection('mm_families').doc(member.familyId).get().catch(() => null);
        const prevPrefs = (famRes && famRes.data && famRes.data.prefs) || {};
        const allowedKeys = [
          'supplementPresets',
          'medicinePresets',
          'englishDailyGoalMin',
          'learningMastery',
          'sssCloudBaseId'
        ];
        const nextPrefs = { ...prevPrefs };
        allowedKeys.forEach((k) => {
          if (Object.prototype.hasOwnProperty.call(patch, k)) {
            nextPrefs[k] = patch[k];
          }
        });
        await db.collection('mm_families').doc(member.familyId).update({
          data: {
            prefs: nextPrefs,
            updatedAt: Date.now()
          }
        });
        return { ok: true, data: nextPrefs };
      }

      case 'getActiveSleep': {
        const member = await requireMembership(OPENID);
        const famRes = await db.collection('mm_families').doc(member.familyId).get().catch(() => null);
        const family = famRes && famRes.data ? famRes.data : null;
        if (!family) {
          return {
            ok: true,
            data: {
              familyId: member.familyId,
              hasRemoteField: false,
              activeSleep: null,
              familyUpdatedAt: 0,
              serverTime: Date.now()
            }
          };
        }
        const hasRemoteField = Object.prototype.hasOwnProperty.call(family, 'activeSleep');
        return {
          ok: true,
          data: {
            familyId: family._id || member.familyId,
            hasRemoteField,
            activeSleep: hasRemoteField ? family.activeSleep : null,
            familyUpdatedAt: Number(family.updatedAt) || 0,
            serverTime: Date.now()
          }
        };
      }

      case 'setActiveSleep': {
        const member = await requireMembership(OPENID);
        const raw = event.activeSleep;
        const now = Date.now();
        let nextActiveSleep = null;
        if (raw && Number(raw.startTime) > 0) {
          nextActiveSleep = {
            startTime: Number(raw.startTime),
            creatorRole: String(raw.creatorRole || member.role || '家人').trim() || '家人',
            creatorOpenId: OPENID,
            updatedAt: now
          };
        }
        await db.collection('mm_families').doc(member.familyId).update({
          data: {
            activeSleep: db.command.set(nextActiveSleep),
            updatedAt: now
          }
        });
        return { ok: true, data: nextActiveSleep };
      }

      case 'listRecords': {
        const member = await requireMembership(OPENID);
        const query = { familyId: member.familyId };
        if (event.type) {
          query.type = event.type;
        }
        const _ = db.command;
        if (event.afterTime != null && event.beforeTime != null) {
          query.recordTime = _.gte(Number(event.afterTime)).and(_.lte(Number(event.beforeTime)));
        } else if (event.afterTime != null) {
          query.recordTime = _.gte(Number(event.afterTime));
        } else if (event.beforeTime != null) {
          query.recordTime = _.lte(Number(event.beforeTime));
        }
        const maxTotal = Math.min(5000, Math.max(1, Number(event.limit) || 2000));
        const skipStart = Math.max(0, Number(event.skip) || 0);
        const all = await fetchAllDocs('mm_records', query, 'recordTime', 'desc', maxTotal, skipStart);
        return { ok: true, data: all };
      }

      case 'getFamilyRecordStats': {
        const member = await requireMembership(OPENID);
        const familyId = member.familyId;
        const _ = db.command;
        const weekAgo = Date.now() - 7 * 86400000;
        const [totalRes, membersRes] = await Promise.all([
          db.collection('mm_records').where({ familyId }).count(),
          db.collection('mm_members').where({ familyId }).limit(100).get()
        ]);
        const totalRecords = Number(totalRes && totalRes.total) || 0;
        const members = (membersRes && membersRes.data) || [];
        const byOpenId = {};
        const openIds = Array.from(
          new Set(members.map((m) => String((m && (m.openId || m.openid)) || '').trim()).filter(Boolean))
        );
        await runInChunks(openIds, 5, async (oid) => {
          const [allCnt, weekCnt] = await Promise.all([
            db.collection('mm_records').where({ familyId, creatorOpenId: oid }).count(),
            db.collection('mm_records').where({ familyId, creatorOpenId: oid, recordTime: _.gte(weekAgo) }).count()
          ]);
          byOpenId[oid] = {
            totalCount: Number(allCnt && allCnt.total) || 0,
            weekCount: Number(weekCnt && weekCnt.total) || 0
          };
        });
        return {
          ok: true,
          data: {
            totalRecords,
            byOpenId,
            exact: true
          }
        };
      }

      case 'addRecord': {
        const member = await requireMembership(OPENID);
        const now = Date.now();
        const doc = {
          familyId: member.familyId,
          type: event.type || 'diet',
          recordTime: Number(event.recordTime) || now,
          payload: event.payload || {},
          creatorRole: member.role || '家人',
          creatorOpenId: OPENID,
          createdAt: now
        };
        const addRes = await db.collection('mm_records').add({ data: doc });
        return { ok: true, data: { _id: addRes._id, ...doc } };
      }

      case 'updateRecord': {
        const member = await requireMembership(OPENID);
        const id = event.id;
        if (!id) return { ok: false, error: '缺少记录ID' };
        const existing = await db.collection('mm_records').doc(id).get().catch(() => null);
        if (!existing || !existing.data || existing.data.familyId !== member.familyId) {
          return { ok: false, error: '记录不存在或无权限修改' };
        }
        const updateData = { updatedAt: Date.now() };
        if (event.recordTime != null && !isNaN(Number(event.recordTime))) {
          updateData.recordTime = Number(event.recordTime);
        }
        if (event.payload && typeof event.payload === 'object') {
          updateData.payload = event.payload;
        }
        await db.collection('mm_records').doc(id).update({ data: updateData });
        return { ok: true, data: { ...existing.data, ...updateData } };
      }

      case 'deleteRecord': {
        const member = await requireMembership(OPENID);
        const id = event.id;
        if (!id) return { ok: false, error: '缺少记录ID' };
        const existing = await db.collection('mm_records').doc(id).get().catch(() => null);
        if (!existing || !existing.data || existing.data.familyId !== member.familyId) {
          return { ok: false, error: '记录不存在或无权限删除' };
        }
        await db.collection('mm_records').doc(id).remove();
        return { ok: true };
      }

      case 'listPlans': {
        const member = await requireMembership(OPENID);
        const all = await fetchAllDocs('mm_plans', { familyId: member.familyId }, 'dueDate', 'asc', 500, 0);
        return { ok: true, data: all };
      }

      case 'addPlan': {
        const member = await requireMembership(OPENID);
        const now = Date.now();
        const doc = {
          familyId: member.familyId,
          category: event.category || '疫苗',
          title: String(event.title || '').trim(),
          dueDate: event.dueDate || formatBeijingDate(now),
          targetMonth: Number(event.targetMonth) || 0,
          status: event.status === 'done' ? 'done' : 'pending',
          doneDate: event.doneDate || '',
          note: String(event.note || '').trim(),
          creatorRole: member.role || '家人',
          creatorOpenId: OPENID,
          createdAt: now
        };
        const addRes = await db.collection('mm_plans').add({ data: doc });
        return { ok: true, data: { _id: addRes._id, ...doc } };
      }

      case 'batchInitPlans': {
        const member = await requireMembership(OPENID);
        const incoming = Array.isArray(event.plans) ? event.plans : [];
        const existingPlans = await fetchAllDocs('mm_plans', { familyId: member.familyId }, 'dueDate', 'asc', 500, 0);
        const existingTitles = new Set(existingPlans.map((p) => p.title));
        const now = Date.now();
        const toInsert = [];
        for (const item of incoming) {
          if (!item || !item.title || existingTitles.has(item.title)) continue;
          existingTitles.add(item.title);
          toInsert.push({
            familyId: member.familyId,
            category: item.category || '疫苗',
            title: item.title,
            dueDate: item.dueDate || '',
            targetMonth: Number(item.targetMonth) || 0,
            status: item.status === 'done' ? 'done' : 'pending',
            doneDate: item.doneDate || '',
            note: item.note || '',
            creatorRole: item.creatorRole || '系统标准',
            creatorOpenId: OPENID,
            createdAt: now
          });
        }
        await runInChunks(toInsert, 10, (data) => db.collection('mm_plans').add({ data }));
        const afterPlans = await fetchAllDocs('mm_plans', { familyId: member.familyId }, 'dueDate', 'asc', 500, 0);
        return { ok: true, data: afterPlans };
      }

      case 'togglePlan': {
        const member = await requireMembership(OPENID);
        const id = event.id;
        if (!id) return { ok: false, error: '缺少计划ID' };
        const existing = await db.collection('mm_plans').doc(id).get().catch(() => null);
        if (!existing || !existing.data || existing.data.familyId !== member.familyId) {
          return { ok: false, error: '记录不存在或无权限修改' };
        }
        const nextStatus = existing.data.status === 'done' ? 'pending' : 'done';
        const doneDate = nextStatus === 'done' ? formatBeijingDate(Date.now()) : '';
        await db.collection('mm_plans').doc(id).update({
          data: { status: nextStatus, doneDate }
        });
        return { ok: true, data: { ...existing.data, status: nextStatus, doneDate } };
      }

      case 'updatePlan': {
        const member = await requireMembership(OPENID);
        const id = event.id;
        if (!id) return { ok: false, error: '缺少计划ID' };
        const existing = await db.collection('mm_plans').doc(id).get().catch(() => null);
        if (!existing || !existing.data || existing.data.familyId !== member.familyId) {
          return { ok: false, error: '记录不存在或无权限修改' };
        }
        const updateData = { updatedAt: Date.now() };
        if (typeof event.category === 'string' && event.category.trim()) {
          updateData.category = event.category.trim();
        }
        if (typeof event.title === 'string' && event.title.trim()) {
          updateData.title = event.title.trim();
        }
        if (typeof event.dueDate === 'string' && event.dueDate.trim()) {
          updateData.dueDate = event.dueDate.trim();
        }
        if (event.status === 'done' || event.status === 'pending') {
          updateData.status = event.status;
        }
        if (typeof event.doneDate === 'string') {
          updateData.doneDate = event.doneDate.trim();
        }
        if (typeof event.note === 'string') {
          updateData.note = event.note.trim();
        }
        await db.collection('mm_plans').doc(id).update({ data: updateData });
        return { ok: true, data: { ...existing.data, ...updateData } };
      }

      case 'deletePlan': {
        const member = await requireMembership(OPENID);
        const id = event.id;
        if (!id) return { ok: false, error: '缺少计划ID' };
        const existing = await db.collection('mm_plans').doc(id).get().catch(() => null);
        if (!existing || !existing.data || existing.data.familyId !== member.familyId) {
          return { ok: false, error: '记录不存在或无权限删除' };
        }
        await db.collection('mm_plans').doc(id).remove();
        return { ok: true };
      }

      case 'listTodos': {
        const member = await requireMembership(OPENID);
        const all = await fetchAllDocs('mm_todos', { familyId: member.familyId }, 'createdAt', 'desc', 500, 0);
        return { ok: true, data: all };
      }

      case 'addTodo': {
        const member = await requireMembership(OPENID);
        const now = Date.now();
        const doc = {
          familyId: member.familyId,
          category: event.category === 'memo' ? 'memo' : 'shopping',
          title: String(event.title || '').trim(),
          dueDate: String(event.dueDate || '').trim(),
          urgent: Boolean(event.urgent),
          done: false,
          doneByRole: '',
          note: String(event.note || '').trim(),
          creatorRole: member.role || '家人',
          creatorOpenId: OPENID,
          createdAt: now
        };
        const addRes = await db.collection('mm_todos').add({ data: doc });
        return { ok: true, data: { _id: addRes._id, ...doc } };
      }

      case 'toggleTodo': {
        const member = await requireMembership(OPENID);
        const id = event.id;
        if (!id) return { ok: false, error: '缺少清单ID' };
        const existing = await db.collection('mm_todos').doc(id).get().catch(() => null);
        if (!existing || !existing.data || existing.data.familyId !== member.familyId) {
          return { ok: false, error: '记录不存在或无权限修改' };
        }
        const nextDone = !existing.data.done;
        const doneByRole = nextDone ? (member.role || '家人') : '';
        await db.collection('mm_todos').doc(id).update({
          data: { done: nextDone, doneByRole, updatedAt: Date.now() }
        });
        return { ok: true, data: { ...existing.data, done: nextDone, doneByRole } };
      }

      case 'deleteTodo': {
        const member = await requireMembership(OPENID);
        const id = event.id;
        if (!id) return { ok: false, error: '缺少清单ID' };
        const existing = await db.collection('mm_todos').doc(id).get().catch(() => null);
        if (!existing || !existing.data || existing.data.familyId !== member.familyId) {
          return { ok: false, error: '记录不存在或无权限删除' };
        }
        await db.collection('mm_todos').doc(id).remove();
        return { ok: true };
      }

      case 'clearDoneTodos': {
        const member = await requireMembership(OPENID);
        const doneTodos = await fetchAllDocs('mm_todos', { familyId: member.familyId, done: true }, 'createdAt', 'desc', 500, 0);
        await runInChunks(doneTodos, 10, (item) => db.collection('mm_todos').doc(item._id).remove());
        return { ok: true };
      }

      case 'exportAll': {
        const member = await requireMembership(OPENID);
        const ctx = await getFamilyContext(OPENID);
        const allRecords = await fetchAllDocs('mm_records', { familyId: member.familyId }, 'recordTime', 'desc', 10000, 0);
        const allPlans = await fetchAllDocs('mm_plans', { familyId: member.familyId }, 'dueDate', 'asc', 1000, 0);
        const allTodos = await fetchAllDocs('mm_todos', { familyId: member.familyId }, 'createdAt', 'desc', 1000, 0);
        return {
          ok: true,
          data: {
            exportedAt: new Date().toISOString(),
            family: stripOpenIdFields(ctx.family),
            member: stripOpenIdFields(ctx.member),
            members: stripOpenIdFields(ctx.members),
            records: stripOpenIdFields(allRecords),
            plans: stripOpenIdFields(allPlans),
            todos: stripOpenIdFields(allTodos)
          }
        };
      }

      case 'importFamilyBackup': {
        const member = await requireMembership(OPENID);
        const now = Date.now();
        const _ = db.command;
        const incomingRecords = Array.isArray(event.records) ? event.records : [];
        const incomingPlans = Array.isArray(event.plans) ? event.plans : [];
        const incomingTodos = Array.isArray(event.todos) ? event.todos : [];

        // 预处理待导入记录，按本批时间范围精准拉取已有记录用于去重（支持大备份分批合并、不截断）
        const preparedRecs = [];
        let minRt = Infinity;
        let maxRt = -Infinity;
        for (const r of incomingRecords) {
          if (!r || !r.type) continue;
          const rt = Number(r.recordTime) || now;
          const payload = r.payload && typeof r.payload === 'object' ? r.payload : {};
          if (rt < minRt) minRt = rt;
          if (rt > maxRt) maxRt = rt;
          preparedRecs.push({
            type: r.type,
            recordTime: rt,
            payload,
            creatorRole: r.creatorRole || member.role || '家人',
            createdAt: Number(r.createdAt) || now
          });
        }

        const recordQuery =
          preparedRecs.length > 0 && Number.isFinite(minRt) && Number.isFinite(maxRt)
            ? { familyId: member.familyId, recordTime: _.gte(minRt).and(_.lte(maxRt)) }
            : null;

        const [existRecords, existPlans, existTodos] = await Promise.all([
          recordQuery
            ? fetchAllDocs('mm_records', recordQuery, 'recordTime', 'desc', 20000, 0)
            : Promise.resolve([]),
          incomingPlans.length > 0
            ? fetchAllDocs('mm_plans', { familyId: member.familyId }, 'dueDate', 'asc', 5000, 0)
            : Promise.resolve([]),
          incomingTodos.length > 0
            ? fetchAllDocs('mm_todos', { familyId: member.familyId }, 'createdAt', 'desc', 5000, 0)
            : Promise.resolve([])
        ]);

        const recKeys = new Set(
          existRecords.map((r) => `${r.type}|${Number(r.recordTime) || 0}|${JSON.stringify(r.payload || {})}`)
        );
        const newRecs = [];
        for (const r of preparedRecs) {
          const key = `${r.type}|${r.recordTime}|${JSON.stringify(r.payload)}`;
          if (recKeys.has(key)) continue;
          recKeys.add(key);
          newRecs.push({
            familyId: member.familyId,
            type: r.type,
            recordTime: r.recordTime,
            payload: r.payload,
            creatorRole: r.creatorRole,
            creatorOpenId: OPENID,
            createdAt: r.createdAt
          });
        }

        const planTitles = new Set(existPlans.map((p) => String(p.title || '').trim()));
        const newPlans = [];
        for (const p of incomingPlans) {
          const title = p && p.title ? String(p.title).trim() : '';
          if (!title || planTitles.has(title)) continue;
          planTitles.add(title);
          newPlans.push({
            familyId: member.familyId,
            category: p.category || '疫苗',
            title,
            dueDate: p.dueDate || '',
            targetMonth: Number(p.targetMonth) || 0,
            status: p.status === 'done' ? 'done' : 'pending',
            doneDate: p.doneDate || '',
            note: String(p.note || '').trim(),
            creatorRole: p.creatorRole || member.role || '导入备份',
            creatorOpenId: OPENID,
            createdAt: Number(p.createdAt) || now
          });
        }

        const todoKeys = new Set(
          existTodos.map((t) => `${String(t.title || '').trim()}|${String(t.dueDate || '').trim()}`)
        );
        const newTodos = [];
        for (const t of incomingTodos) {
          const title = t && t.title ? String(t.title).trim() : '';
          if (!title) continue;
          const dueDate = String(t.dueDate || '').trim();
          const key = `${title}|${dueDate}`;
          if (todoKeys.has(key)) continue;
          todoKeys.add(key);
          newTodos.push({
            familyId: member.familyId,
            category: t.category === 'memo' ? 'memo' : 'shopping',
            title,
            dueDate,
            urgent: Boolean(t.urgent),
            done: Boolean(t.done),
            doneByRole: t.doneByRole || '',
            note: String(t.note || '').trim(),
            creatorRole: t.creatorRole || member.role || '家人',
            creatorOpenId: OPENID,
            createdAt: Number(t.createdAt) || now
          });
        }

        await runInChunks(newRecs, 10, (data) => db.collection('mm_records').add({ data }));
        await runInChunks(newPlans, 10, (data) => db.collection('mm_plans').add({ data }));
        await runInChunks(newTodos, 10, (data) => db.collection('mm_todos').add({ data }));

        return {
          ok: true,
          data: {
            recordsCount: newRecs.length,
            plansCount: newPlans.length,
            todosCount: newTodos.length,
            recordsInserted: newRecs.length,
            plansInserted: newPlans.length,
            todosInserted: newTodos.length
          }
        };
      }

      case 'getTempFileUrls': {
        await requireMembership(OPENID);
        const rawList = Array.isArray(event.fileList) ? event.fileList : [];
        const fileList = rawList
          .map((item) => String(item || '').trim())
          .filter((item) => item.startsWith('cloud://'))
          .slice(0, 30);
        if (fileList.length === 0) {
          return { ok: true, data: [] };
        }
        const urlRes = await cloud.getTempFileURL({ fileList });
        return { ok: true, data: (urlRes && urlRes.fileList) || [] };
      }

      case 'ocrImage': {
        await requireMembership(OPENID);
        let imgUrl = String(event.imgUrl || '').trim();
        const fileID = String(event.fileID || '').trim();
        if (!imgUrl && fileID) {
          const urlRes = await cloud.getTempFileURL({ fileList: [fileID] });
          const first = urlRes && Array.isArray(urlRes.fileList) ? urlRes.fileList[0] : null;
          imgUrl = (first && first.tempFileURL) || '';
        }
        if (!imgUrl) {
          return { ok: false, error: '未获取到可识别的图片地址' };
        }
        try {
          const ocrRes = await cloud.openapi.ocr.printedText({ imgUrl });
          const items = (ocrRes && Array.isArray(ocrRes.items) ? ocrRes.items : [])
            .map((it) => String((it && it.text) || '').trim())
            .filter(Boolean);
          return {
            ok: true,
            data: {
              text: items.join('\n'),
              lines: items
            }
          };
        } catch (ocrErr) {
          const msg = (ocrErr && (ocrErr.errMsg || ocrErr.message)) || '';
          if (/permission|48001|unauthorized/i.test(msg)) {
            return { ok: false, error: '请在微信公众平台开通 OCR 服务并重新上传 familyApi 云函数' };
          }
          return { ok: false, error: msg || '图片文字识别失败，请确保照片清晰' };
        }
      }

      case 'getWeather': {
        const lat = Number(event.lat);
        const lon = Number(event.lon);
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          lat < -90 ||
          lat > 90 ||
          lon < -180 ||
          lon > 180
        ) {
          return { ok: false, error: '无效的经纬度参数' };
        }
        const weatherData = await fetchOpenMeteo(lat, lon);
        return { ok: true, data: weatherData };
      }

      default:
        return { ok: false, error: `未知操作: ${action}` };
    }
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? err.message : '云函数处理异常'
    };
  }
};
