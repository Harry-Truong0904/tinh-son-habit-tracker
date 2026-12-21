'use strict';

const battleStances = {the:'Thể',phap:'Kiếm',than:'Hồn',guard:'Thủ'};
const lootNames = {stones:'Linh Thạch',herbs:'Linh Thảo',cores:'Yêu Đan',chests:'Rương',
  jade:'Tiên Ngọc',fragments:'Tàn Quyển',cloud:'Thanh Vân Ngọc'};
function lootName(key) {
  if (Object.hasOwn(lootNames,key)) return lootNames[key];
  const [type,pill,quality,...rest]=key.split(':');
  return type==='pill' && Object.hasOwn(recipes,pill) && Object.hasOwn(qualities,quality) && !rest.length
    ? recipes[pill][0]+' · '+qualities[quality][0] : '';
}
const validLoot = loot => loot === undefined || (isRecord(loot) && Object.entries(loot).every(([key,count]) =>
  lootName(key) && safeAmount(count) && count>0));
const recordedLoot = fight => fight.loot ? {loot:fight.loot} : {};
const expeditionRoutes = {
  thanh_van_coc:['Thanh Vân Cốc',3800,180,'tu_khi_dan','trung_pham',0],
  huyen_hoa_dong:['Huyền Hỏa Động',15000,380,'thanh_tam_dan','trung_pham',1],
  thien_loi_dai:['Thiên Lôi Đài',45000,680,'hoi_xuan_dan','trung_pham',1],
  u_minh_uyen:['U Minh Uyên',110000,1150,'thanh_tam_dan','thuong_pham',2],
  thai_co_than_son:['Thái Cổ Thần Sơn',240000,1850,'do_kiep_dan','thuong_pham',2],
  cuu_tieu_tien_cung:['Cửu Tiêu Tiên Cung',450000,3000,'do_kiep_dan','cuc_pham',3]
};
const forestFoes = [
  ['Bầy Vụ Lang','the',4600,'Bầy sói tản ra, chuẩn bị vây hai cánh.'],
  ['Băng Nha Tinh Anh','phap',7200,'Băng Nha hạ thấp thân, sắp lao thẳng.'],
  ['Hàn Nguyệt Yêu Vương','than',10500,'Yêu Vương đứng yên, sương tụ quanh chân.']
];
const arenaFoes = [
  ['Tạ Thanh Vân','phap',4200,'Đối thủ hạ trọng tâm, chuẩn bị áp sát bằng Thể.'],
  ['Liễu Phi Yên','the',6900,'Đối thủ nhắm mắt, bắt đầu vận Hồn lực.'],
  ['Lạc Vô Trần','than',9900,'Đối thủ kết ấn, kiếm khí tụ trước tay.']
];
const elementalFoes = [
  ['Linh Thú Thủ Môn','the','Linh thú lao lên, bỏ lộ hai cánh.'],
  ['Hộ Trận Sương Lam','than','Phù trận sáng dần, cần phá tụ lực.'],
  ['Thủ Vệ Linh Mạch','phap','Thủ vệ dồn khí vào một đường thẳng.']
];
const routes = {
  trial:{name:'Thí Kiếm Sơn Môn',land:'Sơn môn',theme:'mist'},
  spring:{name:'Thanh Nha Lang',land:'Yêu Vụ Sơn Mạch',theme:'bamboo'},
  cave:{name:'Hắc Giáp Hổ',land:'Yêu Vụ Sơn Mạch',theme:'cave'},
  station:{name:'Giữ Trạm Cổ Lâm',land:'Trúc Hải Dậy Sóng',theme:'bamboo'},
  forest:{name:'Quái Triều',land:'Hàn Nguyệt Cổ Lâm',theme:'forest'},
  arena:{name:'Đại Hội Luận Võ',land:'Vạn Tông Đài',theme:'arena'},
  tower:{name:'Thông Thiên Tháp',land:'Thiên Đạo',theme:'tower'},
  ...Object.fromEntries(Object.entries(expeditionRoutes).map(([id,[name]],index) =>
    [id,{name,land:'Bí cảnh ba chặng',theme:['bamboo','ember','tower','cave','forest','arena'][index]}]))
};
const avatars = {keeper:'Mặc Sơn',river:'Thanh Hà'};
const freshJourney = () => ({serial:0,avatar:'keeper',pose:'sit',sound:false,bamboo:'',bambooOn:'',
  lives:0,jade:0,fragments:0,cloud:0,secretOn:'',claims:{},tower:{week:'',floor:1},fight:null,result:null});
const isRoute = id => typeof id === 'string' && Object.hasOwn(routes,id);
const isExpedition = id => Object.hasOwn(expeditionRoutes,id);
const isMulti = id => isExpedition(id) || ['station','forest','arena'].includes(id);
const isDailyBattle = id => ['spring','cave','forest','arena'].includes(id);
const validJourney = data => isRecord(data) && ['serial','lives','jade','fragments','cloud'].every(key => safeAmount(data[key])) &&
  data.lives <= 10000 && Object.hasOwn(avatars,data.avatar) && ['sit','stand'].includes(data.pose) && typeof data.sound === 'boolean' &&
  ['','bridge','path'].includes(data.bamboo) && validDayOrEmpty(data.bambooOn) && validDayOrEmpty(data.secretOn) &&
  isRecord(data.claims) && Object.entries(data.claims).every(([id,period]) =>
    ['trial','station'].includes(id) ? period === 'won' : isDailyBattle(id) && isDay(period)) &&
  isRecord(data.tower) && validDayOrEmpty(data.tower.week) && Number.isInteger(data.tower.floor) && data.tower.floor >= 1 && data.tower.floor <= 10001 &&
  (data.fight === null || validJourneyFight(data.fight,data.serial)) &&
  (data.result === null || (isRecord(data.result) && isRoute(data.result.route) &&
    ['win','loss','quit'].includes(data.result.status) && typeof data.result.text === 'string' &&
    data.result.text.length <= 240 && validLoot(data.result.loot)));

function validJourneyFight(fight,serial) {
  return isRecord(fight) && isRoute(fight.route) && fight.id === serial && serial > 0 && isDay(fight.day) && validDayOrEmpty(fight.week) &&
    ['turn','stage','hp','enemy','floor','maxHp','power'].every(key => safeAmount(fight[key])) &&
    fight.hp > 0 && fight.hp <= fight.maxHp && fight.enemy > 0 && fight.maxHp <= 500 && fight.floor >= 1 && fight.floor <= 10000 &&
    fight.stage < (isMulti(fight.route) ? 3 : 1) && typeof fight.log === 'string' && fight.log.length <= 240 && validLoot(fight.loot);
}

function importJourney(value,day) {
  if (!isRecord(value.daoArchive) && !isRecord(value.bambooChapter) && !isRecord(value.mountainVisit) &&
      !isRecord(value.worldEvents) && value.soundEnabled === undefined) return undefined;
  const next = freshJourney();
  const saved = value.daoArchive;
  next.avatar = ['woman','girl','female','nu'].includes(value.avatarId) ? 'river' : 'keeper';
  next.sound = value.soundEnabled === true;
  next.lives = boundedWhole(saved?.lives,0,10000);
  next.jade = boundedWhole(saved?.jade,0,100000000);
  next.fragments = boundedWhole(saved?.fragments,0,100000000);
  next.cloud = boundedWhole(value.pb04?.jade,0,99999);
  if (isDay(saved?.tower?.week)) next.tower = {week:saved.tower.week,floor:boundedWhole(saved.tower.nextFloor,1,10001)};
  const choice = value.bambooChapter?.route;
  if (['bridge','path'].includes(choice) && value.bambooChapter.stage >= 3) {
    next.bamboo = choice;
    if (value.bambooChapter.stage >= 5) next.claims.station = 'won';
  }
  if (isDay(value.bambooVisit?.date) && value.bambooVisit.date <= day) next.bambooOn = value.bambooVisit.date;
  if (isDay(value.mountainVisit?.date) && value.mountainVisit.date <= day) {
    if (value.mountainVisit.mask & 1) next.claims.spring = value.mountainVisit.date;
    if (value.mountainVisit.mask & 2) next.claims.cave = value.mountainVisit.date;
  }
  for (const key of ['forest','arena']) {
    const entry = value.worldEvents?.[key];
    if (isDay(entry?.date) && entry.date <= day && (entry.lost || entry.wins > 0)) next.claims[key] = entry.date;
  }
  if (value.secretRealmChallengedToday === true && value.lastActiveDate === day) next.secretOn = day;
  return next;
}

class Journey {
  constructor(store) { this.store = store; }
  get state() { return this.store.data.journey ?? freshJourney(); }
  get multiplier() { return 1 + this.state.lives*.25; }
  towerFloor(day) { return this.state.tower.week === weekStart(day) ? this.state.tower.floor : 1; }

  combatPower(day) {
    const {cultivation,sanctuary} = this.store;
    const qiBonus = Math.min(300000,Math.round(cultivation.balance.qi*.12));
    return sanctuary.power + this.store.streak(day,60)*180 + qiBonus;
  }

  gate(id,day) {
    const data = this.state;
    if (!isRoute(id) || !isDay(day)) return 'Tuyến đi chưa hợp lệ.';
    if (data.fight) return 'Tiếp tục hoặc rút khỏi trận đang mở.';
    if (this.store.sanctuary.hp <= 0) return 'Hãy hồi Khí Huyết ở Tịnh Tâm.';
    if (id === 'trial' && !this.store.xp) return 'Ghi nhận một Công pháp ở Động phủ để mở cổng.';
    if (data.claims[id] === day || data.claims[id] === 'won') return data.claims[id] === 'won' ? 'Đã hoàn thành tuyến.' : 'Hết lượt hôm nay.';
    if (id === 'station' && !data.bamboo) return 'Giúp Lục Trúc ở Trúc Hải để mở trạm.';
    if (id === 'tower' && this.towerFloor(day) > 10000) return 'Đã vượt toàn bộ tầng tuần này.';
    if (isExpedition(id)) {
      if (data.secretOn === day) return 'Đã dùng lượt Bí cảnh hôm nay.';
      const minimum = Math.round(expeditionRoutes[id][1]*.6);
      if (this.combatPower(day)*(this.store.sanctuary.sect === 'kiem_tu' ? 1.35 : 1) < minimum) {
        return 'Cần ' + numberText(minimum) + ' Lực Chiến để vào cửa.';
      }
    }
    return '';
  }

  foe(fight) {
    const {route,stage,floor,turn} = fight;
    const pack = (name,counter,power,tell,hp,hit) => ({name,counter,power,tell,hp,hit});
    if (route === 'trial') return pack('Ảnh Kiếm Gác Cổng','phap',2700,'Ảnh kiếm thủ thấp, để hở đường kiếm từ bên sườn.',45,10);
    if (route === 'spring') return pack(routes.spring.name,'the',4500,'Sói chồm qua bãi đá, hãy lấy Thể chặn đà.',52,11);
    if (route === 'cave') return pack(routes.cave.name,'than',9500,'Hổ sắp tru để gọi sương, dùng Hồn cắt nhịp.',75,15);
    if (route === 'tower') {
      const guard = floor % 5 === 0;
      const branch = ['the','phap','than'][(turn + floor - 1)%3];
      return pack(guard ? 'Thủ Vệ Cảnh Giới' : 'Ảnh Linh Tầng ' + floor,branch,
        Math.round(3300 * floor ** 1.37 * (guard ? 1.24 : 1)),
        'Linh phù hiện sắc ' + battleStances[branch] + '.',46 + Math.round(13*Math.sqrt(floor)) + (guard ? 32 : 0),12 + Math.min(15,floor));
    }
    if (route === 'station' || route === 'forest' || route === 'arena') {
      const [name,counter,power,tell] = (route === 'arena' ? arenaFoes : forestFoes)[stage];
      return pack(name,counter,route === 'station' ? Math.round(power*.62) : power,tell,26 + stage*9,route === 'station' ? 8 + stage*2 : 12 + stage*2);
    }
    const [name,counter,tell] = elementalFoes[stage];
    return pack(name,counter,Math.round(expeditionRoutes[route][1]*(.68 + .16*stage)),tell,42 + stage*12,14 + stage*3);
  }

  start(route,day) {
    const reason = this.gate(route,day);
    if (reason) return {ok:false,text:reason};
    const next = structuredClone(this.state);
    const {realm} = this.store.cultivation.state;
    const maxHp = 76 + 7*realm + Math.min(70,this.store.cultivation.balance.branches.the.level*3);
    const health = Math.max(1,Math.ceil(maxHp*this.store.sanctuary.hp/this.store.sanctuary.maxHp));
    const floor = route === 'tower' ? this.towerFloor(day) : 1;
    const fight = {route,id:next.serial+1,day,week:route === 'tower' ? weekStart(day) : '',turn:0,stage:0,
      hp:health,maxHp,enemy:0,floor,power:this.combatPower(day),log:''};
    fight.enemy = this.foe(fight).hp;
    if (route === 'station' && next.bamboo === 'bridge') fight.hp = Math.min(maxHp,health+10);
    next.serial = fight.id;
    next.fight = fight;
    next.result = null;
    if (isExpedition(route)) next.secretOn = day;
    this.store.saveJourney(next);
    return {ok:true};
  }

  move(id,turn,stance,day) {
    const current = this.state.fight;
    if (!current || current.id !== id || current.turn !== turn || !Object.hasOwn(battleStances,stance) || !isDay(day)) {
      return {ok:false,text:'Lượt này đã đổi. Hãy xem lại trận.'};
    }
    const next = structuredClone(this.state);
    const fight = next.fight;
    const foe = this.foe(fight);
    const block = stance === 'guard';
    const counter = stance === foe.counter;
    const flank = fight.route === 'station' && next.bamboo === 'path' && fight.turn === 0 && stance === 'the' ? 5 : 0;
    const ratio = Math.max(.2,Math.min(4,(fight.power || 1)/foe.power));
    const level = block ? 1 : this.store.cultivation.balance.branches[stance].level;
    const damage = block ? 0 : Math.min(fight.enemy,Math.max(2,Math.round(15 * ratio**.38 *
      (counter ? 1.65 : .68) * (1 + Math.min(.45,(level-1)*.035)) + flank)));
    fight.turn++;
    fight.enemy -= damage;
    const hurt = fight.enemy <= 0 ? 0 : Math.min(fight.hp,Math.max(1,Math.round(foe.hit / Math.sqrt(ratio) *
      (counter ? .35 : block ? .28 : 1))));
    fight.hp -= hurt;
    fight.log = (block ? 'Giữ thế thủ' : (counter ? 'Khắc chế' : 'Ra chiêu') + ' · ' + damage + ' sát thương') +
      (hurt ? ' · −' + hurt + ' Sinh Lực.' : '.');
    const hall = structuredClone(this.store.sanctuary.state);
    const cultivation = structuredClone(this.store.cultivation.state);
    let rewards = [];
    if (fight.hp <= 0) {
      if (isDailyBattle(fight.route)) next.claims[fight.route] = fight.day;
      const wounds = Math.min(Math.max(0,this.store.sanctuary.hp-1),Math.ceil(this.store.sanctuary.maxHp*.15));
      this.store.sanctuary.adjustWounds(hall,wounds);
      next.fight = null;
      next.result = {route:fight.route,status:'loss',text:'Thất bại · −' + wounds + ' Khí Huyết.',...recordedLoot(fight)};
    } else if (!fight.enemy) {
      if (isDailyBattle(fight.route)) next.claims[fight.route] = fight.day;
      const round=this.rewardRound(next,hall,cultivation,fight);
      rewards=Object.entries(round).map(([key,count])=>key.startsWith('pill:') ? lootName(key) : '+'+numberText(count)+' '+lootName(key));
      for (const [key,count] of Object.entries(round)) {
        const total=fight.loot ??= {};
        total[key]=(total[key] ?? 0)+count;
      }
      if (isMulti(fight.route) && fight.stage < 2) {
        fight.stage++;
        fight.enemy = this.foe(fight).hp;
        fight.log += ' Đã vượt chặng trước.' + (rewards.length ? ' ' + rewards.join(' · ') : '');
      } else {
        next.fight = null;
        next.result = {route:fight.route,status:'win',text:'Chiến thắng' + (rewards.length ? ' · ' + rewards.join(' · ') : '') + '.',
          ...recordedLoot(fight)};
      }
    }
    this.store.saveJourney(next,{hall,cultivation,settlement:!next.fight || rewards.length > 0});
    return {ok:true,damage,hurt,counter,ended:!next.fight};
  }

  rewardRound(next,hall,cultivation,fight) {
    const {route,stage,floor} = fight;
    const loot={};
    const add=(stock,key,count)=>{
      if (!count) return;
      stock[key]+=count;
      loot[key]=count;
    };
    const materials=(stones,herbs,cores)=>{
      add(cultivation,'stones',stones);
      add(hall,'herbs',herbs);
      add(hall,'cores',cores);
    };
    if (route === 'trial') { next.claims.trial = 'won'; materials(25,1,1); }
    else if (route === 'spring') materials(0,3,1);
    else if (route === 'cave') materials(0,2,3);
    else if (route === 'station' && stage === 2) { next.claims.station = 'won'; materials(55,0,3); }
    else if (route === 'forest') materials([20,35,55][stage],0,stage+1);
    else if (route === 'arena') materials([25,45,70][stage],0,0);
    else if (route === 'tower') {
      const guarded = floor % 5 === 0;
      const jade = Math.min(200,(guarded ? 12 : 4) + Math.floor(floor/4));
      const fragments = guarded ? 2 : 1;
      next.tower = {week:fight.week,floor:floor+1};
      add(next,'jade',jade);
      add(next,'fragments',fragments);
    } else if (isExpedition(route) && stage === 2) {
      const [,,stones,pill,quality,chests] = expeditionRoutes[route];
      const seal = this.store.sanctuary.level('seal');
      materials(Math.round(stones*(1 + seal*.10)),1,1);
      this.store.sanctuary.addPill(hall,pill,quality);
      loot['pill:'+pill+':'+quality]=1;
      add(hall,'chests',chests);
      if (route === 'thanh_van_coc') add(next,'cloud',1);
    }
    return loot;
  }

  abandon(id) {
    const fight = this.state.fight;
    if (!fight || fight.id !== id) return {ok:false,text:'Trận đã kết thúc.'};
    this.store.saveJourney({...this.state,fight:null,result:{route:fight.route,status:'quit',text:'Đã rút khỏi trận.',...recordedLoot(fight)}});
    return {ok:true};
  }

  bamboo(choice,day) {
    const state = this.state;
    if (!isDay(day) || !['bridge','path'].includes(choice) || state.bambooOn >= day || state.fight || !this.store.sanctuary.hp) {
      return {ok:false,text:'Hôm nay chưa thể nhận thêm lượt Trúc Hải.'};
    }
    const hall = structuredClone(this.store.sanctuary.state);
    if (choice === 'bridge' && this.store.sanctuary.wallet.stones < 10) return {ok:false,text:'Cần 10 Linh Thạch để sửa cầu.'};
    hall.herbs += choice === 'bridge' ? 4 : 2;
    hall.cores += Number(choice === 'path');
    hall.spent += choice === 'bridge' ? 10 : 0;
    this.store.saveJourney({...state,bamboo:state.bamboo || choice,bambooOn:day},{hall,settlement:true});
    return {ok:true,text:choice === 'bridge' ? 'Cầu đã thông · +4 Linh Thảo.' : 'Đã mở lối mòn · +2 Linh Thảo, +1 Yêu Đan.'};
  }

  profile(patch) {
    const {avatar,pose,sound} = {...this.state,...patch};
    if (!Object.hasOwn(avatars,avatar) || !['sit','stand'].includes(pose) || typeof sound !== 'boolean') {
      return {ok:false,text:'Nhân vật chưa hợp lệ.'};
    }
    this.store.saveJourney({...this.state,avatar,pose,sound});
    return {ok:true};
  }

  get canRebirth() { return this.store.cultivation.state.peak && this.store.sanctuary.hp > 0 && !this.state.fight && this.state.lives < 10000; }

  rebirth(day) {
    if (!this.canRebirth || !isDay(day)) return {ok:false,text:'Chỉ Chân Tiên đỉnh phong mới có thể chuyển thế.'};
    const state = this.state;
    const oldHall = this.store.sanctuary.state;
    const oldCultivation = this.store.cultivation;
    const balance = oldCultivation.balance;
    const cultivation = freshCultivation();
    cultivation.stones = 180;
    cultivation.reserve = -(balance.raw - oldCultivation.state.reserve) - balance.debt;
    cultivation.expOffset = balance.checkinExp;
    const wallet = this.store.sanctuary.wallet;
    const ledgerHerbs = wallet.herbs - wallet.herbDebt - oldHall.herbs;
    const ledgerCores = wallet.cores - wallet.coreDebt - oldHall.cores;
    const hall = {...freshSanctuary(),day,artifacts:oldHall.artifacts,slots:oldHall.slots,garden:oldHall.garden,
      herbs:4-ledgerHerbs-wallet.herbDebt,cores:2-ledgerCores-wallet.coreDebt,spent:this.store.stones+wallet.stoneDebt};
    this.store.saveJourney({...state,lives:state.lives+1,bamboo:'',bambooOn:'',secretOn:'',claims:{},fight:null,result:null},
      {hall,cultivation,settlement:true});
    return {ok:true,text:'Đã chuyển thế · tốc độ tu luyện +' + (state.lives+1)*25 + '%.'};
  }
}
