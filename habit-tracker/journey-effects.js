'use strict';

const portraitPath = (avatar,pose) => avatar === 'river' ? (pose === 'stand' ? 'art/avatars/river-stand.png' : 'art/avatars/river-sit.png') :
  pose === 'stand' ? 'art/avatars/keeper-stand.png' : 'art/avatars/keeper-sit.png';
const dharmaForm = realm => realm >= 4 ? 'giant' : realm === 3 ? 'soul' : realm === 2 ? 'core' : '';
const attackContact = .43;
const attackColors = {the:'#ffd398',phap:'#c4ffe5',than:'#d9cbff',guard:'#ebe1a9'};

class JourneyEffects {
  constructor(canvas,reduced) {
    this.canvas=canvas;
    this.reduced=reduced;
    this.stage=canvas.parentElement;
    this.frame=0;
    this.done=null;
  }

  play(duration,paint,done) {
    this.finish();
    const ctx=this.canvas.getContext('2d');
    const {clientWidth:width,clientHeight:height}=this.stage;
    if (!ctx || !width || !height || this.reduced.matches || document.hidden) { done(); return; }
    const density=Math.min(1.5,devicePixelRatio || 1);
    this.canvas.width=Math.ceil(width*density);
    this.canvas.height=Math.ceil(height*density);
    ctx.setTransform(density,0,0,density,0,0);
    let previous=performance.now(), elapsed=0;
    this.done=done;
    const draw=now => {
      // After a long frame, keep enough time for contact and recovery to be drawn.
      elapsed+=Math.min(80,Math.max(0,now-previous));
      previous=now;
      if (this.reduced.matches || document.hidden || elapsed>=duration ||
          width!==this.stage.clientWidth || height!==this.stage.clientHeight) { this.finish(); return; }
      ctx.clearRect(0,0,width,height);
      paint(ctx,width,height,elapsed/duration);
      if (this.done) this.frame=requestAnimationFrame(draw);
    };
    this.frame=requestAnimationFrame(draw);
  }

  finish() {
    cancelAnimationFrame(this.frame);
    this.frame=0;
    const callback=this.done;
    this.done=null;
    if (!callback) return;
    const ctx=this.canvas.getContext('2d');
    ctx.save();
    ctx.resetTransform();
    ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
    ctx.restore();
    callback();
  }

  strike(move,{damage,hurt},onFrame,done) {
    const color=attackColors[move];
    this.play(550,(ctx,w,h,t) => {
      onFrame(t);
      if (!this.done) return;
      const p=this.stage.style;
      const hx=parseFloat(p.getPropertyValue('--hero-x')) || w*.29;
      const hy=parseFloat(p.getPropertyValue('--hero-y')) || h*.54;
      const fx=parseFloat(p.getPropertyValue('--foe-x')) || w*.73;
      const fy=parseFloat(p.getPropertyValue('--foe-y')) || h*.56;
      const after=Math.max(0,(t-attackContact)/(1-attackContact));
      const weight=t<attackContact ? Math.min(1,t/.27) : (1-after)**1.5;
      const energy=Math.min(1,t/attackContact);
      const x=move==='guard' ? hx+15 : hx+(fx-hx)*energy;
      const y=move==='guard' ? hy : hy+(fy-hy)*energy;
      ctx.save();
      ctx.globalCompositeOperation='lighter';
      ctx.globalAlpha=weight;
      ctx.strokeStyle=ctx.fillStyle=ctx.shadowColor=color;
      ctx.shadowBlur=13;
      if (move==='the') {
        for (let i=0;i<3;i++) {
          ctx.beginPath();
          ctx.lineWidth=3.8-i*.9;
          ctx.ellipse(x-i*10,y+i*2,13+i*5+after*35,6+i*4+after*15,-.34,-1.3,1.8);
          ctx.stroke();
        }
        if (t>=attackContact) {
          ctx.beginPath();
          ctx.ellipse(fx,fy+h*.17,16+after*49,3+after*15,0,0,Math.PI*2);
          ctx.stroke();
        }
      } else if (move==='phap') {
        for (let i=0;i<3;i++) {
          const spread=i*7;
          ctx.beginPath();
          ctx.lineWidth=i ? 1.25 : 4;
          ctx.moveTo(x-42-spread,y+18-spread);
          ctx.quadraticCurveTo(x+8,y-21-spread,x+31+after*24,y-38-spread);
          ctx.stroke();
        }
      } else if (move==='than') {
        const spread=12+after*29;
        for (let i=0;i<3;i++) {
          const angle=t*8+i*Math.PI/3;
          ctx.beginPath();
          ctx.lineWidth=1.8;
          ctx.ellipse(x,y,spread,spread*.53,angle,0,Math.PI*2);
          ctx.stroke();
          ctx.fillRect(x+Math.cos(angle)*spread-2,y+Math.sin(angle)*spread-2,4,4);
        }
      } else {
        ctx.beginPath();
        for (let i=0;i<=6;i++) {
          const a=i*Math.PI/3;
          ctx.lineTo(x+14*Math.cos(a),y+26*Math.sin(a));
        }
        ctx.lineWidth=2;
        ctx.stroke();
      }
      if (t>=attackContact) {
        const hitX=damage ? fx : hx, hitY=damage ? fy : hy;
        for (let i=0;i<9;i++) {
          const angle=i*2.3999, ray=7+after*(26+i);
          ctx.beginPath();
          ctx.moveTo(hitX+Math.cos(angle)*ray,hitY+Math.sin(angle)*ray*.72);
          ctx.lineTo(hitX+Math.cos(angle)*(ray+6),hitY+Math.sin(angle)*(ray+6)*.72);
          ctx.stroke();
        }
      }
      ctx.restore();
      if (t>=attackContact) {
        ctx.save();
        ctx.globalAlpha=Math.min(1,2*(1-after));
        ctx.font='bold 23px Georgia, serif';
        ctx.textAlign='center';
        ctx.lineWidth=4;
        ctx.strokeStyle='#172d2c';
        const number=(text,x,y,fill) => {
          const top=Math.max(26,y-19-after*23);
          ctx.strokeText(text,x,top);
          ctx.fillStyle=fill;
          ctx.fillText(text,x,top);
        };
        if (damage) number('−'+damage,fx,fy,color);
        if (hurt || !damage) number(hurt ? '−'+hurt : 'Thủ',hx,hy,'#ffd4b0');
        ctx.restore();
      }
    },done);
  }

  bolt(result,strikes,onFrame,done) {
    this.play(1170,(ctx,w,h,t) => {
      const p=this.stage.style;
      const x=parseFloat(p.getPropertyValue('--trial-x')) || w*.55;
      const y=parseFloat(p.getPropertyValue('--trial-y')) || h*.54;
      const phase=t<.34?'gather':t<.77?'strike':'settle';
      onFrame(phase);
      const cover=t<.34?t/.34:Math.max(0,(1-t)/.66);
      for (let i=0;i<7;i++) {
        const left=x+(i-3)*w*.11*(1.3-.5*cover);
        const high=h*(.12+.014*Math.sin(i*2));
        const cloud=ctx.createRadialGradient(left,high,0,left,high,w*.24);
        cloud.addColorStop(0,`rgba(44,42,61,${cover*.63})`);
        cloud.addColorStop(1,'rgba(35,39,53,0)');
        ctx.fillStyle=cloud;
        ctx.fillRect(0,0,w,h*.46);
      }
      if (phase==='gather') return;
      const color=result==='success'?'#e2e9ff':'#f2b1cd';
      ctx.save();
      ctx.globalCompositeOperation='lighter';
      ctx.strokeStyle=ctx.shadowColor=color;
      ctx.shadowBlur=15;
      if (phase==='strike') {
        const progress=(t-.34)/.43*strikes;
        const pulse=progress%1;
        const index=Math.floor(progress);
        ctx.globalAlpha=Math.max(0,1-pulse*1.13);
        const trace=(horizontal,offset) => {
          ctx.beginPath();
          ctx.moveTo(x+horizontal,-5);
          for (let i=1;i<=8;i++) {
            const drift=(1-i/8)*horizontal+Math.sin(i*2.2+index*3+offset)*(i===8?0:13);
            ctx.lineTo(x+drift,y*i/8);
          }
          ctx.stroke();
        };
        ctx.lineWidth=2.7;
        trace((index-1)*34,0);
        ctx.lineWidth=1.2;
        trace((index-1)*29+14,1.1);
      }
      const spread=(t-.34)/.66;
      ctx.globalAlpha=.8*(1-spread);
      ctx.lineWidth=1.55;
      ctx.beginPath();
      ctx.ellipse(x,y+7,5+49*spread,5+17*spread,0,0,Math.PI*2);
      ctx.stroke();
      ctx.restore();
    },done);
  }
}

function drawBattleFallback(canvas) {
  const {clientWidth:width,clientHeight:height}=canvas.parentElement;
  if (!width || !height || (canvas.width===width && canvas.height===height)) return;
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext('2d');
  if (!ctx) return;
  ctx.strokeStyle='#8aa99536';
  ctx.beginPath();
  for (let i=-4;i<=4;i++) {
    ctx.moveTo(width*(.5+i*.032),height*.65);
    ctx.lineTo(width*(.5+i*.18),height);
  }
  for (const y of [.70,.77,.87,.99]) { ctx.moveTo(0,height*y);ctx.lineTo(width,height*y); }
  ctx.stroke();
}

class JourneyAudio {
  constructor(enabled) { this.enabled=enabled; }

  play(kind) {
    if (!this.enabled()) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      this.audio ??= new Audio();
      if (this.audio.state === 'suspended') this.audio.resume().catch(() => {});
      const frequencies = {win:[392,523,659],loss:[196,147],guard:[220],hit:[294,196],thunder:[140,87,52],chime:[587,784],timer:[659,784,988]};
      for (const [i,freq] of (frequencies[kind] ?? frequencies.hit).entries()) {
        const now=this.audio.currentTime+i*.07;
        const node=this.audio.createOscillator(), gain=this.audio.createGain();
        node.type=kind === 'thunder' ? 'triangle' : 'sine';node.frequency.setValueAtTime(freq,now);
        gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.065,now+.02);
        gain.gain.exponentialRampToValueAtTime(.0001,now+.22);
        node.connect(gain);gain.connect(this.audio.destination);node.start(now);node.stop(now+.23);
      }
    } catch { /* Audio is optional on devices that block playback. */ }
  }

  mute() {
    if (this.audio?.state === 'running') this.audio.suspend().catch(() => {});
  }
}
