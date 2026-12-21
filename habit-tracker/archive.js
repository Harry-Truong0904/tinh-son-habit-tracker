'use strict';

class ArchiveCodec {
  static format = 'tinh-son-thu-kho';
  static legacyLimit = 4 * 1024 * 1024;
  static fileLimit = 12 * 1024 * 1024;

  static source(value) {
    if (value == null) return null;
    const count = key => Number.isSafeInteger(value[key]) && value[key] >= 0;
    if (!isRecord(value) || !['pb056','tinhson-legacy'].includes(value.kind) ||
        typeof value.text !== 'string' || value.text.length > this.legacyLimit ||
        !isDay(value.asOf) || !count('aggregate') || !count('skipped')) {
      throw Error('Thông tin tệp nguồn không hợp lệ');
    }
    const {kind,text,asOf,aggregate,skipped} = value;
    return {kind,text,asOf,aggregate,skipped};
  }

  static snapshot(value) {
    if (!isRecord(value)) throw Error('Bản sao lưu không hợp lệ');
    return {data:TrackerStore.parseData(value.data),source:this.source(value.source)};
  }

  static encode(value) {
    return JSON.stringify({format:this.format,version:2,...this.snapshot(value)});
  }

  static counts(data) {
    const checkins = Object.values(data.journal).reduce((sum,entries) => sum + Object.keys(entries).length,0);
    return {habits:data.habits.length,checkins,xp:roundPoint(Object.keys(data.journal).reduce((sum,day) => sum+ledgerPoints(data,day),0))};
  }

  static decode(text,today,previousSource) {
    if (text.length > this.fileLimit) throw Error('Tệp vượt giới hạn kích thước');
    const value = this.parseJSON(text);
    if (value?.format === this.format) {
      if (![1,2].includes(value.version)) throw Error('Phiên bản Thư Khố chưa được hỗ trợ');
      const snapshot = this.snapshot(value);
      if (snapshot.source) {
        const {text:raw,asOf} = snapshot.source;
        const legacy = this.legacy(this.parseJSON(raw),raw,asOf);
        snapshot.source = legacy.source;
        if (legacy.source.kind === 'pb056') this.recoverPbFields(snapshot.data,legacy.data);
      }
      return snapshot;
    }
    if (isRecord(value?.journal)) return this.snapshot({data:value});
    const asOf = previousSource?.text === text ? previousSource.asOf : today;
    return this.legacy(value,text,asOf);
  }

  static parseJSON(text) {
    try {
      return JSON.parse(text.replace(/^\uFEFF/,''));
    } catch {
      throw Error('Không đọc được JSON. Hãy chọn tệp sao lưu đã xuất từ ứng dụng.');
    }
  }

  static legacy(value,text,asOf) {
    if (text.length > this.legacyLimit) throw Error('Tệp nguồn vượt giới hạn kích thước');
    const source = {kind:'tinhson-legacy',text,asOf,aggregate:0,skipped:0};
    if (Array.isArray(value?.habits) && isRecord(value.days) && [undefined,1,2].includes(value.version)) {
      return {data:TrackerStore.migrate(value,asOf,source),source};
    }
    const history = value?.checkinHistory;
    if (!Array.isArray(value?.habits) || ![undefined,1].includes(value.schemaVersion) ||
        (!Array.isArray(history) && !isRecord(history))) throw Error('Định dạng sao lưu chưa được hỗ trợ');
    source.kind = 'pb056';
    return {data:this.fromPb056(value,history,source),source};
  }

  static fromPb056(value,history,source) {
    const data = fresh();
    const known = new Map();
    for (const habit of value.habits) {
      const title = typeof habit?.title === 'string' && clipTitle(habit.title);
      if (!isId(habit?.id) || !title || known.has(habit.id)) continue;
      const revision = {from:source.asOf,title,days:validDays(habit.days) ? habit.days : daily,
        branch:hasBranch(habit.daoType) ? habit.daoType : habitDefaults.branch,
        grade:hasGrade(habit.grade) ? habit.grade : habitDefaults.grade,
        stones:validStones(habit.stoneReward) ? habit.stoneReward : habitDefaults.stones,
        demonTitle:typeof habit.demonTitle === 'string' ? habit.demonTitle.trim().slice(0,65) : ''};
      known.set(habit.id,revision);
      data.habits.push({id:habit.id,revisions:[revision]});
    }
    const add = (day,id,rawTitle,branch) => {
      const title = typeof rawTitle === 'string' && clipTitle(rawTitle);
      if (!isDay(day) || day > source.asOf || !isId(id) || !title ||
          (data.journal[day] && Object.hasOwn(data.journal[day],id))) {
        source.skipped++;
        return;
      }
      (data.journal[day] ??= {})[id] = title;
      if (hasBranch(branch)) ((data.checkinMeta ??= {})[day] ??= {})[id] = {branch};
      const revision = known.get(id);
      if (revision && day < revision.from) revision.from = day;
    };
    if (Array.isArray(history)) {
      for (const entry of history) add(entry?.date,entry?.id,entry?.title,entry?.branch);
    } else {
      if (!Array.isArray(history.habits) || !isRecord(history.days)) throw Error('Nhật ký pb05.6 bị lỗi');
      for (const [day,indices] of Object.entries(history.days)) {
        if (!Array.isArray(indices)) throw Error('Danh sách check-in pb05.6 bị lỗi');
        for (const index of indices) {
          const definition = Number.isSafeInteger(index) && index >= 0 ? history.habits[index] : null;
          if (!Array.isArray(definition) || definition.length !== 3) throw Error('Tham chiếu check-in pb05.6 bị lỗi');
          add(day,definition[0],definition[1],definition[2]);
        }
      }
    }
    if (value.checkinArchive != null && !isRecord(value.checkinArchive)) throw Error('Tổng nhật ký pb05.6 bị lỗi');
    for (const [day,counts] of Object.entries(value.checkinArchive ?? {})) {
      if (!Array.isArray(counts) || counts.length !== 3 ||
          !counts.every(count => Number.isSafeInteger(count) && count >= 0 && count <= 1000000)) {
        throw Error('Số tổng check-in pb05.6 bị lỗi');
      }
      const total = counts.reduce((sum,count) => sum + count,0);
      if (isDay(day) && day <= source.asOf) source.aggregate += total;
      else source.skipped += total;
    }
    const vow = value.weeklyVow;
    if (validVow(vow?.week,vow) && vow.week <= source.asOf) {
      data.vows = {[vow.week]:{branch:vow.branch,target:vow.target}};
    }
    if (validReminder(value.quietPractice?.reminder)) data.reminder = value.quietPractice.reminder.trim();
    const cultivation = importCultivation(value);
    if (cultivation) data.cultivation = cultivation;
    const sanctuary = importSanctuary(value);
    if (sanctuary) data.sanctuary = sanctuary;
    const journey = importJourney(value,source.asOf);
    if (journey) data.journey = journey;
    return data;
  }

  static recoverPbFields(data,legacy) {
    const habits = new Map(legacy.habits.map(habit => [habit.id,habit.revisions[0]]));
    for (const habit of data.habits) {
      const fields = habits.get(habit.id);
      if (!fields) continue;
      const {branch,grade,stones,demonTitle} = fields;
      habit.revisions = habit.revisions.map(revision => ({
        ...revision,branch:revision.branch ?? branch,grade:revision.grade ?? grade,
        stones:revision.stones ?? stones,demonTitle:revision.demonTitle ?? demonTitle
      }));
    }
    for (const [day,entries] of Object.entries(legacy.checkinMeta ?? {})) {
      for (const [id,meta] of Object.entries(entries)) {
        if (data.journal[day]?.[id] !== legacy.journal[day][id]) continue;
        ((data.checkinMeta ??= {})[day] ??= {})[id] ??= meta;
      }
    }
    if (legacy.vows && data.vows === undefined) data.vows = legacy.vows;
    if (legacy.reminder !== undefined && data.reminder === undefined) data.reminder = legacy.reminder;
    if (legacy.cultivation && data.cultivation === undefined) data.cultivation = legacy.cultivation;
    if (legacy.sanctuary && data.sanctuary === undefined) data.sanctuary = legacy.sanctuary;
    if (legacy.journey && data.journey === undefined) data.journey = legacy.journey;
  }
}

class ArchiveUI {
  constructor(store,onChange) {
    this.store = store;
    this.onChange = onChange;
    this.dialog = $('archive');
    this.file = $('archive-file');
    this.status = $('archive-status');
    this.selection = 0;
    $('open-archive').addEventListener('click',() => this.open());
    $('archive-close').addEventListener('click',() => this.dialog.close());
    this.dialog.addEventListener('close',() => this.reset());
    this.file.addEventListener('change',() => this.read());
    $('archive-export').addEventListener('click',() => this.export());
    $('archive-source').addEventListener('click',() => {
      const source = this.store.archive.source;
      if (source) this.download(source.text,source.kind === 'pb056' ? 'ngo-dao-pb05.6-nguon.json' : 'tinh-son-cu-nguon.json');
    });
    $('archive-restore').addEventListener('click',() => {
      this.reset();
      if (this.store.archive.backup) this.preview(this.store.archive.backup,true);
    });
    $('archive-confirm').addEventListener('click',() => this.confirm());
  }

  open() {
    this.reset();
    this.dialog.showModal();
  }

  export() {
    this.download(ArchiveCodec.encode(this.store.snapshot()),'tinh-son-' + keyOf() + '.json');
  }

  reset() {
    this.selection++;
    this.file.value = '';
    this.clearPreview();
    this.status.textContent = '';
    this.refreshActions();
  }

  clearPreview() {
    this.candidate = null;
    $('archive-preview').hidden = true;
  }

  refreshActions() {
    $('archive-source').hidden = !this.store.archive.source;
    $('archive-restore').hidden = !this.store.archive.backup;
  }

  async read() {
    const selected = ++this.selection;
    const file = this.file.files[0];
    this.clearPreview();
    this.status.textContent = '';
    if (!file) return;
    try {
      if (file.size > ArchiveCodec.fileLimit * 3) throw Error('Tệp vượt giới hạn kích thước');
      const bytes = await file.arrayBuffer();
      if (selected !== this.selection || !this.dialog.open) return;
      const text = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
      this.preview(ArchiveCodec.decode(text,keyOf(),this.store.archive.source),false);
    } catch (error) {
      if (selected === this.selection && this.dialog.open) {
        this.status.textContent = error instanceof TypeError ? 'Không đọc được tệp. Hãy chọn tệp JSON UTF-8.' : error.message;
      }
    }
  }

  preview(candidate,restoring) {
    this.candidate = candidate;
    this.previewVersion = this.store.lastSaved;
    this.restoring = restoring;
    const {habits,checkins,xp} = ArchiveCodec.counts(candidate.data);
    const number = new Intl.NumberFormat('vi-VN');
    $('archive-habits').textContent = number.format(habits);
    $('archive-checkins').textContent = number.format(checkins);
    $('archive-xp').textContent = number.format(xp);
    const {kind,aggregate,skipped} = candidate.source ?? {};
    $('archive-summary').textContent = kind
      ? number.format(aggregate) + ' check-in cũ chỉ còn số tổng · ' + number.format(skipped) + ' mục trùng hoặc thiếu chi tiết. Tệp nguồn được giữ riêng.'
      : '';
    const importedDay = candidate.data.sanctuary?.day;
    if (isDay(importedDay) && importedDay < keyOf()) {
      $('archive-summary').textContent = ($('archive-summary').textContent ? $('archive-summary').textContent + ' ' : '') +
        'Sổ có ngày logic ' + importedDay + '. Sau khi xác nhận, Tĩnh Sơn sẽ xử lý các ngày có lịch đã qua theo giờ thiết bị, gồm chuỗi và Phù Hộ Quan.';
    }
    $('archive-preview-title').textContent = restoring ? 'Xem trước bản dự phòng' : 'Xem trước dữ liệu nhập';
    $('archive-confirm').textContent = restoring ? 'Xác nhận khôi phục' : 'Xác nhận thay dữ liệu';
    $('archive-preview').hidden = false;
  }

  confirm() {
    const candidate = this.candidate;
    if (!candidate) return;
    const restoring = this.restoring;
    const expected = this.previewVersion;
    this.store.mutate(() => {
      if (!this.dialog.open || this.candidate !== candidate) return;
      const result = this.store.replaceFromArchive(candidate,expected);
      if (result === 'applied') this.onChange(Boolean(this.store.logicalDay < keyOf()));
      this.reset();
      this.status.textContent = result === 'unchanged' ? 'Dữ liệu này đã có trong sổ.'
        : restoring ? 'Đã khôi phục bản dự phòng.' : 'Đã nhập dữ liệu và tạo bản dự phòng.';
    },error => {
      if (error.message === conflictMessage) this.reset();
      this.status.textContent = error.message;
    });
  }

  download(text,name) {
    const url = URL.createObjectURL(new Blob([text],{type:'application/json;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }
}
