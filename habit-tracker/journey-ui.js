'use strict';

function lootReceipt(result,open=false) {
  const items=Object.entries(result?.loot ?? {});
  if (!items.length) return '';
  return '<details class="loot-receipt"'+(open?' open':'')+'><summary>Phiếu chiến lợi phẩm</summary><ul>'+items.map(([key,count])=>{
    const kind=key.startsWith('pill:')?'pill':key;
    return '<li data-loot-item="'+kind+'"><span class="loot-icon" aria-hidden="true"></span><span>'+escapeHTML(lootName(key))+
      '</span><strong>×'+numberText(count)+'</strong></li>';
  }).join('')+'</ul></details>';
}

class JourneyUI {
  constructor(store,refresh,reduced) {
    this.store=store;this.model=store.journey;this.refresh=refresh;this.reduced=reduced;
    this.dialog=$('journey-dialog');
    this.stage=$('battle-stage');
    this.audio=new JourneyAudio(() => this.model.state.sound);
    this.effects=new JourneyEffects($('battle-effects'),reduced);
    this.lightning=new JourneyEffects($('realm-effects'),reduced);
    this.view='routes';
    this.busy=false;
    this.battleSeen=null;
    this.message='';
    for (const entry of document.querySelectorAll('[data-journey-open]')) {
      entry.addEventListener('click',() => {
        this.opener=entry;
        this.dialog.showModal();
        this.show(entry.dataset.journeyOpen === 'profile' ? 'profile' : this.model.state.fight ? 'battle' : 'routes');
        $('journey-close').focus({preventScroll:true});
      });
    }
    this.dialog.addEventListener('click',event => this.click(event));
    this.dialog.addEventListener('change',event => this.change(event));
    this.dialog.addEventListener('close',() => {
      this.effects.finish();
      this.opener?.focus({preventScroll:true});
    });
    document.addEventListener('visibilitychange',() => {
      if (document.hidden) { this.cancelEffects();this.audio.mute(); }
    });
    const scene=$('scene');
    scene.addEventListener('tinh-son-renderer-lost',() => this.lightning.finish());
    this.stage.addEventListener('tinh-son-renderer-lost',() => {
      this.effects.finish();
      this.drawStage();
    });
    const visibility=new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) (entry.target===scene ? this.lightning : this.effects).finish();
      }
    });
    visibility.observe(scene);
    visibility.observe(this.stage);
    new ResizeObserver(() => {
      if (this.dialog.open && this.view === 'battle') this.drawStage();
    }).observe(this.stage);
  }

  cancelEffects() { this.effects.finish(); this.lightning.finish(); }

  presentTrial(result,done) {
    if (this.reduced.matches || document.hidden) { this.audio.play('thunder');done();return; }
    const scene=$('scene');
    scene.scrollIntoView({block:'nearest',behavior:'instant'});
    scene.dataset.trialPhase='gather';
    let sounded=false;
    this.lightning.bolt(result.status,result.grand?3:2,phase => {
      scene.dataset.trialPhase=phase;
      if (phase==='strike' && !sounded) { sounded=true;this.audio.play('thunder'); }
    },() => {
      delete scene.dataset.trialPhase;
      done();
    });
  }

  show(view) {
    this.view=view;
    this.message='';
    this.signature='';
    this.cancelEffects();
    this.render(keyOf());
    $('journey-scroll').scrollTop=0;
  }

  render(today) {
    const {lives,sound}=this.model.state;
    const seal=$('scene-life');
    seal.hidden=!lives;
    seal.textContent=lives ? 'Kiếp '+(lives+1)+' · +'+lives*25+'%' : '';
    if (!sound) this.audio.mute();
    if (!this.dialog.open) return;
    $('journey-board').hidden=this.view!=='routes';
    $('journey-profile').hidden=this.view!=='profile';
    $('journey-battle').hidden=this.view!=='battle';
    $('journey-resume-nav').hidden=!this.model.state.fight;
    this.dialog.querySelectorAll('[data-journey-view]').forEach(button =>
      button.setAttribute('aria-pressed',String(button.dataset.journeyView===this.view)));
    $('journey-title').textContent=this.view==='profile' ? 'Nhân vật' : this.view==='battle' ? 'Chiến trận' : 'Kiếm Lệnh';
    $('journey-power').textContent=numberText(this.model.combatPower(today))+' Lực Chiến';
    const fight=this.model.state.fight;
    const signature=JSON.stringify([this.view,today,this.model.state,this.busy,this.message,this.store.cultivation.state.peak,
      this.store.sanctuary.hp,this.store.sanctuary.wallet.stones,this.model.combatPower(today),this.store.cultivation.state.realm]);
    if (signature===this.signature) return;
    this.signature=signature;
    if (this.view==='routes') this.renderRoutes(today);
    if (this.view==='profile') this.renderProfile();
    if (this.view==='battle') this.renderBattle(fight);
    if ($('journey-status').textContent!==this.message) $('journey-status').textContent=this.message;
  }

  renderRoutes(today) {
    const state=this.model.state, fight=state.fight;
    const title=key => routes[key].name;
    const route=(key,detail) => {
      const reason=this.model.gate(key,today);
      return '<article class="journey-route"><div><h4>'+title(key)+'</h4><p>'+detail+'</p>'+
        (reason ? '<small>'+reason+'</small>' : '')+'</div><button class="archive-button" data-route="'+key+'" type="button"'+
        (reason || this.busy ? ' disabled' : '')+'>Vào</button></article>';
    };
    const section=(title,body) => '<details><summary>'+title+'</summary><div>'+body+'</div></details>';
    const claim=state.result ? '<p class="journey-result" data-state="'+state.result.status+'">'+
      escapeHTML(routes[state.result.route].name+' · '+state.result.text)+'</p>' : '';
    const resume=fight ? '<button class="save-habit" data-journey-view="battle" type="button">Tiếp tục '+title(fight.route)+'</button>' : '';
    const bambooReady=state.bambooOn<today && !fight && this.store.sanctuary.hp>0;
    const bamboo='<article class="journey-route"><div><h4>Lục Trúc</h4><p>'+
      (state.bamboo ? (state.bamboo==='bridge' ? 'Cầu tre đã thông. Có tiếp tế khi giữ trạm.' : 'Lối mòn đã mở. Có lợi thế vòng sườn.') :
      'Giúp Lục Trúc đưa thuốc đến trạm.')+'</p><div class="journey-actions"><button class="archive-button" type="button" data-bamboo="bridge"'+
      (!bambooReady || this.store.sanctuary.wallet.stones<10 ? ' disabled' : '')+'>Sửa cầu · 10 Thạch</button>'+
      '<button class="archive-button" type="button" data-bamboo="path"'+(!bambooReady?' disabled':'')+
      '>Đi lối mòn</button></div>'+(bambooReady?'':'<small>Lượt giúp Lục Trúc chưa sẵn sàng.</small>')+'</div></article>';
    const exp=Object.entries(expeditionRoutes).map(([key,[,power,stones,pill,quality,chests]]) =>
      route(key,numberText(Math.round(power*.6))+' Lực Chiến · '+numberText(stones)+' Thạch · '+recipes[pill][0]+
        ' ('+qualities[quality][0]+')'+(chests?' · '+chests+' rương':'')+(key==='thanh_van_coc'?' · Thanh Vân Ngọc':''))).join('');
    const prevOpen=Array.from($('journey-board').querySelectorAll('details[open]')).map(item=>item.querySelector('summary').textContent);
    $('journey-board').innerHTML=claim+lootReceipt(state.result)+resume+'<h3>Sơn môn</h3>'+route('trial','Qua cổng · 25 Linh Thạch, Linh Thảo và Yêu Đan.')+
      section('Yêu Vụ Sơn Mạch',route('spring','Bãi đá đầu nguồn · 3 Linh Thảo, 1 Yêu Đan.')+route('cave','Hang sương tím · 2 Linh Thảo, 3 Yêu Đan.'))+
      section('Trúc Hải',bamboo+route('station','Ba đợt giữ trạm · 55 Linh Thạch, 3 Yêu Đan.'))+
      section('Hàn Nguyệt Cổ Lâm',route('forest','Chọn thế theo dấu hiệu. Thắng mỗi đợt nhận Linh Thạch và Yêu Đan.'))+
      section('Vạn Tông Đài',route('arena','Thể khắc Hồn · Hồn khắc Kiếm · Kiếm khắc Thể. Ba vòng luận võ.'))+
      section('Bí cảnh ba chặng',exp)+
      section('Thông Thiên Tháp',route('tower','Tầng '+this.model.towerFloor(today)+' · '+numberText(state.jade)+' Tiên Ngọc · '+
        numberText(state.fragments)+' Tàn Quyển. Tầng được làm mới thứ Hai.'))+
      section('Thiên Đạo Luân Hồi','<article class="journey-route"><div><h4>Kiếp '+(state.lives+1)+'</h4><p>Chân Tiên đỉnh phong mới có thể chuyển thế.</p>'+
      '<button class="archive-button" type="button" data-rebirth'+(this.model.canRebirth?'':' disabled')+'>Xem điều kiện chuyển thế</button></div></article>');
    $('journey-board').querySelectorAll('details').forEach(item=> {item.open=prevOpen.includes(item.querySelector('summary').textContent);});
  }

  renderProfile() {
    const state=this.model.state, realm=this.store.cultivation.state.realm;
    const form=realm>=4 ? 'Cự Nhân Pháp Tướng' : realm===3 ? 'Pháp Tướng Nguyên Anh' : realm===2 ? 'Pháp Tướng Kim Đan' : 'Mở Pháp Tướng từ Kim Đan';
    $('portrait-choices').innerHTML=Object.entries(avatars).map(([id,name])=>
      '<button type="button" class="portrait-choice" data-avatar="'+id+'" aria-pressed="'+(id===state.avatar)+'">'+
      '<img src="'+portraitPath(id,state.pose)+'" alt="" width="128" height="142"><strong>'+name+'</strong></button>').join('');
    $('journey-poses').querySelectorAll('button').forEach(button=>
      button.setAttribute('aria-pressed',String(button.dataset.pose===state.pose)));
    $('journey-sound').checked=state.sound;
    $('journey-form').textContent=form;
  }

  drawStage() {
    drawBattleFallback($('battle-fallback'));
  }

  renderBattle(fight) {
    if (fight) this.battleSeen=fight;
    const result=this.model.state.result;
    const current=this.presentation?.before ?? fight ?? (this.battleSeen?.route===result?.route ? this.battleSeen : null);
    const receipt=$('battle-loot');
    receipt.innerHTML=fight || this.presentation ? '' : lootReceipt(result,true);
    if (!current) {
      $('battle-name').textContent=result ? routes[result.route].name : 'Chưa có trận đang mở';
      $('battle-controls').innerHTML='<button class="archive-button" type="button" data-journey-view="routes">Về bản đồ</button>';
      return;
    }
    const {route,stage,floor,turn}=current;
    const info=routes[route], foe=this.model.foe(current);
    this.stage.dataset.theme=info.theme;
    this.stage.dataset.route=route;
    this.stage.toggleAttribute('data-dharma',this.store.cultivation.state.realm>=2);
    this.stage.dataset.form=dharmaForm(this.store.cultivation.state.realm);
    $('battle-name').textContent=info.name+(route==='tower'?' · Tầng '+floor:isMulti(route)?' · '+(stage+1)+'/3':'');
    $('battle-location').textContent=info.land;
    const hero=$('battle-hero');
    const enemy=$('battle-foe');
    const heroPath=portraitPath(this.model.state.avatar,'stand');
    const humanoid=['arena','trial','tower'].includes(route);
    this.stage.dataset.humanoid=String(humanoid);
    const foePath=humanoid ? portraitPath(this.model.state.avatar==='keeper'?'river':'keeper','stand') : 'art/avatars/foe-default.png';
    if (hero.getAttribute('src')!==heroPath) hero.src=heroPath;
    if (enemy.getAttribute('src')!==foePath) enemy.src=foePath;
    enemy.classList.toggle('humanoid',humanoid);
    $('battle-enemy-name').textContent=foe.name;
    $('battle-player-name').textContent=avatars[this.model.state.avatar];
    const activeFight=Boolean(fight || this.presentation);
    const hit=this.presentation?.hit ? this.presentation.outcome : null;
    this.vitals(current,foe.hp,activeFight ? current.hp-(hit?.hurt ?? 0) : current.hp,
      activeFight ? current.enemy-(hit?.damage ?? 0) : current.enemy);
    $('battle-tell').textContent=activeFight ? foe.tell : '';
    $('battle-guide').textContent=activeFight ? 'Khắc chế bằng '+battleStances[foe.counter]+' · Lượt '+(turn+1) : '';
    const acting=this.presentation?.move;
    $('battle-log').textContent=acting ? (acting==='guard' ? 'Đang giữ thế thủ.' : 'Đang ra chiêu · '+battleStances[acting]+'.') :
      activeFight ? (current.log || 'Chọn thế đánh.') : (result?.text ?? 'Đã kết thúc.');
    $('battle-log').dataset.state=activeFight?'':result?.status ?? '';
    const active=state => this.busy || state ? ' disabled' : '';
    $('battle-controls').innerHTML=activeFight ? '<div class="battle-moves">'+Object.entries(battleStances).map(([id,label])=>
      '<button type="button" data-move="'+id+'" data-fight="'+current.id+'" data-turn="'+turn+'"'+active(false)+'>'+label+'</button>').join('')+
      '</div><div class="journey-actions"><button class="archive-button" type="button" data-journey-view="routes">Tạm rời</button>'+
      '<button class="archive-button" type="button" data-abandon="'+current.id+'"'+active(false)+'>Rút khỏi trận</button></div>' :
      '<div class="journey-actions"><button class="archive-button" type="button" data-journey-view="routes">Về bản đồ</button>'+
      '<button class="archive-button" type="button" data-route="'+route+'"'+active(Boolean(this.model.gate(route,keyOf())))+'>'+
      (result?.status==='win' && route==='tower'?'Tầng tiếp':'Thử lại')+'</button></div>';
    this.drawStage();
  }

  vitals(fight,enemyMax,health,enemy) {
    $('battle-health').max=fight.maxHp;
    $('battle-health').value=health;
    $('battle-enemy-health').max=enemyMax;
    $('battle-enemy-health').value=enemy;
    $('battle-health-number').textContent=health+'/'+fight.maxHp;
    $('battle-enemy-number').textContent=enemy+'/'+enemyMax;
  }

  presentMove(move,before,outcome) {
    const status=this.model.state.result?.status;
    const sound=status==='win'?'win':status==='loss'?'loss':move==='guard'?'guard':'hit';
    if (outcome.ended) this.battleSeen={...before,hp:before.hp-outcome.hurt,enemy:before.enemy-outcome.damage};
    if (this.reduced.matches || document.hidden) { this.audio.play(sound);return; }
    const enemyMax=this.model.foe(before).hp;
    const playback={move,before,outcome,hit:false};
    this.presentation=playback;
    this.busy=true;
    this.stage.dataset.move=move;
    this.stage.dataset.phase='windup';
    const emit=detail => this.stage.dispatchEvent(new CustomEvent('tinh-son-battle-frame',{detail}));
    this.effects.strike(move,outcome,time => {
      this.stage.dataset.phase=time<attackContact?'windup':time<.64?'impact':'recovery';
      if (!playback.hit && time>=attackContact) {
        playback.hit=true;
        this.vitals(before,enemyMax,before.hp-outcome.hurt,before.enemy-outcome.damage);
        this.audio.play(sound);
      }
      const drive=Math.max(0,1-Math.abs(time-attackContact)*2.57);
      const shift={the:32,phap:25,than:8,guard:-10}[move];
      this.stage.style.setProperty('--lunge',`${drive*shift}px`);
      this.stage.style.setProperty('--recoil',`${playback.hit ? (1-time)*20 : 0}px`);
      emit({move,time,damage:outcome.damage,hurt:outcome.hurt});
    },() => {
      this.presentation=null;
      this.busy=false;
      delete this.stage.dataset.move;
      delete this.stage.dataset.phase;
      this.stage.style.removeProperty('--lunge');
      this.stage.style.removeProperty('--recoil');
      emit(null);
      this.render(keyOf());
      if (this.dialog.open && this.view==='battle' && !this.dialog.contains(document.activeElement)) {
        (this.dialog.querySelector('[data-move="'+move+'"]') || $('battle-name')).focus({preventScroll:true});
      }
    });
  }

  click(event) {
    const button=event.target.closest('button');
    if (!button || button.disabled) return;
    const data=button.dataset;
    if (button.id==='journey-close') { this.dialog.close(); this.effects.finish(); return; }
    if (data.journeyView) { this.show(data.journeyView); return; }
    if (data.rebirth!==undefined) {
      if (this.model.canRebirth) $('journey-confirm').showModal();
      return;
    }
    if (!data.route && !data.move && !data.abandon && !data.bamboo && !data.avatar && !data.pose) return;
    this.store.mutate(() => {
      if (!this.dialog.open) return;
      const today=keyOf();
      let outcome;
      if (data.route) {
        outcome=this.model.start(data.route,today);
        if (outcome.ok) {
          this.show('battle');
          $('battle-name').focus({preventScroll:true});
          this.audio.play('chime');
        }
      } else if (data.move && !this.busy) {
        const before=this.model.state.fight;
        outcome=this.model.move(Number(data.fight),Number(data.turn),data.move,today);
        if (outcome.ok) this.presentMove(data.move,before,outcome);
      } else if (data.abandon) {
        outcome=this.model.abandon(Number(data.abandon));
        if (outcome.ok) this.show('routes');
      } else if (data.bamboo) outcome=this.model.bamboo(data.bamboo,today);
      else if (data.avatar) outcome=this.model.profile({avatar:data.avatar});
      else if (data.pose) outcome=this.model.profile({pose:data.pose});
      else return;
      if (outcome) this.commitResult(outcome);
    },error => this.commitResult({ok:false,text:error.message}));
  }

  change(event) {
    if (event.target.id!=='journey-sound') return;
    const sound=event.target.checked;
    this.store.mutate(() => {
      this.commitResult(this.model.profile({sound}));
      if (sound) this.audio.play('chime');
    },error => {
      event.target.checked=this.model.state.sound;
      this.commitResult({ok:false,text:error.message});
    });
  }

  confirm() {
    this.store.mutate(() => {
      if (!$('journey-confirm').open) return;
      const result=this.model.rebirth(keyOf());
      $('journey-confirm').close();
      this.show('routes');
      this.commitResult(result);
      if (result.ok) this.audio.play('win');
    },error => {
      $('journey-confirm').close();
      this.commitResult({ok:false,text:error.message});
    });
  }

  commitResult(result) {
    this.message=result.text ?? '';
    this.refresh();
  }
}
