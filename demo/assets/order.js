/* ==========================================================================
   Прототип: Замовлення на відвантаження (аналог ПСТ_ЗаказПокупателя).
   Два режими, як у 1С: журнал (ФормаСписка) і форма документа
   (ФормаДокумента), плюс діалог підбору товарів із залишками й цінами
   (аналог ФормаПодбора). Дані живуть у пам’яті сторінки — перезавантаження
   повертає демо-набір.
   ========================================================================== */

(function () {
  'use strict';

  const D = window.DEMO;
  const root = document.getElementById('app');
  const modalRoot = document.getElementById('modal');
  const toasts = document.getElementById('toasts');

  /* --- формати ---------------------------------------------------------- */

  const nfMoney = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nfQty   = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const nfInt   = new Intl.NumberFormat('uk-UA');

  const money = n => nfMoney.format(round(n, 2));
  const qty   = n => nfQty.format(round(n, 3));

  function round(n, d) {
    const k = Math.pow(10, d);
    return Math.round((Number(n) || 0) * k) / k;
  }

  /** Дата у вигляді рррр-мм-дд за місцевим часом (не UTC — інакше ввечері
      документ датується вчорашнім днем). */
  function isoDate(d) {
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function today() { return isoDate(new Date()); }

  function plusDays(iso, days) {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + days);
    return isoDate(d);
  }

  function dateUA(iso) {
    if (!iso) return '—';
    const p = iso.split('-');
    return p[2] + '.' + p[1] + '.' + p[0];
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function parseNum(s) {
    return Number(String(s).replace(/\s| /g, '').replace(',', '.')) || 0;
  }

  /* --- іконки ------------------------------------------------------------ */

  const ICONS = {
    partner: '<path d="M4 20c0-3.3 2.7-6 6-6h4c3.3 0 6 2.7 6 6"/><circle cx="12" cy="7" r="3.5"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    box:     '<path d="M3 8l9-4 9 4v8l-9 4-9-4V8z"/><path d="M3 8l9 4 9-4M12 12v8"/>',
    grid:    '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'
  };

  function icon(name, tone) {
    return '<span class="card__icon card__icon--' + (tone || 'a') + '" aria-hidden="true"><svg viewBox="0 0 24 24">' +
      ICONS[name] + '</svg></span>';
  }

  /* --- стан --------------------------------------------------------------- */

  const state = {
    view: 'list',
    tab: 'goods',          // активна закладка форми: goods | tare | extra
    doc: null,
    dirty: false,
    seq: D.nextNumber
  };

  /** Відбір у журналі. */
  const listF = {
    status: 'all', q: '', preset: 'all', from: '', to: '',
    warehouse: '', user: ''
  };

  /** Сортування журналу: ключ і напрямок (1 / −1). */
  const listSort = { key: 'date', dir: -1 };

  /** Стан діалогу підбору. */
  const sel = { open: false, mode: 'goods', q: '', onlyFree: true, basket: {} };

  const orders = D.orders.slice();

  function toast(text, kind) {
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' toast--' + kind : '');
    el.textContent = text;
    toasts.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }

  /* --- розрахунки --------------------------------------------------------- */

  function nom(id) { return D.byId(D.nomenclature, id); }

  function priceFor(nomId, priceTypeId) {
    const n = nom(nomId);
    const pt = D.byId(D.priceTypes, priceTypeId);
    if (!n) return 0;
    return round(n.price * (pt ? pt.k : 1), 2);
  }

  /** Доступний залишок на складі відвантаження поточного документа. */
  function freeOf(nomId) {
    const doc = state.doc;
    return D.rest(nomId, doc ? doc.warehouse : '').free;
  }

  function rowCalc(row, vatIncluded) {
    const n = nom(row.nom) || { vat: 20, unit: '' };
    const rate = row.vat == null ? n.vat : row.vat;
    const sum = round((Number(row.qty) || 0) * (Number(row.price) || 0), 2);
    const vat = rate === 0 ? 0
      : vatIncluded ? round(sum * rate / (100 + rate), 2)
                    : round(sum * rate / 100, 2);
    return {
      rate, sum, vat,
      total: vatIncluded ? sum : round(sum + vat, 2),
      weight: n.unit === 'кг' ? (Number(row.qty) || 0) : 0
    };
  }

  function docTotals(doc) {
    let sum = 0, vat = 0, weight = 0, over = 0;
    (doc.goods || []).forEach(r => {
      const c = rowCalc(r, doc.vatIncluded);
      sum += c.sum; vat += c.vat; weight += c.weight;
      if (doc === state.doc && (Number(r.qty) || 0) > D.rest(r.nom, doc.warehouse).free) over++;
    });
    const tareQty = (doc.tare || []).reduce((a, r) => a + (Number(r.qty) || 0), 0);
    return {
      lines: (doc.goods || []).length,
      weight: round(weight, 3),
      sum: round(sum, 2),
      vat: round(vat, 2),
      total: round(doc.vatIncluded ? sum : sum + vat, 2),
      tareQty: round(tareQty, 3),
      over
    };
  }

  /* --- назви посилань ----------------------------------------------------- */

  function receiverName(o) {
    const r = D.byId(o.internal ? D.warehouses : D.partners, o.partner);
    return r ? r.name : '';
  }

  function nameOf(list, id) {
    const r = D.byId(list, id);
    return r ? r.name : '';
  }

  function statusChip(id) {
    const s = D.byId(D.statuses, id) || D.statuses[0];
    return '<span class="chip ' + s.cls + '">' + esc(s.name) + '</span>';
  }

  /* --- створення документа ------------------------------------------------ */

  function newDoc() {
    return {
      id: '', number: 'ПСТ-' + String(state.seq).padStart(8, '0'), date: today(),
      org: 'org-1', internal: false, partner: '', contract: '', warehouse: 'wh-1',
      priceType: 'pt-1', currency: 'cur-1', shipDate: plusDays(today(), 1),
      status: 'draft', delivery: false, address: '', department: 'dep-1',
      manager: '', user: 'usr-1', vatIncluded: false, comment: '', commentInvoice: '',
      extId: '', extNumber: '', extDate: '', goods: [], tare: [], isNew: true
    };
  }

  function cloneDoc(o) {
    const c = JSON.parse(JSON.stringify(o));
    c.goods = (o.goods || []).map(r => ({ nom: r.nom, qty: r.qty, price: r.price, vat: r.vat }));
    c.tare = (o.tare || []).map(r => ({ nom: r.nom, qty: r.qty }));
    c.isNew = false;
    return c;
  }

  /* ========================================================================
     ЖУРНАЛ
     ======================================================================== */

  /** Межі періоду для швидкого пресета. */
  function presetRange(id) {
    const t = today();
    if (id === 'today') return { from: t, to: t };
    if (id === 'w') return { from: plusDays(t, -6), to: t };
    if (id === 'm') return { from: plusDays(t, -29), to: t };
    return { from: '', to: '' };
  }

  const SORTS = {
    number:   o => o.number,
    date:     o => o.date + o.number,
    receiver: o => receiverName(o),
    ship:     o => o.shipDate + o.number,
    weight:   o => docTotals(o).weight,
    total:    o => docTotals(o).total,
    status:   o => ['draft', 'ready', 'shipped'].indexOf(o.status)
  };

  function filteredOrders() {
    const q = listF.q.trim().toLowerCase();
    return orders.filter(o => {
      if (listF.status !== 'all' && o.status !== listF.status) return false;
      if (listF.warehouse && o.warehouse !== listF.warehouse) return false;
      if (listF.user && o.user !== listF.user) return false;
      if (listF.from && o.date < listF.from) return false;
      if (listF.to && o.date > listF.to) return false;
      if (!q) return true;
      return (o.number + ' ' + receiverName(o) + ' ' + (o.comment || '') + ' ' +
        (o.extNumber || '')).toLowerCase().includes(q);
    });
  }

  function sortOrders(rows) {
    const get = SORTS[listSort.key] || SORTS.date;
    return rows.slice().sort((a, b) => {
      const x = get(a), y = get(b);
      if (x === y) return 0;
      return (x > y ? 1 : -1) * listSort.dir;
    });
  }

  function th(label, key, extra) {
    const on = listSort.key === key;
    return '<th class="sortable ' + (extra || '') + '" data-sort="' + key + '"' +
      (on ? ' aria-sort="' + (listSort.dir > 0 ? 'ascending' : 'descending') + '"' : '') + '>' +
      esc(label) + '<span class="arr">' + (on ? (listSort.dir > 0 ? '↑' : '↓') : '↕') + '</span></th>';
  }

  function renderList() {
    const rows = sortOrders(filteredOrders());

    const counts = { all: orders.length };
    D.statuses.forEach(s => { counts[s.id] = orders.filter(o => o.status === s.id).length; });

    const chips = [{ id: 'all', name: 'Усі' }].concat(D.statuses).map(s =>
      '<button type="button" class="filter" data-filter="' + s.id + '" aria-pressed="' +
      (listF.status === s.id) + '">' + esc(s.name) +
      ' <span class="filter__n">' + counts[s.id] + '</span></button>'
    ).join('');

    const presets = [
      { id: 'all', name: 'Усе' }, { id: 'today', name: 'Сьогодні' },
      { id: 'w', name: '7 д' }, { id: 'm', name: '30 д' }
    ].map(p => '<button type="button" data-preset="' + p.id + '" aria-pressed="' +
      (listF.preset === p.id) + '">' + esc(p.name) + '</button>').join('');

    const sum = rows.reduce((a, o) => {
      const t = docTotals(o);
      a.weight += t.weight; a.total += t.total; return a;
    }, { weight: 0, total: 0 });

    const body = rows.map(o => {
      const t = docTotals(o);
      return '<tr class="is-click" data-open="' + o.id + '" data-st="' + o.status + '">' +
        '<td class="cardtitle">' +
          '<span class="strong nowrap">' + esc(o.number) + '</span>' +
          '<span class="only-sm"> <span class="muted">від ' + dateUA(o.date) + '</span></span>' +
          '<span class="only-sm only-sm--block"><span class="strong">' + esc(receiverName(o)) + '</span>' +
            (o.internal ? ' <span class="muted">· внутрішнє</span>' : '') +
            (o.extNumber ? ' <span class="muted">· вх. ' + esc(o.extNumber) + '</span>' : '') +
          '</span>' +
        '</td>' +
        '<td class="nowrap hide-sm" data-label="Дата">' + dateUA(o.date) + '</td>' +
        '<td class="hide-sm" data-label="Отримувач">' + esc(receiverName(o)) +
          (o.internal ? ' <span class="muted">· внутрішнє</span>' : '') +
          (o.extNumber ? '<br><span class="muted">вх. ' + esc(o.extNumber) + '</span>' : '') +
        '</td>' +
        '<td data-label="Склад">' + esc(nameOf(D.warehouses, o.warehouse)) + '</td>' +
        '<td class="nowrap" data-label="Відвантаження">' + dateUA(o.shipDate) +
          ' <span class="muted">' + (o.delivery ? '· доставка' : '· самовивіз') + '</span></td>' +
        '<td class="num" data-label="Вага, кг">' + qty(t.weight) + '</td>' +
        '<td class="num strong sumcell" data-label="Сума, ₴">' + money(t.total) + '</td>' +
        '<td data-label="Статус">' + statusChip(o.status) + '</td>' +
        '<td class="nowrap muted" data-label="Відповідальний">' + esc(nameOf(D.users, o.user)) + '</td>' +
      '</tr>';
    }).join('');

    root.innerHTML =
      '<div class="pagehead">' +
        '<div class="pagehead__text">' +
          '<h1>Замовлення на відвантаження</h1>' +
          '<p class="pagehead__sub">Журнал документів. Аналог форми списку документа ' +
          '<code>ПСТ_ЗаказПокупателя</code> у BAS Бухгалтерія КОРП.</p>' +
        '</div>' +
        '<div class="pagehead__act">' +
          '<button type="button" class="btn btn--primary" data-act="new">+ Створити</button>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="filterbar">' +
          '<div class="filters">' + chips + '</div>' +
          '<span class="fb-sep"></span>' +
          '<div class="presets">' + presets + '</div>' +
          '<input type="date" id="f-from" data-list="from" value="' + esc(listF.from) +
            '" aria-label="Дата з" title="Дата з">' +
          '<input type="date" id="f-to" data-list="to" value="' + esc(listF.to) +
            '" aria-label="Дата по" title="Дата по">' +
          '<span class="fb-sep"></span>' +
          '<select id="f-wh" data-list="warehouse" aria-label="Склад" title="Склад">' +
            '<option value="">усі склади</option>' +
            D.warehouses.map(w => '<option value="' + w.id + '"' +
              (listF.warehouse === w.id ? ' selected' : '') + '>' + esc(w.name) + '</option>').join('') +
          '</select>' +
          '<select id="f-user" data-list="user" aria-label="Відповідальний" title="Відповідальний">' +
            '<option value="">усі відп.</option>' +
            D.users.map(u => '<option value="' + u.id + '"' +
              (listF.user === u.id ? ' selected' : '') + '>' + esc(u.name) + '</option>').join('') +
          '</select>' +
          '<input type="text" id="q" class="fb-search" placeholder="Пошук…" value="' + esc(listF.q) + '">' +
          '<button type="button" class="btn btn--sm" data-act="reset-filters">Скинути</button>' +
        '</div>' +

        '<div class="listsum">' +
          '<span>Знайдено <b>' + nfInt.format(rows.length) + '</b> з ' + orders.length + '</span>' +
          '<span>Вага <b>' + qty(sum.weight) + '</b> кг</span>' +
          '<span>Сума <b>' + money(sum.total) + '</b> ₴</span>' +
        '</div>' +

        '<div class="card__body card__body--flush">' +
          (rows.length ?
            '<div class="tablewrap"><table class="grid grid--cards">' +
              '<thead><tr>' +
                th('Номер', 'number') + th('Дата', 'date') + th('Отримувач', 'receiver') +
                '<th>Склад</th>' + th('Відвантаження', 'ship') +
                th('Вага, кг', 'weight', 'num') + th('Сума, ₴', 'total', 'num') +
                th('Статус', 'status') + '<th>Відповідальний</th>' +
              '</tr></thead><tbody>' + body + '</tbody>' +
            '</table></div>'
          :
            '<div class="empty"><b>Нічого не знайдено</b>Змініть період, фільтри або пошуковий запит.</div>'
          ) +
        '</div>' +
      '</div>' +

      '<p class="muted">Рядок відкривається кліком. Дані демонстраційні й зберігаються лише до перезавантаження сторінки.</p>';
  }

  /* ========================================================================
     ФОРМА ДОКУМЕНТА
     ======================================================================== */

  function selectField(label, name, list, value, opts) {
    opts = opts || {};
    const empty = opts.empty ? '<option value="">' + esc(opts.empty) + '</option>' : '';
    const options = list.map(i =>
      '<option value="' + i.id + '"' + (i.id === value ? ' selected' : '') + '>' + esc(i.name) + '</option>'
    ).join('');
    return '<div class="field' + (opts.wide ? ' field--wide' : '') + '">' +
      '<label for="f-' + name + '">' + esc(label) +
      (opts.required ? ' <span class="field__req">*</span>' : '') + '</label>' +
      '<select id="f-' + name + '" data-field="' + name + '"' + (opts.disabled ? ' disabled' : '') + '>' +
      empty + options + '</select></div>';
  }

  function textField(label, name, value, opts) {
    opts = opts || {};
    return '<div class="field' + (opts.wide ? ' field--wide' : '') + '">' +
      '<label for="f-' + name + '">' + esc(label) + '</label>' +
      '<input type="' + (opts.type || 'text') + '" id="f-' + name + '" data-field="' + name +
      '" value="' + esc(value || '') + '"' + (opts.readonly ? ' readonly' : '') +
      (opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : '') + '></div>';
  }

  /** Перемикач-чіп: коротка назва у рядку, пояснення — у підказці. */
  function toggle(name, title, hint, checked) {
    return '<label class="tgl' + (checked ? ' is-on' : '') + '" title="' + esc(hint) + '">' +
      '<input type="checkbox" data-field="' + name + '"' + (checked ? ' checked' : '') + '>' +
      '<span>' + esc(title) + '</span></label>';
  }

  function goodsRows(doc) {
    if (!doc.goods.length) {
      return '<tr class="emptyrow"><td colspan="9"><div class="empty"><b>Товарів ще немає</b>' +
        'Натисніть «Підбір товарів», щоб вибрати зі списку із залишками, ' +
        'або введіть назву в полі швидкого додавання.</div></td></tr>';
    }
    return doc.goods.map((r, i) => {
      const n = nom(r.nom) || { name: '?', unit: '', code: '' };
      const c = rowCalc(r, doc.vatIncluded);
      const over = (Number(r.qty) || 0) > freeOf(r.nom);
      return '<tr data-row="' + i + '">' +
        '<td class="rowno">' + (i + 1) + '</td>' +
        '<td class="cardtitle"><span class="strong">' + esc(n.name) + '</span><br>' +
            '<span class="muted">' + esc(n.code) + '</span></td>' +
        '<td class="num" data-label="Кількість, ' + esc(n.unit) + '">' +
            '<input class="cellinput' + (over ? ' is-over' : '') + '" data-cell="qty" data-row="' + i +
            '" inputmode="decimal" value="' + qty(r.qty) + '" aria-label="Кількість"' +
            (over ? ' title="Більше, ніж доступно на складі"' : '') + '></td>' +
        '<td class="muted nowrap hide-sm">' + esc(n.unit) + '</td>' +
        '<td class="num pricecell" data-label="Ціна"><input class="cellinput" data-cell="price" data-row="' + i +
            '" inputmode="decimal" value="' + money(r.price) + '" aria-label="Ціна"></td>' +
        '<td class="num strong sumcell" data-label="Сума">' + money(c.sum) + '</td>' +
        '<td class="num muted" data-label="Ставка ПДВ">' + c.rate + '%</td>' +
        '<td class="num" data-label="Сума ПДВ">' + money(c.vat) + '</td>' +
        '<td class="cardact"><button type="button" class="rowdel" data-del="' + i +
            '" title="Вилучити рядок" aria-label="Вилучити рядок">×' +
            '<span class="rowdel__t">Вилучити рядок</span></button></td>' +
      '</tr>';
    }).join('');
  }

  function tareRows(doc) {
    if (!doc.tare.length) {
      return '<tr class="emptyrow"><td colspan="5"><div class="empty"><b>Зворотної тари немає</b>' +
        'Додайте ящики або піддони, якщо вони повертаються.</div></td></tr>';
    }
    return doc.tare.map((r, i) => {
      const n = nom(r.nom) || { name: '?', unit: '', code: '' };
      return '<tr data-trow="' + i + '">' +
        '<td class="rowno">' + (i + 1) + '</td>' +
        '<td class="cardtitle"><span class="strong">' + esc(n.name) + '</span><br>' +
            '<span class="muted">' + esc(n.code) + '</span></td>' +
        '<td class="num" data-label="Кількість, ' + esc(n.unit) + '">' +
            '<input class="cellinput" data-tcell="qty" data-trow="' + i +
            '" inputmode="decimal" value="' + qty(r.qty) + '" aria-label="Кількість"></td>' +
        '<td class="muted nowrap hide-sm">' + esc(n.unit) + '</td>' +
        '<td class="cardact"><button type="button" class="rowdel" data-tdel="' + i +
            '" title="Вилучити рядок" aria-label="Вилучити рядок">×' +
            '<span class="rowdel__t">Вилучити рядок</span></button></td>' +
      '</tr>';
    }).join('');
  }

  function docbar(doc) {
    return '<div class="docbar" data-st="' + doc.status + '">' +
      '<button type="button" class="btn btn--sm btn--ghost docbar__back" data-act="back">← Журнал</button>' +
      '<div class="docbar__main">' +
        '<h1>' + esc(doc.number) +
          ' <span class="docbar__date">від ' + dateUA(doc.date) +
          (doc.isNew ? ' · новий, ще не записаний' : '') + '</span></h1>' +
      '</div>' +
      '<div class="seg" role="group" aria-label="Статус замовлення">' +
        D.statuses.map(s => '<button type="button" data-status="' + s.id + '" aria-pressed="' +
          (doc.status === s.id) + '">' + esc(s.name) + '</button>').join('') +
      '</div>' +
      '<button type="button" class="btn btn--sm" data-act="print">Друк</button>' +
    '</div>';
  }

  function renderForm() {
    const doc = state.doc;
    const partner = doc.internal ? null : D.byId(D.partners, doc.partner);
    const contracts = partner ? partner.contracts : [];
    const addresses = partner ? partner.addresses : [];

    root.innerHTML =
      docbar(doc) +

      // Шапка: поля зібрані у смислові групи, а не вишикувані в один довгий ряд.
      '<div class="card card--head">' +
        '<div class="card__body">' +
          '<div class="hgrid">' +

            '<div class="hgroup">' +
              '<span class="hgroup__cap">Від кого</span>' +
              '<div class="fields fields--dense">' +
                selectField('Організація', 'org', D.organizations, doc.org) +
                selectField('Підрозділ', 'department', D.departments, doc.department,
                  { empty: '— не вибрано —' }) +
              '</div>' +
            '</div>' +

            '<div class="hgroup">' +
              '<span class="hgroup__cap">' + (doc.internal ? 'Куди' : 'Кому') + '</span>' +
              '<div class="fields fields--dense">' +
                '<div class="field field--wide picker" id="pick-receiver">' +
                  '<label class="field__label" for="receiver-q">' +
                    (doc.internal ? 'Склад-отримувач' : 'Отримувач') +
                    ' <span class="field__req">*</span></label>' +
                  '<div class="picker__field">' +
                    '<input type="text" id="receiver-q" autocomplete="off" ' +
                      'placeholder="Назва або ЄДРПОУ…" value="' + esc(receiverName(doc)) + '">' +
                  '</div>' +
                  '<ul class="picker__list" id="receiver-list" hidden></ul>' +
                '</div>' +
                (doc.internal ? '' :
                  selectField('Договір', 'contract', contracts, doc.contract,
                    { empty: contracts.length ? '— не вибрано —' : 'спочатку отримувача',
                      required: true, disabled: !contracts.length, wide: true })) +
              '</div>' +
            '</div>' +

            '<div class="hgroup">' +
              '<span class="hgroup__cap">Відвантаження</span>' +
              '<div class="fields fields--dense">' +
                selectField('Склад', 'warehouse', D.warehouses, doc.warehouse, { required: true }) +
                textField('Дата', 'shipDate', doc.shipDate, { type: 'date' }) +
                (doc.delivery ?
                  selectField('Адреса доставки', 'address', addresses, doc.address,
                    { empty: addresses.length ? '— не вибрано —' : 'адрес немає',
                      disabled: !addresses.length, wide: true }) : '') +
              '</div>' +
            '</div>' +

            '<div class="hgroup">' +
              '<span class="hgroup__cap">Ціни</span>' +
              '<div class="fields fields--dense">' +
                selectField('Тип цін', 'priceType', D.priceTypes, doc.priceType) +
                selectField('Валюта', 'currency', D.currencies, doc.currency) +
              '</div>' +
            '</div>' +

          '</div>' +

          '<div class="toggles">' +
            toggle('internal', 'Внутрішнє замовлення',
              'Отримувач — власний склад, договір не потрібен', doc.internal) +
            toggle('delivery', 'Доставка нашим транспортом',
              'Відкриває адресу доставки й маршрутний лист', doc.delivery) +
            toggle('vatIncluded', 'Сума включає ПДВ',
              'Ціни вводяться з ПДВ, податок виділяється з суми', doc.vatIncluded) +
          '</div>' +
        '</div>' +
      '</div>' +

      // Табличні частини й решта реквізитів — закладками, як сторінки форми в 1С.
      '<div class="card card--tabs">' +
        '<div class="tabs" role="tablist">' +
          tabBtn('goods', 'Товари', doc.goods.length) +
          tabBtn('tare', 'Зворотна тара', doc.tare.length) +
          tabBtn('extra', 'Додатково', 0) +
          (state.tab === 'goods' ?
            '<span class="tabs__hint">залишки — у вікні підбору, склад «' +
              esc(nameOf(D.warehouses, doc.warehouse)) + '»</span>' : '') +
        '</div>' +
        tabPanel(doc) +
      '</div>' +

      totalsBar(doc);
  }

  /** Оновлює лічильник на закладці без перемальовування всієї форми. */
  function retitleTab(id, label, n) {
    const b = document.querySelector('[data-tab="' + id + '"]');
    if (!b) return;
    b.innerHTML = esc(label) + (n ? '<span class="tab__n">' + nfInt.format(n) + '</span>' : '');
  }

  function tabBtn(id, label, n) {
    return '<button type="button" class="tab" role="tab" data-tab="' + id + '" aria-selected="' +
      (state.tab === id) + '">' + esc(label) +
      (n ? '<span class="tab__n">' + nfInt.format(n) + '</span>' : '') + '</button>';
  }

  function tabPanel(doc) {
    if (state.tab === 'tare') {
      return '<div class="card__body">' +
          '<div class="toolbar">' +
            '<button type="button" class="btn" data-act="select-tare">Підбір тари</button>' +
            '<div class="picker" id="pick-tare">' +
              '<div class="picker__field">' +
                '<input type="text" id="tare-q" autocomplete="off" ' +
                  'placeholder="Швидке додавання: ящик, піддон…">' +
              '</div>' +
              '<ul class="picker__list" id="tare-list" hidden></ul>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="card__body card__body--flush">' +
          '<div class="tablewrap"><table class="grid grid--cards">' +
            '<thead><tr><th class="rowno">#</th><th>Номенклатура</th>' +
              '<th class="num">Кількість</th><th>Од.</th><th></th></tr></thead>' +
            '<tbody id="tare">' + tareRows(doc) + '</tbody>' +
          '</table></div>' +
        '</div>';
    }

    if (state.tab === 'extra') {
      return '<div class="card__body">' +
          '<div class="fields fields--dense">' +
            selectField('Менеджер', 'manager', D.managers, doc.manager, { empty: '— не вибрано —' }) +
            selectField('Відповідальний', 'user', D.users, doc.user) +
            textField('Вхідний номер (зовнішня система)', 'extNumber', doc.extNumber,
              { placeholder: 'номер з EDI або сайту' }) +
            textField('Дата зовнішнього документа', 'extDate', doc.extDate, { placeholder: 'дд.мм.рррр' }) +
            textField('Вивести в видатковій', 'commentInvoice', doc.commentInvoice,
              { placeholder: 'текст, що друкується в накладній', wide: true }) +
          '</div>' +
          '<div class="field field--wide" style="margin-top:.7rem">' +
            '<label for="f-comment">Коментар</label>' +
            '<textarea id="f-comment" data-field="comment" ' +
              'placeholder="Внутрішня примітка — у друковані форми не потрапляє">' +
              esc(doc.comment) + '</textarea>' +
          '</div>' +
        '</div>';
    }

    return '<div class="card__body">' +
        '<div class="toolbar">' +
          '<button type="button" class="btn btn--primary" data-act="select-goods">Підбір товарів</button>' +
          '<div class="picker" id="pick-nom">' +
            '<div class="picker__field">' +
              '<input type="text" id="nom-q" autocomplete="off" ' +
                'placeholder="Швидке додавання: назва або код…">' +
            '</div>' +
            '<ul class="picker__list" id="nom-list" hidden></ul>' +
          '</div>' +
          (doc.goods.length ?
            '<button type="button" class="btn btn--ghost" data-act="reprice">Перезаповнити ціни</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="card__body card__body--flush">' +
        '<div class="tablewrap"><table class="grid grid--cards">' +
          '<thead><tr>' +
            '<th class="rowno">#</th><th>Номенклатура</th>' +
            '<th class="num">Кількість</th><th>Од.</th><th class="num">Ціна</th>' +
            '<th class="num">Сума</th><th class="num">ПДВ</th><th class="num">Сума ПДВ</th><th></th>' +
          '</tr></thead><tbody id="goods">' + goodsRows(doc) + '</tbody>' +
        '</table></div>' +
      '</div>';
  }

  function totalsBar(doc) {
    const t = docTotals(doc);
    return '<div class="totals"><div class="totals__in">' +
      '<div class="totals__item totals__item--min"><dt>Позицій</dt><dd>' + nfInt.format(t.lines) + '</dd></div>' +
      '<div class="totals__item totals__item--w"><dt>Вага, кг</dt><dd>' + qty(t.weight) + '</dd></div>' +
      '<div class="totals__item totals__item--min"><dt>Тара, од.</dt><dd>' + nfInt.format(t.tareQty) + '</dd></div>' +
      (t.over ? '<div class="totals__item totals__item--min totals__item--over"><dt>Понад залишок</dt>' +
        '<dd style="color:var(--danger)">' + t.over + '</dd></div>' : '') +
      '<div class="totals__item totals__item--vat"><dt>у т. ч. ПДВ</dt><dd>' + money(t.vat) + '</dd></div>' +
      '<div class="totals__item totals__item--sum"><dt>Всього, ₴</dt><dd>' + money(t.total) + '</dd></div>' +
      '<div class="totals__act">' +
        '<button type="button" class="btn" data-act="save">Записати</button>' +
        '<button type="button" class="btn btn--primary" data-act="post">Провести і закрити</button>' +
      '</div>' +
    '</div></div>';
  }

  /** Перемальовує таблиці й підсумки, не чіпаючи полів шапки. */
  function refreshGoods() {
    const doc = state.doc;
    const tb = document.getElementById('goods');
    if (tb) tb.innerHTML = goodsRows(doc);
    const tt = document.getElementById('tare');
    if (tt) tt.innerHTML = tareRows(doc);
    const bar = document.querySelector('.totals');
    if (bar) bar.outerHTML = totalsBar(doc);
    retitleTab('goods', 'Товари', doc.goods.length);
    retitleTab('tare', 'Зворотна тара', doc.tare.length);
  }

  /* --- пошук із підказками ------------------------------------------------ */

  const pickers = {};

  function setupPicker(cfg) {
    const input = document.getElementById(cfg.input);
    const list = document.getElementById(cfg.list);
    if (!input || !list) return;
    const p = { input, list, items: [], cursor: -1, cfg };
    pickers[cfg.input] = p;

    input.addEventListener('input', () => openSuggest(p, input.value));
    // На фокус список розгортаємо лише тоді, коли в полі вже щось є:
    // інакше після введення кількості він щоразу накривав би таблицю.
    input.addEventListener('focus', () => { if (input.value.trim()) openSuggest(p, input.value); });
    input.addEventListener('blur', () => setTimeout(() => hideSuggest(p), 140));
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (list.hidden) openSuggest(p, input.value);
        moveSuggest(p, e.key === 'ArrowDown' ? 1 : -1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!list.hidden && p.items.length) {
          hideSuggest(p);
          p.cfg.pick(p.items[Math.max(p.cursor, 0)], input);
        }
      } else if (e.key === 'Escape') {
        hideSuggest(p);
      }
    });
    list.addEventListener('mousedown', e => {
      const li = e.target.closest('[data-pick]');
      if (!li) return;
      e.preventDefault();
      const item = p.items.find(i => i.id === li.getAttribute('data-pick'));
      if (item) { hideSuggest(p); p.cfg.pick(item, input); }
    });
  }

  function openSuggest(p, text) {
    const q = (text || '').trim().toLowerCase();
    p.items = p.cfg.source().filter(i => {
      if (!q) return true;
      return (i.name + ' ' + (i.code || '') + ' ' + (i.edrpou || '')).toLowerCase().includes(q);
    }).slice(0, 40);
    p.cursor = p.items.length ? 0 : -1;
    drawSuggest(p);
    p.list.hidden = false;
  }

  function drawSuggest(p) {
    if (!p.items.length) {
      p.list.innerHTML = '<li class="picker__none">Нічого не знайдено</li>';
      return;
    }
    p.list.innerHTML = p.items.map((i, k) =>
      '<li class="picker__opt' + (k === p.cursor ? ' is-on' : '') + '" data-pick="' + i.id + '">' +
        '<b>' + esc(i.name) + '</b>' +
        '<small>' + esc(p.cfg.note ? p.cfg.note(i) : (i.code || '')) + '</small>' +
      '</li>'
    ).join('');
  }

  function moveSuggest(p, d) {
    if (!p.items.length) return;
    p.cursor = (p.cursor + d + p.items.length) % p.items.length;
    drawSuggest(p);
    const on = p.list.querySelector('.is-on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }

  function hideSuggest(p) { p.list.hidden = true; }

  function bindFormPickers() {
    const doc = state.doc;

    setupPicker({
      input: 'receiver-q', list: 'receiver-list',
      source: () => (doc.internal ? D.warehouses : D.partners),
      note: i => i.edrpou ? 'ЄДРПОУ ' + i.edrpou : 'склад',
      pick: (item, input) => {
        doc.partner = item.id;
        input.value = item.name;
        if (!doc.internal) {
          const p = D.byId(D.partners, item.id);
          doc.contract = p.contracts.length ? p.contracts[0].id : '';
          doc.address = p.addresses.length ? p.addresses[0].id : '';
          if (p.priceType && p.priceType !== doc.priceType) {
            doc.priceType = p.priceType;
            repriceAll(true);
          }
          const c = D.byId(p.contracts, doc.contract);
          if (c) doc.shipDate = plusDays(doc.date, Math.min(c.days, 7));
        }
        state.dirty = true;
        renderFormKeepScroll();
      }
    });

    setupPicker({
      input: 'nom-q', list: 'nom-list',
      source: () => D.nomenclature.filter(n => !n.tare),
      note: i => 'зал. ' + qty(D.rest(i.id, doc.warehouse).free) + ' ' + i.unit +
        ' · ' + money(priceFor(i.id, doc.priceType)) + ' ₴',
      pick: (item, input) => {
        addGood(item.id, 1, true);
        input.value = '';
        refreshGoods();
        const last = document.querySelector('#goods tr:last-child [data-cell="qty"]');
        if (last) { last.focus(); last.select(); }
      }
    });

    setupPicker({
      input: 'tare-q', list: 'tare-list',
      source: () => D.nomenclature.filter(n => n.tare),
      note: i => 'зал. ' + qty(D.rest(i.id, doc.warehouse).free) + ' ' + i.unit,
      pick: (item, input) => {
        const exist = doc.tare.find(r => r.nom === item.id);
        if (exist) exist.qty = round((Number(exist.qty) || 0) + 1, 3);
        else doc.tare.push({ nom: item.id, qty: 1 });
        input.value = '';
        state.dirty = true;
        refreshGoods();
      }
    });
  }

  /** Додає товар у документ або збільшує кількість наявного рядка. */
  function addGood(nomId, amount, warn, price) {
    const doc = state.doc;
    const item = nom(nomId);
    const p = price == null ? priceFor(nomId, doc.priceType) : price;
    const exist = doc.goods.find(r => r.nom === nomId);
    if (exist) {
      exist.qty = round((Number(exist.qty) || 0) + amount, 3);
      if (price != null) exist.price = p;
      if (warn) toast('«' + item.name + '» уже в документі — кількість збільшено.', 'warn');
    } else {
      doc.goods.push({ nom: nomId, qty: amount, price: p, vat: item.vat });
    }
    state.dirty = true;
  }

  function repriceAll(silent) {
    const doc = state.doc;
    let n = 0;
    doc.goods.forEach(r => {
      const p = priceFor(r.nom, doc.priceType);
      if (p !== r.price) { r.price = p; n++; }
    });
    if (!silent) {
      toast(n ? 'Ціни перезаповнено за типом «' + nameOf(D.priceTypes, doc.priceType) + '»: ' + n + ' ряд.'
              : 'Ціни вже відповідають типу «' + nameOf(D.priceTypes, doc.priceType) + '».', n ? 'ok' : null);
    }
    return n;
  }

  /* ========================================================================
     ДІАЛОГ ПІДБОРУ (аналог ФормаПодбора)
     ======================================================================== */

  function openSelect(mode) {
    sel.open = true;
    sel.mode = mode;
    sel.q = '';
    sel.onlyFree = true;
    sel.draft = {};
    sel.added = { lines: 0, weight: 0, sum: 0 };
    document.body.classList.add('is-locked');
    modalRoot.hidden = false;
    renderSelect();
    const f = document.getElementById('sel-q');
    if (f) f.focus();
  }

  function closeSelect() {
    sel.open = false;
    modalRoot.hidden = true;
    modalRoot.innerHTML = '';
    document.body.classList.remove('is-locked');
  }

  function selSource() {
    return D.nomenclature.filter(n => (sel.mode === 'tare' ? !!n.tare : !n.tare));
  }

  function selRows() {
    const doc = state.doc;
    const q = sel.q.trim().toLowerCase();
    return selSource().filter(n => {
      if (q && !(n.name + ' ' + n.code).toLowerCase().includes(q)) return false;
      if (sel.onlyFree && D.rest(n.id, doc.warehouse).free <= 0) return false;
      return true;
    });
  }

  function selBodyHTML() {
    const doc = state.doc;
    const rows = selRows();
    const cols = sel.mode === 'tare' ? 7 : 8;
    if (!rows.length) {
      return '<tr class="emptyrow"><td colspan="' + cols + '"><div class="empty"><b>Нічого не знайдено</b>' +
        'Спробуйте інший запит або зніміть галочку «лише з залишком».</div></td></tr>';
    }
    return rows.map(n => {
      const r = D.rest(n.id, doc.warehouse);
      const inDoc = (sel.mode === 'tare' ? doc.tare : doc.goods).find(g => g.nom === n.id);
      const d = sel.draft[n.id] || {};
      const q = parseNum(d.qty);
      const over = q > r.free;
      const price = d.price != null ? d.price : priceFor(n.id, doc.priceType);
      const cls = r.free <= 0 ? 'bal--none' : r.free < r.qty * .25 ? 'bal--low' : 'bal--ok';
      return '<tr data-nom="' + n.id + '"' + (inDoc ? ' class="inbasket"' : '') + '>' +
        '<td class="cardtitle"><span class="strong">' + esc(n.name) + '</span><br>' +
            '<span class="muted">' + esc(n.code) +
            '<span class="only-sm"> · ' + esc(n.unit) + '</span></span>' +
            (inDoc ? ' <span class="indoc">· у документі ' + qty(inDoc.qty) + '</span>' : '') + '</td>' +
        '<td class="muted nowrap hide-sm">' + esc(n.unit) + '</td>' +
        '<td class="num" data-label="Залишок">' + qty(r.qty) + '</td>' +
        '<td class="num muted" data-label="Резерв">' + qty(r.reserved) + '</td>' +
        '<td class="num" data-label="Доступно"><span class="bal ' + cls + '">' + qty(r.free) + '</span></td>' +
        (sel.mode === 'tare' ? '' :
          '<td class="num" data-label="Ціна, ₴">' +
            '<input class="qtycell pricein" data-price="' + n.id + '" inputmode="decimal" value="' +
            money(price) + '" aria-label="Ціна"></td>') +
        '<td class="num" data-label="Кількість, ' + esc(n.unit) + '">' +
            '<input class="qtycell' + (over ? ' is-over' : '') + '" data-take="' + n.id +
            '" inputmode="decimal" value="' + (d.qty == null ? '' : d.qty) +
            '" placeholder="0,000" aria-label="Кількість"></td>' +
        '<td class="cardact"><button type="button" class="btn btn--sm btn--primary" data-add="' + n.id +
            '" title="Додати в документ">+ Додати</button></td>' +
      '</tr>';
    }).join('');
  }

  function selFootHTML() {
    const a = sel.added;
    return '<div class="modal__sum">' +
        '<div class="totals__item"><dt>Додано в документ</dt><dd>' + nfInt.format(a.lines) + '</dd></div>' +
        '<div class="totals__item"><dt>Вага, кг</dt><dd>' + qty(a.weight) + '</dd></div>' +
        (sel.mode === 'tare' ? '' :
          '<div class="totals__item"><dt>Сума без ПДВ, ₴</dt><dd>' + money(a.sum) + '</dd></div>') +
      '</div>' +
      '<div class="modal__act">' +
        '<button type="button" class="btn btn--primary" data-sel="cancel">Готово</button>' +
      '</div>';
  }

  /** Додає один рядок у документ одразу, з уведеною кількістю і ціною. */
  function addFromSelect(id) {
    const doc = state.doc;
    const n = nom(id);
    const d = sel.draft[id] || {};
    const q = round(parseNum(d.qty), 3);
    if (!(q > 0)) {
      toast('Вкажіть кількість для «' + n.name + '».', 'warn');
      const f = document.querySelector('[data-take="' + id + '"]');
      if (f) f.focus();
      return;
    }
    const price = sel.mode === 'tare' ? 0
      : round(d.price != null ? d.price : priceFor(id, doc.priceType), 2);

    if (sel.mode === 'tare') {
      const exist = doc.tare.find(r => r.nom === id);
      if (exist) exist.qty = round(exist.qty + q, 3);
      else doc.tare.push({ nom: id, qty: q });
    } else {
      addGood(id, q, false, price);
    }

    sel.added.lines++;
    if (n.unit === 'кг') sel.added.weight = round(sel.added.weight + q, 3);
    sel.added.sum = round(sel.added.sum + q * price, 2);
    sel.draft[id] = { qty: '', price: price };
    state.dirty = true;

    refreshSelBody();
    refreshGoods();
    toast('«' + n.name + '» — ' + qty(q) + ' ' + n.unit + ' у документі.', 'ok');
    const f = document.querySelector('[data-take="' + id + '"]');
    if (f) f.focus();
  }

  function renderSelect() {
    const doc = state.doc;
    modalRoot.innerHTML =
      '<div class="modal__box" role="dialog" aria-modal="true" aria-label="Підбір номенклатури">' +
        '<div class="modal__head">' + icon('grid', 'd') +
          '<h2>' + (sel.mode === 'tare' ? 'Підбір зворотної тари' : 'Підбір товарів') + '</h2>' +
          '<span class="card__hint">кількість + Enter — рядок одразу в документі</span>' +
          '<span class="card__hint">склад «' + esc(nameOf(D.warehouses, doc.warehouse)) + '»' +
            (sel.mode === 'tare' ? '' : ' · ціни «' + esc(nameOf(D.priceTypes, doc.priceType)) + '»') +
          '</span>' +
          '<button type="button" class="btn btn--sm modal__close" data-sel="cancel">Закрити</button>' +
        '</div>' +
        '<div class="modal__tools">' +
          '<div style="flex:1 1 18rem;min-width:12rem">' +
            '<input type="text" id="sel-q" placeholder="Пошук за назвою або кодом…" value="' + esc(sel.q) + '">' +
          '</div>' +
          '<label class="switch"><input type="checkbox" id="sel-free"' +
            (sel.onlyFree ? ' checked' : '') + '> лише з доступним залишком</label>' +
        '</div>' +
        '<div class="modal__body"><table class="grid grid--cards">' +
          '<thead><tr>' +
            '<th>Номенклатура</th><th>Од.</th><th class="num">Залишок</th>' +
            '<th class="num">Резерв</th><th class="num">Доступно</th>' +
            (sel.mode === 'tare' ? '' : '<th class="num">Ціна</th>') +
            '<th class="num">Кількість</th><th></th>' +
          '</tr></thead><tbody id="sel-body">' + selBodyHTML() + '</tbody>' +
        '</table></div>' +
        '<div class="modal__foot" id="sel-foot">' + selFootHTML() + '</div>' +
      '</div>';
  }

  function refreshSelBody() {
    const b = document.getElementById('sel-body');
    if (b) b.innerHTML = selBodyHTML();
    refreshSelFoot();
  }

  function refreshSelFoot() {
    const f = document.getElementById('sel-foot');
    if (f) f.innerHTML = selFootHTML();
  }

  function closeSelectDone() {
    const n = sel.added.lines;
    closeSelect();
    renderFormKeepScroll();
    if (n) toast('Додано позицій: ' + n + '.', 'ok');
  }

  modalRoot.addEventListener('click', e => {
    const add = e.target.closest('[data-add]');
    if (add) return addFromSelect(add.getAttribute('data-add'));

    const b = e.target.closest('[data-sel]');
    if (b && b.getAttribute('data-sel') === 'cancel') return closeSelectDone();

    if (e.target === modalRoot) return closeSelectDone();

    // клік по рядку ставить курсор у кількість — одразу можна вводити
    const tr = e.target.closest('tr[data-nom]');
    if (tr && !e.target.closest('input, button')) {
      const f = tr.querySelector('[data-take]');
      if (f) { f.focus(); f.select(); }
    }
  });

  modalRoot.addEventListener('input', e => {
    if (e.target.id === 'sel-q') { sel.q = e.target.value; return refreshSelBody(); }

    const take = e.target.getAttribute('data-take');
    if (take) {
      const d = sel.draft[take] || (sel.draft[take] = {});
      d.qty = e.target.value;
      e.target.classList.toggle('is-over',
        parseNum(e.target.value) > D.rest(take, state.doc.warehouse).free);
      return;
    }

    const pid = e.target.getAttribute('data-price');
    if (pid) {
      const d = sel.draft[pid] || (sel.draft[pid] = {});
      d.price = round(parseNum(e.target.value), 2);
    }
  });

  modalRoot.addEventListener('change', e => {
    if (e.target.id === 'sel-free') { sel.onlyFree = e.target.checked; refreshSelBody(); }
  });

  document.addEventListener('keydown', e => {
    if (!sel.open) return;
    if (e.key === 'Escape') { e.preventDefault(); return closeSelectDone(); }
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('qtycell')) {
      e.preventDefault();
      const row = e.target.closest('tr[data-nom]');
      if (row) addFromSelect(row.getAttribute('data-nom'));
    }
  });

  /* --- збереження --------------------------------------------------------- */

  function validate() {
    const doc = state.doc;
    if (!doc.partner) return 'Не вибрано отримувача.';
    if (!doc.internal && !doc.contract) return 'Для зовнішнього замовлення потрібен договір.';
    if (!doc.goods.length) return 'У документі немає жодного товару.';
    const bad = doc.goods.find(r => !(Number(r.qty) > 0));
    if (bad) return 'Кількість у рядку «' + (nom(bad.nom) || {}).name + '» має бути більшою за нуль.';
    return '';
  }

  function saveDoc(andClose) {
    const err = validate();
    if (err) { toast(err, 'warn'); return false; }
    const doc = state.doc;
    const t = docTotals(doc);
    if (t.over) toast('Рядків понад доступний залишок: ' + t.over + '. У прототипі це не блокує запис.', 'warn');
    if (doc.isNew) {
      doc.id = 'ord-' + state.seq;
      doc.isNew = false;
      state.seq++;
      D.nextNumber = state.seq;
      orders.unshift(cloneDoc(doc));
      toast('Замовлення ' + doc.number + ' записано.', 'ok');
    } else {
      const i = orders.findIndex(o => o.id === doc.id);
      if (i >= 0) orders[i] = cloneDoc(doc);
      toast('Зміни в ' + doc.number + ' записано.', 'ok');
    }
    state.dirty = false;
    if (andClose) go('#list');
    else renderFormKeepScroll();
    return true;
  }

  function renderFormKeepScroll() {
    const y = window.scrollY;
    renderForm();
    bindFormPickers();
    window.scrollTo(0, y);
  }

  /* --- події форми й журналу ---------------------------------------------- */

  root.addEventListener('click', e => {
    const st = e.target.closest('[data-status]');
    if (st && state.doc) {
      state.doc.status = st.getAttribute('data-status');
      state.dirty = true;
      return renderFormKeepScroll();
    }

    const tb = e.target.closest('[data-tab]');
    if (tb && state.doc) {
      state.tab = tb.getAttribute('data-tab');
      return renderFormKeepScroll();
    }

    const act = e.target.closest('[data-act]');
    if (act) {
      const a = act.getAttribute('data-act');
      if (a === 'new') return go('#new');
      if (a === 'back') return leaveForm();
      if (a === 'save') return saveDoc(false);
      if (a === 'post') return saveDoc(true);
      if (a === 'reprice') return (repriceAll(false), refreshGoods());
      if (a === 'select-goods') return openSelect('goods');
      if (a === 'select-tare') return openSelect('tare');
      if (a === 'print') return toast('Друковані форми «Замовлення покупця» і «Замовлення на перевезення» у прототипі не реалізовані.');
      if (a === 'reset-filters') {
        listF.status = 'all'; listF.q = ''; listF.preset = 'all';
        listF.from = ''; listF.to = ''; listF.warehouse = ''; listF.user = '';
        return renderList();
      }
    }

    const f = e.target.closest('[data-filter]');
    if (f) { listF.status = f.getAttribute('data-filter'); return renderList(); }

    const pr = e.target.closest('[data-preset]');
    if (pr) {
      listF.preset = pr.getAttribute('data-preset');
      const r = presetRange(listF.preset);
      listF.from = r.from; listF.to = r.to;
      return renderList();
    }

    const so = e.target.closest('[data-sort]');
    if (so) {
      const key = so.getAttribute('data-sort');
      if (listSort.key === key) listSort.dir = -listSort.dir;
      else { listSort.key = key; listSort.dir = key === 'date' || key === 'ship' ? -1 : 1; }
      return renderList();
    }

    const open = e.target.closest('[data-open]');
    if (open) return go('#' + open.getAttribute('data-open'));

    const del = e.target.closest('[data-del]');
    if (del) {
      state.doc.goods.splice(Number(del.getAttribute('data-del')), 1);
      state.dirty = true;
      return refreshGoods();
    }
    const tdel = e.target.closest('[data-tdel]');
    if (tdel) {
      state.doc.tare.splice(Number(tdel.getAttribute('data-tdel')), 1);
      state.dirty = true;
      return refreshGoods();
    }
  });

  root.addEventListener('input', e => {
    if (e.target.id === 'q') {
      listF.q = e.target.value;
      renderList();
      const f = document.getElementById('q');
      if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
      return;
    }
  });

  root.addEventListener('change', e => {
    const lf = e.target.getAttribute('data-list');
    if (lf) {
      listF[lf] = e.target.value;
      if (lf === 'from' || lf === 'to') listF.preset = 'custom';
      return renderList();
    }

    const name = e.target.getAttribute('data-field');
    if (name && state.doc) {
      const doc = state.doc;
      if (e.target.type === 'checkbox') {
        doc[name] = e.target.checked;
        if (name === 'internal') { doc.partner = ''; doc.contract = ''; doc.address = ''; }
      } else {
        doc[name] = e.target.value;
        if (name === 'priceType') repriceAll(false);
        if (name === 'contract') {
          const p = D.byId(D.partners, doc.partner);
          const c = p && D.byId(p.contracts, doc.contract);
          if (c) doc.shipDate = plusDays(doc.date, Math.min(c.days, 7));
        }
      }
      state.dirty = true;
      return renderFormKeepScroll();
    }

    const cell = e.target.getAttribute('data-cell');
    if (cell) {
      const i = Number(e.target.getAttribute('data-row'));
      const v = parseNum(e.target.value);
      state.doc.goods[i][cell] = cell === 'qty' ? round(v, 3) : round(v, 2);
      state.dirty = true;
      return refreshGoods();
    }
    const tcell = e.target.getAttribute('data-tcell');
    if (tcell) {
      const i = Number(e.target.getAttribute('data-trow'));
      state.doc.tare[i].qty = round(parseNum(e.target.value), 3);
      state.dirty = true;
      return refreshGoods();
    }
  });

  root.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('cellinput')) {
      e.preventDefault();
      e.target.blur();
      const q = document.getElementById('nom-q');
      if (q) q.focus();
    }
  });

  function leaveForm() {
    if (state.dirty && !confirm('Документ змінено. Вийти без запису?')) return;
    state.dirty = false;
    go('#list');
  }

  /* --- маршрутизація ------------------------------------------------------ */

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function route() {
    if (sel.open) closeSelect();
    const h = location.hash.replace(/^#/, '');

    if (h === 'new') {
      state.view = 'form';
      state.tab = 'goods';
      state.doc = newDoc();
      state.dirty = false;
      renderForm();
      bindFormPickers();
      const r = document.getElementById('receiver-q');
      if (r) r.focus();
      return;
    }

    const found = orders.find(o => o.id === h);
    if (found) {
      state.view = 'form';
      state.tab = 'goods';
      state.doc = cloneDoc(found);
      state.dirty = false;
      renderForm();
      bindFormPickers();
      return;
    }

    state.view = 'list';
    state.doc = null;
    renderList();
  }

  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', e => {
    if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
  });

  route();
})();
