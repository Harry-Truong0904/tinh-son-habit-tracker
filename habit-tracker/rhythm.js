'use strict';

const branches = {the:'Thể tu',phap:'Kiếm tu',than:'Hồn tu'};
const grades = {pham:'Phàm',huyen:'Huyền',dia:'Địa',thien:'Thiên'};
const habitDefaults = {branch:'phap',grade:'huyen',stones:35,demonTitle:''};
const hasBranch = value => typeof value === 'string' && Object.hasOwn(branches,value);
const hasGrade = value => typeof value === 'string' && Object.hasOwn(grades,value);
const validStones = value => Number.isInteger(value) && value >= 5 && value <= 5000;
const validReminder = value => typeof value === 'string' && value.length <= 140;
const shortDay = day => day.slice(5).split('-').reverse().join('/');
const shiftDay = (day,amount) => {
  const date = dateOf(day);
  date.setDate(date.getDate() + amount);
  return keyOf(date);
};
const weekStart = day => shiftDay(day,-((dateOf(day).getDay() + 6) % 7));
const daysFrom = (start,length) => Array.from({length},(_,index) => shiftDay(start,index));
const validVow = (start,vow) => isDay(start) && weekStart(start) === start && isRecord(vow) &&
  hasBranch(vow.branch) && Number.isInteger(vow.target) && vow.target >= 2 && vow.target <= 7;
const validHabitFields = value => hasBranch(value.branch) && hasGrade(value.grade) && validStones(value.stones) &&
  typeof value.demonTitle === 'string' && value.demonTitle.length <= 65;
const validCheckMeta = value => isRecord(value) && hasBranch(value.branch) &&
  (value.grade === undefined || hasGrade(value.grade)) && (value.stones === undefined || (safeAmount(value.stones) && value.stones <= 11000)) &&
  ['exp','herbs','cores'].every(key => value[key] === undefined || safeAmount(value[key])) &&
  ['qi','tuvi'].every(key => value[key] === undefined || (value[key] >= 0 && validPoint(value[key]))) &&
  (value.tuvi === undefined || value.tuvi <= 100);

class RhythmUI {
  constructor(store,refresh,openDay,onError) {
    this.store = store;
    this.openDay = openDay;
    const options = values => Object.entries(values).map(([id,label]) =>
      '<option value="' + id + '">' + label + '</option>').join('');
    const branchOptions = options(branches);
    $('habit-branch').innerHTML = '<optgroup label="Luyện Thể"><option value="the">Luyện Thể · Thể tu</option></optgroup>' +
      '<optgroup label="Tu Pháp"><option value="phap">Tu Pháp · Kiếm tu</option><option value="than">Tu Pháp · Hồn tu</option></optgroup>';
    $('habit-grade').innerHTML = options(grades);
    $('vow-branch').innerHTML = branchOptions;
    $('vow-branch').value = 'than';
    $('rhythm-branch').innerHTML = '<option value="">Mọi nhánh</option>' + branchOptions;
    $('rhythm-branch').addEventListener('change',() => this.renderFourWeeks());
    for (const id of ['week-track','four-track']) $(id).addEventListener('click',event => {
      const day = event.target.closest('button[data-rhythm-day]')?.dataset.rhythmDay;
      if (day) this.openDay(day);
    });
    $('vow-form').addEventListener('submit',event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      this.store.mutate(() => {
        if (!this.store.setVow(fields.get('branch'),Number(fields.get('target')),keyOf())) return;
        refresh();
        $('vow-progress').focus({preventScroll:true});
      },onError);
    });
    $('reminder-edit').addEventListener('click',() => this.editReminder($('reminder-form').hidden));
    $('reminder-cancel').addEventListener('click',() => this.editReminder(false));
    $('reminder-form').addEventListener('submit',event => {
      event.preventDefault();
      const value = $('reminder-input').value;
      this.store.mutate(() => {
        if (!this.store.setReminder(value)) return;
        this.editReminder(false);
        refresh();
      },onError);
    });
    $('dao-year').addEventListener('toggle',() => {
      if ($('dao-year').open) this.renderYear();
    });
    $('year-date').addEventListener('change',event => this.selectYear(event.target.value,true));
    $('year-map').addEventListener('click',event => {
      const day = event.target.closest('button[data-year-day]')?.dataset.yearDay;
      if (day) this.selectYear(day);
    });
    $('year-map').addEventListener('keydown',event => {
      const day = event.target.dataset.yearDay;
      const step = {ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1}[event.key];
      if (!day || !Number.isInteger(step)) return;
      event.preventDefault();
      const target = this.selectYear(shiftDay(day,step),true);
      target?.focus({preventScroll:true});
    });
    $('year-history').addEventListener('click',() => {
      if (this.yearDay) this.openDay(this.yearDay);
    });
  }

  renderCalendar(today) {
    if (this.today !== today && this.yearDay === this.today) this.yearDay = today;
    this.today = today;
    this.start = weekStart(today);
    const stats = this.store.rhythm(this.start,today);
    const streak = this.store.streak(today);
    $('rhythm-streak').textContent = streak + ' ngày trong chuỗi';
    $('week-summary').textContent = stats.days + '/7 ngày có check-in · ' + stats.checkins + ' lượt tuần này';
    $('week-track').innerHTML = daysFrom(this.start,7).map((day,i) =>
      this.dayCell(day,stats.counts[day] ?? 0,week[i])).join('');
    this.renderFourWeeks();
    this.renderVow();
    if ($('dao-year').open) this.renderYear();
  }

  dayCell(day,count,label = '') {
    const content = (label ? '<span>' + label + '</span>' : '') + '<strong>' + (day > this.today ? '–' : count) + '</strong>';
    if (day > this.today) return '<span class="rhythm-day future" aria-label="Ngày chưa đến">' + content + '</span>';
    return '<button type="button" class="rhythm-day" data-rhythm-day="' + day + '" data-level="' + Math.min(4,count) +
      '" aria-label="' + escapeHTML(fullDate.format(dateOf(day))) + ', ' + count + ' lượt"' +
      (day === this.today ? ' aria-current="date"' : '') + '>' + content + '</button>';
  }

  renderFourWeeks() {
    const first = shiftDay(this.start,-21);
    const stats = this.store.rhythm(first,this.today,$('rhythm-branch').value);
    $('four-summary').textContent = stats.days + ' ngày tu luyện · ' + stats.checkins + ' lượt ghi nhận';
    const heading = '<span>Tuần</span>' + week.map(day => '<span>' + day + '</span>').join('');
    const rows = daysFrom(first,28).map((day,i) => (
      i % 7 === 0 ? '<span class="week-date">' + shortDay(day) + '</span>' : ''
    ) + this.dayCell(day,stats.counts[day] ?? 0)).join('');
    $('four-track').innerHTML = heading + rows;
  }

  renderVow() {
    const vow = this.store.vowProgress(this.today);
    $('vow-form').hidden = Boolean(vow);
    $('vow-meter').hidden = !vow;
    if (!vow) {
      $('vow-progress').textContent = 'Chọn một nhánh để tu từ thứ Hai đến Chủ nhật. Mỗi ngày góp tối đa một lần.';
      return;
    }
    const progress = Math.min(vow.days,vow.target);
    $('vow-progress').textContent = branches[vow.branch] + ' · ' + progress + '/' + vow.target +
      ' ngày' + (progress === vow.target ? ' · Viên mãn' : '');
    $('vow-meter').max = vow.target;
    $('vow-meter').value = progress;
  }

  renderReminder() {
    $('reminder-text').textContent = this.store.data.reminder || 'Viết một lời tự nhắc cho những ngày khó giữ nhịp.';
  }

  editReminder(open) {
    $('reminder-form').hidden = !open;
    $('reminder-edit').setAttribute('aria-expanded',String(open));
    if (open) {
      $('reminder-input').value = this.store.data.reminder ?? '';
      $('reminder-input').focus();
    } else $('reminder-edit').focus();
  }

  renderYear() {
    if (!this.today) return;
    const first = shiftDay(this.today,-364);
    const stats = this.store.rhythm(first,this.today);
    const blanks = '<span aria-hidden="true"></span>'.repeat((dateOf(first).getDay() + 6) % 7);
    const map = $('year-map');
    map.innerHTML = blanks + daysFrom(first,365).map(day => {
      const count = stats.counts[day] ?? 0;
      const label = escapeHTML(fullDate.format(dateOf(day)) + ', ' + count + ' lượt');
      return '<button type="button" data-year-day="' + day + '" data-level="' + Math.min(4,count) +
        '" aria-pressed="false" tabindex="-1" aria-label="' + label + '" title="' + label + '"></button>';
    }).join('');
    $('year-summary').textContent = stats.days + '/365 ngày · ' + stats.checkins + ' lượt';
    $('year-date').min = first;
    $('year-date').max = this.today;
    this.selectYear(this.yearDay >= first && this.yearDay <= this.today ? this.yearDay : this.today,true);
  }

  selectYear(day,reveal = false) {
    if (!isDay(day)) return null;
    const map = $('year-map');
    const selected = map.querySelector('[data-year-day="' + day + '"]');
    if (!selected) return null;
    const before = map.querySelector('[aria-pressed="true"]');
    if (before) {
      before.setAttribute('aria-pressed','false');
      before.tabIndex = -1;
    }
    selected.setAttribute('aria-pressed','true');
    selected.tabIndex = 0;
    this.yearDay = day;
    $('year-date').value = day;
    if (reveal) {
      const scroll = $('year-scroll');
      scroll.scrollLeft += selected.getBoundingClientRect().left - scroll.getBoundingClientRect().left - scroll.clientWidth / 2;
    }
    const titles = Object.values(this.store.logged(day));
    $('year-detail').textContent = shortDay(day) + ' · ' + (titles.length ? titles.length + ' lượt · ' + titles.join(' · ') : 'Chưa ghi nhận');
    return selected;
  }
}
