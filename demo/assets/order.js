/* ==========================================================================
   Прототип: Замовлення на відвантаження (аналог ПСТ_ЗаказПокупателя).
   Два режими, як у 1С: журнал (ФормаСписка) і форма документа
   (ФормаДокумента). Дані живуть у пам’яті сторінки — перезавантаження
   повертає демо-набір.
   ========================================================================== */

(function () {
  'use strict';

  const D = window.DEMO;
  const root = document.getElementById('app');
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

  /** Дата у вигляді рррр-мм-дд за місцевим часом (не UTC — інакше ввечері
      документ датується вчорашнім днем). */
  function isoDate(d) {
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function today() {
    return isoDate(new Date());
  }

  function plusDays(iso, days) {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + days);
    return isoDate(d);
  }

  /* --- стан ------------------------------------------------------------- */

  const state = {
    view: 'list',
    filter: 'all',
    query: '',
    doc: null,      // модель відкритого документа
    dirty: false,
    seq: D.nextNumber
  };

  const orders = D.orders.slice();

  function toast(text, kind) {
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' toast--' + kind : '');
    el.textContent = text;
    toasts.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }

  /* --- розрахунки ------------------------------------------------------- */

  function nom(id) { return D.byId(D.nomenclature, id); }

  function priceFor(nomId, priceTypeId) {
    const n = nom(nomId);
    const pt = D.byId(D.priceTypes, priceTypeId);
    if (!n) return 0;
    return round(n.price * (pt ? pt.k : 1), 2);
  }

  /** Рядок таблиці «Товари»: сума, сума ПДВ, вага. */
  function rowCalc(row, vatIncluded) {
    const n = nom(row.nom) || { vat: 20, unit: '' };
    const rate = row.vat == null ? n.vat : row.vat;
    const sum = round((Number(row.qty) || 0) * (Number(row.price) || 0), 2);
    const vat = rate === 0 ? 0
      : vatIncluded ? round(sum * rate / (100 + rate), 2)
                    : round(sum * rate / 100, 2);
    return {
      rate,
      sum,
      vat,
      total: vatIncluded ? sum : round(sum + vat, 2),
      weight: n.unit === 'кг' ? (Number(row.qty) || 0) : 0
    };
  }

  function docTotals(doc) {
    let sum = 0, vat = 0, weight = 0;
    (doc.goods || []).forEach(r => {
      const c = rowCalc(r, doc.vatIncluded);
      sum += c.sum; vat += c.vat; weight += c.weight;
    });
    const tareQty = (doc.tare || []).reduce((a, r) => a + (Number(r.qty) || 0), 0);
    return {
      lines: (doc.goods || []).length,
      weight: round(weight, 3),
      sum: round(sum, 2),
      vat: round(vat, 2),
      total: round(doc.vatIncluded ? sum : sum + vat, 2),
      tareQty: round(tareQty, 3)
    };
  }

  function orderTotal(o) { return docTotals(o).total; }

  /* --- назви посилань --------------------------------------------------- */

  function receiverName(o) {
    const list = o.internal ? D.warehouses : D.partners;
    const r = D.byId(list, o.partner);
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

  /* --- створення нового документа --------------------------------------- */

  function newDoc() {
    return {
      id: '',
      number: 'ПСТ-' + String(state.seq).padStart(8, '0'),
      date: today(),
      org: 'org-1',
      internal: false,
      partner: '',
      contract: '',
      warehouse: 'wh-1',
      priceType: 'pt-1',
      currency: 'cur-1',
      shipDate: plusDays(today(), 1),
      status: 'draft',
      delivery: false,
      address: '',
      department: 'dep-1',
      manager: '',
      user: 'usr-1',
      vatIncluded: false,
      comment: '',
      commentInvoice: '',
      extId: '', extNumber: '', extDate: '',
      goods: [],
      tare: [],
      isNew: true
    };
  }

  function cloneDoc(o) {
    const c = JSON.parse(JSON.stringify(o));
    c.goods = (o.goods || []).map(r => ({ nom: r.nom, qty: r.qty, price: r.price, vat: r.vat }));
    c.tare = (o.tare || []).map(r => ({ nom: r.nom, qty: r.qty }));
    c.isNew = false;
    return c;
  }

  /* ======================================================================
     ЖУРНАЛ
     ====================================================================== */

  function renderList() {
    const q = state.query.trim().toLowerCase();
    const rows = orders.filter(o => {
      if (state.filter !== 'all' && o.status !== state.filter) return false;
      if (!q) return true;
      return (o.number + ' ' + receiverName(o) + ' ' + (o.comment || '') + ' ' + (o.extNumber || ''))
        .toLowerCase().includes(q);
    });

    const counts = { all: orders.length };
    D.statuses.forEach(s => { counts[s.id] = orders.filter(o => o.status === s.id).length; });

    const filters = [{ id: 'all', name: 'Усі' }].concat(D.statuses).map(s =>
      '<button type="button" class="filter" data-filter="' + s.id + '" aria-pressed="' +
      (state.filter === s.id) + '">' + esc(s.name) +
      ' <span class="filter__n">' + counts[s.id] + '</span></button>'
    ).join('');

    const body = rows.length ? rows.map(o => {
      const t = docTotals(o);
      return '<tr class="is-click" data-open="' + o.id + '">' +
        '<td class="strong nowrap">' + esc(o.number) + '</td>' +
        '<td class="nowrap">' + dateUA(o.date) + '</td>' +
        '<td>' + esc(receiverName(o)) +
          (o.internal ? ' <span class="muted">· внутрішнє</span>' : '') +
          (o.extNumber ? '<br><span class="muted">вх. ' + esc(o.extNumber) + '</span>' : '') +
        '</td>' +
        '<td>' + esc(nameOf(D.warehouses, o.warehouse)) + '</td>' +
        '<td class="nowrap">' + dateUA(o.shipDate) +
          (o.delivery ? '<br><span class="muted">доставка</span>' : '<br><span class="muted">самовивіз</span>') +
        '</td>' +
        '<td class="num">' + qty(t.weight) + '</td>' +
        '<td class="num strong">' + money(t.total) + '</td>' +
        '<td>' + statusChip(o.status) + '</td>' +
        '<td class="nowrap muted">' + esc(nameOf(D.users, o.user)) + '</td>' +
      '</tr>';
    }).join('') : '';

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
        '<div class="card__head">' +
          '<div class="filters">' + filters + '</div>' +
          '<div style="flex:1 1 12rem;min-width:12rem">' +
            '<input type="text" id="q" placeholder="Пошук за номером, отримувачем, коментарем…" value="' + esc(state.query) + '">' +
          '</div>' +
        '</div>' +
        '<div class="card__body card__body--flush">' +
          (rows.length ?
            '<div class="tablewrap"><table class="grid">' +
              '<thead><tr>' +
                '<th>Номер</th><th>Дата</th><th>Отримувач</th><th>Склад</th>' +
                '<th>Відвантаження</th><th class="num">Вага, кг</th><th class="num">Сума, ₴</th>' +
                '<th>Статус</th><th>Відповідальний</th>' +
              '</tr></thead>' +
              '<tbody>' + body + '</tbody>' +
            '</table></div>'
          :
            '<div class="empty"><b>Нічого не знайдено</b>Змініть фільтр або пошуковий запит.</div>'
          ) +
        '</div>' +
      '</div>' +

      '<p class="muted">Рядок відкривається кліком. Дані демонстраційні й зберігаються лише до перезавантаження сторінки.</p>';
  }

  /* ======================================================================
     ФОРМА ДОКУМЕНТА
     ====================================================================== */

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

  function checkRow(name, title, hint, checked) {
    return '<label class="check"><input type="checkbox" data-field="' + name + '"' +
      (checked ? ' checked' : '') + '><span class="check__text"><b>' + esc(title) + '</b>' +
      '<small>' + esc(hint) + '</small></span></label>';
  }

  function goodsRows(doc) {
    if (!doc.goods.length) {
      return '<tr><td colspan="9"><div class="empty"><b>Товарів ще немає</b>' +
        'Почніть вводити назву або код номенклатури в полі вище.</div></td></tr>';
    }
    return doc.goods.map((r, i) => {
      const n = nom(r.nom) || { name: '?', unit: '', code: '' };
      const c = rowCalc(r, doc.vatIncluded);
      return '<tr data-row="' + i + '">' +
        '<td class="rowno">' + (i + 1) + '</td>' +
        '<td><span class="strong">' + esc(n.name) + '</span><br>' +
            '<span class="muted">' + esc(n.code) + '</span></td>' +
        '<td class="num"><input class="cellinput" data-cell="qty" data-row="' + i +
            '" inputmode="decimal" value="' + qty(r.qty) + '" aria-label="Кількість"></td>' +
        '<td class="muted nowrap">' + esc(n.unit) + '</td>' +
        '<td class="num"><input class="cellinput" data-cell="price" data-row="' + i +
            '" inputmode="decimal" value="' + money(r.price) + '" aria-label="Ціна"></td>' +
        '<td class="num strong">' + money(c.sum) + '</td>' +
        '<td class="num muted">' + c.rate + '%</td>' +
        '<td class="num">' + money(c.vat) + '</td>' +
        '<td><button type="button" class="rowdel" data-del="' + i +
            '" title="Вилучити рядок" aria-label="Вилучити рядок">×</button></td>' +
      '</tr>';
    }).join('');
  }

  function tareRows(doc) {
    if (!doc.tare.length) {
      return '<tr><td colspan="5"><div class="empty"><b>Зворотної тари немає</b>' +
        'Додайте ящики або піддони, якщо вони повертаються.</div></td></tr>';
    }
    return doc.tare.map((r, i) => {
      const n = nom(r.nom) || { name: '?', unit: '', code: '' };
      return '<tr data-trow="' + i + '">' +
        '<td class="rowno">' + (i + 1) + '</td>' +
        '<td><span class="strong">' + esc(n.name) + '</span><br>' +
            '<span class="muted">' + esc(n.code) + '</span></td>' +
        '<td class="num"><input class="cellinput" data-tcell="qty" data-trow="' + i +
            '" inputmode="decimal" value="' + qty(r.qty) + '" aria-label="Кількість"></td>' +
        '<td class="muted nowrap">' + esc(n.unit) + '</td>' +
        '<td><button type="button" class="rowdel" data-tdel="' + i +
            '" title="Вилучити рядок" aria-label="Вилучити рядок">×</button></td>' +
      '</tr>';
    }).join('');
  }

  function renderForm() {
    const doc = state.doc;
    const partner = doc.internal ? null : D.byId(D.partners, doc.partner);
    const contracts = partner ? partner.contracts : [];
    const addresses = partner ? partner.addresses : [];
    const receivers = doc.internal ? D.warehouses : D.partners;

    root.innerHTML =
      '<div class="pagehead">' +
        '<div class="pagehead__text">' +
          '<h1>Замовлення на відвантаження ' + esc(doc.number) + '</h1>' +
          '<p class="pagehead__sub">від ' + dateUA(doc.date) + ' · ' +
            esc(nameOf(D.organizations, doc.org)) + ' · ' + statusChip(doc.status) +
            (doc.isNew ? ' <span class="muted">новий, ще не записаний</span>' : '') +
          '</p>' +
        '</div>' +
        '<div class="pagehead__act">' +
          '<button type="button" class="btn" data-act="back">← Журнал</button>' +
          '<button type="button" class="btn" data-act="print">Друк</button>' +
        '</div>' +
      '</div>' +

      '<div class="cols cols--2">' +
        '<div class="card" style="margin:0">' +
          '<div class="card__head"><h2>Кому і коли</h2></div>' +
          '<div class="card__body">' +
            '<div class="picker" id="pick-receiver" style="margin-bottom:.85rem">' +
              '<label class="field__label" for="receiver-q">' +
                (doc.internal ? 'Склад-отримувач' : 'Отримувач') +
                ' <span class="field__req">*</span></label>' +
              '<div class="picker__field">' +
                '<input type="text" id="receiver-q" autocomplete="off" ' +
                  'placeholder="Почніть вводити назву або ЄДРПОУ…" value="' +
                  esc(receiverName(doc)) + '">' +
              '</div>' +
              '<ul class="picker__list" id="receiver-list" hidden></ul>' +
            '</div>' +
            '<div class="fields fields--2">' +
              (doc.internal ? '' :
                selectField('Договір', 'contract', contracts, doc.contract,
                  { empty: contracts.length ? '— не вибрано —' : 'спочатку виберіть отримувача',
                    required: true, disabled: !contracts.length })) +
              selectField('Склад відправлення', 'warehouse', D.warehouses, doc.warehouse, { required: true }) +
              textField('Дата відвантаження', 'shipDate', doc.shipDate, { type: 'date' }) +
              selectField('Тип цін', 'priceType', D.priceTypes, doc.priceType) +
              selectField('Валюта', 'currency', D.currencies, doc.currency) +
              selectField('Статус', 'status', D.statuses, doc.status) +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="card" style="margin:0">' +
          '<div class="card__head"><h2>Режим</h2></div>' +
          '<div class="card__body">' +
            '<div class="switchrow">' +
              checkRow('internal', 'Внутрішнє замовлення',
                'Отримувач — власний склад, договір не потрібен.', doc.internal) +
              checkRow('delivery', 'Доставка нашим транспортом',
                'Відкриває адресу доставки й маршрутний лист.', doc.delivery) +
              checkRow('vatIncluded', 'Сума включає ПДВ',
                'Ціни вводяться з ПДВ, податок виділяється з суми.', doc.vatIncluded) +
            '</div>' +
            '<div class="fields" style="margin-top:.95rem">' +
              (doc.delivery ?
                selectField('Адреса доставки', 'address', addresses, doc.address,
                  { empty: addresses.length ? '— не вибрано —' : 'адрес у довіднику немає',
                    disabled: !addresses.length }) : '') +
              selectField('Менеджер', 'manager', D.managers, doc.manager, { empty: '— не вибрано —' }) +
              selectField('Відповідальний', 'user', D.users, doc.user) +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="card" style="margin-top:1rem">' +
        '<div class="card__head">' +
          '<h2>Товари</h2>' +
          '<span class="card__hint">Enter додає рядок, Tab переходить до ціни</span>' +
        '</div>' +
        '<div class="card__body">' +
          '<div class="picker" id="pick-nom">' +
            '<div class="picker__field">' +
              '<input type="text" id="nom-q" autocomplete="off" ' +
                'placeholder="Номенклатура: назва або код…">' +
            '</div>' +
            '<ul class="picker__list" id="nom-list" hidden></ul>' +
          '</div>' +
        '</div>' +
        '<div class="card__body card__body--flush">' +
          '<div class="tablewrap"><table class="grid">' +
            '<thead><tr>' +
              '<th class="rowno">#</th><th>Номенклатура</th><th class="num">Кількість</th>' +
              '<th>Од.</th><th class="num">Ціна</th><th class="num">Сума</th>' +
              '<th class="num">ПДВ</th><th class="num">Сума ПДВ</th><th></th>' +
            '</tr></thead>' +
            '<tbody id="goods">' + goodsRows(doc) + '</tbody>' +
          '</table></div>' +
        '</div>' +
      '</div>' +

      '<details class="fold"' + (doc.tare.length ? ' open' : '') + '>' +
        '<summary>Зворотна тара' +
          '<span class="card__hint">' + (doc.tare.length ? doc.tare.length + ' поз.' : 'порожньо') + '</span>' +
        '</summary>' +
        '<div class="fold__body">' +
          '<div class="picker" id="pick-tare">' +
            '<div class="picker__field">' +
              '<input type="text" id="tare-q" autocomplete="off" placeholder="Тара: ящик, піддон, контейнер…">' +
            '</div>' +
            '<ul class="picker__list" id="tare-list" hidden></ul>' +
          '</div>' +
        '</div>' +
        '<div class="fold__body fold__body--flush">' +
          '<div class="tablewrap"><table class="grid">' +
            '<thead><tr><th class="rowno">#</th><th>Номенклатура</th>' +
              '<th class="num">Кількість</th><th>Од.</th><th></th></tr></thead>' +
            '<tbody id="tare">' + tareRows(doc) + '</tbody>' +
          '</table></div>' +
        '</div>' +
      '</details>' +

      '<details class="fold">' +
        '<summary>Додатково<span class="card__hint">підрозділ, коментарі, зовнішня система</span></summary>' +
        '<div class="fold__body">' +
          '<div class="fields fields--2">' +
            selectField('Підрозділ', 'department', D.departments, doc.department, { empty: '— не вибрано —' }) +
            selectField('Організація', 'org', D.organizations, doc.org) +
            textField('Вивести в видатковій', 'commentInvoice', doc.commentInvoice,
              { placeholder: 'текст, що друкується в накладній', wide: true }) +
            textField('Вхідний номер (зовнішня система)', 'extNumber', doc.extNumber,
              { placeholder: 'номер замовлення з EDI або сайту' }) +
            textField('Дата зовнішнього документа', 'extDate', doc.extDate, { placeholder: 'дд.мм.рррр' }) +
          '</div>' +
          '<div class="field field--wide" style="margin-top:.85rem">' +
            '<label for="f-comment">Коментар</label>' +
            '<textarea id="f-comment" data-field="comment" ' +
              'placeholder="Внутрішня примітка — у друковані форми не потрапляє">' +
              esc(doc.comment) + '</textarea>' +
          '</div>' +
        '</div>' +
      '</details>' +

      totalsBar(doc);
  }

  function totalsBar(doc) {
    const t = docTotals(doc);
    return '<div class="totals"><div class="totals__in">' +
      '<div class="totals__item totals__item--min"><dt>Позицій</dt><dd>' + nfInt.format(t.lines) + '</dd></div>' +
      '<div class="totals__item"><dt>Вага, кг</dt><dd>' + qty(t.weight) + '</dd></div>' +
      '<div class="totals__item totals__item--min"><dt>Тара, од.</dt><dd>' + nfInt.format(t.tareQty) + '</dd></div>' +
      '<div class="totals__item"><dt>у т. ч. ПДВ</dt><dd>' + money(t.vat) + '</dd></div>' +
      '<div class="totals__item totals__item--sum"><dt>Всього, ₴</dt><dd>' + money(t.total) + '</dd></div>' +
      '<div class="totals__act">' +
        '<button type="button" class="btn" data-act="save">Записати</button>' +
        '<button type="button" class="btn btn--primary" data-act="post">Провести і закрити</button>' +
      '</div>' +
    '</div></div>';
  }

  /** Перемальовує тільки таблицю товарів і підсумки — без втрати фокуса в полях шапки. */
  function refreshGoods() {
    const doc = state.doc;
    const tb = document.getElementById('goods');
    if (tb) tb.innerHTML = goodsRows(doc);
    const tt = document.getElementById('tare');
    if (tt) tt.innerHTML = tareRows(doc);
    const bar = document.querySelector('.totals');
    if (bar) bar.outerHTML = totalsBar(doc);
  }

  /* --- пошук із підказками ---------------------------------------------- */

  const pickers = {};

  function setupPicker(cfg) {
    const input = document.getElementById(cfg.input);
    const list = document.getElementById(cfg.list);
    if (!input || !list) return;
    const p = { input, list, items: [], cursor: -1, cfg };
    pickers[cfg.input] = p;

    input.addEventListener('input', () => openPicker(p, input.value));
    // На фокус список розгортаємо лише тоді, коли в полі вже щось є:
    // інакше після введення кількості він щоразу накривав би таблицю.
    // Порожнє поле розкривається стрілкою вниз.
    input.addEventListener('focus', () => {
      if (input.value.trim()) openPicker(p, input.value);
    });
    input.addEventListener('blur', () => setTimeout(() => hidePicker(p), 140));
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (list.hidden) openPicker(p, input.value);
        move(p, e.key === 'ArrowDown' ? 1 : -1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!list.hidden && p.items.length) choose(p, p.items[Math.max(p.cursor, 0)]);
      } else if (e.key === 'Escape') {
        hidePicker(p);
      }
    });
    list.addEventListener('mousedown', e => {
      const li = e.target.closest('[data-pick]');
      if (!li) return;
      e.preventDefault();
      const item = p.items.find(i => i.id === li.getAttribute('data-pick'));
      if (item) choose(p, item);
    });
  }

  function openPicker(p, text) {
    const q = (text || '').trim().toLowerCase();
    p.items = p.cfg.source().filter(i => {
      if (!q) return true;
      return (i.name + ' ' + (i.code || '') + ' ' + (i.edrpou || '')).toLowerCase().includes(q);
    }).slice(0, 40);
    p.cursor = p.items.length ? 0 : -1;
    drawPicker(p);
    p.list.hidden = false;
  }

  function drawPicker(p) {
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

  function move(p, d) {
    if (!p.items.length) return;
    p.cursor = (p.cursor + d + p.items.length) % p.items.length;
    drawPicker(p);
    const on = p.list.querySelector('.is-on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }

  function hidePicker(p) { p.list.hidden = true; }

  function choose(p, item) {
    hidePicker(p);
    p.cfg.pick(item, p.input);
  }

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
        renderForm();
        bindFormPickers();
      }
    });

    setupPicker({
      input: 'nom-q', list: 'nom-list',
      source: () => D.nomenclature.filter(n => !n.tare),
      note: i => i.code + ' · ' + i.unit + ' · ' + money(priceFor(i.id, doc.priceType)) + ' ₴',
      pick: (item, input) => {
        const exist = doc.goods.find(r => r.nom === item.id);
        if (exist) {
          exist.qty = round((Number(exist.qty) || 0) + 1, 3);
          toast('«' + item.name + '» уже в документі — кількість збільшено.', 'warn');
        } else {
          doc.goods.push({ nom: item.id, qty: 1, price: priceFor(item.id, doc.priceType), vat: item.vat });
        }
        input.value = '';
        state.dirty = true;
        refreshGoods();
        const last = document.querySelector('#goods tr:last-child [data-cell="qty"]');
        if (last) { last.focus(); last.select(); }
      }
    });

    setupPicker({
      input: 'tare-q', list: 'tare-list',
      source: () => D.nomenclature.filter(n => n.tare),
      note: i => i.code + ' · ' + i.unit,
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

  function repriceAll(silent) {
    const doc = state.doc;
    let n = 0;
    doc.goods.forEach(r => {
      const p = priceFor(r.nom, doc.priceType);
      if (p !== r.price) { r.price = p; n++; }
    });
    if (n && !silent) toast('Ціни перезаповнено за типом «' + nameOf(D.priceTypes, doc.priceType) + '»: ' + n + ' ряд.', 'ok');
    return n;
  }

  /* --- збереження -------------------------------------------------------- */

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

  /* --- події ------------------------------------------------------------- */

  root.addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (act) {
      const a = act.getAttribute('data-act');
      if (a === 'new') return go('#new');
      if (a === 'back') return leaveForm();
      if (a === 'save') return saveDoc(false);
      if (a === 'post') return saveDoc(true);
      if (a === 'print') return toast('Друковані форми «Замовлення покупця» і «Замовлення на перевезення» у прототипі не реалізовані.');
    }
    const open = e.target.closest('[data-open]');
    if (open) return go('#' + open.getAttribute('data-open'));

    const f = e.target.closest('[data-filter]');
    if (f) { state.filter = f.getAttribute('data-filter'); return renderList(); }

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
    if (e.target.id === 'q') { state.query = e.target.value; return renderList(); }
  });

  root.addEventListener('change', e => {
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

  function parseNum(s) {
    return Number(String(s).replace(/\s| /g, '').replace(',', '.')) || 0;
  }

  function leaveForm() {
    if (state.dirty && !confirm('Документ змінено. Вийти без запису?')) return;
    state.dirty = false;
    go('#list');
  }

  /* --- маршрутизація ---------------------------------------------------- */

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function route() {
    const h = location.hash.replace(/^#/, '');
    if (h === 'new') {
      state.view = 'form';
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
