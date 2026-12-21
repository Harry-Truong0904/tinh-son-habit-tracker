'use strict';

const $ = id => document.getElementById(id);
const KEY = 'tinh-son-ledger-v2';
const ONBOARDING_KEY = 'tinh-son-onboarding-v1';
const readOnboardingState = storage => {
  try { const value = storage?.getItem(ONBOARDING_KEY); return ['check','done','skipped'].includes(value) ? value : null; }
  catch { return null; }
};
const conflictMessage = 'Sổ vừa thay đổi ở cửa sổ khác. Hãy tải lại và thử lại.';
const PREVIOUS_KEY = 'tinh-son-ledger-v1';
const OLD_KEYS = ['tinh-son-habit-tracker-v2','tinh-son-habit-tracker-v1'];
const DAY = 86400000;
const XP_PER_CHECK = 10;
const daily = 127;
const week = ['T2','T3','T4','T5','T6','T7','CN'];
const milestones = [
  {xp:70, title:'Thắp đèn', detail:'Quầng đèn mở rộng'},
  {xp:140, title:'Soi bóng', detail:'Ánh vàng lan trên mặt hồ'},
  {xp:210, title:'Tĩnh minh', detail:'Gợn sáng lưu lại bên hiên'}
];
const fullDate = new Intl.DateTimeFormat('vi-VN',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
const monthDate = new Intl.DateTimeFormat('vi-VN',{month:'long',year:'numeric'});
const escapeHTML = value => String(value).replace(/[&<>"']/g,ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const svg = id => '<svg class="icon" aria-hidden="true"><use href="#i-' + id + '"/></svg>';
const fresh = () => ({version:2,habits:[],journal:{}});
const DAILY_CAP = 100;
const roundPoint = amount => Math.round(amount * 10) / 10;
const trainingPath = branch => branch === 'the' ? 'Luyện Thể' : 'Tu Pháp';
const ledgerPoints = (data,day) => Math.min(DAILY_CAP,roundPoint(Object.keys(data.journal[day] ?? {}).reduce(
  (sum,id) => sum + (data.checkinMeta?.[day]?.[id]?.tuvi ?? XP_PER_CHECK),0)));
const keyOf = (d = new Date()) => [d.getFullYear(),d.getMonth() + 1,d.getDate()].map((n,i) => String(n).padStart(i ? 2 : 4,'0')).join('-');
const dateOf = key => new Date(key + 'T12:00:00');
const dayBit = key => 1 << ((dateOf(key).getDay() + 6) % 7);
const isDay = key => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && keyOf(dateOf(key)) === key;
const dayNumber = key => Date.UTC(Number(key.slice(0,4)),Number(key.slice(5,7))-1,Number(key.slice(8,10))) / DAY;
const clockChange = (logical,device,lastDevice) => {
  if (!isDay(logical) || !isDay(device)) return null;
  const elapsed = isDay(lastDevice) ? dayNumber(device)-dayNumber(lastDevice) : null;
  if ((elapsed !== null && elapsed < 0) || (elapsed === null && device < logical)) return {kind:'backward',logical,device};
  if (logical === device) return null;
  if (device > logical && dayNumber(device)-dayNumber(logical) > 1 && elapsed !== 1 && device !== lastDevice) {
    return {kind:'forward',logical,device};
  }
  return null;
};
const nextLogicalDay = (logical,device,lastDevice) => {
  if (device < logical) return logical;
  const deviceStep = isDay(lastDevice) ? dayNumber(device)-dayNumber(lastDevice) : 0;
  return dayNumber(device)-dayNumber(logical) > 1 && deviceStep === 1 ? shiftDay(logical,1) : device;
};
const isId = id => typeof id === 'string' && /^[a-z0-9_-]{1,80}$/i.test(id) && !Object.hasOwn(Object.prototype,id);
const isRecord = item => item !== null && typeof item === 'object' && !Array.isArray(item);
const validTitle = value => typeof value === 'string' && value.trim() && value.length <= 80;
const validDays = value => Number.isInteger(value) && value >= 1 && value <= daily;
const clipTitle = value => String(value ?? '').trim().slice(0,80);
const newID = () => globalThis.crypto?.randomUUID?.() || 'h-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
const iconFor = title => /đọc|sách/i.test(title) ? 'book' : /đi bộ|chạy|tập/i.test(title) ? 'walk' : /nước/i.test(title) ? 'drop' : 'leaf';

class TrackerStore {
  constructor(storage, today = keyOf(), locks = null) {
    this.storage = storage;
    this.locks = locks;
    this.tabID = newID();
    this.deviceDay = today;
    this.logicalDay = today;
    this.clockPrompt = null;
    this.clockPending = false;
    this.loadedVersion = 0;
    this.data = fresh();
    this.cultivation = new Cultivation(this);
    this.sanctuary = new Sanctuary(this);
    this.journey = new Journey(this);
    this.archive = {source:null,backup:null};
    this.lastSaved = null;
    this.corruptRaw = null;
    this.recoveryRequired = false;
    this.saveError = false;
    this.failed = !storage;
    if (!storage) return;
    try {
      const raw = storage.getItem(KEY);
      if (raw) this.loadSaved(raw);
      else if (storage.getItem(PREVIOUS_KEY)) {
        this.loadSaved(storage.getItem(PREVIOUS_KEY));
        this.lastSaved = null;
      }
      else {
        const previous = OLD_KEYS.map(key => storage.getItem(key)).find(Boolean);
        if (previous) {
          this.data = TrackerStore.migrate(JSON.parse(previous),today);
        }
      }
    } catch {
      this.failed = true;
      this.corruptRaw = storage.getItem(KEY) ?? null;
      this.recoveryRequired = Boolean(this.corruptRaw);
      this.lastSaved = this.corruptRaw;
    }
    this.refreshClock(today);
  }

  static parseData(data) {
    const revision = r => isRecord(r) && isDay(r.from) && validTitle(r.title) && validDays(r.days) &&
      validHabitFields({...habitDefaults,...r});
    const habit = h => isRecord(h) && isId(h.id) && Array.isArray(h.revisions) && h.revisions.length > 0 &&
      (h.retiredFrom === undefined || (isDay(h.retiredFrom) && h.retiredFrom > h.revisions[0]?.from)) &&
      h.revisions.every((r,i,all) => revision(r) && (!i || all[i - 1].from < r.from));
    if (!isRecord(data) || ![1,2].includes(data.version) || !Array.isArray(data.habits) ||
        !data.habits.every(habit) || new Set(data.habits.map(h => h.id)).size !== data.habits.length ||
        !isRecord(data.journal) || !Object.entries(data.journal).every(([day,entries]) =>
          isDay(day) && isRecord(entries) && Object.entries(entries).every(([id,title]) => isId(id) && validTitle(title)))) throw Error('Nhật ký không hợp lệ');
    const {checkinMeta,vows,reminder,cultivation,sanctuary,journey,lastDeviceDay} = data;
    if ((checkinMeta !== undefined && (!isRecord(checkinMeta) || !Object.entries(checkinMeta).every(([day,entries]) =>
      isDay(day) && isRecord(data.journal[day]) && isRecord(entries) && Object.entries(entries).every(([id,meta]) =>
        Object.hasOwn(data.journal[day],id) && validCheckMeta(meta))))) ||
      (vows !== undefined && (!isRecord(vows) || !Object.entries(vows).every(([start,vow]) => validVow(start,vow)))) ||
      (reminder !== undefined && !validReminder(reminder)) ||
      (cultivation !== undefined && !validCultivation(cultivation)) ||
      (sanctuary !== undefined && !validSanctuary(sanctuary)) ||
      (journey !== undefined && !validJourney(journey)) ||
      (lastDeviceDay !== undefined && !isDay(lastDeviceDay))) throw Error('Thông tin tu luyện không hợp lệ');
    return {version:2,habits:data.habits,journal:data.journal,
      ...(checkinMeta === undefined ? {} : {checkinMeta}),...(vows === undefined ? {} : {vows}),
      ...(reminder === undefined ? {} : {reminder}),
      ...(cultivation === undefined ? {} : {cultivation:cultivation.session && cultivation.session.endTimestamp === undefined ?
        {...cultivation,session:{...cultivation.session,endTimestamp:cultivation.session.started + cultivation.session.minutes*60000}} : cultivation}),
      ...(sanctuary === undefined ? {} : {sanctuary:sanctuary.slots.length < 4 ? {...sanctuary,slots:[...sanctuary.slots,'']} : sanctuary}),
      ...(journey === undefined ? {} : {journey}),
      ...(data.lastDeviceDay === undefined ? {} : {lastDeviceDay:data.lastDeviceDay})};
  }

  loadSaved(text) {
    const saved = JSON.parse(text);
    const data = TrackerStore.parseData(saved);
    const source = ArchiveCodec.source(saved.fileArchive?.source);
    const previous = saved.fileArchive?.backup;
    const backup = previous ? ArchiveCodec.snapshot(previous) : null;
    for (const snapshot of [{data,source},backup]) {
      if (snapshot?.source?.kind !== 'pb056') continue;
      const {text:raw,asOf} = snapshot.source;
      const legacy = ArchiveCodec.legacy(ArchiveCodec.parseJSON(raw),raw,asOf);
      ArchiveCodec.recoverPbFields(snapshot.data,legacy.data);
    }
    this.data = data;
    this.archive = {source,backup};
    this.lastSaved = text;
    this.loadedVersion++;
    this.failed = false;
    this.corruptRaw = null;
    this.recoveryRequired = false;
    this.refreshClock(this.deviceDay);
  }

  refreshClock(deviceDay = keyOf()) {
    this.deviceDay = deviceDay;
    this.logicalDay = this.sanctuary.state.day || deviceDay;
    this.clockPrompt = clockChange(this.logicalDay,deviceDay,this.data.lastDeviceDay);
    this.clockPending = Boolean(this.clockPrompt);
  }

  resolveClock(mode) {
    const prompt = this.clockPrompt;
    if (!prompt) return false;
    this.clockPrompt = null;
    this.clockPending = false;
    try {
      if (mode === 'advance' && prompt.kind === 'forward') {
        this.sanctuary.advanceDay(prompt.device);
      } else this.write(this.data);
      return true;
    } catch (error) {
      this.clockPrompt = prompt;
      this.clockPending = true;
      throw error;
    }
  }

  snapshot() {
    return {data:this.data,source:this.archive.source};
  }

  replaceFromArchive(candidate,expected = this.lastSaved) {
    if (expected !== this.lastSaved) throw Error(conflictMessage);
    if (!this.recoveryRequired) this.assertFresh();
    const next = ArchiveCodec.snapshot(candidate);
    const current = ArchiveCodec.snapshot(this.snapshot());
    if (JSON.stringify(next) === JSON.stringify(current) && !this.failed) return 'unchanged';
    const backup = structuredClone(current);
    const data = structuredClone(next.data);
    // Write the replacement and the rollback copy together before updating the UI.
    this.write(data,{source:next.source,backup},this.recoveryRequired);
    this.loadedVersion++;
    return 'applied';
  }

  assertFresh(allowClock = false) {
    if (!this.storage) throw Error('Không thể lưu trên thiết bị này');
    if (this.clockPending && !allowClock) throw Error('Hãy xác nhận ngày thiết bị trước khi ghi sổ.');
    if (this.recoveryRequired) throw Error('Sổ trên thiết bị không đọc được. Hãy nhập bản sao trong Thư Khố để khôi phục.');
    if ((this.storage.getItem(KEY) ?? null) !== this.lastSaved) throw Error(conflictMessage);
  }

  mutate(action,onError,allowClock = false) {
    const version = this.loadedVersion;
    const run = () => {
      try {
        if (version !== this.loadedVersion) throw Error(conflictMessage);
        if (this.clockPending && !allowClock) throw Error('Hãy xác nhận ngày thiết bị trước khi ghi sổ.');
        this.assertFresh(allowClock);
        return action();
      } catch (error) { onError(error); }
    };
    if (this.insideLock) return run();
    if (!this.locks) return this.withStorageLock(run,onError);
    let started = false;
    return this.locks.request(KEY,() => {
      started = true;
      this.insideLock = true;
      try { return run(); }
      finally { this.insideLock = false; }
    }).catch(error => {
      if (!started && ['SecurityError','NotAllowedError','NotSupportedError'].includes(error.name)) {
        this.locks = null;
        return this.withStorageLock(run,onError);
      }
      onError(error);
    });
  }

  async withStorageLock(run,onError) {
    const key = KEY + '-write-lock';
    const owner = this.tabID + ':' + newID();
    const until = Date.now() + 2000;
    while (Date.now() < until) {
      const now = Date.now();
      let lease;
      try { lease = JSON.parse(this.storage.getItem(key) || 'null'); } catch { lease = null; }
      if (!lease || lease.expires <= now) {
        try { this.storage.setItem(key,JSON.stringify({owner,expires:now+10000})); }
        catch {
          this.saveError = true;
          this.failed = true;
          if (typeof Event === 'function') globalThis.dispatchEvent?.(new Event('tinh-son-save-error'));
          onError(Error('Không thể khóa an toàn sổ giữa các cửa sổ. Hãy đóng các tab Tĩnh Sơn khác rồi thử lại.'));
          return;
        }
        let acquired = false;
        try { acquired = JSON.parse(this.storage.getItem(key) || 'null')?.owner === owner; } catch { /* Another tab replaced the lease. */ }
        if (acquired) {
          this.insideLock = true;
          try { return run(); }
          finally {
            this.insideLock = false;
            try { if (JSON.parse(this.storage.getItem(key) || 'null')?.owner === owner) this.storage.removeItem(key); } catch { /* The lease expires if release fails. */ }
          }
        }
      }
      await new Promise(resolve => setTimeout(resolve,25));
    }
    onError(Error('Sổ đang được cập nhật ở cửa sổ khác. Hãy thử lại sau ít phút.'));
  }

  write(data,archive = this.archive,allowRecovery = false) {
    const savedData = {...data,lastDeviceDay:this.deviceDay};
    const text = JSON.stringify({...savedData,fileArchive:archive});
    if (allowRecovery) {
      if ((this.storage.getItem(KEY) ?? null) !== this.corruptRaw) throw Error(conflictMessage);
    } else this.assertFresh();
    try {
      this.storage.setItem(KEY,text);
    } catch {
      this.saveError = true;
      this.failed = true;
      if (typeof Event === 'function') globalThis.dispatchEvent?.(new Event('tinh-son-save-error'));
      throw Error('Thiết bị từ chối lưu hoặc đã hết chỗ. Dữ liệu đang mở vẫn được giữ.');
    }
    this.lastSaved = text;
    this.data = savedData;
    this.archive = archive;
    this.failed = false;
    this.saveError = false;
    this.corruptRaw = null;
    this.recoveryRequired = false;
    this.logicalDay = savedData.sanctuary?.day || this.logicalDay || this.deviceDay;
    this.clockPrompt = clockChange(this.logicalDay,this.deviceDay,this.data.lastDeviceDay);
    this.clockPending = Boolean(this.clockPrompt);
  }

  saveCultivation(value) {
    const current = this.sanctuary.state;
    const next = {...current};
    syncDemon(next,value.heart);
    if (next.demon !== current.demon) this.saveSanctuary(next,value);
    else this.saveGameplay({...this.data,cultivation:value});
  }

  saveSanctuary(value,cultivation = this.data.cultivation) {
    const sanctuary = {...value,rev:this.sanctuary.state.rev+1};
    syncDemon(sanctuary,cultivation?.heart ?? 0);
    const data = {...this.data,sanctuary};
    if (cultivation) data.cultivation = cultivation;
    this.saveGameplay(data);
  }

  saveJourney(journey,{hall,cultivation,settlement = false} = {}) {
    const data = {...this.data,journey};
    if (settlement) {
      data.sanctuary = {...hall,rev:this.sanctuary.state.rev+1};
      data.cultivation = cultivation ?? this.cultivation.state;
      syncDemon(data.sanctuary,data.cultivation.heart);
    }
    this.saveGameplay(data);
  }

  saveGameplay(data) {
    if ((data.cultivation && !validCultivation(data.cultivation)) || (data.sanctuary && !validSanctuary(data.sanctuary)) ||
        (data.journey && !validJourney(data.journey))) {
      throw Error('Tiến độ tu luyện vượt giới hạn lưu trữ.');
    }
    this.write(data);
  }

  static migrate(previous,today,report) {
    const data = fresh();
    if (!isRecord(previous) || !Array.isArray(previous.habits) || !isRecord(previous.days)) return data;
    const known = new Map();
    for (const habit of previous.habits) {
      const title = clipTitle(habit?.title);
      if (isId(habit?.id) && title && !known.has(habit.id)) {
        known.set(habit.id,{title,first:today,days:validDays(habit.days) ? habit.days : daily});
      }
    }
    for (const [oldDay,entry] of Object.entries(previous.days)) {
      const number = Number(oldDay);
      if (!Array.isArray(entry?.habits)) {
        if (report) throw Error('Danh sách check-in Tĩnh Sơn cũ bị lỗi');
        continue;
      }
      if (!/^-?\d+$/.test(oldDay) || !Number.isSafeInteger(number) || number < -50000 || number > 150000) {
        if (report) report.skipped += entry.habits.length;
        continue;
      }
      const day = new Date(number * DAY).toISOString().slice(0,10);
      for (const id of entry.habits) {
        if (day > today || !isId(id) || (data.journal[day] && Object.hasOwn(data.journal[day],id))) {
          if (report) report.skipped++;
          continue;
        }
        const habit = known.get(id);
        if (habit && day < habit.first) habit.first = day;
        (data.journal[day] ??= {})[id] = habit?.title ?? 'Thói quen đã lưu';
      }
    }
    data.habits = Array.from(known,([id,{title,first,days}]) => ({id,revisions:[{from:first,title,days}]}));
    return data;
  }

  save() {
    this.write(this.data);
  }

  get xp() {
    return ArchiveCodec.counts(this.data).xp;
  }

  dayPoints(day) { return ledgerPoints(this.data,day); }

  pathChecks(day) {
    return new Set(Object.keys(this.logged(day)).flatMap(id => {
      const branch = this.checkMeta(day,id)?.branch;
      return hasBranch(branch) ? [trainingPath(branch)] : [];
    }));
  }

  get stones() {
    return Object.values(this.data.checkinMeta ?? {}).flatMap(Object.values).reduce((sum,entry) => sum + (entry.stones ?? 0),0);
  }

  revisionFor(habit,day) {
    return habit.retiredFrom && habit.retiredFrom <= day ? null : habit.revisions.findLast(item => item.from <= day);
  }

  activeHabits(day) {
    return this.data.habits.flatMap(habit => {
      const revision = this.revisionFor(habit,day);
      return revision ? [{id:habit.id,...habitDefaults,...revision,retiredFrom:habit.retiredFrom}] : [];
    });
  }

  habitsFor(day) {
    return this.activeHabits(day).filter(habit => habit.days & dayBit(day));
  }

  logged(day) { return this.data.journal[day] ?? {}; }
  checkMeta(day,id) { return this.data.checkinMeta?.[day]?.[id] ?? null; }

  rhythm(first,last,branch = '') {
    const counts = Object.create(null);
    let checkins = 0;
    for (const [day,entries] of Object.entries(this.data.journal)) {
      if (day < first || day > last) continue;
      const count = Object.keys(entries).filter(id => !branch || this.checkMeta(day,id)?.branch === branch).length;
      if (!count) continue;
      counts[day] = count;
      checkins += count;
    }
    return {counts,days:Object.keys(counts).length,checkins};
  }

  streak(today,lookback,projectedBranch) {
    const days = Object.keys(this.data.journal).filter(day => day <= today && Object.keys(this.logged(day)).length).sort();
    const first = days[0] && (lookback === undefined ? days[0] : [days[0],shiftDay(today,-lookback)].sort().at(-1));
    let count = 0;
    const earliest = first ?? (projectedBranch ? today : '');
    for (let day = today; earliest && day >= earliest; day = shiftDay(day,-1)) {
      const paths = this.pathChecks(day);
      if (day === today && projectedBranch) paths.add(trainingPath(projectedBranch));
      if (paths.size === 2) count++;
      else if (day !== today && (paths.size || this.habitsFor(day).length)) break;
    }
    return count;
  }

  setVow(branch,target,day) {
    if (!isDay(day)) return false;
    const start = weekStart(day);
    const vow = {branch,target};
    if (!validVow(start,vow) || this.data.vows?.[start]) return false;
    this.write({...this.data,vows:{...this.data.vows,[start]:vow}});
    return true;
  }

  vowProgress(day) {
    const start = weekStart(day);
    const vow = this.data.vows?.[start];
    return vow ? {...vow,...this.rhythm(start,day,vow.branch)} : null;
  }

  setReminder(value) {
    if (!validReminder(value)) return false;
    this.write({...this.data,reminder:value.trim()});
    return true;
  }

  at(day) {
    const logged = this.logged(day);
    const scheduled = this.habitsFor(day);
    const rows = scheduled.map(habit => {
      const done = Object.hasOwn(logged,habit.id);
      return {...habit,title:logged[habit.id] ?? habit.title,branch:done ? this.checkMeta(day,habit.id)?.branch : habit.branch,done};
    });
    for (const [id,title] of Object.entries(logged)) {
      if (!scheduled.some(habit => habit.id === id)) rows.push({id,title,branch:this.checkMeta(day,id)?.branch,done:true});
    }
    return {scheduled:scheduled.length, completed:Object.keys(logged).length, rows};
  }

  putHabit(id,title,days,day,fields = habitDefaults) {
    title = title.trim();
    if (!validTitle(title) || !validDays(days) || !isDay(day) || !validHabitFields(fields)) return false;
    const {branch,grade,stones,demonTitle} = fields;
    const revision = {from:day,title,days,branch,grade,stones,demonTitle};
    const habits = [...this.data.habits];
    if (!id) habits.push({id:newID(),revisions:[revision]});
    else {
      const index = habits.findIndex(item => item.id === id);
      const original = habits[index];
      const habit = original && {...original,revisions:[...original.revisions]};
      const current = habit && this.revisionFor(habit,day);
      if (!current) return false;
      const tomorrow = shiftDay(day,1);
      this.setRevision(habit,{...revision,days:current.days});
      if (habit.retiredFrom !== tomorrow && (current.days !== days || habit.revisions.some(item => item.from === tomorrow))) {
        this.setRevision(habit,{...revision,from:tomorrow});
      }
      habits[index] = habit;
    }
    const data = {...this.data,habits};
    if (!this.sanctuary.state.day) data.sanctuary = {...this.sanctuary.state,day};
    this.write(data);
    return true;
  }

  setRevision(habit,revision) {
    const index = habit.revisions.findIndex(item => item.from >= revision.from);
    if (index === -1) habit.revisions.push(revision);
    else habit.revisions.splice(index,Number(habit.revisions[index].from === revision.from),revision);
  }

  retireHabit(id,day) {
    const habit = this.data.habits.find(item => item.id === id);
    if (!isDay(day) || !habit || habit.retiredFrom || !this.revisionFor(habit,day)) return false;
    const habits = this.data.habits.map(item => item === habit ? {...item,retiredFrom:shiftDay(day,1)} : item);
    this.write({...this.data,habits});
    return true;
  }

  putCheck(day,id,value,meta = null) {
    if (!isId(id) || !isDay(day) || (value !== null && !validTitle(value)) || (meta && !validCheckMeta(meta))) return false;
    const exists = Object.hasOwn(this.logged(day),id);
    if ((value === null) !== exists) return false;
    const journal = {...this.data.journal};
    const entry = {...journal[day]};
    const allMeta = {...this.data.checkinMeta};
    const details = {...allMeta[day]};
    if (value === null) {
      delete entry[id];
      delete details[id];
    } else {
      entry[id] = value;
      if (meta) details[id] = meta;
    }
    if (Object.keys(entry).length) journal[day] = entry;
    else delete journal[day];
    if (Object.keys(details).length) allMeta[day] = details;
    else delete allMeta[day];
    const data = {...this.data,journal};
    if (Object.keys(allMeta).length) data.checkinMeta = allMeta;
    else delete data.checkinMeta;
    if (value !== null && !this.sanctuary.state.day) data.sanctuary = {...this.sanctuary.state,day};
    this.write(data);
    return true;
  }

  checkHabit(day,id,done) {
    const logged = this.logged(day);
    if (Object.hasOwn(logged,id) === done) return null;
    if (!done) {
      const title = logged[id];
      const meta = this.checkMeta(day,id);
      this.putCheck(day,id,null);
      return {day,id,title,meta,done:false};
    }
    const habit = this.habitsFor(day).find(h => h.id === id);
    if (!habit) return null;
    const {title,branch,grade,stones} = habit;
    const demonTitle = this.sanctuary.state.demon && habit.demonTitle ? habit.demonTitle : title;
    const reward = Math.round(stones * (1 + this.sanctuary.level('seal')*.1));
    const herbs = 1 + Number(/uống nước|thể dục|vận động|ngủ sớm/iu.test(title));
    const gain = this.cultivation.reward(habit,day);
    const tuvi = Math.max(0,roundPoint(Math.min(gain.qi,DAILY_CAP-this.dayPoints(day))));
    const meta = {branch,grade,stones:reward,herbs,qi:tuvi,tuvi,exp:gain.exp};
    if (!this.putCheck(day,id,demonTitle,meta)) return null;
    return {day,id,title:demonTitle,meta,done:true};
  }
}

class TrackerUI {
  constructor(store) {
    this.store = store;
    this.app = $('app');
    this.view = 'home';
    this.store.refreshClock(keyOf());
    this.today = this.store.logicalDay;
    this.onboardingState = readOnboardingState(store.storage) ?? (store.data.habits.length ? 'done' : 'start');
    this.selected = this.today;
    this.month = dateOf(this.today);
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.flights = new Map();
    this.editor = $('editor');
    this.archiveUI = new ArchiveUI(store,catchUp => this.refreshJournal(catchUp));
    $('clock-open').addEventListener('click',() => this.openClockDialog());
    $('clock-dialog').addEventListener('cancel',event => { if (this.store.clockPending) event.preventDefault(); });
    $('clock-keep').addEventListener('click',() => this.confirmClock('keep'));
    $('clock-advance').addEventListener('click',() => this.confirmClock('advance'));
    $('save-open-archive').addEventListener('click',() => this.archiveUI.open());
    $('save-export').addEventListener('click',() => {
      if (this.store.recoveryRequired && this.store.corruptRaw !== null) {
        this.archiveUI.download(this.store.corruptRaw,'tinh-son-du-lieu-can-khoi-phuc-' + keyOf() + '.json');
      } else this.archiveUI.export();
    });
    this.cultivationUI = new CultivationUI(store,() => {
      this.rollover();
      this.render();
    },this.reduced);
    this.sanctuaryUI = new SanctuaryUI(store,() => {
      this.rollover();
      this.render();
    },this.reduced,() => {
      this.tab('training');
      $('session-title').focus({preventScroll:true});
      $('session-title').scrollIntoView({block:'center'});
    });
    this.journeyUI = new JourneyUI(store,() => {
      this.rollover();
      this.render();
    },this.reduced);
    this.cultivationUI.sound = kind => this.journeyUI.audio.play(kind);
    this.cultivationUI.presentTrial = (result,done) => this.journeyUI.presentTrial(result,done);
    $('quick-sound').addEventListener('click',() => this.store.mutate(() => {
      const sound = !this.store.journey.state.sound;
      this.store.journey.profile({sound});
      if (sound) this.journeyUI.audio.play('chime');
      this.render();
    },error => this.message(error.message,Boolean(this.undoEntry))));
    this.reduced.addEventListener('change',() => {
      if (this.reduced.matches) { this.cancelFlights(); this.journeyUI.cancelEffects(); }
    });
    $('rebirth-cancel').addEventListener('click',() => $('journey-confirm').close());
    $('rebirth-submit').addEventListener('click',() => this.journeyUI.confirm());
    window.addEventListener('tinh-son-save-error',() => this.renderWarnings());
    const collection=$('collection-dialog');
    $('treasure').addEventListener('click',event => {
      const button=event.target.closest('[data-collection-item]');
      if (!button) return;
      const item=button.dataset.collectionItem;
      const card=button.closest('[data-threshold]');
      const detail=card ? (card.hasAttribute('data-current') ? 'Đang đồng hành' : card.hasAttribute('data-reached') ? 'Đã đạt mốc' :
        'Mở ở chuỗi '+card.dataset.threshold+' ngày') : 'Cấp '+this.store.sanctuary.state.artifacts[item]+' · '+relics[item][1];
      $('collection-title').textContent=button.querySelector('strong').textContent;
      $('collection-description').textContent=detail;
      const still=button.querySelector('img').getAttribute('src');
      $('collection-still').src=still;
      const frame=$('collection-frame');
      delete frame.dataset.terrace;
      frame.dataset.item=item;
      if (!collection.open) collection.showModal();
      $('collection-close').focus({preventScroll:true});
    });
    $('collection-close').addEventListener('click',()=>collection.close());
    this.rhythmUI = new RhythmUI(store,() => {
      this.rollover();
      this.render();
    },day => {
      this.rollover();
      this.selected = day;
      this.month = dateOf(day);
      this.renderCalendar();
      $('history-title').focus({preventScroll:true});
      $('history-title').scrollIntoView({block:'nearest'});
    },error => this.message(error.message,Boolean(this.undoEntry)));
    this.editor.addEventListener('cancel',event => { event.preventDefault(); this.closeEditor(); });
    this.editor.addEventListener('close',() => {
      const editorLink = this.opener?.dataset.id && [...$('home').querySelectorAll('button[data-act="edit"]')].find(button => button.dataset.id === this.opener.dataset.id && !button.closest('[hidden]'));
      const shelf = editorLink && editorLink.closest('details');
      if (shelf) shelf.open = true;
      (this.opener?.isConnected ? this.opener : editorLink || $('add-habit')).focus();
      this.opener = null;
    });
    $('week-options').innerHTML = week.map((label,i) => '<label><span>' + label + '</span><input type="checkbox" value="' + i + '" aria-label="' + label + '"></label>').join('');
    $('habit-form').addEventListener('change',() => this.scheduleFields());
    $('habit-form').addEventListener('submit',event => this.submit(event));
    document.addEventListener('click',event => this.click(event));
    document.addEventListener('visibilitychange',() => {
      this.app.classList.toggle('motion-paused',document.hidden);
      if (document.hidden) {
        this.cancelFlights();
        $('scene').classList.remove('arrival');
      }
      else { this.rollover(); this.cultivationUI.tick(); }
    });
    window.addEventListener('pageshow',() => { this.rollover(); this.cultivationUI.tick(); });
    window.addEventListener('storage',event => {
      if (event.key !== KEY || !event.newValue) return;
      try {
        const latest = this.store.storage?.getItem(KEY);
        if (!latest || latest === this.store.lastSaved) return;
        this.store.loadSaved(latest);
        const needsPreview = Boolean(this.archiveUI.candidate);
        this.archiveUI.reset();
        if (needsPreview) $('archive-status').textContent = 'Sổ đã thay đổi. Hãy mở lại phần xem trước.';
        this.refreshJournal();
      } catch { /* Ignore data from an incompatible tab. */ }
    });
    setInterval(() => this.rollover(),15000);
    setInterval(() => this.cultivationUI.tick(),1000);
    this.advanceSanctuary();
    this.render();
    this.cultivationUI.tick();
  }

  setOnboardingState(state,render = true) {
    this.onboardingState = state;
    try { this.store.storage?.setItem(ONBOARDING_KEY,state); } catch { /* The guide can still be skipped for this session. */ }
    if (render) this.render();
  }

  refreshJournal(catchUp = false) {
    this.undoEntry = null;
    $('toast').hidden = true;
    $('scene').classList.remove('arrival');
    this.cancelFlights();
    this.store.refreshClock(keyOf());
    this.today = catchUp ? keyOf() : this.store.logicalDay;
    this.advanceSanctuary();
    this.render();
    this.cultivationUI.tick();
  }

  rollover() {
    const deviceDay = keyOf();
    if (deviceDay === this.store.deviceDay) return;
    const priorDeviceDay = this.store.data.lastDeviceDay;
    this.store.refreshClock(deviceDay);
    if (this.store.clockPending) { this.renderWarnings(); return; }
    const today = nextLogicalDay(this.today,deviceDay,priorDeviceDay);
    if (this.selected === this.today) {
      this.selected = today;
      this.month = dateOf(today);
    }
    this.today = today;
    this.advanceSanctuary();
    this.render();
  }

  advanceSanctuary() {
    if (this.store.clockPending) return;
    const day = this.today;
    const previous = this.store.sanctuary.state.day;
    if (!previous || day <= previous) return;
    this.store.mutate(() => {
      if (this.store.sanctuary.advanceDay(day)) this.render();
    },error => this.message(error.message,Boolean(this.undoEntry)));
  }

  render(progressDelay = 0) {
    const isCalendar = this.view === 'calendar';
    const isTraining = this.view === 'training';
    this.app.dataset.view = this.view;
    $('scene').hidden = isCalendar || this.view === 'treasure';
    for (const id of ['home','calendar','training','treasure']) $(id).hidden = id !== this.view;
    $('scene-title').textContent = isTraining ? 'Tu luyện' : 'Động phủ';
    $('scene-date').dateTime = this.today;
    this.renderWarnings();
    $('scene-date').textContent = this.today.split('-').reverse().join('.');
    for (const button of document.querySelectorAll('.bottom-nav button')) {
      if (button.dataset.id === (isCalendar ? 'home' : this.view)) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    }
    if (isCalendar) this.renderCalendar();
    else if (isTraining) this.renderTraining();
    else if (this.view === 'treasure') this.renderTreasure();
    else this.renderHome();
    this.progress(progressDelay);
    this.cultivationUI.renderScene();
    this.sanctuaryUI.render(this.today);
    this.journeyUI.render(this.today);
    const sound = this.store.journey.state.sound;
    $('quick-sound').setAttribute('aria-pressed',String(sound));
    $('quick-sound').textContent = sound ? 'Âm thanh bật' : 'Âm thanh tắt';
  }

  renderHome() {
    const planned = this.store.habitsFor(this.today);
    const logged = this.store.logged(this.today);
    $('habit-list').innerHTML = planned.map(habit => {
      const done = Object.hasOwn(logged,habit.id);
      const title = this.store.sanctuary.state.demon && habit.demonTitle ? habit.demonTitle : habit.title;
      return '<li class="habit-row' + (done ? ' is-done' : '') + '"><span class="habit-glyph">' + svg(iconFor(habit.title)) +
        '</span><button type="button" class="habit-name" data-act="edit" data-id="' + habit.id + '" aria-label="Sửa ' + escapeHTML(title) + '">' +
        '<span>' + escapeHTML(title) + '<small>' + trainingPath(habit.branch) + ' · ' + grades[habit.grade] + '</small></span>' +
        svg('edit') + '</button><button type="button" class="stamp-button" data-act="' + (done ? 'uncheck' : 'check') +
        '" data-id="' + habit.id + '" aria-pressed="' + done + '" aria-label="' + (done ? 'Bỏ dấu ' : 'Hoàn thành ') +
        escapeHTML(title) + '"><span class="stamp">' + svg('check') + '</span></button></li>';
    }).join('');
    const total = planned.filter(habit => Object.hasOwn(logged,habit.id)).length;
    $('today-count').innerHTML = total + '<span>/' + planned.length + '</span>';
    $('today-count').setAttribute('aria-label',total + ' trên ' + planned.length + ' việc đã làm hôm nay');
    const checked = this.store.pathChecks(this.today);
    const streak = this.store.streak(this.today);
    $('day-paths').textContent = ['Tu Pháp','Luyện Thể'].map(path => path + (checked.has(path) ? ' ✓' : ' ○')).join(' · ');
    $('day-audit').textContent = 'Tụ Linh Trận ×' + numberText(this.store.cultivation.streakFactor(streak)) +
      ' · ' + streak + ' ngày · Đan Độc ' + numberText(this.store.dayPoints(this.today)) + '/100 Tu vi';
    $('home-empty').hidden = planned.length > 0;
    const active = this.store.activeHabits(this.today);
    $('home-empty').querySelector('h3').textContent = active.length ? 'Hôm nay nghỉ theo lịch' : 'Trang sổ còn trống';
    $('home-empty').querySelector('p').textContent = active.length ? 'Ngày nghỉ giữ nguyên chuỗi. Xem lịch để biết ngày tu kế tiếp.' : 'Gieo một thói quen nhỏ cho ngày đầu ở Tĩnh Sơn.';
    $('template-picks').hidden = active.length > 0 || this.onboardingState !== 'start';
    $('onboarding-skip-start').hidden = this.onboardingState !== 'start';
    $('onboarding-start-copy').hidden = active.length > 0 || this.onboardingState !== 'start';
    $('onboarding-guide').hidden = this.onboardingState !== 'check';
    $('habit-list').querySelector('[data-act="check"]')?.classList.toggle('is-onboarding-target',this.onboardingState === 'check');
    const plannedIds = new Set(planned.map(habit => habit.id));
    const others = active.filter(habit => !plannedIds.has(habit.id));
    $('other-habits').hidden = others.length === 0;
    $('other-list').innerHTML = others.map(habit => '<li><button type="button" class="habit-name" data-act="edit" data-id="' + habit.id + '">' + escapeHTML(habit.title) + svg('edit') + '</button></li>').join('');
  }

  renderTreasure() {
    const streak = this.store.streak(this.today);
    $('beast-tier').textContent = streak >= 30 ? 'Hộ Sơn' : streak >= 7 ? 'Linh Ảnh' : streak >= 3 ? 'Khai Linh' : 'Linh Thú non';
    const cards=[...$('beast-stages').children];
    const reached=cards.filter(card=>streak>=Number(card.dataset.threshold));
    for (const card of cards) {
      const current=card===reached.at(-1);
      card.toggleAttribute('data-reached',reached.includes(card));
      card.toggleAttribute('data-current',current);
      const button=card.querySelector('button');
      if (current) button.setAttribute('aria-current','true');
      else button.removeAttribute('aria-current');
    }
    $('treasure-loadout').textContent = this.store.sanctuary.state.slots.filter(Boolean).length + '/4 ô đang dùng';
  }

  progress(delay) {
    const xp = this.store.xp;
    const next = milestones.find(mark => xp < mark.xp);
    const tier = milestones.filter(mark => xp >= mark.xp).length;
    this.app.dataset.tier = tier;
    $('scene-xp').textContent = next ? numberText(xp) + '/' + next.xp : numberText(xp);
    $('xp-target').setAttribute('aria-label',xp + ' tu vi tích lũy' + (next ? ', mốc kế tiếp ' + next.xp : '') + (this.view === 'training' ? '. Về Động phủ' : '. Mở Tu luyện'));
    $('scene').style.setProperty('--progress-delay',delay + 'ms');
    $('scene').style.setProperty('--hero-progress',(next ? xp / next.xp * 100 : 100) + '%');
    $('save-warning').hidden = !this.store.failed;
  }

  renderCalendar() {
    const first = new Date(this.month.getFullYear(),this.month.getMonth(),1,12);
    const length = new Date(first.getFullYear(),first.getMonth()+1,0,12).getDate();
    const blanks = (first.getDay()+6)%7;
    $('month-title').textContent = monthDate.format(first);
    const headings = week.map(label => '<span class="weekday">' + label + '</span>').join('');
    const cells = Array.from({length},(_,i) => {
      const date = new Date(first.getFullYear(),first.getMonth(),i+1,12);
      const day = keyOf(date);
      const entry = this.store.at(day);
      const mark = entry.completed ? 'done' : entry.scheduled ? 'planned' : '';
      const descriptor = entry.completed ? entry.completed + ' việc đã làm' : entry.scheduled ? 'có lịch, chưa ghi nhận' : 'không có lịch';
      return '<button type="button" class="calendar-day" data-act="day" data-id="' + day + '"' + (day === this.today ? ' aria-current="date"' : '') +
        ' aria-pressed="' + (day === this.selected) + '"' + (mark ? ' data-mark="' + mark + '"' : '') +
        ' aria-label="' + escapeHTML(fullDate.format(date) + ', ' + descriptor) + '">' + (i+1) + '</button>';
    }).join('');
    $('calendar-grid').innerHTML = headings + '<span aria-hidden="true"></span>'.repeat(blanks) + cells;
    $('history-title').textContent = fullDate.format(dateOf(this.selected));
    const {rows, scheduled, completed} = this.store.at(this.selected);
    $('history-summary').textContent = completed ? completed + ' việc đã ghi nhận · +' + numberText(this.store.dayPoints(this.selected)) + ' tu vi sổ' :
      scheduled ? 'Có lịch thực hiện. Chưa ghi nhận việc nào.' : 'Không có lịch thực hiện.';
    $('history-list').innerHTML = rows.map(item => '<li class="habit-row' + (item.done ? ' is-done' : '') +
      '"><span class="habit-glyph">' + svg(iconFor(item.title)) + '</span><span class="habit-name"><span>' + escapeHTML(item.title) +
      (item.branch ? '<small>' + branches[item.branch] + '</small>' : '') + '</span></span>' + (item.done && this.selected === this.today ?
        '<button type="button" class="undo" data-act="uncheck" data-id="' + item.id + '" aria-label="Hoàn tác ' + escapeHTML(item.title) + '">Hoàn tác</button>' :
        '<span class="history-state">' + (item.done ? 'Đã hoàn thành' : 'Chưa làm') + '</span>') + '</li>').join('');
    this.rhythmUI.renderCalendar(this.today);
  }

  renderTraining() {
    const xp = this.store.xp;
    const next = milestones.find(mark => xp < mark.xp);
    $('training-xp').textContent = xp;
    $('training-stones').textContent = this.store.stones.toLocaleString('vi-VN');
    this.cultivationUI.renderPanel(this.today);
    this.rhythmUI.renderReminder();
    $('training-next').textContent = next ? 'Còn ' + (next.xp - xp) + ' tới ' + next.title : 'Đã mở toàn bộ mốc';
    $('milestones').innerHTML = milestones.map(mark => {
      const earned = xp >= mark.xp;
      const n = mark === next;
      return '<li class="' + (earned ? 'earned' : n ? 'next' : 'locked') + '"><span class="milestone-pin">' +
        svg(earned ? 'check' : 'lantern') + '</span><div><strong>' + mark.title + '</strong><small>' + mark.detail +
        '</small></div><span class="milestone-score">' + mark.xp + '<br><small>' + (earned ? 'Đã mở' : n ? 'Kế tiếp' : 'Chưa mở') + '</small></span></li>';
    }).join('');
  }

  tab(view) {
    if (this.view === view || !['home','calendar','training','treasure'].includes(view)) return;
    this.cancelFlights();
    this.journeyUI.cancelEffects();
    $('training').classList.remove('entering');
    if (view === 'training' && this.view === 'home' && !this.reduced.matches) $('training').classList.add('entering');
    this.view = view;
    this.render();
    $('scroll').scrollTop = 0;
  }

  click(event) {
    const button = event.target.closest('button[data-act]');
    if (!button) return;
    const {act,id} = button.dataset;
    this.rollover();
    if (act === 'view') this.tab(id);
    else if (act === 'scene-progress') this.tab(this.view === 'training' ? 'home' : 'training');
    else if (act === 'add' || act === 'edit') this.openEditor(button,id);
    else if (act === 'template') {
      this.openEditor(button);
      $('habit-name').value = button.dataset.title;
      $('habit-branch').value = button.dataset.branch;
    }
    else if (act === 'onboarding-skip') this.setOnboardingState('skipped');
    else if (act === 'retire') this.retire();
    else if (act === 'close') this.closeEditor();
    else if (act === 'check' || act === 'uncheck') {
      const day = this.today;
      this.store.mutate(() => this.check(day,id,button,act === 'check'),error => this.message(error.message,Boolean(this.undoEntry)));
    }
    else if (act === 'undo') this.undo();
    else if (act === 'prev' || act === 'next') {
      this.month = new Date(this.month.getFullYear(),this.month.getMonth() + (act === 'next' ? 1 : -1),1,12);
      this.selected = this.month.getMonth() === dateOf(this.today).getMonth() && this.month.getFullYear() === dateOf(this.today).getFullYear() ? this.today : keyOf(this.month);
      this.renderCalendar();
    } else if (act === 'day') {
      this.selected = id;
      this.renderCalendar();
      $('calendar-grid').querySelector('[data-id="' + id + '"]')?.focus({preventScroll:true});
    }
  }

  openEditor(button,id) {
    const habit = this.store.data.habits.find(item => item.id === id);
    const value = habit && this.store.revisionFor(habit,this.today);
    if (id && !value) return;
    this.opener = button;
    this.editID = value ? id : null;
    $('editor-title').textContent = value ? 'Sửa thói quen' : 'Thêm thói quen';
    $('habit-name').value = value?.title ?? '';
    const fields = {...habitDefaults,...value};
    $('habit-branch').value = fields.branch;
    $('habit-grade').value = fields.grade;
    $('habit-stones').value = fields.stones;
    $('habit-demon').value = fields.demonTitle;
    $('habit-options').open = Boolean(value);
    const tomorrow = shiftDay(this.today,1);
    const mask = (habit && this.store.revisionFor(habit,tomorrow)?.days) ?? value?.days ?? daily;
    $('schedule-help').hidden = !value;
    $('schedule-help').textContent = value && habit.retiredFrom ? 'Thói quen sẽ ngừng theo dõi từ ngày mai.' : 'Lịch sửa có hiệu lực từ ngày mai.';
    $('habit-retire').hidden = !value || Boolean(habit.retiredFrom);
    $('habit-form').elements.schedule.value = mask === daily ? 'daily' : 'custom';
    for (const box of $('week-options').querySelectorAll('input')) box.checked = Boolean(mask & 1 << Number(box.value));
    $('editor-error').textContent = '';
    this.scheduleFields();
    this.editor.showModal();
    $('habit-name').focus();
  }

  closeEditor() {
    if (this.editor.classList.contains('closing')) return;
    if (this.reduced.matches) { this.editor.close(); return; }
    this.editor.classList.add('closing');
    setTimeout(() => { this.editor.classList.remove('closing'); this.editor.close(); },155);
  }

  scheduleFields() {
    const custom = $('habit-form').elements.schedule.value === 'custom';
    $('week-options').hidden = !custom;
  }

  submit(event) {
    event.preventDefault();
    if (this.editor.classList.contains('closing')) return;
    this.rollover();
    const title = $('habit-name').value.trim();
    const custom = event.currentTarget.elements.schedule.value === 'custom';
    const mask = custom ? [...$('week-options').querySelectorAll('input:checked')].reduce((n,box) => n | 1 << Number(box.value),0) : daily;
    if (!title || !mask) {
      $('editor-error').textContent = title ? 'Hãy chọn ít nhất một ngày.' : 'Hãy nhập tên thói quen.';
      return;
    }
    const fields = {branch:$('habit-branch').value,grade:$('habit-grade').value,
      stones:$('habit-stones').valueAsNumber,demonTitle:$('habit-demon').value.trim()};
    const id = this.editID, day = this.today;
    this.store.mutate(() => {
      if (!this.editor.open || this.editor.classList.contains('closing') || id !== this.editID) return;
      if (!this.store.putHabit(id,title,mask,day,fields)) {
        $('editor-error').textContent = 'Chưa thể lưu. Kiểm tra lại lịch và Linh Thạch.';
        return;
      }
      if (!id && this.onboardingState === 'start') this.setOnboardingState('check',false);
      this.render();
      this.closeEditor();
    },error => { $('editor-error').textContent = error.message; });
  }

  retire() {
    const id = this.editID, day = this.today;
    this.store.mutate(() => {
      if (this.editor.classList.contains('closing') || !this.store.retireHabit(id,day)) return;
      this.render();
      this.closeEditor();
      this.message('Đã lên lịch ngừng theo dõi từ ngày mai',false);
    },error => { $('editor-error').textContent = error.message; });
  }

  check(day,id,button,done) {
    const before = this.store.xp;
    const pointsBefore = this.store.dayPoints(day);
    const origin = button.getBoundingClientRect();
    const keyboard = document.activeElement === button;
    const entry = this.store.checkHabit(day,id,done);
    if (!entry) return;
    if (done && this.onboardingState === 'check') this.setOnboardingState('done',false);
    this.undoEntry = entry;
    this.cancelFlight(id);
    const target = $('xp-target').getBoundingClientRect();
    const viewport = $('scroll').getBoundingClientRect();
    const motion = entry.done && !this.reduced.matches && !document.hidden;
    const flight = motion && this.view === 'home' && target.top >= viewport.top && target.bottom <= viewport.bottom && origin.top >= viewport.top && origin.bottom <= viewport.bottom;
    this.render(flight ? 400 : 0);
    const replacement = $(this.view).querySelector(':is([data-act="check"],[data-act="uncheck"])[data-id="' + id + '"]');
    if (keyboard) (replacement ?? $('add-habit')).focus({preventScroll:true});
    if (motion) {
      replacement?.classList.add('is-pressing');
      if (flight) this.fly(id,origin,entry.meta?.tuvi ?? XP_PER_CHECK);
    }
    if (entry.done) this.journeyUI.audio.play('chime');
    const earned = milestones.find(mark => before < mark.xp && this.store.xp >= mark.xp);
    if (!entry.done && milestones.some(mark => before >= mark.xp && this.store.xp < mark.xp)) $('scene').classList.remove('arrival');
    if (earned && !this.reduced.matches) {
      const scene = $('scene');
      scene.classList.remove('arrival');
      void scene.offsetWidth;
      scene.classList.add('arrival');
    }
    const milestoneText = earned ? 'Đã mở mốc ' + earned.title : '';
    const reward = entry.meta?.stones;
    const stoneText = reward ? ' · ' + (entry.done ? '+' : '−') + reward + ' Linh Thạch' : '';
    const qi = entry.meta?.qi ?? gradeQi[entry.meta?.grade];
    const qiText = qi ? ' · ' + (entry.done ? '+' : '−') + numberText(qi) + ' Tu vi' :
      entry.done && this.store.dayPoints(this.today) >= DAILY_CAP ? ' · Đã chạm trần Tu vi' : '';
    let capHint = '';
    if (entry.done && pointsBefore < 50 && this.store.dayPoints(day) >= 50) {
      try {
        const hintKey = 'tinh-son-cap-hint-v1-' + day;
        if (sessionStorage.getItem(hintKey) !== 'seen') {
          sessionStorage.setItem(hintKey,'seen');
          capHint = ' · Đan Độc giới hạn Tu vi từ check-in ở 100 mỗi ngày; phần còn lại vẫn được giữ trong sổ.';
        }
      } catch { /* The explanation can be shown again when session storage is unavailable. */ }
    }
    this.message((entry.done ? (milestoneText && !motion ? milestoneText : 'Đã đóng dấu') : 'Đã bỏ dấu') + qiText + stoneText + capHint,true);
    if (earned && motion) setTimeout(() => {
      if (this.undoEntry === entry) $('toast-text').textContent = milestoneText + qiText + stoneText;
    },480);
  }

  undo() {
    const entry = this.undoEntry;
    if (!entry) return;
    this.store.mutate(() => {
      if (entry !== this.undoEntry) return;
      const restored = this.store.putCheck(entry.day,entry.id,entry.done ? null : entry.title,entry.meta);
      this.undoEntry = null;
      this.cancelFlight(entry.id);
      $('scene').classList.remove('arrival');
      this.render();
      $(this.view).querySelector(':is([data-act="check"],[data-act="uncheck"])[data-id="' + entry.id + '"]')?.focus({preventScroll:true});
      this.message(restored ? 'Đã hoàn tác' : 'Nhật ký đã được cập nhật',false);
    },error => this.message(error.message,Boolean(this.undoEntry)));
  }

  fly(id,origin,gain) {
    const target = $('xp-target').getBoundingClientRect();
    const viewport = $('scroll').getBoundingClientRect();
    if (this.view !== 'home' || target.top < viewport.top || target.bottom > viewport.bottom || origin.bottom > viewport.bottom) return;
    const particle = document.createElement('i');
    particle.className = 'qi qi-value';
    particle.textContent = gain ? '+' + numberText(gain) : '';
    const start = {x:origin.left + origin.width/2,y:origin.top + origin.height/2};
    const end = {x:target.right - 16,y:target.top + target.height/2};
    particle.style.left = start.x + 'px';
    particle.style.top = start.y + 'px';
    particle.setAttribute('aria-hidden','true');
    document.body.append(particle);
    const dx = end.x - start.x, dy = end.y - start.y;
    const animation = particle.animate([
      {transform:'translate(-50%,-50%) scale(.6)',opacity:0},
      {transform:'translate(' + (dx*.57-4) + 'px,' + (dy*.42-16) + 'px) scale(1)',opacity:1},
      {transform:'translate(' + dx + 'px,' + dy + 'px) scale(.36)',opacity:0}
    ],{duration:315,delay:95,easing:'ease-out'});
    const clear = () => {
      particle.remove();
      if (this.flights.get(id)?.animation === animation) this.flights.delete(id);
    };
    this.flights.set(id,{animation,particle});
    animation.addEventListener('finish',clear,{once:true});
    animation.addEventListener('cancel',clear,{once:true});
  }

  cancelFlight(id) {
    const flight = this.flights.get(id);
    if (!flight) return;
    flight.animation.cancel();
    flight.particle.remove();
    this.flights.delete(id);
  }

  cancelFlights() { for (const id of this.flights.keys()) this.cancelFlight(id); }

  renderWarnings() {
    const warning = $('save-warning');
    const corrupt = this.store.recoveryRequired;
    const estimate = (this.store.lastSaved?.length ?? 0) * 2;
    const budget = 5 * 1024 * 1024;
    warning.hidden = !this.store.failed && !this.store.saveError && !corrupt && estimate < budget * .7;
    $('save-warning-text').textContent = corrupt ? 'Sổ trên thiết bị không đọc được. Không ghi đè được; xuất dữ liệu thô hoặc nhập bản sao để khôi phục.' :
      !this.store.storage ? 'Thiết bị đang chặn lưu cục bộ. Tiến độ phiên này có thể mất khi đóng.' :
      this.store.saveError ? 'Lần lưu vừa rồi thất bại. Sổ cũ vẫn được giữ; hãy xuất bản sao trước khi tiếp tục.' :
      'Sổ dùng khoảng ' + (estimate / 1048576).toFixed(1) + ' MiB trong ngân sách mục tiêu 5 MiB. Hãy xuất bản sao để giữ thêm chỗ.';
    $('save-export').textContent = corrupt ? 'Xuất dữ liệu thô' : 'Xuất bản sao';
    const prompt = this.store.clockPrompt;
    $('clock-warning').hidden = !prompt;
    if (prompt) $('clock-warning-text').textContent = prompt.kind === 'backward' ?
      'Ngày thiết bị lùi; sổ vẫn dùng ngày logic ' + prompt.logical + ' cho tới khi bạn xác nhận.' :
      'Ngày thiết bị nhảy tới ' + prompt.device + '. Xác nhận trước khi áp dụng các ngày đã qua.';
  }

  openClockDialog() {
    const prompt = this.store.clockPrompt;
    if (!prompt) return;
    $('clock-title').textContent = prompt.kind === 'backward' ? 'Thiết bị đang lùi ngày' : 'Thiết bị nhảy qua nhiều ngày';
    $('clock-copy').textContent = prompt.kind === 'backward' ?
      'Sổ sẽ giữ ngày logic ' + prompt.logical + '. Chọn tiếp tục để ghi theo ngày này; lịch sử cũ không đổi.' :
      'Nếu chuyển sang ' + prompt.device + ', Tĩnh Sơn sẽ xử lý các ngày có lịch đã bị lỡ, gồm chuỗi và Phù Hộ Quan. Chọn giữ ngày logic nếu chưa muốn áp dụng các hậu quả đó.';
    $('clock-keep').textContent = prompt.kind === 'backward' ? 'Tiếp tục theo ngày sổ đã lưu' : 'Giữ ngày logic hiện tại';
    $('clock-advance').hidden = prompt.kind !== 'forward';
    $('clock-advance').textContent = 'Xác nhận chuyển sang ' + prompt.device;
    $('clock-dialog').showModal();
  }

  confirmClock(mode) {
    const previous = this.today;
    const result = this.store.mutate(() => this.store.resolveClock(mode),error => {
      this.message(error.message,false);
      this.renderWarnings();
    },true);
    Promise.resolve(result).then(() => {
      if (this.store.clockPending) return;
      this.today = this.store.logicalDay;
      if (this.selected === previous) { this.selected = this.today; this.month = dateOf(this.today); }
      this.store.refreshClock(keyOf());
      $('clock-dialog').close();
      this.render();
    });
  }

  message(value,undo) {
    clearTimeout(this.toastTimer);
    this.renderWarnings();
    $('toast-text').textContent = value;
    $('toast').querySelector('button').hidden = !undo;
    $('toast').hidden = false;
    this.toastTimer = setTimeout(() => { $('toast').hidden = true; this.undoEntry = null; },undo ? 5700 : 2200);
  }
}

let local, ledgerLocks;
try { local = window.localStorage; } catch { /* The session remains usable. */ }
try { ledgerLocks = navigator.locks; } catch { /* Use the freshness check on this origin. */ }
new TrackerUI(new TrackerStore(local,keyOf(),ledgerLocks));
