'use strict';

const hallViews = {
  sect:['Tông môn','Tông phái và Đạo Lữ'],quiet:['Tịnh Tâm','Khí Huyết và kinh mạch'],
  garden:['Dược Viên','Thu thảo và luyện phù'],alchemy:['Đan Các','Đan phương và Khống Hỏa'],
  relics:['Tàng Bảo Các','Pháp Bảo và Rương Kỳ Ngộ']
};

class SanctuaryUI {
  constructor(store,refresh,reduced,openRetreat) {
    this.store = store;
    this.hall = store.sanctuary;
    this.refresh = refresh;
    this.reduced = reduced;
    this.openRetreat = openRetreat;
    this.dialog = $('hall-dialog');
    this.panel = $('hall-panel');
    this.status = $('hall-status');
    this.pill = 'tu_khi_dan';
    this.fire = 'van_hoa';
    this.busy = false;
    this.opener = null;
    for (const button of document.querySelectorAll('[data-open-hall]')) {
      button.addEventListener('click',() => {
        this.opener = button;
        this.open(button.dataset.openHall);
      });
    }
    $('hall-close').addEventListener('click',() => this.dialog.close());
    this.dialog.addEventListener('close',() => this.opener?.focus({preventScroll:true}));
    $('hall-tabs').addEventListener('click',event => {
      const view = event.target.closest('button')?.dataset.hallView;
      if (view) this.show(view);
    });
    this.panel.addEventListener('click',event => this.act(event));
    this.panel.addEventListener('change',event => this.change(event));
  }

  open(view) {
    if (!Object.hasOwn(hallViews,view)) return;
    this.dialog.showModal();
    this.show(view);
    $('hall-close').focus();
  }

  show(view) {
    this.view = view;
    this.status.textContent = '';
    this.dialog.dataset.view = view;
    $('hall-title').textContent = hallViews[view][0];
    $('hall-subtitle').textContent = hallViews[view][1];
    $('hall-tabs').querySelectorAll('button').forEach(button =>
      button.setAttribute('aria-pressed',String(button.dataset.hallView === view)));
    this.signature = '';
    this.render(keyOf());
    $('hall-scroll').scrollTop = 0;
  }

  render(today) {
    const quiet = this.hall.quiet(today);
    $('quiet-link-note').textContent = quiet.active ? 'Tâm Ma · ' + quiet.progress + '/2' :
      this.hall.state.demon ? 'Đang Nhập Ma' : this.hall.hp + '/' + this.hall.maxHp + ' Khí Huyết';
    if (!this.dialog.open || !this.view) return;
    const wallet = this.hall.wallet;
    const state = this.hall.state;
    const profile = this.store.cultivation.state;
    const signature = JSON.stringify([today,this.view,this.busy,state.rev,wallet,this.hall.hp,quiet,profile.heart,
      profile.realm,profile.layer,this.hall.power,this.hall.gardenWeeks(today),this.pill,this.fire]);
    if (signature === this.signature) return;
    this.signature = signature;
    $('hall-wallet').innerHTML = [
      ['Linh Thạch',wallet.stones],['Linh Thảo',wallet.herbs],['Yêu Đan',wallet.cores]
    ].map(([label,count]) => '<div><dt>' + label + '</dt><dd>' + numberText(count) + '</dd></div>').join('');
    const pending = [[wallet.stoneDebt,'Linh Thạch'],[wallet.herbDebt,'Linh Thảo'],[wallet.coreDebt,'Yêu Đan']]
      .filter(([amount]) => amount).map(([amount,label]) => numberText(amount) + ' ' + label);
    $('hall-debt').hidden = !pending.length;
    $('hall-debt').textContent = pending.length ? 'Cần bù từ lần nhận sau · ' + pending.join(', ') : '';
    const focusID = this.panel.contains(document.activeElement) ? document.activeElement.id : '';
    this.panel.innerHTML = {
      sect:() => this.sect(),quiet:() => this.quiet(today),garden:() => this.garden(today),
      alchemy:() => this.alchemy(),relics:() => this.relics()
    }[this.view]();
    if (focusID) $(focusID)?.focus({preventScroll:true});
  }

  button(action,label,data = {},disabled = false,id = action) {
    const attrs = Object.entries(data).map(([key,value]) => ' data-' + key + '="' + escapeHTML(value) + '"').join('');
    return '<button type="button" class="archive-button hall-action" id="hall-' + id + '" data-operation="' +
      action + '" data-rev="' + this.hall.state.rev + '"' + attrs + (disabled || (this.busy && action !== 'retreat') ? ' disabled' : '') + '>' + label + '</button>';
  }

  options(items,select) {
    return Object.entries(items).map(([key,label]) => '<option value="' + key + '"' + (key === select ? ' selected' : '') + '>' + label + '</option>').join('');
  }

  sect() {
    const state = this.hall.state;
    const current = this.hall.sect;
    const rank = this.hall.rank;
    const realm = this.store.cultivation.state.realm;
    const next = rank >= 0 && rank < 3 ? ' · Thăng bậc tại ' + realms[rank+2][0] : '';
    const connection = state.partner ? 'Đạo Lữ ' + branches[state.partner] + ' · +10% Linh Lực cùng nhánh, −5 Đan Độc mỗi ngày.' :
      'Kết duyên để tăng Linh Lực đúng nhánh và giảm Đan Độc mỗi ngày.';
    return '<section class="hall-block"><h3>' + (current ? sects[current][0] : 'Chính Đạo Tán Tu') + '</h3><p>' +
      (rank >= 0 ? rankNames[rank] + next : 'Mở bái nhập từ Trúc Cơ.') + '</p>' +
      (current ? '<p><strong>' + sects[current][1] + '</strong> · ' +
      (rank === 3 ? '+15% EXP ' + branches[sects[current][2]] : 'Mở tuyệt học ở bậc Trưởng Lão') + '</p><p>' +
      sects[current][3] + '</p>' : '') + '</section>' +
      '<div class="sect-choices">' + Object.entries(sects).filter(([id]) => righteous(id)).map(([id,sect]) =>
        '<div class="hall-block"><h3>' + sect[0] + '</h3><p>' + sect[3] + '</p>' +
        this.button('join',state.sect === id && !state.demon ? 'Đã nhập môn' : 'Bái nhập',{sect:id},
          realm < 1 || state.demon || state.sect === id,'join-' + id) + '</div>').join('') + '</div>' +
      '<section class="hall-block"><h3>Đạo Lữ</h3><p>' + connection + '</p><div class="hall-row">' +
      Object.entries(branches).map(([id,label]) => this.button('partner',label,{branch:id},state.partner === id,'partner-' + id)).join('') +
      '</div></section>';
  }

  quiet(today) {
    const state = this.hall.state;
    const info = this.hall.quiet(today);
    const {heart} = this.store.cultivation.state;
    const levels = Object.values(this.store.cultivation.balance.branches).map(branch => branch.level).join(' · ');
    const status = info.active ? 'Tâm Ma · ' + info.progress + '/2 ngày hoàn thành đủ Công pháp. Ngày nghỉ giữ nhịp.' :
      info.resolved ? 'Tâm Ma đã hóa giải hôm nay.' : info.protected ? 'Phù Hộ Quan đã bảo hộ ngày gần nhất.' : 'Tâm cảnh tĩnh tại.';
    const hp = this.hall.hp;
    const maxHp = this.hall.maxHp;
    return '<section class="hall-block hall-health"><h3>' + (state.demon ? 'Nhập Ma · U Minh Huyết Giáo' : 'Tâm cảnh') +
      '</h3><p>' + status + '</p><dl><div><dt>Khí Huyết</dt><dd>' + hp + '/' + maxHp +
      '</dd></div><div><dt>Đan Độc</dt><dd>' + state.toxicity + '%</dd></div><div><dt>Tà Tâm</dt><dd>' + heart +
      '%</dd></div></dl>' +
      (state.toxicity > 70 ? '<p>Ứ Trệ · hiệu lực đan giảm một nửa.</p>' : '') +
      (state.demon ? '<p>Hạ Tà Tâm dưới 50% để trở về Chính Đạo.</p>' : '') +
      this.button('heal','Điều tức · 60 Linh Thạch',{},(!state.wounds && !state.toxicity) || this.hall.wallet.stones < 60) +
      this.button('cleanse','Tụng kinh · 80 Linh Thạch',{},!heart || this.hall.wallet.stones < 80) +
      (state.demon ? this.button('blood',state.blood ? 'Đã Huyết Tế' : 'Huyết Tế · +25 điểm tỷ lệ',{},state.blood || hp <= Math.round(maxHp*.3)) : '') +
      '<p>Nghỉ ngắn hồi một phần Khí Huyết. Tọa Thiền hạ Tà Tâm.</p>' +
      this.button('retreat','Tới Tĩnh thất') + '</section>' +
      '<section class="hall-block"><h3>Phạm giới hôm nay</h3><p>Ghi một lần cho mỗi mục. Phạm giới làm tăng Tà Tâm và giảm Khí Huyết.</p><div class="hall-row">' +
      Object.entries(transgressions).map(([key,[label]]) => this.button('transgress',label,{sin:key},state.dailySins.includes(key),'sin-' + key)).join('') +
      '</div></section><section class="hall-block"><h3>Đạo Hạnh</h3><p>' + this.store.cultivation.title +
      ' · ' + (this.hall.sect ? sects[this.hall.sect][0] : 'Tán Tu') + '</p><p>Lực Chiến ' + numberText(this.hall.power) +
      ' · Tam Tu ' + levels + '</p></section>';
  }

  garden(today) {
    const state = this.hall.state;
    const weeks = this.hall.gardenWeeks(today);
    const stages = [[1,'Bén rễ'],[2,'Đâm chồi'],[3,'Vườn xanh'],[5,'Linh hoa nở'],[8,'Đèn vườn']];
    const index = stages.findLastIndex(([week]) => weeks >= week);
    const icon = '<span class="garden-sprout" aria-hidden="true">' + ['❧','❧','❧ ❧','✿','✿ ✧'][Math.max(0,index)] + '</span>';
    return '<section class="hall-block garden-block">' + icon + '<h3>Dược Viên · Cấp ' + state.garden +
      '</h3><p>' + (stages[index]?.[1] ?? 'Chưa bén rễ') + ' · ' + weeks +
      ' tuần viên mãn. Thu mỗi ngày ' + (state.garden + index + 1) + ' Linh Thảo và 1 Yêu Đan.</p>' +
      this.button('garden',state.harvestOn === today ? 'Đã thu hoạch hôm nay' : 'Thu hoạch hôm nay',{},state.harvestOn === today) +
      this.button('gardenUp','Nâng vườn · ' + state.garden * 100 + ' Linh Thạch',{level:state.garden},
        state.garden >= 5 || this.hall.wallet.stones < state.garden*100) +
      '</section><section class="hall-block"><h3>Phù Hộ Quan</h3><p>' +
      (state.charm ? 'Đang giữ một phù cho ngày bỏ lỡ kế tiếp.' : 'Dùng tự động khi bỏ toàn bộ việc trong một ngày đến lịch.') +
      '</p>' + this.button('charm','Luyện phù · 50 Linh Thạch, 1 Linh Thảo',{},state.charm || Boolean(this.hall.needed({stones:50,herbs:1}))) +
      '</section>';
  }

  alchemy() {
    const state = this.hall.state;
    const cost = this.hall.recipe(this.pill);
    const risk = this.hall.furnaceRisk(this.fire);
    const shortage = this.hall.needed(cost);
    const stock = Object.entries(recipes).map(([key,[label,,,,effect]]) => {
      const doses = Object.entries(qualities).filter(([grade]) => state.pills[key]?.[grade]);
      if (!doses.length) return '';
      return '<li><h4>' + label + '</h4><p>' + effect + '</p><div class="hall-row">' + doses.map(([quality,[name]]) =>
        this.button('pill',name + ' ×' + state.pills[key][quality],{pill:key,quality},false,'pill-' + key + '-' + quality)).join('') + '</div></li>';
    }).join('');
    return '<section class="hall-block furnace-block"><div class="furnace-mark" aria-hidden="true"><i></i><b>♨</b></div>' +
      '<div class="rhythm-fields"><label for="hall-recipe">Đan phương<select id="hall-recipe">' +
      this.options(Object.fromEntries(Object.entries(recipes).map(([key,info]) => [key,info[0]])),this.pill) +
      '</select></label><label for="hall-fire">Khống Hỏa<select id="hall-fire">' + this.options(flames,this.fire) +
      '</select></label></div><p>' + cost.herbs + ' Linh Thảo · ' + cost.cores + ' Yêu Đan · ' + cost.stones +
      ' Linh Thạch</p><p>' + (this.fire === 'vu_hoa' ? 'Nổ lò' : 'Phế Đan') + ' ' + risk +
      '% · ' + (this.fire === 'van_hoa' ? 'Có thể lên Trung Phẩm' : this.fire === 'trung_hoa' ? 'Có thể lên Thượng Phẩm' : 'Có thể lên Cực Phẩm') +
      '</p>' + (shortage ? '<p>Còn thiếu ' + shortage + '.</p>' : this.hall.hp ? '' : '<p>Cần hồi phục Khí Huyết trước.</p>') +
      this.button('brew','Khai lò',{pill:this.pill,fire:this.fire},Boolean(shortage) || !this.hall.hp) +
      '</section><section class="hall-block"><h3>Đan dược trong túi</h3>' +
      (stock ? '<ul class="hall-stock">' + stock + '</ul>' : '<p>Chưa có đan dược.</p>') + '</section>';
  }

  relics() {
    const state = this.hall.state;
    const options = {'':'Ô trống',...Object.fromEntries(Object.entries(relics).map(([key,[name]]) => [key,name]))};
    return '<section class="hall-block"><h3>Ô trang bị</h3><div class="relic-slots">' +
      state.slots.map((item,slot) => '<label for="hall-slot-' + slot + '">Ô ' + (slot+1) + '<select id="hall-slot-' + slot +
        '" data-slot="' + slot + '" data-rev="' + state.rev + '"' + (this.busy ? ' disabled' : '') + '>' +
        this.options(options,item) + '</select></label>').join('') +
      '</div></section><div class="relic-grid">' + Object.entries(relics).map(([key,[name,benefit,rate,mark]]) => {
        const level = state.artifacts[key];
        return '<section class="hall-block relic"><span aria-hidden="true">' + mark + '</span><h3>' + name +
          '</h3><p>Cấp ' + level + (state.slots.includes(key) ? ' · Đang đeo' : '') + '</p><p>' + benefit + ' ' +
          rate * level + '%</p>' + (level < 12 ?
          this.button('upgrade','Tinh luyện · ' + level*95,{item:key,level},
            Boolean(this.hall.needed({stones:level*95,cores:Number(level===11)})),'upgrade-' + key) +
            (level === 11 ? '<small>Cần thêm 1 Yêu Đan.</small>' : '') : '<small>Đã đạt cấp tối đa.</small>') + '</section>';
      }).join('') + '</div><section class="hall-block"><h3>Rương Kỳ Ngộ · ' + state.chests + '</h3><p>Mỗi rương có Linh Thạch, nguyên liệu và một viên đan.</p>' +
      this.button('chest','Mở một rương',{},!state.chests) +
      this.button('chestBuy','Thỉnh rương · 220 Linh Thạch',{},this.hall.wallet.stones < 220) + '</section>';
  }

  change(event) {
    const field = event.target;
    if (field.id === 'hall-recipe') this.pill = field.value;
    else if (field.id === 'hall-fire') this.fire = field.value;
    else if (field.dataset.slot !== undefined) {
      this.dispatch('equip',{slot:Number(field.dataset.slot),item:field.value},Number(field.dataset.rev));
      return;
    } else return;
    this.render(keyOf());
  }

  act(event) {
    const button = event.target.closest('button[data-operation]');
    if (!button) return;
    if (button.dataset.operation === 'retreat') {
      this.opener = null;
      this.dialog.close();
      this.openRetreat();
      return;
    }
    const args = {...button.dataset,level:Number(button.dataset.level)};
    this.dispatch(button.dataset.operation,args,Number(button.dataset.rev),document.activeElement === button ? button.id : '');
  }

  dispatch(action,args,expected,focusID) {
    if (this.busy) return;
    this.store.mutate(() => {
      if (this.busy || !this.dialog.open) return;
      const result = this.hall.act(action,args,expected,keyOf());
      this.status.textContent = result.message;
      if (result.ok && ['brew','chestBuy','chest','upgrade','pill','heal','cleanse'].includes(action)) {
        this.busy = true;
        const animated = !this.reduced.matches && ['brew','chest','upgrade'].includes(action);
        if (animated) this.dialog.dataset.forging = action;
        setTimeout(() => {
          this.busy = false;
          delete this.dialog.dataset.forging;
          this.render(keyOf());
          if (focusID && this.dialog.open && !this.dialog.contains(document.activeElement)) $(focusID)?.focus({preventScroll:true});
        },animated ? 580 : 320);
      }
      if (!result.ok) this.signature = '';
      this.refresh();
    },error => {
      this.status.textContent = error.message;
      this.signature = '';
      this.render(keyOf());
    });
  }
}
