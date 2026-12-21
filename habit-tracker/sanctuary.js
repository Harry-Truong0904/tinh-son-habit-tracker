'use strict';

const sects = {
  kiem_tu:['Thái Bạch Kiếm Tông','Thái Bạch Kiếm Quyết','phap','Kiếm Ý sau mỗi 3 ngày hoàn thành đủ Công pháp Kiếm và Hồn.'],
  the_tu:['Bất Diệt Kim Thân Môn','Bất Diệt Kim Thân','the','+50% Khí Huyết. Tụ Linh Lực −15%. Giữ 70% Tu vi hiện có khi trượt kiếp.'],
  dan_su:['Vạn Dược Các','Vạn Dược Hóa Linh','than','Giảm một nửa nguyên liệu, tăng phẩm chất đan và +40% hiệu lực.'],
  ma_tu:['U Minh Huyết Giáo','U Minh Huyết Ấn','than','Ma Công mạnh dần theo Tà Tâm. Huyết Tế đổi Khí Huyết lấy cơ hội vượt kiếp.']
};
const rankNames = ['Ngoại Môn','Nội Môn','Chân Truyền','Trưởng Lão'];
const relics = {
  sword:['Thanh Phong Kiếm','Linh Lực Công pháp',8,'✧'],
  mirror:['Huyền Vũ Kính','Giảm tổn thất Khí Huyết',6,'◈'],
  seal:['Bát Quái Ấn','Linh Thạch Công pháp',10,'▦'],
  jade:['Thanh Tâm Ngọc','Giảm Tà Tâm phát sinh',6,'◇'],
  talisman:['Cửu Tiêu Phù','Tỷ lệ Độ Kiếp',3,'ϟ'],
  cauldron:['Càn Khôn Đỉnh','Linh Lực Nhập Định',12,'♨']
};
const recipes = {
  tu_khi_dan:['Tụ Khí Đan',1,1,25,'Tăng Linh Lực'],
  hoi_xuan_dan:['Hồi Xuân Đan',1,1,21,'Hồi Khí Huyết'],
  thanh_tam_dan:['Thanh Tâm Đan',2,1,32,'Giảm Tà Tâm'],
  do_kiep_dan:['Độ Kiếp Đan',3,2,77,'Tăng tỷ lệ lần Lôi Kiếp kế']
};
const qualities = {
  phe_dan:['Phế Đan',.5,6],ha_pham:['Hạ Phẩm',1,2],trung_pham:['Trung Phẩm',1.4,1],
  thuong_pham:['Thượng Phẩm',2,0],cuc_pham:['Cực Phẩm',3,0]
};
const flames = {van_hoa:'Văn Hỏa',trung_hoa:'Trung Hỏa',vu_hoa:'Vũ Hỏa'};
const transgressions = {
  excess:['Quá độ, bỏ quên thân thể',20,15],delay:['Sa đà, trì hoãn Công pháp',18,18],anger:['Nổi sân si',25,30]
};
const righteous = key => typeof key === 'string' && key !== 'ma_tu' && Object.hasOwn(sects,key);
const boundedWhole = (n,min,max,fallback = min) => Number.isFinite(n) ? Math.min(max,Math.max(min,Math.round(n))) : fallback;
const pct = n => boundedWhole(n,0,100);
const freshSanctuary = () => ({
  rev:0,day:'',sect:'',demon:false,partner:'',wounds:0,toxicity:0,spent:0,herbs:0,cores:0,chests:0,
  garden:1,harvestOn:'',gardenGrowth:0,pillBonus:0,blood:false,charm:false,protectedOn:'',
  troubled:false,recovery:0,dailySins:[],artifacts:Object.fromEntries(Object.keys(relics).map(key => [key,1])),
  slots:['sword','talisman','cauldron',''],pills:{}
});
const validDayOrEmpty = day => day === '' || isDay(day);
const validSanctuary = state => isRecord(state) &&
  ['rev','wounds','spent','chests','gardenGrowth','pillBonus'].every(key => safeAmount(state[key])) &&
  ['herbs','cores'].every(key => Number.isSafeInteger(state[key])) &&
  ['day','harvestOn','protectedOn'].every(key => validDayOrEmpty(state[key])) &&
  ['demon','blood','charm','troubled'].every(key => typeof state[key] === 'boolean') &&
  (state.sect === '' || righteous(state.sect)) && (state.partner === '' || hasBranch(state.partner)) &&
  Number.isInteger(state.garden) && state.garden >= 1 && state.garden <= 5 &&
  Number.isInteger(state.toxicity) && state.toxicity >= 0 && state.toxicity <= 100 && [0,1].includes(state.recovery) &&
  Array.isArray(state.dailySins) && new Set(state.dailySins).size === state.dailySins.length &&
  state.dailySins.every(key => Object.hasOwn(transgressions,key)) &&
  isRecord(state.artifacts) && Object.keys(relics).every(key =>
    Number.isInteger(state.artifacts[key]) && state.artifacts[key] >= 1 && state.artifacts[key] <= 12) &&
  Array.isArray(state.slots) && [3,4].includes(state.slots.length) &&
  state.slots.every(key => key === '' || Object.hasOwn(relics,key)) &&
  new Set(state.slots.filter(Boolean)).size === state.slots.filter(Boolean).length &&
  isRecord(state.pills) && Object.entries(state.pills).every(([pill,stock]) => Object.hasOwn(recipes,pill) &&
    isRecord(stock) && Object.entries(stock).every(([quality,count]) => Object.hasOwn(qualities,quality) && safeAmount(count)));

function importSanctuary(value) {
  if (!isRecord(value.inventory) && !isRecord(value.artifacts) && !isRecord(value.quietPractice) && !value.sect && !value.isDemon) return undefined;
  const state = freshSanctuary();
  state.sect = righteous(value.sect) ? value.sect : righteous(value.previousRighteousSect) ? value.previousRighteousSect : '';
  state.demon = (value.isDemon === true || value.sect === 'ma_tu') && value.demonHeart >= 50;
  state.partner = hasBranch(value.pb03?.companion) ? value.pb03.companion : '';
  state.toxicity = pct(value.danDoc);
  state.garden = boundedWhole(value.pb04?.garden,1,5);
  state.gardenGrowth = boundedWhole(value.sanctuaryGrowth,0,9999);
  const practice = value.quietPractice;
  state.charm = practice?.charm === true;
  state.troubled = practice?.active === true;
  state.recovery = state.troubled && practice?.recoveryDays === 1 ? 1 : 0;
  state.protectedOn = Array.isArray(practice?.protectedDates) ? (practice.protectedDates.filter(isDay).sort().at(-1) ?? '') : '';
  state.pillBonus = boundedWhole(value.tribulationBonus,0,98);
  state.blood = state.demon && value.bloodSacrificeArmed === true;
  for (const key of ['herbs','cores','chests']) state[key] = boundedWhole(value.inventory?.[key],0,1000000);
  for (const key of Object.keys(relics)) state.artifacts[key] = boundedWhole(value.artifacts?.[key],1,12);
  for (const key of Object.keys(recipes)) {
    const stock = value.inventory?.pills?.[key];
    if (safeAmount(stock) && stock > 0) state.pills[key] = {ha_pham:stock};
    else if (isRecord(stock)) {
      state.pills[key] = Object.fromEntries(Object.entries(stock).filter(([id,n]) => Object.hasOwn(qualities,id) && safeAmount(n) && n > 0));
    }
  }
  if (Number.isFinite(value.hp)) {
    const importedMax = (100 + boundedWhole(value.realmIndex,0,9)*25 + (boundedWhole(value.tamTu?.the?.level,1,100) - 1)*18) *
      (state.demon ? 1 : state.sect === 'kiem_tu' ? .8 : state.sect === 'the_tu' ? 1.5 : 1);
    state.wounds = Math.max(0,Math.round(importedMax - value.hp));
  }
  return state;
}

function syncDemon(state,heart) {
  if (heart >= 100) state.demon = true;
  else if (heart < 50 && state.demon) { state.demon = false; state.blood = false; }
}

class Sanctuary {
  constructor(store) { this.store = store; }
  get state() { return this.store.data.sanctuary ?? freshSanctuary(); }
  get sect() { return this.state.demon ? 'ma_tu' : this.state.sect; }
  get rank() { return this.sect ? Math.min(3,this.store.cultivation.state.realm - 1) : -1; }

  get wallet() {
    const state = this.state;
    const rawStones = this.store.stones + this.store.cultivation.state.stones - state.spent;
    let herbTotal = state.herbs;
    let coreTotal = state.cores;
    for (const entries of Object.values(this.store.data.checkinMeta ?? {})) for (const reward of Object.values(entries)) {
      herbTotal += reward.herbs ?? 0;
      coreTotal += reward.cores ?? 0;
    }
    return {stones:Math.max(0,rawStones),stoneDebt:Math.max(0,-rawStones),herbs:Math.max(0,herbTotal),
      herbDebt:Math.max(0,-herbTotal),cores:Math.max(0,coreTotal),coreDebt:Math.max(0,-coreTotal)};
  }

  level(item) {
    const state = this.state;
    return state.slots.includes(item) ? state.artifacts[item] : 0;
  }

  get maxHp() {
    return this.maxHpFor(this.sect);
  }

  maxHpFor(sect) {
    const levels = this.store.cultivation.balance.branches;
    const base = 100 + this.store.cultivation.state.realm * 25 + (levels.the.level - 1) * 18;
    return Math.round(base * (sect === 'kiem_tu' ? .8 : sect === 'the_tu' ? 1.5 : 1));
  }
  get hp() { return Math.max(0,this.maxHp - this.state.wounds); }

  get power() {
    const levels = this.store.cultivation.balance.branches;
    const {realm,layer} = this.store.cultivation.state;
    const base = [1200,5500,16000,38000,72000,115000,165000,225000,300000,420000][realm];
    const worn = this.state.slots.reduce((sum,key) => sum + (key ? this.state.artifacts[key] : 0),0);
    return Math.round((base * (1 + .14 * (layer - 1)) + levels.the.level * 350 + levels.phap.level * 450 +
      levels.than.level * 200 + worn * 450) * (this.sect === 'dan_su' ? .8 : this.sect === 'ma_tu' ? 1.08 : 1));
  }

  swordIntent(day) {
    if (this.sect !== 'kiem_tu') return 0;
    let days = 0;
    for (let cursor = day; cursor >= shiftDay(day,-21); cursor = shiftDay(cursor,-1)) {
      const due = this.store.habitsFor(cursor).filter(habit => habit.branch !== 'the');
      if (!due.length) continue;
      if (due.every(habit => Object.hasOwn(this.store.logged(cursor),habit.id))) days++;
      else if (cursor !== day) break;
    }
    return Math.min(3,Math.floor(days / 3));
  }

  quiet(today) {
    const state = this.state;
    const done = this.practice(today);
    const resolved = state.troubled && state.recovery === 1 && done.full;
    return {active:state.troubled && !resolved,resolved,progress:resolved ? 2 : state.recovery,
      protected:state.protectedOn === shiftDay(today,-1)};
  }

  practice(day) {
    const due = this.store.habitsFor(day);
    const done = due.filter(habit => Object.hasOwn(this.store.logged(day),habit.id)).length;
    return {due:due.length,done,full:due.length > 0 && done === due.length};
  }

  advanceDay(today) {
    const before = this.state;
    if (!before.day || today <= before.day) return false;
    const next = structuredClone(before);
    const first = [before.day,shiftDay(today,-366)].sort().at(-1);
    for (let date = first; date < today; date = shiftDay(date,1)) {
      const progress = this.practice(date);
      if (!progress.due) continue;
      if (!progress.done) {
        if (next.charm) { next.charm = false; next.protectedOn = date; }
        else next.troubled = true;
      }
      if (!next.troubled) continue;
      if (progress.full && next.recovery) { next.troubled = false; next.recovery = 0; }
      else next.recovery = Number(progress.full);
    }
    next.toxicity = 0;
    next.day = today;
    next.dailySins = [];
    this.store.saveSanctuary(next);
    return true;
  }

  gardenWeeks(day) {
    const current = weekStart(day);
    return this.state.gardenGrowth + Object.entries(this.store.data.vows ?? {}).filter(([start,vow]) =>
      start < current && this.store.rhythm(start,shiftDay(start,6),vow.branch).days >= vow.target).length;
  }

  recipe(pill) {
    if (!Object.hasOwn(recipes,pill)) return null;
    const [,herbs,cores,stones] = recipes[pill];
    const discount = this.sect === 'dan_su' ? 2 : 1;
    return {herbs:Math.ceil(herbs/discount),cores:Math.ceil(cores/discount),stones};
  }

  furnaceRisk(fire) {
    if (fire === 'van_hoa') return 5;
    if (fire === 'trung_hoa') return 12;
    return Math.max(5,Math.min(45,42 - this.store.cultivation.balance.branches.than.level * 4 - (this.sect === 'dan_su' ? 15 : 0)));
  }

  needed(cost) {
    const names = {herbs:'Linh Thảo',cores:'Yêu Đan',stones:'Linh Thạch'};
    const stock = this.wallet;
    return Object.entries(cost).filter(([key,n]) => stock[key] < n).map(([key,n]) => n - stock[key] + ' ' + names[key]).join(', ');
  }

  adjustWounds(state,delta) { state.wounds = Math.max(0,Math.min(this.maxHp,state.wounds + delta)); }
  take(state,{stones=0,herbs=0,cores=0}) {
    state.spent += stones;
    state.herbs -= herbs;
    state.cores -= cores;
  }

  act(action,args,expected,day,random = Math.random) {
    const unavailable = message => ({ok:false,message});
    if (!isDay(day) || (this.state.day && day < this.state.day)) return unavailable('Ngày trên thiết bị chưa phù hợp với nhật ký.');
    if (this.state.rev !== expected) return unavailable('Mục này đã thay đổi. Hãy chọn lại.');
    if (this.advanceDay(day)) return unavailable('Sổ đã sang ngày mới. Hãy chọn lại.');
    const next = structuredClone(this.state);
    const cultivation = structuredClone(this.store.cultivation.state);
    const operations = {
      garden:() => this.harvest(next,day),gardenUp:() => this.raiseGarden(next,args.level),
      charm:() => this.craftCharm(next),brew:() => this.brew(next,cultivation,args,random),
      pill:() => this.consume(next,cultivation,args),chestBuy:() => this.buyChest(next),
      chest:() => this.openChest(next,cultivation,random),equip:() => this.equip(next,args),
      upgrade:() => this.upgrade(next,args),join:() => this.join(next,cultivation,args.sect),
      partner:() => this.choosePartner(next,args.branch),heal:() => this.heal(next),
      cleanse:() => this.cleanse(next,cultivation),transgress:() => this.transgress(next,cultivation,args.sin),blood:() => this.blood(next)
    };
    if (!Object.hasOwn(operations,action)) return unavailable('Thao tác chưa hợp lệ.');
    const result = operations[action]();
    if (!result.ok) return result;
    next.day = day;
    this.store.saveSanctuary(next,cultivation);
    return result;
  }

  harvest(state,day) {
    if (state.harvestOn === day) return {ok:false,message:'Dược Viên đã thu hoạch hôm nay.'};
    const growth = [1,2,3,5,8].filter(week => this.gardenWeeks(day) >= week).length;
    const amount = state.garden + growth;
    state.harvestOn = day;
    state.herbs += amount;
    state.cores++;
    return {ok:true,message:'Đã thu ' + amount + ' Linh Thảo và 1 Yêu Đan.'};
  }

  raiseGarden(state,level) {
    if (level !== state.garden || level >= 5) return {ok:false,message:'Dược Viên đã đổi cấp hoặc đạt cấp tối đa.'};
    return this.purchase(state,{stones:100*level},() => {
      state.garden++;
      return 'Dược Viên đã lên cấp ' + state.garden + '.';
    });
  }

  purchase(state,cost,apply) {
    const lack = this.needed(cost);
    if (lack) return {ok:false,message:'Còn thiếu ' + lack + '.'};
    this.take(state,cost);
    return {ok:true,message:apply()};
  }

  craftCharm(state) {
    if (state.charm) return {ok:false,message:'Đang giữ một Phù Hộ Quan.'};
    return this.purchase(state,{stones:50,herbs:1},() => { state.charm = true; return 'Đã luyện Phù Hộ Quan.'; });
  }

  brew(state,cultivation,{pill,fire},random) {
    const cost = this.recipe(pill);
    if (!cost || !Object.hasOwn(flames,fire)) return {ok:false,message:'Chọn đan phương và mức lửa.'};
    if (this.hp === 0) return {ok:false,message:'Hãy hồi phục Khí Huyết trước khi khai lò.'};
    return this.purchase(state,cost,() => {
      const than = this.store.cultivation.balance.branches.than.level;
      const bonus = this.sect === 'dan_su' ? .25 : 0;
      const bad = random() * 100 < this.furnaceRisk(fire);
      let grade = 'phe_dan';
      if (bad && fire === 'vu_hoa') this.adjustWounds(state,Math.max(1,Math.round(this.maxHp*.12)));
      if (!bad) {
        const roll = random();
        if (fire === 'van_hoa') grade = roll < Math.min(.75,.25 + than*.02 + bonus) ? 'trung_pham' : 'ha_pham';
        else if (fire === 'trung_hoa') {
          const high = Math.min(.45,.08 + than*.022 + bonus*.6);
          grade = roll < high ? 'thuong_pham' : roll < Math.min(.88,high + .36 + than*.02 + bonus*.4) ? 'trung_pham' : 'ha_pham';
        } else {
          const high = Math.min(.55,.14 + than*.03 + bonus);
          grade = roll < high ? 'cuc_pham' : roll < Math.min(.92,high + .42 + than*.015) ? 'thuong_pham' : 'trung_pham';
        }
        cultivation.experience.than += 12;
      }
      this.addPill(state,pill,grade);
      const result = bad && fire === 'vu_hoa' ? 'Nổ lò · ' : '';
      return result + recipes[pill][0] + ' · ' + qualities[grade][0] + '.';
    });
  }

  addPill(state,pill,quality) {
    const stock = state.pills[pill] ??= {};
    stock[quality] = (stock[quality] ?? 0) + 1;
  }

  consume(state,cultivation,{pill,quality}) {
    if (!Object.hasOwn(recipes,pill) || !Object.hasOwn(qualities,quality) || !state.pills[pill]?.[quality]) {
      return {ok:false,message:'Trong túi không có viên đan này.'};
    }
    state.pills[pill][quality]--;
    const [,effect,toxicity] = qualities[quality];
    const multiplier = effect * (state.toxicity > 70 ? .5 : 1) * (this.sect === 'dan_su' ? 1.4 : 1);
    const base = 85 * 2.1 ** cultivation.realm * (1 + this.level('sword')*.05);
    if (state.demon && quality === 'phe_dan') {
      cultivation.reserve += Math.round(base * 1.2);
      this.addHeart(state,cultivation,6);
    } else {
      state.toxicity = pct(state.toxicity + toxicity);
      if (quality === 'phe_dan') this.addHeart(state,cultivation,5);
      if (pill === 'tu_khi_dan') cultivation.reserve += Math.round(base * multiplier);
      else if (pill === 'hoi_xuan_dan') this.adjustWounds(state,-Math.round(this.maxHp*.4*multiplier));
      else if (pill === 'thanh_tam_dan') cultivation.heart = pct(cultivation.heart - Math.round(28*multiplier));
      else state.pillBonus = Math.min(98,state.pillBonus + Math.round(15*multiplier));
    }
    return {ok:true,message:'Đã dùng ' + recipes[pill][0] + ' · ' + qualities[quality][0] + '.'};
  }

  buyChest(state) {
    return this.purchase(state,{stones:220},() => { state.chests++; return 'Đã thỉnh một Rương Kỳ Ngộ.'; });
  }

  openChest(state,cultivation,random) {
    if (!state.chests) return {ok:false,message:'Trong kho chưa có Rương Kỳ Ngộ.'};
    state.chests--;
    const amount = Math.round((150 + random()*190) * (1 + cultivation.realm*.25));
    const pills = Object.keys(recipes);
    const pill = pills[Math.min(pills.length-1,Math.floor(random()*pills.length))];
    const herbs = 1 + Math.floor(random()*2);
    const core = Number(random() < .6);
    cultivation.stones += amount;
    state.herbs += herbs;
    state.cores += core;
    this.addPill(state,pill,random() < .35 ? 'trung_pham' : 'ha_pham');
    return {ok:true,message:'Mở rương · +' + amount + ' Linh Thạch, +' + herbs + ' Linh Thảo' +
      (core ? ', +1 Yêu Đan' : '') + ' và ' + recipes[pill][0] + '.'};
  }

  equip(state,{slot,item}) {
    if (![0,1,2,3].includes(slot) || (item !== '' && !Object.hasOwn(relics,item))) return {ok:false,message:'Ô trang bị hoặc Pháp Bảo chưa hợp lệ.'};
    const from = state.slots.indexOf(item);
    if (state.slots[slot] === item) return {ok:false,message:'Ô này đã được cập nhật.'};
    if (item && from >= 0) state.slots[from] = state.slots[slot];
    while (state.slots.length < 4) state.slots.push('');
    state.slots[slot] = item;
    return {ok:true,message:item ? 'Đã trang bị ' + relics[item][0] + '.' : 'Đã tháo Pháp Bảo.'};
  }

  upgrade(state,{item,level}) {
    if (!Object.hasOwn(relics,item) || state.artifacts[item] !== level || level >= 12) return {ok:false,message:'Pháp Bảo đã đổi cấp hoặc đạt cấp tối đa.'};
    return this.purchase(state,{stones:level*95,cores:Number(level === 11)},() => {
      state.artifacts[item]++;
      return relics[item][0] + ' · Cấp ' + state.artifacts[item] + '.';
    });
  }

  join(state,cultivation,sect) {
    if (!righteous(sect) || cultivation.realm < 1 || state.demon || sect === state.sect) {
      return {ok:false,message:'Cần đạt Trúc Cơ và ở Chính Đạo để bái nhập môn phái mới.'};
    }
    state.sect = sect;
    state.wounds = Math.min(state.wounds,Math.round(this.maxHpFor(sect)*.2));
    return {ok:true,message:'Đã bái nhập ' + sects[sect][0] + '.'};
  }

  choosePartner(state,branch) {
    if (!hasBranch(branch) || state.partner === branch) return {ok:false,message:'Hãy chọn một nhánh Đạo Lữ khác.'};
    state.partner = branch;
    return {ok:true,message:'Đã kết duyên Đạo Lữ ' + branches[branch] + '.'};
  }

  heal(state) {
    if (!state.wounds && !state.toxicity) return {ok:false,message:'Khí Huyết đã đầy và kinh mạch thanh sạch.'};
    return this.purchase(state,{stones:60},() => {
      this.adjustWounds(state,-Math.round(this.maxHp*.45));
      state.toxicity = Math.max(0,state.toxicity - 10);
      return 'Đã điều tức · hồi Khí Huyết và giảm Đan Độc.';
    });
  }

  cleanse(state,cultivation) {
    if (!cultivation.heart) return {ok:false,message:'Tà Tâm đang ở mức 0%.'};
    return this.purchase(state,{stones:80},() => {
      cultivation.heart = pct(cultivation.heart - 30);
      return 'Đã tụng kinh · giảm tối đa 30 Tà Tâm.';
    });
  }

  addHeart(state,cultivation,raw) {
    const amount = Math.round(raw * (1 - this.level('jade')*.06));
    cultivation.heart = pct(cultivation.heart + amount * (state.toxicity > 70 ? 2 : 1));
  }

  transgress(state,cultivation,sin) {
    if (!Object.hasOwn(transgressions,sin) || state.dailySins.includes(sin)) return {ok:false,message:'Mục phạm giới này đã ghi hôm nay.'};
    const [name,heart,hp] = transgressions[sin];
    this.addHeart(state,cultivation,heart);
    const body = Math.min(.35,this.store.cultivation.balance.branches.the.level*.025);
    this.adjustWounds(state,Math.max(1,Math.round(hp*(1-this.level('mirror')*.06)*(1-body))));
    state.dailySins.push(sin);
    return {ok:true,message:'Đã ghi phạm giới · ' + name + '.'};
  }

  blood(state) {
    const cost = Math.max(1,Math.round(this.maxHp*.30));
    if (!state.demon || state.blood || this.hp <= cost) return {ok:false,message:'Cần đủ Khí Huyết và chưa Huyết Tế cho lần kiếp tới.'};
    this.adjustWounds(state,cost);
    state.blood = true;
    return {ok:true,message:'Huyết Tế · mất ' + cost + ' Khí Huyết, +25 điểm tỷ lệ cho lần Lôi Kiếp tới.'};
  }
}
