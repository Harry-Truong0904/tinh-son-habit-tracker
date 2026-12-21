'use strict';

const realms = [
  ['Luyện Khí',100,1.25,'#8bd5b8'], ['Trúc Cơ',450,1.28,'#83d2ed'],
  ['Kim Đan',1400,1.30,'#ffe09d'], ['Nguyên Anh',4200,1.32,'#d0adf1'],
  ['Hóa Thần',11000,1.34,'#f6b5dc'], ['Luyện Hư',26000,1.36,'#97dfd8'],
  ['Hợp Thể',60000,1.38,'#bbc1f8'], ['Đại Thừa',130000,1.40,'#edc9df'],
  ['Độ Kiếp',280000,1.42,'#ffbd9e'], ['Chân Tiên',600000,1.45,'#e4d4ff']
];
const gradeQi = {pham:25,huyen:40,dia:60,thien:90};
const sessions = {
  retreat:{label:'Nhập Định',minutes:[25,10,15,30,45,60,90]},
  pomodoro:{label:'Pomodoro',minutes:[25,50]},
  focus:{label:'Tọa Thiền Tập Trung',minutes:[15,20,25]},
  rest:{label:'Nghỉ ngắn',minutes:[5]}
};
const safeAmount = n => Number.isSafeInteger(n) && n >= 0;
const validPoint = n => Number.isFinite(n) && Number.isSafeInteger(Math.round(n*10)) && Math.abs(n-roundPoint(n)) < 1e-8;
const focusPill = {tieu:['Tiểu Đan',45],trung:['Trung Đan',90],thuong:['Thượng Đan',100]};
const validSessionKind = key => typeof key === 'string' && Object.hasOwn(sessions,key);
const trialFailureDamage = (maxHp,bodyLevel,sect,grand) => Math.max(8,Math.round(maxHp * (grand ? .3 : .16) *
  (1 - Math.min(.35,bodyLevel*.025)) * (sect === 'the_tu' ? .75 : sect === 'kiem_tu' ? 1.15 : 1)));
const trialRiskKey = (day,trial,qi,hp,maxHp) =>
  [day,trial.required,trial.grand,trial.chance,trial.retention,trial.failureDamage,roundPoint(qi),hp,maxHp].join(':');
const validSession = session => isRecord(session) && validSessionKind(session.kind) &&
  sessions[session.kind].minutes.includes(session.minutes) && safeAmount(session.started) &&
  safeAmount(session.started + session.minutes * 60000) &&
  (session.endTimestamp === undefined || session.endTimestamp === session.started + session.minutes * 60000) &&
  safeAmount(session.credited) && session.credited < session.minutes &&
  safeAmount(session.rate) && session.rate <= 10000000 && (session.kind === 'retreat' || (session.credited === 0 && session.rate === 0));
const validCultivation = value => isRecord(value) && Number.isInteger(value.realm) && value.realm >= 0 && value.realm < realms.length &&
  Number.isInteger(value.layer) && value.layer >= 1 && value.layer <= 9 && typeof value.peak === 'boolean' &&
  (!value.peak || (value.realm === realms.length - 1 && value.layer === 9)) && validPoint(value.reserve) &&
  safeAmount(value.stones) && safeAmount(value.heart) && value.heart <= 100 &&
  isRecord(value.experience) && Object.keys(branches).every(key => safeAmount(value.experience[key])) &&
  (value.session === null || validSession(value.session)) &&
  (value.notice === undefined || (typeof value.notice === 'string' && value.notice.length <= 180)) &&
  (value.trial === undefined || ['success','failure'].includes(value.trial)) &&
  (value.lossRetention === undefined || [40,50,70].includes(value.lossRetention)) &&
  (value.focusPills === undefined || (isRecord(value.focusPills) && Object.entries(value.focusPills).every(([key,count]) => Object.hasOwn(focusPill,key) && safeAmount(count)))) &&
  (value.expOffset === undefined || (isRecord(value.expOffset) && Object.keys(branches).every(key => safeAmount(value.expOffset[key]))));
const freshCultivation = () => ({realm:0,layer:1,peak:false,reserve:0,stones:0,heart:0,
  experience:{the:0,phap:0,than:0},session:null});
const branchRequirement = level => Math.round(100 * 1.25 ** (level - 1));
const hourFactor = (branch,hour) => branch === 'than' && (hour === 0 || hour === 23) ? 1.15 : 1;
const numberText = value => value.toLocaleString('vi-VN');

function importCultivation(value) {
  if (!Number.isInteger(value.realmIndex) || value.realmIndex < 0 || value.realmIndex >= realms.length ||
      !Number.isInteger(value.subRealm) || value.subRealm < 1 || value.subRealm > 9 || !safeAmount(value.qi)) return undefined;
  const state = freshCultivation();
  state.realm = value.realmIndex;
  state.layer = value.subRealm;
  state.peak = value.isSupremePeak === true && state.realm === realms.length - 1 && state.layer === 9;
  state.reserve = value.qi;
  if (safeAmount(value.spiritStones)) state.stones = value.spiritStones;
  if (Number.isFinite(value.demonHeart)) state.heart = Math.min(100,Math.max(0,Math.round(value.demonHeart)));
  for (const key of Object.keys(branches)) {
    const branch = value.tamTu?.[key];
    if (!Number.isInteger(branch?.level) || branch.level < 1 || branch.level > 100 || !safeAmount(branch.exp)) continue;
    let exp = branch.exp;
    for (let level = 1; level < branch.level; level++) exp += branchRequirement(level);
    if (safeAmount(exp)) state.experience[key] = exp;
  }
  return state;
}

class Cultivation {
  constructor(store) { this.store = store; }
  get state() { return this.store.data.cultivation ?? freshCultivation(); }

  get balance() {
    const state = this.state;
    let raw = state.reserve;
    const checkinExp = {the:0,phap:0,than:0};
    for (const day of Object.values(this.store.data.checkinMeta ?? {})) {
      for (const entry of Object.values(day)) {
        raw += entry.qi ?? gradeQi[entry.grade] ?? 0;
        checkinExp[entry.branch] += entry.exp ?? (entry.grade ? 25 : 0);
      }
    }
    raw = roundPoint(raw);
    const levels = Object.fromEntries(Object.entries(state.experience).map(([key,total]) => {
      let level = 1;
      let exp = Math.max(0,total + checkinExp[key] - (state.expOffset?.[key] ?? 0));
      while (exp >= branchRequirement(level)) exp -= branchRequirement(level++);
      return [key,{level,exp,need:branchRequirement(level)}];
    }));
    return {raw,qi:Math.max(0,raw),debt:Math.max(0,-raw),branches:levels,stones:state.stones,checkinExp};
  }

  get title() {
    const {realm,layer,peak} = this.state;
    return peak ? 'Vạn Cổ Độc Tôn' : realms[realm][0] + ' · Tầng ' + layer;
  }

  streakFactor(streak) { return 1 + .02 * Math.min(Math.max(streak,0),30); }

  multiplier(day) {
    const insight = this.streakFactor(this.store.streak(day));
    const levels = Object.values(this.balance.branches).map(branch => branch.level);
    const mean = levels.reduce((sum,level) => sum + level,0) / levels.length;
    const variation = Math.sqrt(levels.reduce((sum,level) => sum + (level - mean) ** 2,0) / levels.length) / mean;
    const resonance = variation < .1 ? 1.3 : 1;
    const {sect,state} = this.store.sanctuary;
    return this.store.journey.multiplier * 2.1 ** this.state.realm * (1 + levels[1] * .015) * insight * resonance *
      (sect === 'the_tu' ? .85 : 1) * (state.demon ? 1 + this.state.heart * .0045 : 1);
  }

  reward(habit,day,hour = new Date().getHours()) {
    const celestial = hourFactor(habit.branch,hour);
    const hall = this.store.sanctuary;
    const technique = hall.rank === 3 && sects[hall.sect][2] === habit.branch ? 1.15 : 1;
    const partner = hall.state.partner === habit.branch ? 1.1 : 1;
    const streak = this.store.streak(day,undefined,habit.branch);
    return {qi:roundPoint(XP_PER_CHECK * this.streakFactor(streak) * (1 + hall.level('sword')*.08) * celestial * partner),
      exp:Math.round(Math.round(25 * celestial) * technique)};
  }

  eligibility(day) {
    const {realm,layer,peak,heart} = this.state;
    const [,base,growth] = realms[realm];
    const grand = layer === 9;
    const lightning = true;
    const target = grand ? 2 : 1;
    const required = Math.round(base * growth ** (layer - 1));
    const {qi,branches:levels} = this.balance;
    const hall = this.store.sanctuary;
    const chance = lightning ? Math.max(25,Math.min(98,85 + hall.level('talisman')*3 + levels.than.level*.5 +
      hall.state.pillBonus + Number(hall.state.blood)*25 + hall.swordIntent(day)*8 -
      (hall.state.demon ? 10 : Math.floor(heart/12)))) : 100;
    const retention = .7;
    const chain = this.store.streak(day,21);
    const reason = peak ? 'Đã chứng đắc cảnh giới tối thượng.' :
      hall.hp === 0 ? 'Khí Huyết cạn. Hãy điều tức hoặc nghỉ ngắn.' :
      heart > 80 ? 'Tà Tâm trên 80%. Tọa Thiền Tập Trung hoặc Tịnh Tâm trước khi đột phá.' :
      grand && hall.quiet(day).active ? 'Hóa giải Tâm Ma ở Tịnh Tâm trước Đại Thiên Kiếp.' :
      chain < target ? 'Tụ Linh Trận · ' + chain + '/' + target + ' ngày đủ hai nhánh.' :
      qi < required ? 'Cần thêm ' + numberText(roundPoint(required - qi)) + ' Tu vi.' : '';
    return {required,grand,lightning,chance,reason,retention,failureDamage:trialFailureDamage(hall.maxHp,levels.the.level,hall.sect,grand),
      action:grand ? 'Vượt Đại Thiên Kiếp' : 'Độ Kiếp'};
  }

  attempt(day,random = Math.random) {
    const trial = this.eligibility(day);
    if (trial.reason) return {status:'blocked',...trial};
    const {raw,qi,branches:levels} = this.balance;
    const next = {...this.state};
    const hall = this.store.sanctuary;
    const sanctuary = structuredClone(hall.state);
    const success = !trial.lightning || random() * 100 < trial.chance;
    next.trial = success ? 'success' : 'failure';
    if (success) {
      next.stones += trial.grand ? 160 + (next.realm + 1) * 55 : 30 + (next.realm + 1) * 12;
      if (!trial.grand) next.layer++;
      else if (next.realm + 1 < realms.length) { next.realm++; next.layer = 1; }
      else next.peak = true;
      const remaining = next.peak ? trial.required : Math.round((qi - trial.required) * Math.min(.25,levels.phap.level * .02));
      next.reserve = roundPoint(next.reserve + remaining - raw);
      if (trial.grand) { sanctuary.chests++; sanctuary.wounds = 0; }
    } else {
      next.reserve = roundPoint(next.reserve + roundPoint(qi * trial.retention) - raw);
      next.lossRetention = trial.retention * 100;
      hall.adjustWounds(sanctuary,trial.failureDamage);
    }
    if (trial.lightning) {
      sanctuary.pillBonus = 0;
      sanctuary.blood = false;
      this.store.saveSanctuary(sanctuary,next);
    } else this.store.saveCultivation(next);
    return {status:next.trial,...trial};
  }

  start(kind,minutes,now,day) {
    if (this.state.session || !validSessionKind(kind) || !sessions[kind].minutes.includes(minutes) || !safeAmount(now)) return false;
    const rate = kind === 'retreat' ? Math.round(12 * this.multiplier(day) * (1 + this.store.sanctuary.level('cauldron')*.12)) : 0;
    this.store.saveCultivation({...this.state,session:{kind,minutes,started:now,endTimestamp:now+minutes*60000,rate,credited:0},notice:''});
    return true;
  }

  stop(now) {
    this.tick(now);
    const state = this.state;
    if (!state.session) return false;
    this.store.saveCultivation({...state,session:null,notice:'Đã dừng ' + sessions[state.session.kind].label + '.'});
    return true;
  }

  tick(now) {
    const state = this.state;
    if (!state.session) return false;
    const {kind,minutes,started,rate,credited} = state.session;
    const end = state.session.endTimestamp ?? started + minutes * 60000;
    const elapsed = Math.min(minutes,Math.max(0,Math.floor((now - started) / 60000)));
    const complete = now >= end;
    const delta = kind === 'retreat' ? Math.max(0,elapsed - credited) : 0;
    if (!complete && !delta) return false;
    const next = {...state,reserve:roundPoint(state.reserve + rate * delta),stones:state.stones + 4 * delta};
    if (!complete) next.session = {...state.session,credited:elapsed};
    else {
      next.session = null;
      if (kind === 'retreat') {
        const exp = Math.round(20 * hourFactor('than',new Date(started + minutes * 60000).getHours()));
        next.experience = {...state.experience,than:state.experience.than + exp};
        next.notice = 'Nhập Định viên mãn · +' + exp + ' EXP Hồn tu.';
      } else if (kind === 'pomodoro') {
        const key = minutes === 25 ? 'tieu' : 'thuong';
        next.focusPills = {...state.focusPills,[key]:(state.focusPills?.[key] ?? 0)+1};
        next.notice = 'Pomodoro hoàn tất · nhận ' + focusPill[key][0] + '.';
      } else if (kind === 'focus') {
        next.heart = Math.max(0,state.heart - 20);
        next.notice = 'Tọa Thiền viên mãn · giảm ' + (state.heart - next.heart) + ' Tà Tâm.';
      } else {
        next.notice = 'Đã đủ 5 phút nghỉ.';
        const hall = this.store.sanctuary;
        if (hall.state.wounds) {
          const sanctuary = {...hall.state};
          hall.adjustWounds(sanctuary,-Math.round(hall.maxHp * .1));
          next.notice += ' Khí Huyết đã hồi một phần.';
          this.store.saveSanctuary(sanctuary,next);
          return true;
        }
      }
    }
    this.store.saveCultivation(next);
    return true;
  }

  combine() {
    const stock = this.state.focusPills;
    if ((stock?.tieu ?? 0) < 2) return false;
    this.store.saveCultivation({...this.state,focusPills:{...stock,tieu:stock.tieu-2,trung:(stock.trung ?? 0)+1},notice:'Đã ghép Trung Đan.'});
    return true;
  }

  useFocusPill(key) {
    const state = this.state;
    const stock = state.focusPills;
    if (!Object.hasOwn(focusPill,key) || !stock?.[key]) return false;
    this.store.saveCultivation({...state,focusPills:{...stock,[key]:stock[key]-1},
      reserve:roundPoint(state.reserve+focusPill[key][1]),notice:'Đã dùng '+focusPill[key][0]+' · +'+focusPill[key][1]+' Tu vi.'});
    return true;
  }
}

class CultivationUI {
  constructor(store,refresh,reduced) {
    this.store = store;
    this.model = store.cultivation;
    this.refresh = refresh;
    this.reduced = reduced;
    this.scene = $('scene');
    this.kind = $('session-kind');
    this.duration = $('session-duration');
    this.kind.innerHTML = Object.entries(sessions).map(([id,item]) =>
      '<option value="' + id + '">' + item.label + '</option>').join('');
    this.kind.value = 'pomodoro';
    $('cultivation-trial').addEventListener('click',() => this.confirmTrial());
    $('trial-cancel').addEventListener('click',() => $('trial-confirm').close());
    $('trial-confirmed').addEventListener('click',() => {
      const day = keyOf();
      const trial = this.model.eligibility(day);
      if (trial.reason) { $('trial-confirm').close(); this.refresh(); return; }
      const key = trialRiskKey(day,trial,this.model.balance.qi,this.store.sanctuary.hp,this.store.sanctuary.maxHp);
      if (key !== this.pendingTrialKey) {
        this.confirmTrial();
        $('trial-risk').textContent = 'Tiến độ vừa thay đổi. Hãy xem lại thông tin mới. ' + $('trial-risk').textContent;
        return;
      }
      $('trial-confirm').close();
      this.trial();
    });
    this.kind.addEventListener('change',() => { this.setDurations(); this.renderClock(); });
    this.duration.addEventListener('change',() => this.renderClock());
    this.setDurations();
    $('session-start').addEventListener('click',() => {
      const kind = this.kind.value, duration = Number(this.duration.value);
      this.sessionAction(() => this.model.start(kind,duration,Date.now(),keyOf()));
    });
    $('session-stop').addEventListener('click',() => this.sessionAction(() => this.model.stop(Date.now())));
    $('focus-merge').addEventListener('click',() => this.sessionAction(() => this.model.combine()));
    $('focus-stock').addEventListener('click',event => {
      const key = event.target.closest('[data-focus-pill]')?.dataset.focusPill;
      if (key) this.sessionAction(() => this.model.useFocusPill(key));
    });
  }

  setDurations(selected) {
    const choices = sessions[this.kind.value].minutes;
    this.duration.innerHTML = choices.map(minutes => '<option value="' + minutes + '">' + minutes + ' phút</option>').join('');
    if (choices.includes(selected)) this.duration.value = String(selected);
  }

  sessionAction(action) {
    this.store.mutate(() => {
      action();
      this.refresh();
    },error => { $('session-notice').textContent = error.message; });
  }

  confirmTrial() {
    if (this.animating) return;
    const day = keyOf();
    const trial = this.model.eligibility(day);
    if (trial.reason) { this.refresh(); return; }
    const balance = this.model.balance;
    this.pendingTrialKey = trialRiskKey(day,trial,balance.qi,this.store.sanctuary.hp,this.store.sanctuary.maxHp);
    const lostQi = roundPoint(balance.qi * (1 - trial.retention));
    $('trial-risk').textContent = trial.lightning ?
      'Tỷ lệ thành công ' + numberText(trial.chance) + '%. Nếu thất bại, mất khoảng ' + numberText(lostQi) +
      ' Tu vi (giữ ' + numberText(trial.retention * 100) + '%) và chịu ' + numberText(trial.failureDamage) +
      ' thương tích Khí Huyết; hiện còn ' + numberText(this.store.sanctuary.hp) + '/' + numberText(this.store.sanctuary.maxHp) + '.' :
      'Đủ Tu vi để xung phá bình cảnh. Xác nhận tiếp tục?';
    if (!$('trial-confirm').open) $('trial-confirm').showModal();
  }

  tick() {
    const session = this.model.state.session;
    const now = Date.now();
    if (!session) { this.renderClock(); return; }
    const end = session.endTimestamp ?? session.started + session.minutes * 60000;
    const next = session.kind === 'retreat' ? Math.min(end,session.started + (session.credited+1) * 60000) : end;
    if (now < next) { this.renderClock(); return; }
    this.store.mutate(() => {
      const pomodoro = this.model.state.session?.kind === 'pomodoro';
      if (this.model.tick(now)) {
        if (pomodoro && !this.model.state.session) this.sound?.('timer');
        this.refresh();
      }
      else this.renderClock();
    },error => { $('session-notice').textContent = error.message; });
  }

  trial() {
    if (this.animating) return;
    this.store.mutate(() => {
      if (this.animating) return;
      this.model.tick(Date.now());
      const result = this.model.attempt(keyOf());
      if (result.status === 'blocked') { this.refresh(); return; }
      this.animating = true;
      $('cultivation-trial').disabled = true;
      $('cultivation-result').textContent = '';
      this.presentTrial(result,() => {
        this.animating = false;
        this.refresh();
      });
    },error => {
      this.animating = false;
      this.renderPanel(keyOf());
      $('cultivation-result').textContent = error.message;
    });
  }

  renderScene() {
    if (this.animating) return;
    const {realm,layer,peak,session} = this.model.state;
    const demon = this.store.sanctuary.state.demon;
    this.scene.dataset.realm = String(realm);
    this.scene.dataset.layer = String(layer);
    this.scene.toggleAttribute('data-peak',peak);
    this.scene.toggleAttribute('data-gathering',Boolean(session && session.kind !== 'rest'));
    this.scene.toggleAttribute('data-demon',demon);
    this.scene.dataset.avatar = this.store.journey.state.avatar;
    this.scene.dataset.pose = this.store.journey.state.pose;
    this.scene.toggleAttribute('data-dharma',realm >= 2);
    this.scene.dataset.form = dharmaForm(realm);
    this.scene.style.setProperty('--realm-color',demon ? '#ee948c' : realms[realm][3]);
    this.scene.style.setProperty('--realm-spread',(28 + layer * 2 + realm) + '%');
    $('scene-realm').textContent = this.model.title;
  }

  renderPanel(today) {
    if (this.animating) { this.renderClock(); return; }
    const balance = this.model.balance;
    const trial = this.model.eligibility(today);
    const {heart,trial:last,peak,lossRetention = 70} = this.model.state;
    $('training-title').textContent = this.model.title;
    $('cultivation-qi').textContent = numberText(balance.qi) + ' Tu vi';
    $('cultivation-goal').textContent = peak ? 'Đỉnh phong' : '/ ' + numberText(trial.required);
    $('cultivation-meter').max = trial.required;
    $('cultivation-meter').value = Math.min(balance.qi,trial.required);
    $('cultivation-debt').hidden = !balance.debt;
    $('cultivation-debt').textContent = balance.debt ? 'Còn ' + numberText(balance.debt) + ' Tu vi cần bù từ lần tu sau.' : '';
    $('cultivation-trial').textContent = trial.action;
    $('cultivation-trial').disabled = Boolean(trial.reason);
    $('cultivation-chance').textContent = peak ? '' : numberText(trial.chance) + '% thành công';
    $('cultivation-condition').textContent = trial.reason || (trial.lightning ?
      'Đủ điều kiện. Khi thất bại, giữ 70% Tu vi hiện có.' : 'Đủ Tu vi để xung phá bình cảnh.');
    const resultText = last === 'success' ? 'Đột phá thành công · ' + this.model.title :
      last === 'failure' ? 'Độ Kiếp thất bại · Đã giữ ' + lossRetention + '% Tu vi.' : '';
    if ($('cultivation-result').textContent !== resultText) $('cultivation-result').textContent = resultText;
    $('cultivation-branches').innerHTML = Object.entries(balance.branches).map(([key,value]) =>
      '<li><strong>' + branches[key] + '</strong><span>Cấp ' + value.level + '</span>' +
      '<progress aria-label="EXP ' + branches[key] + '" max="' + value.need + '" value="' + value.exp +
      '"></progress><small>' + numberText(value.exp) + '/' + numberText(value.need) + ' EXP</small></li>').join('');
    $('cultivation-stones').textContent = numberText(this.store.sanctuary.wallet.stones);
    $('cultivation-heart').textContent = heart;
    const stock = this.model.state.focusPills ?? {};
    $('focus-stock').innerHTML = Object.entries(focusPill).map(([key,[label,value]]) =>
      '<button class="archive-button" type="button" data-focus-pill="'+key+'"'+(stock[key] ? '' : ' disabled')+'>'+
      label+' ×'+(stock[key] ?? 0)+' · +'+value+'</button>').join('');
    $('focus-merge').disabled = (stock.tieu ?? 0) < 2;
    this.renderClock();
  }

  renderClock() {
    const {session,notice} = this.model.state;
    if (session && (this.kind.value !== session.kind || Number(this.duration.value) !== session.minutes)) {
      this.kind.value = session.kind;
      this.setDurations(session.minutes);
    }
    this.kind.disabled = this.duration.disabled = Boolean(session);
    $('session-start').hidden = Boolean(session);
    $('session-stop').hidden = !session;
    const seconds = session ? Math.min(session.minutes * 60,Math.max(0,
      Math.ceil(((session.endTimestamp ?? session.started + session.minutes * 60000) - Date.now()) / 1000))) : Number(this.duration.value) * 60;
    const clock = Math.floor(seconds / 60).toString().padStart(2,'0') + ':' + (seconds % 60).toString().padStart(2,'0');
    if ($('session-clock').textContent !== clock) $('session-clock').textContent = clock;
    $('session-guide').textContent = {
      retreat:'Mỗi phút trọn nhận Linh Lực và 4 Linh Thạch. Hoàn tất phiên nhận thêm EXP Hồn tu.',
      pomodoro:'25 phút nhận Tiểu Đan. 50 phút nhận Thượng Đan.',
      focus:'Hoàn tất phiên giảm tối đa 20 Tà Tâm.',
      rest:'Nghỉ 5 phút để trở lại với phiên tu mới.'
    }[this.kind.value];
    const status = session && session.kind === 'retreat' ? 'Đã nhận thưởng ' + session.credited + '/' + session.minutes + ' phút.' :
      session ? 'Đang chạy · ' + sessions[session.kind].label : notice ?? '';
    if ($('session-notice').textContent !== status) $('session-notice').textContent = status;
  }
}
